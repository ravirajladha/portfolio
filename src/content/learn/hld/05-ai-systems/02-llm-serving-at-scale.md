---
title: LLM serving at scale
summary: Serving open models to many users: GPU memory for weights and KV cache, continuous batching, streaming, routing between small and large models, token quotas, semantic caching, cost per 1k tokens and fallbacks.
minutes: 14
level: Advanced
---

## In one line

Serving an LLM is a **GPU memory and scheduling problem**: fit the weights plus every active conversation's KV cache on the card, keep the GPU busy with continuous batching, and send each request to the cheapest model that can answer it.

## Requirements

The case: a chat assistant inside a consumer product, running open-weight models (an 8B and a 70B model of the Llama or Mistral family) on our own GPUs, with an OpenAI-style API for internal teams.

A picture first. A GPU running an LLM is like a tandoor in a busy restaurant. Loading the oven (reading the weights) costs the same whether it bakes one naan or thirty, so a good cook fills it every round. Each table's order also takes up counter space while it is being made (the KV cache), and counter space, not the oven, is often what runs out.

Functional:

- `POST /v1/chat/completions` with streaming tokens.
- Two model tiers: small and fast for most traffic, large for hard requests.
- Per-team quotas and per-user rate limits, counted in tokens.
- Usage metering per team for cost reporting.

Non-functional:

- Time to first token (TTFT) under about 1 second at p95 for the small model.
- Inter-token latency under about 50 ms, so streaming reads smoothly (20+ tokens/s, faster than people read).
- 99.9 percent availability for the API; a degraded answer beats an error.

Out of scope: training and fine-tuning, the RAG layer (see [RAG system](/learn/hld/05-ai-systems/01-rag-system)), and safety moderation beyond a hook point.

## Estimates

Traffic:

- 1M daily active users x 20 messages = 20M requests/day. 20M / 86,400 = about 230 RPS average, and with a 3x peak, **roughly 700 RPS**.
- Each request: about 1,500 input tokens (system prompt plus history) and 300 output tokens.
- Output tokens: 20M x 300 = 6B/day = about 70,000 tokens/s average, **roughly 210,000 tokens/s at peak**.

GPU memory for weights (fp16, 2 bytes per parameter):

- 8B model: 8B x 2 bytes = 16 GB (about 14.9 GiB). Fits on one 80 GB GPU with lots left over.
- 70B model: 70B x 2 = 140 GB. Needs two 80 GB GPUs with tensor parallelism, or 4-bit quantisation (roughly 35 to 40 GB) on one.

KV cache per token: **2 (K and V) x layers x KV heads x head dimension x bytes**. For an 8B model with 32 layers, 8 KV heads (grouped-query attention) and head dimension 128 in fp16: 2 x 32 x 8 x 128 x 2 = 131,072 bytes = **128 KB per token**. A 4,096-token conversation holds 512 MB. An older 7B design with 32 KV heads (no grouping) needs 4 times that, 512 KB per token.

Throughput: generating a token means reading all the weights from GPU memory. At roughly 2 TB/s of memory bandwidth, 16 GB / 2 TB/s = 8 ms per step, so one stream tops out near 125 tokens/s. Batch 64 streams and that same read serves 64 tokens. In practice, I plan with a conservative **2,500 output tokens/s per GPU** for the 8B model.

GPU count, if all traffic went to the 8B model: 210,000 / 2,500 = **roughly 85 GPUs at peak**, about 30 at average. That gap is why autoscaling matters.

## API

```text
POST /v1/chat/completions
  { model: "auto" | "small" | "large", messages[], max_tokens, stream: true }
  -> text/event-stream: data: {delta: "..."} ... data: {usage: {input, output}} data: [DONE]
  429 { error: "rate_limited", retry_after_s }
GET  /v1/usage?team_id=...&from=...&to=...
```

`model: "auto"` lets the router decide. `max_tokens` is required, because the scheduler and the rate limiter both need an upper bound.

## Data model

| Store | Contents |
|-------|----------|
| Redis | token buckets per user and team, semantic cache entries (embedding + response + TTL) |
| PostgreSQL | teams, API keys, quotas, model registry (name, version, endpoint pool, price per 1k tokens) |
| Kafka -> warehouse | one usage event per request: team, model, input/output tokens, TTFT, total latency, status |

## High-level design

```text
 Clients
    | HTTPS, SSE
    v
 [API gateway] -- auth, key -> team
    v
 [Rate limiter] -- token buckets in Redis (reserve max_tokens, refund unused)
    v
 [Semantic cache] -- hit? return cached response
    v miss
 [Router] -- classifier picks small or large; health-aware
    |                         |
    v                         v
 [Small pool: 8B]          [Large pool: 70B, 2 GPUs each]
 vLLM / TGI replicas        vLLM / TGI replicas
 continuous batching        continuous batching
    |                         |
    +-----------+-------------+
                v
       token stream back to client
                v
 usage events -> Kafka -> metering, dashboards, autoscaler signals
```

Walkthrough:

1. The [API gateway](/learn/hld/02-building-blocks/09-api-gateway-and-rate-limiting) authenticates the key and attaches the team.
2. The rate limiter reserves `input + max_tokens` from the user's and the team's token buckets, and refunds the unused part when the request ends.
3. The semantic cache checks for a near-identical earlier request (only for single-turn, non-personal prompts).
4. The router picks a tier and a healthy replica, preferring replicas with free KV cache memory.
5. The inference server (vLLM, Hugging Face TGI or TensorRT-LLM) schedules the request into its running batch and streams tokens over Server-Sent Events.
6. Usage events flow to Kafka for billing, dashboards and the autoscaler.

## Deep dives

### KV cache memory and continuous batching

The **KV cache** stores the attention keys and values for every token already processed, so each new token does not recompute the whole conversation. It grows with every token, and it, not the weights, limits how many requests fit at once.

```python
from dataclasses import dataclass

GB = 1024**3


@dataclass
class ModelShape:
    name: str
    params_billion: float
    layers: int
    kv_heads: int
    head_dim: int
    bytes_per_value: int = 2  # fp16 / bf16


def weights_gb(m: ModelShape) -> float:
    return m.params_billion * 1e9 * m.bytes_per_value / GB


def kv_bytes_per_token(m: ModelShape) -> int:
    return 2 * m.layers * m.kv_heads * m.head_dim * m.bytes_per_value  # K and V


def max_sequences(m: ModelShape, gpu_gb: float, context: int, reserve: float = 0.1) -> int:
    free = gpu_gb * GB * (1 - reserve) - weights_gb(m) * GB
    return int(free // (kv_bytes_per_token(m) * context))


if __name__ == "__main__":
    small = ModelShape("8B, GQA", 8, layers=32, kv_heads=8, head_dim=128)
    print(round(weights_gb(small), 1), "GB weights")          # 14.9 GB weights
    print(kv_bytes_per_token(small) // 1024, "KB per token")  # 128 KB per token
    print(max_sequences(small, gpu_gb=80, context=4096), "x 4k-token sequences")  # 114
```

So one 80 GB card holds roughly 114 full-length 4k conversations at once (keeping 10 percent for activations). Most conversations are shorter, so real concurrency is higher, as long as memory is handed out per block instead of reserving 4k tokens up front. That is the idea behind vLLM's PagedAttention: KV cache in fixed-size pages, like virtual memory.

Static batching waits for a batch to fill, runs it, and waits for the longest reply to finish before starting the next batch; a 20-token reply sits idle behind a 1,000-token one. **Continuous batching** schedules per step: when a sequence finishes, a waiting request joins the batch on the next iteration. GPU utilisation goes up and queueing delay goes down.

### Prefill, decode and streaming

A request has two phases. Prefill reads all 1,500 input tokens in one parallel pass, limited by compute; it decides TTFT. Decode then makes one token per step, limited by memory bandwidth; it decides inter-token latency. A long prompt arriving mid-batch can stall everyone's decode for a moment, so servers split long prefills into chunks and interleave them with decode steps.

Streaming over SSE does not make generation faster, but it changes perceived latency: a user sees words after about 0.5 s instead of waiting 6 s (300 tokens at 50 tokens/s) for the full reply. The gateway and load balancers must not buffer the response, and idle timeouts must be longer than the longest generation.

### Routing, quotas, cache and fallbacks

Routing: a small classifier (or simple rules: prompt length, the presence of code, the team's tier) sends roughly 80 percent of traffic to the 8B model and the rest to the 70B. Per token, the 70B costs several times more GPU time, so this split is the biggest single cost lever.

Quotas are counted in tokens, not requests, because one request can be 50 tokens or 50,000. A token bucket per user and per team, with the `max_tokens` reservation, keeps one runaway batch job from starving the chat users.

The semantic cache embeds the prompt and returns a stored response if cosine similarity with an earlier prompt is above roughly 0.95. It is only safe for stateless prompts such as "summarise our refund policy"; for multi-turn chats or anything personal, a near-match can be a wrong answer, so I scope it tightly and give entries a TTL.

Fallbacks: timeouts on TTFT, retry on another replica once ([with backoff and idempotency in mind](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts)), a circuit breaker per pool, and graceful degradation from the large model to the small one when the large pool is overloaded. Retries happen only before the first token is sent; after that the client already has half an answer.

## Bottlenecks and trade-offs

- **Cost per 1k tokens.** With an illustrative GPU price of $2.50/hour, 2,500 tokens/s, and 60 percent average utilisation: 2,500 x 3,600 x 0.6 = 5.4M tokens/hour, so $2.50 / 5,400 = roughly **$0.0005 per 1k output tokens** for the 8B model. Utilisation is the hidden variable: at 20 percent the same GPU costs three times as much per token.
- **Batch size vs latency.** Bigger batches raise throughput and cost efficiency but slow each stream. I cap the batch so inter-token latency stays under the 50 ms target.
- **Quantisation.** 8-bit or 4-bit weights halve or quarter memory and raise throughput, with some quality loss that must be measured on our own evals.
- **Cold starts.** Loading 140 GB of weights takes minutes, so autoscaling needs warm spare capacity and scaling on queue depth and KV cache usage, not CPU.
- **Self-host vs hosted API.** Below a steady volume, a hosted API is cheaper than idle GPUs; self-hosting pays off with high, steady utilisation or strict data residency. See [latency and throughput](/learn/hld/01-foundations/03-latency-and-throughput) for the general trade.

## Interview angle

*"I start with memory. An 8B model in fp16 is 16 GB, and the KV cache is about 128 KB per token, so one 80 GB GPU holds roughly a hundred 4k-token conversations. The inference server uses continuous batching and paged KV cache, so finished sequences free their slot immediately. In front of it: a gateway, a token-based rate limiter that reserves max_tokens, a narrowly scoped semantic cache, and a router that sends most traffic to the small model and hard prompts to the 70B. Tokens stream over SSE, which makes TTFT the metric users feel. At about 210k output tokens per second at peak and 2,500 per GPU, I need roughly 85 GPUs, so autoscaling on queue depth and keeping utilisation high is where the cost is won."*

**Follow-up:** "Why is decode slow if the GPU has so much compute?"
Each decode step produces one token per sequence but must read all the weights and the KV cache from memory, so it is limited by memory bandwidth, not arithmetic. Batching many sequences makes one weight read serve many tokens, which is why batching matters so much.
