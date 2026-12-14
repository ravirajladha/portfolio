---
title: Faiss, animated: how billion-scale vector search works on GPUs
date: 2026-12-14
tag: Papers
part: 6
minutes: 17
summary: The 2017 paper behind Faiss, explained with animations. Inverted files and nprobe, product quantization and lookup-table distances, IVFADC, the GPU k-selection trick (WarpSelect), multi-GPU sharding, and what it means for the vector database under your RAG system.
---

*Part 6 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Johnson, Douze, Jégou, Facebook AI Research, 2017 · [arXiv 1702.08734](https://arxiv.org/abs/1702.08734)*

Parts 3 to 5 were about producing embeddings. This one is about what you do with them once you have a few hundred million: find the nearest ones, fast. The paper became the Faiss library, and the index types it optimised (IVF and PQ) are the same ones you configure in Milvus, pgvector and most other vector databases. Below is a 6-minute animated walkthrough, then the theory in more depth with two small NumPy programs you can run.

```presentation
```

## The paper in one paragraph

Embeddings make "find similar things" a geometry problem: return the k stored vectors closest to a query. Doing it exactly means comparing against every vector, which at a billion vectors is too much compute and far too much memory for a GPU. The paper takes the standard approximate index, **IVFADC** (k-means cells to cut the work, **product quantization** to cut the bytes), and works out how to run it close to the hardware limit on GPUs. Its main new piece is **WarpSelect**, a top-k selection that lives entirely in GPU registers and reaches up to 55% of the theoretical peak. The result was search 8.5× faster than the previous GPU state of the art and a k-nearest-neighbour graph over a billion vectors in under 12 hours on one machine with 4 GPUs.

## The problem: nearest neighbours at a billion

Embedding models map images, text and products to vectors of "50 to 1000+ dimensions", as the paper puts it, so that similar items land near each other. That one trick powers image search, "more like this" recommendations and the retrieval step of RAG. All of them ask the same question:

```
L = k-argmin_i ‖x − y_i‖²      the k stored vectors y_i closest to the query x
```

```figure
why-nn
```

The exact answer is brute force: compute every distance, keep the k smallest. The paper's own small benchmark, SIFT1M, makes the cost concrete. 10⁴ queries against 10⁶ vectors of 128 dimensions is 1.28 Tflop, which a GPU does in under a second. A billion vectors is a thousand times more work for every batch of queries.

Memory is the harder wall. A billion 128-dimensional float32 vectors take 10⁹ × 128 × 4 bytes = 512 GB (my arithmetic). The paper describes GPU memory as typically 4 to 32 GB. So the vectors must be compressed, and the search must not touch all of them.

```figure
brute-force-cost
```

## The theory, step by step

### 1. The inverted file (IVF): don't scan everything

Run k-means on the database to get `nlist` centroids (the paper calls this the coarse quantizer q1, with |C1| centroids). File every vector in the list of its nearest centroid. That is the **inverted file**. At query time:

1. compare the query with all centroids (cheap: there are few of them),
2. pick the `nprobe` nearest (the paper calls it τ),
3. scan only those lists.

```figure
ivf-cells
```

The catch is the border. A true neighbour can sit just across the line in the next cell, and with `nprobe = 1` you never look there. More probes find it, at the cost of scanning more lists. That is the whole recall/speed trade-off of IVF. The paper suggests a number of centroids around √ℓ for ℓ vectors, and in its experiments uses 2¹⁶ centroids for 95 million images and 2¹⁸ for a billion, sweeping `nprobe` from 1 to 256.

Here is a tiny IVF next to brute force, in plain NumPy. It runs as is:

```python
import numpy as np

rng = np.random.default_rng(0)
n, d, nq, k = 50_000, 64, 200, 10
# Real embeddings are clumpy (topics, styles), so sample around 500 "topic" centres
topics = rng.normal(size=(500, d))
def sample(m):
    return (topics[rng.integers(0, 500, m)] + 1.2 * rng.normal(size=(m, d))).astype(np.float32)
xb, xq = sample(n), sample(nq)                          # database and queries

def sq_dists(X, Y):
    # ||x - y||^2 = ||x||^2 + ||y||^2 - 2 x.y : one matrix multiply does the heavy lifting
    return (X**2).sum(1)[:, None] + (Y**2).sum(1)[None, :] - 2 * X @ Y.T

def topk(D, k):
    idx = np.argpartition(D, k, axis=1)[:, :k]          # k-selection, unordered
    order = np.take_along_axis(D, idx, 1).argsort(1)
    return np.take_along_axis(idx, order, 1)

# 1. Brute force: exact answer, the ground truth
gt = topk(sq_dists(xq, xb), k)                          # scans 100% of the base

# 2. IVF: k-means coarse quantizer, one inverted list per centroid
nlist = 256
cent = xb[rng.choice(n, nlist, replace=False)]
for _ in range(10):                                     # a few Lloyd iterations
    assign = sq_dists(xb, cent).argmin(1)
    for c in range(nlist):
        members = xb[assign == c]
        if len(members):
            cent[c] = members.mean(0)
assign = sq_dists(xb, cent).argmin(1)
lists = [np.flatnonzero(assign == c) for c in range(nlist)]

def ivf_search(q, nprobe):
    probe = topk(sq_dists(q[None], cent), nprobe)[0]    # nearest nprobe cells
    cand = np.concatenate([lists[c] for c in probe])
    best = topk(sq_dists(q[None], xb[cand]), k)[0]
    return cand[best], len(cand)

for nprobe in (1, 4, 16, 64):
    hits, scanned = 0, 0
    for i in range(nq):
        ids, m = ivf_search(xq[i], nprobe)
        hits += len(set(ids) & set(gt[i]))
        scanned += m
    print(f"nprobe={nprobe:3d}  recall@10={hits / (nq * k):.2f}  "
          f"scanned {scanned / nq / n:.1%} of the base")
```

On my machine it prints:

```
nprobe=  1  recall@10=0.71  scanned 0.5% of the base
nprobe=  4  recall@10=0.81  scanned 2.1% of the base
nprobe= 16  recall@10=0.89  scanned 8.6% of the base
nprobe= 64  recall@10=0.98  scanned 33.2% of the base
```

```figure
nprobe-recall
```

These are my toy numbers, not the paper's. Two things in them are general, though. Recall climbs fast at first and then slowly, so the last few percent are expensive. And the curve depends on the data: when I first ran this on structureless Gaussian noise, `nprobe = 16` found only 39% of the true neighbours. Real embeddings are clustered, which is why IVF works on them at all, and also why you have to measure on your own data.

### 2. Product quantization (PQ): a vector in 8 bytes

IVF cuts the work. It does nothing for memory, because the lists still hold full vectors. Product quantization fixes that.

Split each vector into `m` sub-vectors (the paper calls it b). For each sub-space, run k-means with 256 centroids on the training data. Now replace each sub-vector with the id of its nearest centroid. An id from 0 to 255 is one byte, so the whole vector becomes `m` bytes.

```figure
product-quantization
```

For a 128-dimensional float32 vector with m = 8 that is 512 bytes → 8 bytes, 64× smaller. Eight codebooks of 256 entries each can express 256⁸ = 2⁶⁴ different reconstructions, which is why the approximation is far better than "256 clusters" would suggest. The paper's billion-scale SIFT experiments use exactly this, 8 bytes per vector. On the GPU it supports any multiple of 4 up to 64 bytes.

One small detail from the paper: each list entry also stores the vector's id, a 4- or 8-byte integer. So codes shorter than the id make little sense, and real memory per vector is code + id.

### 3. Asymmetric distance computation (ADC): search without decompressing

How do you compute ‖x − y‖² when y is 8 bytes? You split the query x the same way, but you don't compress it, which is why it's called *asymmetric*. For each slice j, compute the distance from the query slice x_j to all 256 centroids of codebook j. That gives m small tables of 256 numbers. The squared distance splits over the slices, so for any stored code:

```
‖x − q(y)‖² = ‖x₁ − q₁(y₁)‖² + … + ‖x_b − q_b(y_b)‖²
            = T₁[code₁] + T₂[code₂] + … + T_b[code_b]       (b lookups and adds)
```

```figure
adc-tables
```

The paper spells out the saving for n database vectors:

- explicit computation: n × d multiply-adds
- with lookup tables: 256 × d multiply-adds (once per query), then n × b lookup-adds

For d = 128 and b = 8, the per-vector cost drops from 128 multiply-adds to 8 table lookups. The tables are tiny and live in fast shared memory on the GPU, which is why the paper caps b at 48 bytes with float32 tables (96 with float16).

Here is PQ and ADC in NumPy. It also shows the standard fix for PQ's roughness, re-ranking:

```python
import numpy as np

rng = np.random.default_rng(1)
n, d, m = 20_000, 64, 8                  # 8 sub-vectors of 8 dims each
topics = rng.normal(size=(200, d))
xb = (topics[rng.integers(0, 200, n)] + 0.8 * rng.normal(size=(n, d))).astype(np.float32)
q = (topics[7] + 0.8 * rng.normal(size=d)).astype(np.float32)   # a fresh query
ds = d // m

def kmeans(X, K, iters=10):
    C = X[rng.choice(len(X), K, replace=False)].copy()
    for _ in range(iters):
        a = ((X[:, None, :] - C[None]) ** 2).sum(-1).argmin(1)
        for c in range(K):
            if (a == c).any():
                C[c] = X[a == c].mean(0)
    return C

# Train one 256-entry codebook per sub-space, then encode: 1 byte per sub-vector
books = [kmeans(xb[:5000, j*ds:(j+1)*ds], 256) for j in range(m)]
codes = np.stack([((xb[:, None, j*ds:(j+1)*ds] - books[j][None]) ** 2).sum(-1).argmin(1)
                  for j in range(m)], axis=1).astype(np.uint8)
print("float32 bytes per vector:", xb[0].nbytes, " PQ bytes per vector:", codes[0].nbytes)

# Asymmetric distance: the query stays exact, build m tables of 256 distances
tables = np.stack([((q[j*ds:(j+1)*ds] - books[j]) ** 2).sum(1) for j in range(m)])  # (m, 256)
approx = tables[np.arange(m), codes].sum(1)           # m lookups + adds per vector
exact = ((xb - q) ** 2).sum(1)

top_exact = set(np.argsort(exact)[:10])
rank = np.argsort(approx)
print("true top-10 inside PQ top-10: ", len(top_exact & set(rank[:10])), "/ 10")
print("true top-10 inside PQ top-100:", len(top_exact & set(rank[:100])), "/ 10")
```

```
float32 bytes per vector: 256  PQ bytes per vector: 8
true top-10 inside PQ top-10:  3 / 10
true top-10 inside PQ top-100: 10 / 10
```

The PQ ranking alone gets 3 of the true top 10 for this query. But all 10 are inside its top 100. That is the pattern almost every production system uses: shortlist cheaply with compressed codes, then re-score the shortlist with exact vectors (from disk, or a second tier of memory).

### 4. IVFADC: both together, on residuals

The paper's main index combines the two levels:

```
y ≈ q1(y) + q2(y − q1(y))
```

q1 is the IVF centroid. q2 is a product quantizer, but it encodes the **residual** y − q1(y), not y itself. Residuals are small and centred on zero in every cell, so the same 256 centroids per slice can describe them much more finely than they could describe the raw vectors spread across the whole space.

```figure
ivfadc
```

A search (Algorithm 4 in the paper) then runs:

1. find the `nprobe` nearest coarse centroids (exact search, a small matrix multiply),
2. for each probed list, build the lookup tables for x − c,
3. scan the list: each entry is an id plus a b-byte code; estimate the distance with b lookups,
4. k-select the smallest distances across all scanned lists.

The paper also splits the table computation into a query-independent part (precomputed once, |C1| × 256 × b entries), a part that is a by-product of step 1, and a part independent of the list. That makes building the τ × b tables much cheaper, when memory allows the precomputed table.

### 5. The GPU part: exact distances are a matrix multiply

Now to what the paper actually adds. Start with exact search, which IVFADC also needs for the coarse quantizer. Expand the squared distance:

```
‖x − y‖² = ‖x‖² + ‖y‖² − 2⟨x, y⟩
```

The norms are computed once. The cross terms for a whole batch of queries are one matrix product XYᵀ, which cuBLAS does near peak speed. The paper then fuses the rest: its k-selection kernel adds ‖y‖² to each entry and selects in registers immediately, so the distance matrix is written once and read once. ‖x‖² is the same for every candidate of one query, so it doesn't change the ranking and is skipped. Without this fusion the same search was at least 25% slower.

```figure
gemm-distances
```

The real problem is the last step. Picking the k smallest of each row (k-selection) is easy on a CPU with a heap. On a GPU, a heap update is serial, and every lane of a 32-lane warp takes a different path through the heap, which kills SIMD throughput. Sorting each full row with `thrust::sort_by_key` was more than 10× slower than the specialised methods. Prior GPU libraries used multiple passes over global memory, shared-memory buffers and synchronisation. That, not the arithmetic, was the bottleneck.

### 6. WarpSelect: top-k in registers

The GPU's fastest memory is the register file: 14 MB on a P100, against a few tens of KB on a CPU. Its limitation is that register indices must be known at compile time, so no data-dependent indexing. WarpSelect is designed around that:

- Each of the 32 lanes in a warp keeps a tiny sorted **thread queue** of t values in registers.
- The warp shares a **warp queue** of the k smallest values seen so far, spread across the lanes' registers (a "lane-stride" array).
- Values stream in 32 at a time, one per lane, so reads from memory are coalesced.
- If a new value is bigger than the worst in its lane's queue, it is **dropped immediately**. For random data this is by far the most common case.
- Otherwise it is inserted into the thread queue. Then a single **warp ballot** asks: does any lane's queue now hold only values better than the warp queue's worst? If yes, the whole warp sorts and merges all thread queues into the warp queue.

```figure
warpselect
```

The animation runs the real algorithm on random input, shrunk to 8 lanes and k = 8 so it fits. Watch how quickly "dropped on arrival" grows. The paper's analysis in its appendix confirms it: on random data the number of insertions grows like k·log(ℓ) and full merges like k·log(ℓ)/t, while the input is ℓ long. So almost all the work is one compare per value, at memory speed.

The queue length t was tuned by experiment: t = 2 for k ≤ 32, 3 for k ≤ 128, 4 for k ≤ 256 and 8 for k ≤ 1024. The register file is big enough for k up to 1024.

### 7. Odd-size merging networks

The merges use **sorting networks**: a fixed pattern of compare-and-swap operations that doesn't depend on the data, so all 32 lanes can do their part in lockstep (using warp shuffle instructions to exchange values). The classic bitonic network needs both inputs to be the same power-of-2 size. WarpSelect wants to merge a warp queue of length k with 32 thread queues of length t, and with t = 3 and k = 100 nothing is a power of 2.

The paper's Algorithm 1 merges two already-sorted arrays of any length. It pads them in its head to the next power of 2 and skips every comparison involving padding. Merging lengths L and R takes ⌈log₂(max(L, R))⌉ + 1 parallel steps. The animation is the paper's own Figure 1, merging 5 and 3 elements in 4 steps:

```figure
odd-merge
```

Measured on its own (k-selection over 10,000 rows of up to 128,000 random floats on one Titan X), WarpSelect was 1.62× faster than the best previous GPU method (fgknn) at k = 100 and 2.01× at k = 1000. It ran at 55% of the peak set by memory bandwidth at k = 100, dropping to 16% at k = 1000 because the bigger queues and networks cost more.

### 8. Several GPUs: replication and sharding

A single GPU's memory still isn't enough at a billion vectors, even compressed. The paper uses two simple layouts:

- **Replication:** every GPU holds the whole index and handles a share nq/R of the queries. Near-linear speed-up.
- **Sharding:** every GPU holds ℓ/S of the vectors and sees every query. The partial top-k lists come back and need one more k-selection.

```figure
multi-gpu
```

They compose (S shards × R replicas), and the same idea spreads an index across machines. For Deep1B, whose 20 GB of codes didn't fit one GPU, the paper used S = 2, R = 2 on 4 GPUs. For YFCC100M, which fit, S = 1, R = 4.

## Results

Unless noted, one machine with 4 Maxwell Titan X GPUs.

| Test | Previous best | This paper |
|---|---|---|
| SIFT1M (10⁶ vectors), same time budget of 0.02 ms per query | R@1 = 0.51, R@100 = 0.86 (GPU, Wieschollek et al.) | R@1 = 0.80, R@100 = 0.95 |
| SIFT1B (10⁹ vectors), 1 GPU, 8-byte codes | R@10 = 0.35 in 150 µs per query | R@10 = 0.376 in **17.7 µs** (8.5× faster) |
| Deep1B (10⁹ vectors), 20 GB of codes | R@1 = 0.45 in 20 ms per vector (CPU, 1 thread) | R@1 = 0.4517 in 0.0133 ms per vector (4 GPUs) |
| k-NN graph, YFCC100M (95M images, k = 10) | n/a | accuracy above 0.8 in **35 minutes** |
| k-NN graph, Deep1B (10⁹ vectors) | NN-Descent: 36.5M vectors took 128 CPU servers 108.7 hours | lower quality in 6 hours, higher in about half a day (**under 12 hours**) |
| Exact k-means, 10⁸ vectors of 128-d to 85k centroids | approximate CPU method: 46 min + at least 56 min of pre-processing | exact, **52 minutes** on 4 GPUs |

The k-NN graph is the paper's flagship application: every vector queried against the whole index. With a graph of 95 million images they show a fun use, the smoothest path of images from one flower photo to another.

## Limits, and what came after

- **The paper is about GPUs and batches.** Its speeds assume thousands of queries at once. A web service answering one query at a time gets much less from a GPU. CPU search with the same index families is still very common.
- **IVF + PQ has a recall ceiling.** With 8-byte codes the approximate distances are rough. My Faiss run below finds at most 41% of the true top 10 without re-ranking. Real systems re-rank, use bigger codes, or keep full vectors.
- **Static data.** IVF centroids are trained once. If your data drifts, cells become unbalanced and recall falls until you retrain.
- **Graph indexes took over the CPU side.** HNSW (Malkov and Yashunin, 2016) builds a navigable small-world graph and walks it greedily. It gives high recall at low latency for single queries, at the cost of more memory per vector. Faiss itself added HNSW, and it is the default in many vector databases.
- **Better quantizers.** Google's ScaNN (2020) uses an anisotropic quantization loss that preserves inner products where it matters for ranking. Faiss later added faster SIMD scanning of 4-bit PQ codes on CPUs.
- **Vector databases** wrapped all this with storage, filtering and updates: Milvus uses Faiss-style IVF/PQ and HNSW indexes, pgvector offers IVFFlat and HNSW inside Postgres. The knobs you set there are the ones in this paper.

## What it means when you build

- **Know your knobs.** For IVF: `nlist` (number of cells) and `nprobe` (cells searched). For PQ: code size in bytes. For HNSW: `M` and `ef_search`. Every one trades recall against latency or memory.
- **Measure recall@k on your own data.** Take a few hundred real queries, compute exact neighbours with a flat index once, and plot recall against latency for a few settings. Defaults tuned on SIFT say little about your embeddings.
- **Do the memory arithmetic first.** Vectors × dims × 4 bytes for float32. 10M × 768 × 4 is about 31 GB. The same 10M with 64-byte PQ codes and 8-byte ids is 720 MB. That sum decides whether you can use a flat index, need IVF, or need PQ.
- **Shortlist, then re-rank.** Retrieve 100 to 1000 candidates with a compressed index and re-score them exactly, or with a cross-encoder in RAG. It recovers most of what compression lost.
- **Batch when you can.** Offline jobs (deduplication, clustering, building a k-NN graph) are where GPUs shine, exactly as in the paper.

Here is the same experiment as the NumPy IVF above, with the real library. It needs `pip install faiss-cpu`:

```python
import numpy as np
import faiss                                      # pip install faiss-cpu

rng = np.random.default_rng(0)
d = 64
topics = rng.normal(size=(500, d))
def sample(m):
    return (topics[rng.integers(0, 500, m)] + 1.2 * rng.normal(size=(m, d))).astype(np.float32)
xb, xq = sample(50_000), sample(200)

flat = faiss.IndexFlatL2(d)                       # brute force: the ground truth
flat.add(xb)
_, gt = flat.search(xq, 10)
recall = lambda I: np.mean([len(set(a) & set(b)) / 10 for a, b in zip(I, gt)])

nlist, m, nbits = 256, 8, 8                       # 256 cells, 8 sub-vectors, 1 byte each
quantizer = faiss.IndexFlatL2(d)                  # coarse quantizer q1
index = faiss.IndexIVFPQ(quantizer, d, nlist, m, nbits)
index.train(xb)                                   # k-means for q1, PQ codebooks on residuals
refine = faiss.IndexRefineFlat(index)             # also keeps raw vectors for re-ranking
refine.add(xb)

for nprobe in (1, 4, 16, 64):
    index.nprobe = nprobe
    _, I = index.search(xq, 10)
    print(f"IVFPQ   nprobe={nprobe:3d}  recall@10={recall(I):.2f}")

index.nprobe = 16
refine.k_factor = 10                              # PQ shortlist of 100, exact re-rank to 10
_, I = refine.search(xq, 10)
print(f"+rerank nprobe= 16  recall@10={recall(I):.2f}")
print("PQ bytes per vector:", index.code_size)
```

With faiss-cpu 1.16.1 I got:

```
IVFPQ   nprobe=  1  recall@10=0.37
IVFPQ   nprobe=  4  recall@10=0.40
IVFPQ   nprobe= 16  recall@10=0.41
IVFPQ   nprobe= 64  recall@10=0.41
+rerank nprobe= 16  recall@10=0.87
PQ bytes per vector: 8
```

Look at what happens: more probes stop helping at 0.41, because 8 bytes for 64 dimensions is too coarse to order close neighbours. Re-ranking a shortlist of 100 with exact distances jumps to 0.87, close to the 0.89 that pure IVF reached with the same `nprobe`. That one experiment is most of vector search tuning in miniature.

## Check yourself

1. Write ‖x − y‖² so that most of the work is a matrix multiply. Why can ‖x‖² be skipped when ranking?
2. Your IVF index has nlist = 4096 and nprobe = 1. Recall is poor. Why, and what are two ways to fix it?
3. A 768-dimensional float32 vector is encoded with PQ, m = 96. How many bytes, and what compression ratio?
4. Why is ADC called asymmetric, and what does it cost per database vector?
5. Why is a heap a bad fit for k-selection on a GPU, and what does WarpSelect do instead?
6. Your index doesn't fit on one GPU. Replication or sharding? What extra step does the one you chose need?

*Answers:* (1) ‖x‖² + ‖y‖² − 2⟨x, y⟩, where the cross terms for a batch are XYᵀ. ‖x‖² is the same for every candidate of one query, so it adds a constant. (2) True neighbours near cell borders sit in other lists. Raise nprobe, or use fewer, bigger cells (and re-measure). (3) 96 bytes against 3072, so 32×. (4) The query stays uncompressed and only the database is quantized. Per vector it costs m table lookups and adds, after building m tables of 256 distances per query. (5) Heap updates are serial and data-dependent, so warp lanes diverge. WarpSelect keeps small sorted queues in registers, drops most values with one compare, and merges with fixed sorting networks across the warp. (6) Sharding. Each shard returns its own top k, so you run one more k-selection over the partial results.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 5: CLIP](/blog/paper-clip) · [Part 7: Sparse Mixture of Experts](/blog/paper-mixture-of-experts) →
