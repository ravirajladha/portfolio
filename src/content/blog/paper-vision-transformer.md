---
title: An Image is Worth 16x16 Words, animated: how the Vision Transformer works
date: 2026-12-14
tag: Papers
part: 4
minutes: 15
summary: The 2020 paper that put a plain Transformer to work on images, explained with animations. Patches as tokens, the [class] token and learned positions, why ViT loses on small data and wins on large data, and what patch size costs you.
---

*Part 4 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Dosovitskiy et al., Google Research, ICLR 2021 · [arXiv 2010.11929](https://arxiv.org/abs/2010.11929)*

This is the paper that took the Transformer from [Part 2](/blog/paper-attention-is-all-you-need) and pointed it at pictures with almost no changes. Its encoder is now the standard way to turn an image into tokens, including inside the multimodal LLMs you call from an API. Below is a 4-minute animated walkthrough, then the theory in more depth, with a NumPy patchify you can run.

```presentation
```

## The paper in one paragraph

In 2020, image recognition still meant convolutional networks (ResNets and their relatives), with attention bolted on in places. The authors asked what happens if you use a standard Transformer encoder on images, changing as little as possible. They cut the image into **16×16 pixel patches**, flatten each patch, project it linearly to a vector, and treat the resulting sequence exactly like words: add a learnable **[class] token** in front, add learned **position embeddings**, and run the encoder. Trained on ImageNet alone, it comes in a few points below a ResNet of similar size. Pre-trained on 14M to 300M images, it **matches or beats the best CNNs while using less compute to pre-train**. Their summary: large scale training trumps inductive bias.

## The problem: CNNs assume things, Transformers don't

A convolutional layer has two assumptions built in. **Locality**: each output looks only at a small neighbourhood, say 3×3 pixels. **Translation equivariance**: the same filter is applied everywhere, so if the cat moves 20 pixels to the left, its features move 20 pixels to the left. These assumptions (the paper calls them *inductive bias*) are right for natural images, and they let a CNN learn from relatively little data.

A Transformer has neither. In ViT, the paper notes, only the MLP layers are local and translation-equivariant. Self-attention is global: every patch can attend to every other patch from the first layer. The model is not even told that the image is two-dimensional, apart from how the patches are cut and how position embeddings are resized for fine-tuning.

```figure
cnn-vs-transformer
```

So the question the paper tests is: can a model without these assumptions learn them from data, and how much data does that take?

There was also a practical problem. Self-attention costs grow with the square of the sequence length. A 224×224 image has 50,176 pixels, and attention over every pixel pair does not fit on real hardware. Earlier work used local or sparse attention to get around this, which needed custom kernels. ViT avoids the issue by making the tokens bigger.

## The theory, step by step

### 1. Cut the image into patches

Take an image of H×W pixels with C colour channels and cut it into square patches of P×P pixels. The number of patches is

```
N = H·W / P²
```

For the standard 224×224 training resolution and P = 16, that is 14 patches per side and **196 patches**. They are read in raster order, row by row, and that list is the sequence. 196 tokens is a short sequence by language model standards, so plain global attention is affordable.

```figure
patchify
```

### 2. Flatten and project

Each patch is a 16×16×3 block of numbers. Flatten it to a vector of 16·16·3 = **768** values and multiply it by a trainable matrix **E** of size 768×D, where D is the model width (768 for ViT-Base, so the shapes happen to match). The same E is used for every patch. The result is the **patch embedding**, one D-dimensional token per patch.

```figure
patch-embedding
```

In practice every library implements this as a convolution with a 16×16 kernel and a stride of 16: one kernel position per patch, no overlap, which is exactly a shared linear map applied to each patch. The paper also tested a **hybrid**, where the patches come from a ResNet feature map instead of raw pixels. It helps small models a little and the advantage disappears for larger ones.

### 3. A [class] token and learned positions

Two things are added before the encoder, both borrowed from text models:

- A **learnable [class] token** is put at the front of the sequence, like BERT's `[CLS]`. It belongs to no patch. Through attention it collects information from all of them, and its state after the last layer is the image representation used for classification.
- A **learned position embedding** is added to every slot. Attention treats its input as a set, so without this the model could not tell the top-left patch from the bottom-right one. ViT uses a plain learnable table with one row per position, 197 rows in all.

```
z₀ = [x_class; x_p1·E; x_p2·E; … ; x_pN·E] + E_pos      E_pos has (N+1) × D entries
```

```figure
class-and-positions
```

Here is the input pipeline in NumPy. It runs as is:

```python
import numpy as np

def patchify(img, P):
    """(H, W, C) image -> (N, P*P*C) rows, one flattened patch per row, raster order."""
    H, W, C = img.shape
    assert H % P == 0 and W % P == 0, "image side must be a multiple of the patch size"
    x = img.reshape(H // P, P, W // P, P, C)   # split rows and columns into blocks
    x = x.transpose(0, 2, 1, 3, 4)             # (rows of patches, cols of patches, P, P, C)
    return x.reshape(-1, P * P * C)            # N = HW / P^2 patches

rng = np.random.default_rng(0)
img = rng.random((224, 224, 3)).astype(np.float32)   # stand-in for a real RGB image

patches = patchify(img, 16)
print(patches.shape)                                  # (196, 768)
assert np.array_equal(patches[15], img[16:32, 16:32].reshape(-1))  # patch 15 = row 1, col 1

D = 768                                               # ViT-Base hidden size
E = rng.normal(0, 0.02, size=(16 * 16 * 3, D))        # the trainable projection (random here)
cls = np.zeros((1, D))                                # learnable [class] token
E_pos = rng.normal(0, 0.02, size=(196 + 1, D))        # learnable 1D position embeddings
z0 = np.concatenate([cls, patches @ E]) + E_pos
print(z0.shape)                                       # (197, 768): the encoder's input

for P in (32, 16, 14, 8):
    n = (224 // P) ** 2
    print(f"patch {P:>2}: {n:>4} tokens, {(n + 1) ** 2:>7,} attention scores per head per layer")
```

Output:

```
(196, 768)
(197, 768)
patch 32:   49 tokens,   2,500 attention scores per head per layer
patch 16:  196 tokens,  38,809 attention scores per head per layer
patch 14:  256 tokens,  66,049 attention scores per head per layer
patch  8:  784 tokens, 616,225 attention scores per head per layer
```

The `reshape` then `transpose` is the whole trick: split each image axis into (patch index, offset inside the patch), then bring the two patch indices to the front. The last loop is the cost lever from section 8. Patch 8 is not a model in the paper; I included it to show the trend.

### 4. The positions learn the grid on their own

The position table is one-dimensional: position 15 is just row 15 of a lookup table. Nothing tells the model that position 15 sits directly below position 1 on a 14-wide grid. Yet after training, the paper's Figure 7 shows that each patch's position embedding is most similar to its neighbours', and patches in the same row or column are similar too. The model worked out the 2D layout from data.

```figure
position-similarity
```

This is also why fancier schemes did not help. The paper's ablation (Table 8, ViT-B/16, ImageNet 5-shot linear accuracy):

| Position information | Accuracy |
|---|---|
| None (a bag of patches) | 0.614 |
| Learned 1-D (the default) | 0.642 |
| Learned 2-D (separate row and column tables) | 0.640 |
| Relative positions | 0.640 |

Having positions matters, but how you encode them barely does at this grid size. The authors' explanation is that a 14×14 grid is small enough for any of these schemes to learn.

### 5. The encoder: pre-norm, GELU, nothing new

The encoder is the Transformer encoder from Part 2, with one change in placement: **LayerNorm comes before** each sub-block rather than after the residual connection. This "pre-norm" layout trains more stably in deep stacks and is now the default almost everywhere.

```
z'ₗ = MSA(LN(zₗ₋₁)) + zₗ₋₁        multi-head self-attention, residual
zₗ  = MLP(LN(z'ₗ)) + z'ₗ          two-layer MLP with GELU, residual
y   = LN(z_L⁰)                    the [class] token's final state
```

```figure
encoder
```

There are no convolutions and no pooling layers. On top of y sits a classification head: an MLP with one hidden layer during pre-training, replaced by a single zero-initialised D×K linear layer for fine-tuning on a task with K classes. The paper also checked that global average pooling over the patch tokens works as well as the [class] token, as long as you retune the learning rate.

The model sizes come straight from BERT, plus one bigger one:

| Model | Layers | Hidden size D | MLP size | Heads | Params |
|---|---|---|---|---|---|
| ViT-Base | 12 | 768 | 3072 | 12 | 86M |
| ViT-Large | 24 | 1024 | 4096 | 16 | 307M |
| ViT-Huge | 32 | 1280 | 5120 | 16 | 632M |

Names combine size and patch size: **ViT-L/16** is the Large model with 16×16 patches, ViT-H/14 the Huge model with 14×14 patches.

### 6. The key result: data scale against inductive bias

This is the experiment the paper is remembered for. The authors pre-trained ViTs on three datasets of growing size and fine-tuned each on ImageNet:

- **ImageNet**: 1.3M images, 1k classes
- **ImageNet-21k**: 14M images, 21k classes
- **JFT-300M**: Google's internal set, 303M images, 18k classes

```figure
data-scale
```

| Pre-trained on | ViT-B/16 | ViT-L/16 | ViT-H/14 |
|---|---|---|---|
| ImageNet (1.3M) | **77.91** | 76.53 | – |
| ImageNet-21k (14M) | 83.97 | **85.15** | 85.13 |
| JFT-300M (303M) | 84.15 | 87.12 | **88.04** |

*ImageNet top-1 %, fine-tuned at 384 px (paper's Table 5).*

On ImageNet alone, the Large model is *worse* than the Base model despite regularisation: it overfits. On ImageNet-21k they are about level. Only on JFT-300M does extra model size clearly pay. The paper's Figure 3 adds the ResNet (BiT) baselines as a shaded band: they beat ViT when pre-training on ImageNet, and ViT overtakes them on the larger datasets.

A second experiment removes regularisation as a factor. The authors trained on random subsets of JFT (9M, 30M, 90M and all 300M images) with identical settings, and compared models of similar cost. ViT-B/32, slightly faster than a ResNet50, does much worse on the 9M subset and better from 90M up. ViT-L/16 against ResNet152x2 behaves the same way.

```figure
crossover
```

The reading: the CNN's built-in assumptions are worth a lot when data is scarce. With enough data, learning the patterns directly is enough, and the less constrained model keeps improving after the CNN has plateaued.

### 7. What the trained model does

The paper looks inside a trained ViT in three ways. The first-layer projection E learns filters that look like smooth basis functions for the texture inside a patch. The position embeddings learn the grid (section 4). And attention distance, the average distance in pixels between a query patch and the patches it attends to, weighted by attention, grows with depth. It is the Transformer's version of a CNN's receptive field.

```figure
attention-distance
```

In the lowest layers the spread is wide: some heads attend to most of the image already, and others stay close to the query patch. Those local heads are less common in the hybrid model that puts a ResNet in front, which suggests they do the job early convolutions do in a CNN. In the second half of the network, most heads attend widely. The dots in the animation are illustrative; the paper's plot is for ViT-L/16 with 16 heads in each of 24 layers.

### 8. Fine-tuning at higher resolution

Pre-training runs at 224×224, but fine-tuning works better at a higher resolution: 384 by default in the paper, and 512 (ViT-L/16) or 518 (ViT-H/14) for the headline ImageNet numbers. ViT keeps the patch size fixed, so a 384 px image gives a 24×24 grid of 576 patches. The encoder handles any sequence length, but the learned position table has 196 + 1 rows. The fix is to treat the table as a 14×14 image and **interpolate it in 2D** to 24×24.

```figure
higher-resolution
```

The paper points out that this resize and the initial patch cut are the only two places where knowledge of 2D structure is put into the model by hand.

## Results

| Model | Pre-trained on | ImageNet | ImageNet-ReaL | CIFAR-100 | VTAB (19 tasks) | TPUv3-core-days |
|---|---|---|---|---|---|---|
| BiT-L (ResNet152x4) | JFT-300M | 87.54 | 90.54 | 93.51 | 76.29 | 9.9k |
| Noisy Student (EfficientNet-L2) | ImageNet + unlabelled JFT-300M | 88.4/88.5 | 90.55 | – | – | 12.3k |
| ViT-L/16 | ImageNet-21k | 85.30 | 88.62 | 93.25 | 72.72 | **0.23k** |
| ViT-L/16 | JFT-300M | 87.76 | 90.54 | 93.90 | 76.28 | 0.68k |
| **ViT-H/14** | JFT-300M | **88.55** | **90.72** | **94.55** | **77.63** | 2.5k |

*Top-1 accuracy %, from the paper's Table 2. A TPUv3-core-day is one TPUv3 core (two per chip) for one day.*

```figure
patch-size-cost
```

ViT-L/16 on JFT matches or beats BiT-L, a ResNet pre-trained on the same data, across the table (the paper says it outperforms on all tasks; on ReaL and VTAB the two are within 0.01), using less than a tenth of the pre-training compute. ViT-H/14 matches Noisy Student, the previous ImageNet best, at about a fifth of its compute, and has the best CIFAR-100 and VTAB scores in the table. The public-data model, ViT-L/16 on ImageNet-21k, trains in about 30 days on one 8-core cloud TPUv3. In a controlled scaling study (all models on JFT), ViT needed about 2 to 4× less compute than ResNets for the same accuracy, and showed no sign of saturating within the sizes tried.

The paper is fair about the caveat: pre-training efficiency also depends on schedule, optimiser and weight decay, not only on architecture.

## Limits and what came after

- **Data hunger.** The main result is also the main limit. JFT-300M is private. Trained on ImageNet alone, ViT trails a ResNet. **DeiT** (Touvron et al., 2021) showed that with heavy augmentation, regularisation and distillation from a CNN teacher, a ViT can be trained competitively on ImageNet-1k alone.
- **Classification only.** The paper leaves detection and segmentation as future work. A single-scale grid of 16 px patches is coarse for dense prediction, and attention over a high-resolution image is still quadratic. **Swin Transformer** (Liu et al., 2021) answered with local windows that shift between layers and a pyramid of resolutions, which made Transformers practical as general vision backbones.
- **Self-supervision.** The paper tried BERT-style masked patch prediction: ViT-B/16 reached 79.9% on ImageNet, 2% above training from scratch but still 4% behind supervised pre-training. Later work closed that gap with masked autoencoders (MAE) and self-distillation (DINO).
- **Images plus text.** The most important follow-up for engineers is the next part of this series: **CLIP** trains a ViT image encoder against a text encoder on image–caption pairs. ViT-style encoders from that line of work are how many multimodal LLMs turn an image into tokens the language model can read.

## What it means when you build

- **An image is a token budget.** In a vision Transformer, cost is set by the number of patches, not by pixels directly. At a fixed patch size, doubling the image side gives 4× the tokens, and attention over them costs about 16×. When a multimodal API charges per image tile or downsizes your image, this is why.
- **Patch size is the cheapest knob.** Going from /32 to /16 gives 4× the tokens. In the paper's Table 6 that took pre-training from 55 to 224 exaFLOPs for ViT-B and from 196 to 783 for ViT-L, for about 2 to 3.5 points of ImageNet accuracy. Pick it for your latency budget, not just the leaderboard.
- **Little data: don't train from scratch.** The paper's central lesson is that a model with weak built-in assumptions needs a lot of data. With a few thousand labelled images, fine-tune a pre-trained ViT (or use a CNN). Replace the head with a fresh zero-initialised linear layer, as the paper does.
- **Changing resolution means resizing positions.** Feed a ViT a different input size and the position table no longer matches. Libraries interpolate it for you, but check that they do, and expect to fine-tune briefly at the new size.
- **One architecture for every modality.** Text, images, audio spectrograms and video frames can all be patches into the same kind of encoder. That shared shape is what makes multimodal models straightforward to build.

## Check yourself

1. How many tokens does a 224×224 image become with 16×16 patches? With 14×14? Including the [class] token?
2. Name the two inductive biases of a CNN that ViT lacks, and the two places 2D structure still enters ViT.
3. Why does ViT-Large do worse than ViT-Base when pre-trained only on ImageNet?
4. What does the [class] token do, and what can replace it?
5. You fine-tune at 384 px instead of 224 px with the same patch size. What changes in the model, and what has to be adapted?
6. You switch from ViT-B/32 to ViT-B/16. Roughly how do the token count and the pre-training compute change?

*Answers:* (1) 196 and 256; 197 and 257 with the [class] token. (2) Locality and translation equivariance; the patch cut and the 2D interpolation of position embeddings at fine-tuning time. (3) With fewer built-in assumptions and more parameters, it overfits 1.3M images; it needs more data to learn what a CNN gets for free. (4) It collects information from all patches through attention, and its final state is the image representation; global average pooling of the patch tokens works as well with a retuned learning rate. (5) The sequence grows from 196 to 576 patches; the weights are reused unchanged, but the learned position embeddings have to be 2D-interpolated from a 14×14 to a 24×24 grid. (6) 4× the tokens (49 to 196) and, in the paper's Table 6, about 4× the compute (55 to 224 exaFLOPs).

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 3: BERT](/blog/paper-bert) · [Part 5: CLIP](/blog/paper-clip) →
