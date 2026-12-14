---
title: Attention Is All You Need, animated: how the Transformer works
date: 2026-12-14
tag: Papers
part: 2
minutes: 16
summary: The 2017 paper behind every LLM, explained with animations. Queries, keys and values, why we divide by √d, multi-head attention, positional encoding, the causal mask, and the n² cost you pay for it today.
---

*Part 2 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Vaswani et al., Google, NeurIPS 2017 · [arXiv 1706.03762](https://arxiv.org/abs/1706.03762)*

If you only read one AI paper, make it this one. GPT, Llama, Claude, BERT and the vision models in later parts of this series all reuse the block it introduced. Below is a 6-minute animated walkthrough, followed by the theory in more depth with a small NumPy version you can run.

```presentation
```

## The paper in one paragraph

Translation models in 2017 were recurrent networks (LSTMs) with an attention layer added on top. The authors removed the recurrence and kept only attention. Each word builds a **query**, a **key** and a **value**. It compares its query with every key, turns the scores into weights with softmax, and takes the weighted sum of the values. Stack that with feed-forward layers, residual connections and a position signal, and you get the **Transformer**. It translated better than anything before it and trained in a fraction of the time, because a whole sentence is processed in parallel.

## The problem: recurrence is serial

An RNN reads a sentence left to right. Its hidden state after word 5 is an input to word 6, so the steps can't run at the same time. A GPU has thousands of cores and an RNN keeps most of them waiting.

```figure
sequential-vs-parallel
```

The second problem is distance. In "The animal didn't cross the street because **it** was tired", the model has to work out that *it* means *animal*. In an RNN that information passes through every word in between, and each hop overwrites part of it. The paper's Table 1 puts a number on this: the maximum path length between two positions is O(n) for recurrence and **O(1)** for self-attention.

```figure
long-range
```

## The theory, step by step

### 1. Query, key, value

Each input word is an embedding vector **x** (512 numbers in the base model). Three learned matrices project it into three new vectors:

- **q = x·W_Q**, the query: what this word is looking for
- **k = x·W_K**, the key: what this word offers to others
- **v = x·W_V**, the value: the information it passes on if attended to

```figure
qkv
```

A useful mental model is a soft dictionary lookup. A normal dictionary returns the one value whose key matches exactly. Attention returns a **blend** of all values, weighted by how well each key matches the query.

### 2. Score, scale, softmax

The query of one word is compared with every key using a dot product. A large dot product means the vectors point the same way, which means a good match.

```figure
scores-softmax
```

Then comes the detail that gives the paper's mechanism its name, *scaled* dot-product attention. If the entries of q and k are roughly independent with variance 1, their dot product over d_k dimensions has variance d_k. With d_k = 64 the scores spread out widely, softmax puts almost all the weight on one word, and its gradients become tiny. Dividing by **√d_k** (= 8) brings the variance back to about 1, so training stays stable.

### 3. Blend the values

The weights say how much of each value to take. The output for the word is

```
output = Σ weightᵢ · vᵢ
```

so the new vector for *it* is mostly *animal*'s value, plus a little of the others.

```figure
blend-values
```

### 4. All words at once

Stack all the queries into a matrix Q, all keys into K and all values into V, and the whole layer is one formula:

```
Attention(Q, K, V) = softmax(Q·Kᵀ / √d_k) · V
```

Q·Kᵀ is an n×n matrix with one score for every pair of words. Softmax is applied row by row, so each row is one word's weights and sums to 1.

```figure
attention-matrix
```

Here it is in NumPy. It runs as is:

```python
import numpy as np

def attention(Q, K, V, mask=None):
    d_k = Q.shape[-1]
    scores = Q @ K.T / np.sqrt(d_k)            # (n, n): every pair of words
    if mask is not None:
        scores = np.where(mask, scores, -1e9)  # hide future words (decoder)
    w = np.exp(scores - scores.max(axis=-1, keepdims=True))
    w = w / w.sum(axis=-1, keepdims=True)      # softmax per row
    return w @ V, w

rng = np.random.default_rng(0)
n, d_model, d_k = 4, 8, 8
X = rng.normal(size=(n, d_model))              # 4 word embeddings
W_Q, W_K, W_V = (rng.normal(size=(d_model, d_k)) for _ in range(3))
out, w = attention(X @ W_Q, X @ W_K, X @ W_V)
print(w.round(2))          # each row sums to 1
print(out.shape)           # (4, 8): one new vector per word

causal = np.tril(np.ones((n, n), dtype=bool))
_, w_masked = attention(X @ W_Q, X @ W_K, X @ W_V, mask=causal)
print(w_masked.round(2))   # zeros above the diagonal
```

### 5. Multi-head attention

A single softmax tends to pick one kind of relation. The paper runs **h = 8 heads** in parallel. Each head has its own W_Q, W_K, W_V that project down to d_k = 512 / 8 = 64 dimensions, so the total cost is about the same as one full-size head. The eight outputs are concatenated back to 512 and mixed by one more matrix W_O.

```figure
multi-head
```

Heads in trained models do specialise. The paper's appendix shows heads that track long-distance dependencies and heads that seem to resolve pronouns (*its* → *Law*). The patterns in the animation are illustrative, not from a real model.

### 6. Positional encoding

Attention by itself has no notion of order. Shuffle the words and every output is the same, just shuffled. So the paper adds a position vector to each embedding before the first layer:

```
PE(pos, 2i)   = sin(pos / 10000^(2i / d_model))
PE(pos, 2i+1) = cos(pos / 10000^(2i / d_model))
```

Low dimensions oscillate fast and separate neighbouring positions. High dimensions oscillate slowly and separate distant ones. Together they give every position a unique fingerprint, and the authors picked sinusoids because PE(pos + k) is a linear function of PE(pos), which makes relative offsets easy to learn. Learned position embeddings worked about as well. Modern LLMs mostly use **RoPE**, which rotates queries and keys by position instead of adding a vector.

```figure
positional-encoding
```

### 7. The full architecture

An **encoder layer** is self-attention followed by a position-wise feed-forward network (512 → 2048 → 512 with ReLU). Each sub-layer is wrapped as `LayerNorm(x + Sublayer(x))`, a residual connection plus normalisation. A **decoder layer** has three sub-layers: masked self-attention over the words generated so far, **cross-attention** whose queries come from the decoder and keys and values from the encoder output, and the feed-forward network. Both stacks have N = 6 layers.

```figure
architecture
```

| Setting | Base | Big |
|---|---|---|
| Layers (encoder / decoder) | 6 / 6 | 6 / 6 |
| d_model | 512 | 1024 |
| Feed-forward size | 2048 | 4096 |
| Heads | 8 | 16 |
| Parameters | 65M | 213M |
| Training | 100k steps, 12 hours on 8 P100s | 300k steps, 3.5 days |

Training used Adam with a learning rate that warms up linearly for 4000 steps and then decays with the inverse square root of the step number, plus dropout 0.1 and label smoothing 0.1. Label smoothing makes the model less sure of itself, which hurts perplexity but improves BLEU.

### 8. The causal mask

While training the decoder to predict word t, it must not see word t. The mask sets every score above the diagonal to −∞ before softmax, so those weights come out as exactly 0. All positions are still trained in parallel in one pass. At inference there is no future to hide, but the model still produces **one token per forward pass**, feeding each new token back in.

```figure
causal-mask
```

## Results

| Model | EN→DE BLEU | EN→FR BLEU | Training cost (FLOPs, EN→DE) |
|---|---|---|---|
| GNMT + RL | 24.6 | 39.92 | 2.3 × 10¹⁹ |
| ConvS2S | 25.16 | 40.46 | 9.6 × 10¹⁸ |
| ConvS2S ensemble | 26.36 | 41.29 | 7.7 × 10¹⁹ |
| **Transformer (base)** | 27.3 | 38.1 | **3.3 × 10¹⁸** |
| **Transformer (big)** | **28.4** | **41.8** | 2.3 × 10¹⁹ |

The base model beat every single model before it at a lower training cost than any of them. The big one beat ensembles by over 2 BLEU. The paper also applied the model to English constituency parsing with little tuning and got results close to the best specialised parsers, an early sign that the architecture was general.

## What it costs: n²

Q·Kᵀ has one entry per pair of tokens. For n tokens that is n² scores per head per layer, in both compute and memory.

```figure
quadratic-cost
```

The paper saw this coming. For short sentences n is smaller than d, so self-attention was cheaper than recurrence. With 100k-token contexts it is the dominant cost. Most serving work since then has gone into reducing it: **KV caching** (keep past keys and values so each new token computes only one new row), **FlashAttention** (compute attention in tiles that fit in on-chip memory instead of materialising the n×n matrix), and sliding-window or sparse attention patterns.

## What it means when you build

- **Encoder, decoder or both.** BERT is the encoder stack, GPT and Llama are decoder-only, T5 keeps both. The choice decides what a model is good at: understanding (classification, embeddings) or generating.
- **Latency is per output token.** Training is parallel but generation is serial. A 500-token answer is 500 forward passes. Streaming, speculative decoding and smaller models all target this.
- **Context is not free.** Every token in your prompt is attended to by every later token. Trimming retrieved context in RAG saves money and time.
- **The KV cache is memory.** Each token keeps keys and values for every layer, so long conversations use GPU memory even when nothing is being computed.

## Check yourself

1. Write the attention formula from memory and say what each term does.
2. Why divide by √d_k? What would happen at d_k = 512 without it?
3. Why doesn't a Transformer know word order without positional encoding?
4. Where do the queries, keys and values come from in cross-attention?
5. Training processes a whole sentence in parallel. Why can't generation?
6. You double the prompt from 4k to 8k tokens. Roughly how does attention work change?

*Answers:* (2) scores grow with dimension, softmax saturates to near one-hot and gradients vanish. (3) Attention is a weighted sum over a set, so permuting the input only permutes the output. (4) Queries from the decoder, keys and values from the encoder output. (5) Each new token depends on the one before it. (6) About 4× for the attention part.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 1: BPE tokenization](/blog/paper-bpe-subword-units) · [Part 3: BERT](/blog/paper-bert) →
