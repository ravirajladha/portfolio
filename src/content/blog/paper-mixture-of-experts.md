---
title: Mixture-of-Experts, animated: how sparse gating buys capacity without compute
date: 2026-12-14
tag: Papers
part: 7
minutes: 17
summary: The 2017 paper that made conditional computation work. The MoE layer, noisy top-k gating, why experts collapse and the two losses that stop it, the shrinking-batch problem, and results up to 137 billion parameters. Plus what it means for serving Mixtral-style models today.
---

*Part 7 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Shazeer, Mirhoseini, Maziarz, Davis, Le, Hinton, Dean, Google Brain, ICLR 2017 · [arXiv 1701.06538](https://arxiv.org/abs/1701.06538)*

When someone says a model has "47B total, 13B active" parameters, this is the paper behind that sentence. It showed how to give a network thousands of sub-networks while each word runs through only a few, and the idea now sits inside Mixtral, DeepSeek and other sparse LLMs. Below is the animated walkthrough, then the theory in more depth with a NumPy version of the gate you can run.

```presentation
```

## The paper in one paragraph

A network's capacity, how much it can learn, grows with its parameter count. In a dense network every parameter is used for every input, so compute grows with size too. The authors add a **Mixture-of-Experts (MoE) layer**: up to thousands of small feed-forward networks (the experts) and a trainable **gating network** that picks a sparse combination of them for each input. They place it between stacked LSTM layers, apply it at every position in the text, and solve the practical problems that had kept this kind of conditional computation from working: GPU efficiency, shrinking batches, network bandwidth and load balance. The result is "greater than 1000x improvements in model capacity with only minor losses in computational efficiency", models of up to 137 billion parameters, and better language modelling and translation than the state of the art at lower compute.

## The problem: capacity costs compute

In a dense layer every weight multiplies every token. Double the parameters and you double the work per word. The paper puts it more sharply: when the model and the training data grow together, training cost has "a roughly quadratic blow-up".

```figure
dense-cost
```

**Conditional computation** was the known answer on paper: switch parts of the network on or off per example, so you can add parameters without adding work. The paper lists why it had not paid off:

- GPUs are much faster at arithmetic than at branching.
- Turning parts on and off shrinks the batch each part sees, and small batches waste a GPU.
- Network bandwidth between GPUs is far below their compute, so moving data can dominate.
- Extra loss terms are needed to control sparsity and balance.
- Earlier work used image datasets of up to 600,000 images, too small to need billions of parameters.

The rest of the paper is a direct answer to that list.

## The theory, step by step

### 1. The MoE layer

The layer has n experts E₁ … Eₙ and a gating network G whose output is a sparse vector of n weights. The output is

```
y = Σᵢ G(x)ᵢ · Eᵢ(x)        (i = 1 … n)
```

Wherever G(x)ᵢ = 0 the expert Eᵢ is never computed. That is where the saving comes from. In the paper the experts are identical feed-forward networks with separate weights. In the language models each expert has one ReLU hidden layer of 1024 units and an output of 512, so `512×1024 + 1024×512 ≈ 1M` parameters per expert.

```figure
moe-layer
```

### 2. Noisy top-k gating

A plain softmax gate, `G(x) = Softmax(x·W_g)`, gives every expert some weight, so nothing is skipped. The paper adds two things, sparsity and noise:

```
H(x)ᵢ = (x·W_g)ᵢ + StandardNormal() · Softplus((x·W_noise)ᵢ)
KeepTopK(v, k)ᵢ = vᵢ if vᵢ is in the top k of v, else −∞
G(x) = Softmax(KeepTopK(H(x), k))
```

1. Score every expert with a learned matrix W_g.
2. Add Gaussian noise. Its size per expert is learned too, through W_noise, and Softplus keeps it positive.
3. Keep the top k scores and set the rest to −∞.
4. Softmax. e^(−∞) = 0, so the losers get exactly zero weight and the k winners share the weight.

```figure
noisy-top-k
```

The noise helps with load balancing, and it makes the load estimate in step 5 smooth enough to differentiate. The gate is trained by ordinary back-propagation with the rest of the model. With k > 1 the gate values of the chosen experts have non-zero gradients with respect to W_g, so the gate learns which experts to prefer. The top-k cut is a discontinuity, and the authors note that it "creates some theoretically scary discontinuities" that they had not seen cause trouble in practice.

The paper's language models use k = 4 for flat MoE layers, and k = 2 at each level of the hierarchical ones.

### 3. One MoE at every position

In the paper the MoE layer sits between two LSTM layers. It is applied "convolutionally": the same layer runs once per position in the text, and each position can choose a different set of experts.

```figure
every-position
```

That detail matters for speed. Since the MoE doesn't feed back into the LSTM below it, you can wait for the first LSTM layer to finish all time steps, then send every position to the experts as one big batch.

The experts do specialise. Sorting a training batch by one expert's gate value shows what it fires on:

```figure
specialists
```

### 4. Rich get richer, and the two balancing losses

Left alone, the gate converges to "always produces large weights for the same few experts". The imbalance feeds itself: favoured experts are trained more, get better, and are chosen even more.

```figure
rich-get-richer
```

The paper adds a soft constraint. The **importance** of an expert is the sum of its gate values over a batch. The importance loss is the squared **coefficient of variation** (standard deviation divided by mean) of those sums, scaled by a hand-tuned weight:

```
Importance(X) = Σ_{x ∈ X} G(x)
L_importance  = w_importance · CV(Importance(X))²
```

CV is 0 when all experts have equal importance and grows as they spread apart. Dividing by the mean makes it scale-free, so the same weight works for any batch size.

Equal importance can still hide unequal work: one expert might get 2 tokens at weight 0.9 and another 6 tokens at weight 0.3. Both sum to 1.8, but the second one does three times the work, and on distributed hardware that means memory and speed problems. So there is a second loss on **load**, the number of examples each expert receives. A count is not differentiable, so Appendix A defines a smooth estimate. P(x, i) is the probability that expert i stays in the top k if its noise were sampled again:

```
P(x, i) = Φ( ((x·W_g)ᵢ − kth_excluding(H(x), k, i)) / Softplus((x·W_noise)ᵢ) )
Load(X)ᵢ = Σ_{x ∈ X} P(x, i)
L_load   = w_load · CV(Load(X))²
```

Φ is the standard normal CDF. This is the second job of the noise: it turns "in or out of the top k" into a probability with a gradient. The paper also initialises W_g and W_noise to zero, so training starts with "no signal and some noise" and roughly equal load, which avoids running out of memory before the losses take effect.

```figure
balancing-losses
```

Table 6 tests this on the 256-expert language model after 10 epochs:

| w_importance | w_load | Test perplexity | CV(Importance) | CV(Load) | max load / mean load |
|---|---|---|---|---|---|
| 0.0 | 0.0 | 39.8 | 3.04 | 3.01 | 17.80 |
| 0.2 | 0.0 | 35.6 | 0.06 | 0.17 | 1.47 |
| 0.0 | 0.2 | 35.7 | 0.22 | 0.04 | 1.15 |
| 0.1 | 0.1 | 35.6 | 0.06 | 0.05 | 1.14 |
| 0.01 | 0.01 | 35.7 | 0.48 | 0.11 | 1.37 |
| 1.0 | 1.0 | 35.7 | 0.03 | 0.02 | 1.07 |

Any balancing gives about the same quality. Without it, perplexity is much worse and the busiest expert takes almost 18× the average load. The load loss is what keeps the worst expert close to the average, which is the number that decides whether a GPU runs out of memory.

Here is the gate in NumPy, with the load per expert. It runs as is:

```python
import numpy as np

rng = np.random.default_rng(0)
n_tokens, d, n_experts, k = 512, 16, 8, 2

def softplus(z):
    return np.log1p(np.exp(z))

def noisy_top_k_gate(X, W_g, W_noise, k, bias=0.0, train=True):
    clean = X @ W_g + bias                             # (tokens, experts) logits
    noise_std = softplus(X @ W_noise)                  # learned noise scale, per expert
    H = clean + rng.standard_normal(clean.shape) * noise_std if train else clean
    top = np.argsort(H, axis=1)[:, -k:]                # indices of the k largest
    kept = np.full_like(H, -np.inf)                    # everything else -> -inf
    np.put_along_axis(kept, top, np.take_along_axis(H, top, axis=1), axis=1)
    G = np.exp(kept - kept.max(axis=1, keepdims=True)) # softmax: exp(-inf) = 0
    return G / G.sum(axis=1, keepdims=True)

def cv_squared(v):                                     # (std / mean)^2, the paper's loss shape
    return v.var() / (v.mean() ** 2 + 1e-10)

X = rng.normal(size=(n_tokens, d))
W_noise = rng.normal(size=(d, n_experts)) * 0.1

W_g = rng.normal(size=(d, n_experts)) * 0.3
# A gate that has started to collapse: experts 0 and 1 get a head start on every token.
for name, bias in [("even gate  ", 0.0), ("skewed gate", np.r_[1.5, 1.0, np.zeros(6)])]:
    G = noisy_top_k_gate(X, W_g, W_noise, k, bias)
    load = (G > 0).sum(axis=0)                         # tokens sent to each expert
    importance = G.sum(axis=0)                         # total gate weight per expert
    print(name, "load:", load, " CV^2(importance) = %.2f" % cv_squared(importance))

# The MoE layer itself: each expert is a small feed-forward net, run only on its own tokens.
d_ff = 32
W1 = rng.normal(size=(n_experts, d, d_ff)) * 0.1
W2 = rng.normal(size=(n_experts, d_ff, d)) * 0.1
G = noisy_top_k_gate(X, W_g, W_noise, k)
y = np.zeros_like(X)
for i in range(n_experts):
    idx = np.nonzero(G[:, i])[0]                       # the tokens routed to expert i
    h = np.maximum(X[idx] @ W1[i], 0)                  # ReLU hidden layer
    y[idx] += G[idx, i:i + 1] * (h @ W2[i])            # y = sum_i G(x)_i * E_i(x)
print("output", y.shape, "| expert calls:", int((G > 0).sum()), "instead of", n_tokens * n_experts)
```

Output on my machine:

```
even gate   load: [139 139 119 140 129 136 105 117]  CV^2(importance) = 0.02
skewed gate load: [288 211  85  98  83 103  72  84]  CV^2(importance) = 0.54
output (512, 16) | expert calls: 1024 instead of 4096
```

With k = 2 of 8, the layer does a quarter of the expert work of a dense mixture. The skewed gate shows what the importance loss sees: two experts take half the tokens and CV² jumps from 0.02 to 0.54. Adding `w_importance * cv_squared(importance)` to the training loss pushes the gate back towards the first line. The load I print is the hard count; the paper trains on the smooth estimate above.

### 5. The shrinking batch, and mixing data and model parallelism

Sparsity has a hidden cost. If the gate picks k of n experts for each of b examples, each expert sees about **k·b/n** examples. With thousands of experts that is a tiny batch, and GPUs only reach good efficiency with large ones.

The fix is to combine two kinds of parallelism. The ordinary layers (LSTMs and the gate) are copied on every device, as in normal data parallelism, and the batches run synchronously. The experts are **not** copied. There is one shared copy of each, spread across the devices, and each expert receives the matching examples from every device's batch. With d devices each expert now sees about **k·b·d/n** examples, a factor of d more.

```figure
shrinking-batch
```

This is what let the paper scale: add devices and add experts in proportion, and the batch per expert, memory per device and step time all stay constant. The convolutional trick above multiplies the batch again by the number of time steps.

Network bandwidth is handled by the expert design. Experts stay put and only their inputs and outputs travel, so each expert needs enough compute per byte moved. With one hidden layer, the ratio of compute to input and output size equals the hidden layer size, so a bigger hidden layer means better efficiency. The paper's experts have hidden layers of thousands of units.

### 6. Hierarchical MoE

With tens of thousands of experts, even the gate's job of scoring all of them gets large. A **hierarchical MoE** splits the choice in two. A primary gate picks a sparse set of groups, and each group is itself an MoE with its own gate:

```
y_H = Σᵢ Σⱼ G_primary(x)ᵢ · Gᵢ(x)ⱼ · Eᵢ,ⱼ(x)
```

```figure
hierarchical
```

In the 1B Word models the first-level branching factor was 16, one group per GPU, with k = 2 at each level, so each word still uses exactly 4 experts. The primary gate runs data-parallel and each group lives on one device. The importance and load losses are adapted to the two levels in Appendix B.

## Results

**Language modelling, 1 Billion Word benchmark.** All models below use about 8 million operations per word (forward pass, excluding the softmax), trained for 10 epochs. Only the number of experts changes. Parameter counts exclude embeddings and softmax.

| Model | Experts | ops/timestep | Parameters | Test perplexity |
|---|---|---|---|---|
| LSTM-2048-512 (dense) | 0 | 9.4M | 9.4M | 44.7 |
| MoE-4 (all experts always on) | 4 | 8.4M | 8.4M | 45.0 |
| MoE-32 | 32 | 8.4M | 37.8M | 39.7 |
| MoE-256 | 256 | 8.6M | 272.9M | 35.7 |
| MoE-1024-h | 1024 | 8.5M | 1079.0M | 34.6 |
| MoE-4096-h | 4096 | 8.9M | 4303.4M | 34.1 |

```figure
results-1b
```

At equal compute the largest model has 24% lower perplexity. The paper's Table 1 compares against the best published model (Jozefowicz et al., 2016), all at 10 epochs:

| Model | Test perplexity | ops/timestep | Training |
|---|---|---|---|
| Best published LSTM | 34.7 | 151M | 59 hours, 32 K40s |
| Low-budget MoE | 34.1 | 8.9M | 15 hours, 16 K40s |
| Medium-budget MoE | 31.3 | 33.8M | 17 hours, 32 K40s |
| High-budget MoE | 28.0 | 142.7M | 47 hours, 32 K40s |

The cheapest MoE beats the best published model "despite requiring only 6% of the computation".

**Language modelling, 100 billion words.** On the 1B-word corpus, gains flattened once the MoE passed about 1 billion parameters. On a Google News corpus of about 100 billion words they kept going: up to 131,072 experts and 137 billion parameters, all at 8 to 10 million ops per word.

```figure
results-100b
```

| Experts | Total parameters | Perplexity after 10B words | after 100B words |
|---|---|---|---|
| 0 (4×LSTM-512) | 0.1B | 54.5 | 47.0 |
| 32 | 0.1B | 48.5 | 40.4 |
| 4096 | 4.4B | 38.9 | 30.9 |
| 65536 | 68.9B | 38.2 | 28.9 |
| 131072 | 137.7B | 39.8 | 29.2 |

At 65,536 experts perplexity is 39% lower than the matched baseline, then it gets slightly worse at 131,072, "possibly a result of too much sparsity". The widening gap between the two columns is the paper's point: capacity helps more as data grows. To fit up to 1 billion parameters per GPU they also recomputed expert activations in the backward pass and replaced Adam's second-moment matrix with row and column averages, an early form of the factored optimiser state that Adafactor later formalised.

**Machine translation.** A cut-down GNMT (3 encoder and 2 decoder LSTM layers instead of 9 and 8) with an MoE layer in the encoder and one in the decoder, up to 2048 experts each:

| WMT'14 | GNMT | GNMT + RL | MoE, 2048 experts |
|---|---|---|---|
| English→French BLEU | 39.22 | 39.92 | **40.56** |
| English→German BLEU | 24.91 | 24.66 | **26.03** |
| ops/timestep | 214M | 214M | 85M |
| Total parameters | 278M | 278M | 8.7B |

```figure
results-translation
```

That is +1.34 and +1.12 BLEU over GNMT, without the RL fine-tuning step. On Google's production English→French data, the MoE model gained 1.01 test BLEU after training for one sixth of the time. One multilingual MoE model trained on 12 language pairs had 19% lower dev perplexity than the multilingual GNMT, beat it on 11 of the 12 pairs (by up to 5.84 BLEU), and even beat the separate single-pair GNMT models on 8 of 12. It lost on English→Korean, which the authors put down to heavy oversampling of a small dataset.

## Limits and what came after

The paper is honest about its rough edges. Top-k is discontinuous. Balancing needs two hand-tuned loss weights. The largest model was inefficient (0.30 TFLOPS/GPU, against 0.72 at 65,536 experts), and some of the translation runs used a different, strictly balanced gate because of infrastructure quirks at the time. The whole system is built around LSTMs.

Everything below is **later work, not from this paper**:

- **GShard** (Lepikhin et al., 2020) put MoE layers in place of the feed-forward block of a Transformer, with top-2 routing and a capacity limit per expert, and sharded it across many TPU cores.
- **Switch Transformer** (Fedus, Zoph, Shazeer, 2021) simplified routing to **top-1**: one expert per token, a single simpler balancing loss, and a capacity factor that drops overflow tokens.
- **Mixtral 8x7B** (Mistral AI, 2023) uses 8 experts per layer with top-2 routing. That is where "47B total, 13B active" comes from: all experts must be in memory, but each token only runs through two of them.
- **DeepSeek-V2 and V3** split experts into many smaller ones and add a few always-on shared experts. DeepSeek-V3 also replaces the auxiliary loss with a per-expert bias that is nudged up or down to balance load.

The modern recipe is the paper's layer with the LSTM swapped for a Transformer: the MoE replaces the feed-forward network inside each block.

## What it means when you build

- **Memory scales with total parameters, compute with active ones.** A Mixtral-style model is fast per token for its quality, but you must host every expert. Size your GPUs for the total, and estimate latency and cost from the active count.
- **Serving needs expert parallelism.** When the experts don't fit on one GPU they get sharded, which is the paper's model parallelism. Every MoE layer then turns into an all-to-all exchange: tokens go to the GPUs that hold their experts and come back. Interconnect bandwidth becomes part of your latency.
- **Load balancing is a hot-shard problem.** A popular expert is a hot partition. Training fixes it with an auxiliary loss, but at inference your traffic decides the routing, so some experts get more tokens than others. Frameworks cap tokens per expert (a capacity factor) and either drop or reroute the overflow.
- **Small batches hurt MoE more.** The shrinking-batch problem is back at inference: with few concurrent requests, each expert gets a handful of tokens and the GPU sits idle. MoE serving pays off with high, steady traffic.
- **Fine-tuning has its own traps.** The router can collapse on a narrow fine-tuning set just like it did in the paper. Keep the balancing loss on, or freeze the router.

## Check yourself

1. Write the MoE output formula and say why it saves compute.
2. Walk through noisy top-k gating. Why −∞ and not 0 before the softmax?
3. What goes wrong without a balancing loss, and why does it get worse over time?
4. Why is the importance loss not enough on its own?
5. With n = 512 experts, k = 2 and a batch of 1024 on each of 32 GPUs, about how many examples does each expert see with shared experts? And with a naive copy on each GPU?
6. A model is listed as 47B total, 13B active. Roughly what drives its GPU memory and what drives its cost per token?

*Answers:* (1) y = Σ G(x)ᵢ Eᵢ(x); G is mostly zeros, and an expert with zero weight is never run. (2) Add noise to the scores, keep the top k, mask the rest, softmax; masking with −∞ makes e^(−∞) = 0, so the losers get exactly zero weight and the winners' weights still sum to 1, whereas a 0 score would still get weight. (3) The gate keeps choosing a few experts, which get trained more and so get chosen more; quality drops and one device ends up with most of the load. (4) Equal total gate weight can come from a few high-weight examples or many low-weight ones, so the number of examples per expert, the load, can still be very uneven. (5) k·b·d/n = 2·1024·32/512 = 128 with shared experts; k·b/n = 4 per expert copy without. (6) Memory: all 47B parameters. Compute per token: about the 13B active ones.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 6: Faiss](/blog/paper-faiss) · [Part 8: Knowledge distillation](/blog/paper-knowledge-distillation) →
