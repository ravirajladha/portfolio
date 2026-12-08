---
title: What does an LLM token cost? Decoding, speculative decoding and 4-bit, in numbers
date: 2026-12-08
tag: LLMs & Agents
minutes: 7
summary: A cost-per-million-tokens formula you can do on a napkin, and three results that surprise people. 4-bit can be slower, speculative decoding can give 1x, and an A100 can cost more per token than a T4.
---

Training happens once, but inference is paid on every request. If you deploy a model yourself, the number your manager will ask for is **cost per million tokens**. Here's how I work it out, with small Python snippets you can check.

## The formula

You rent a GPU by the hour. All you need is how many tokens per second it produces:

```python
def cost_per_million(tokens_per_sec, rate_per_hour):
    seconds = 1_000_000 / tokens_per_sec
    return seconds / 3600 * rate_per_hour

print(round(cost_per_million(25, 3.50), 2))   # 38.89
```

At 25 tokens/s a million tokens take 40,000 s, which is 11.1 GPU-hours. At 3.50 an hour that comes to about 38.89. Two consequences follow:

- Cost is **inversely proportional to throughput**. Double the tokens per second and you halve the cost.
- The formula **never sees memory**. A config that saves VRAM but runs slower costs *more* per token.

## Surprise 1: 4-bit can be slower

Quantizing weights to 4-bit (NF4 with bitsandbytes) cuts memory to about a quarter. Decode is memory-bandwidth-bound, since every generated token streams all the weights, so people expect it to be up to ~4× faster. On a small model at batch size 1 it is often *slower*:

| Config (T4, batch 1) | Peak VRAM | Tokens/s | Cost / 1M |
|---|---|---|---|
| bf16 | 3.6 GB | 40 | 24.31 |
| 4-bit NF4 | 1.4 GB | 25 | 38.89 |

*(Illustrative numbers for a 1.5B model.)*

The ~4× speed-up needs two conditions: the workload must be bandwidth-bound, and the kernels must read packed 4-bit weights straight into the matmul. bitsandbytes dequantizes each layer to 16-bit before multiplying, and a 1.5B model at batch 1 is dominated by per-step overhead anyway. You save memory but not time.

Memory has a surprise too. You'd expect 1.54B params × 0.5 bytes = 0.77 GB. But bitsandbytes only quantizes `nn.Linear` layers, and a model with a 151,936-token vocabulary keeps a 233M-parameter embedding in bf16:

```python
total, embed = 1.54e9, 151_936 * 1536
print(round(total * 0.5 / 1e9, 2),
      round(((total - embed) * 0.5 + embed * 2) / 1e9, 2))   # 0.77 1.12
```

**When 4-bit wins:** when memory is the constraint. It lets you use a cheaper GPU, serve a bigger batch, or fit a model that otherwise wouldn't fit.

## Surprise 2: speculative decoding can give 1×

Speculative decoding has a small *draft* model guess k tokens. The big *target* model then checks all of them in one pass and keeps the ones it agrees with. With acceptance rate `a`, each target pass yields on average:

```
E = (1 - a^(k+1)) / (1 - a)
```

That is about 3.36 tokens for `a = 0.8, k = 4`. But each round also costs k draft steps. If a draft step costs `c` times a target step, the speed-up is `E / (k·c + 1)`:

```python
a, k = 0.8, 4
E = (1 - a ** (k + 1)) / (1 - a)
for c in [0.05, 0.3, 0.6]:
    print(c, round(E / (k * c + 1), 2))
# 0.05 2.8   0.3 1.53   0.6 0.99
```

A 0.5B draft for a 1.5B target is only 3× smaller in parameters, and at batch 1 the small model's step is mostly fixed overhead. So `c` lands near the bottom row and the speed-up disappears. Speculative decoding pays off with a **big, memory-bound target and a tiny, well-aligned draft**. Both models must also fit in VRAM at once, and the draft must share the target's tokenizer.

## Surprise 3: the faster GPU can cost more

Say a T4 at 3.50/hr does 40 tokens/s. An A100 at 12.00/hr only matches it on cost at:

```python
print(round(40 * 12.00 / 3.50, 1))   # 137.1 tokens/s
```

The A100 has roughly 6× the memory bandwidth, but a batch-1 `generate()` loop on a small model is dominated by Python and kernel-launch overhead and may not get there. The A100 pays off when you **batch**: continuous batching (vLLM and friends) reuses every weight read across many requests, so aggregate throughput can rise many-fold.

## Decoding strategy barely changes the cost

Greedy, top-k, top-p and temperature only change the cheap *select a token* step on one vector of logits. The expensive forward pass is identical, so their speeds come out within a few percent of each other. Beam search is the exception: with 4 beams it carries 4 sequences per step, and it's the slow outlier in any benchmark table.

## How to benchmark honestly

- **Change one thing at a time,** with the same prompts and the same `max_new_tokens`.
- **Do a warm-up run.** The first call pays for CUDA setup and can take twice as long.
- **Count the tokens actually generated.** `max_new_tokens` is a ceiling, and a run that hits end-of-sequence at 60 tokens isn't "150 tokens fast".
- **Reset peak memory between configs** (`torch.cuda.reset_peak_memory_stats()`), or one row's peak leaks into the next.

## The one-line takeaway

Price inference in **tokens per second per dollar**, not in model size or bits. Then pick the constraint you're optimizing (cost, latency or memory) and measure that.
