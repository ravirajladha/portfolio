---
title: CLIP, animated: images and text in one embedding space
date: 2026-12-14
tag: Papers
part: 5
minutes: 16
summary: OpenAI's 2021 paper that taught a vision model from 400 million web captions. Two encoders, the N×N similarity matrix, the symmetric contrastive loss, zero-shot classifiers built from prompts, and why the same pattern now powers image search, Stable Diffusion and RAG embeddings.
---

*Part 5 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Radford et al., OpenAI, ICML 2021 · [arXiv 2103.00020](https://arxiv.org/abs/2103.00020)*

CLIP is the paper that made "search your photos by typing a sentence" a weekend project. It also gave us the text encoder inside Stable Diffusion and the vision side of many multimodal models. Below is an animated walkthrough, then the theory with a NumPy version of the loss you can run.

```presentation
```

## The paper in one paragraph

Vision models in 2020 were trained to predict a fixed set of classes, so every new concept needed a new labelled dataset. The authors instead collected **400 million (image, text) pairs** from the internet and trained two networks side by side: an **image encoder** and a **text encoder**, each projecting into the same embedding space. The training task is simple: in a batch of N pairs, work out which caption goes with which image. After training you can build a classifier for any set of labels by embedding sentences like "a photo of a dog." and picking the one closest to the image. With no ImageNet training images at all, the best CLIP model gets **76.2%** on ImageNet, matching the original ResNet-50, and holds up far better when the images look different from ImageNet.

## The problem: a fixed list of names

A standard image classifier ends in a layer with one output per class. ImageNet has 1000 of them, learned from 1.28 million hand-labelled images. If you want the model to recognise your product, a new species or "a red sneaker", there is no output for it. You collect images, label them and retrain.

```figure
fixed-labels
```

The paper's point is that this supervision is tiny compared with what is freely available. People caption, title and describe images all over the web, and natural language can name any visual concept, not just 1000 of them. Earlier work had tried learning from text (Visual N-Grams reached 11.5% zero-shot on ImageNet in 2017), but at small scale. CLIP is mostly that idea, done at scale, with a training objective chosen for efficiency.

## The theory, step by step

### 1. The data: 400M pairs nobody labelled

Existing caption datasets were small (MS-COCO and Visual Genome have about 100,000 training photos each), and YFCC100M shrank to 15 million once filtered for usable English text. So OpenAI built a new dataset, **WIT (WebImageText)**: 400 million (image, text) pairs collected from public sources, found with 500,000 search queries (every word that appears at least 100 times in English Wikipedia, plus bigrams, article titles and WordNet synsets), with up to 20,000 pairs per query to keep it roughly balanced. Its total word count is similar to the WebText dataset used to train GPT-2.

```figure
web-pairs
```

### 2. Two encoders, one space

- The **image encoder** is either a modified ResNet (with attention pooling instead of global average pooling) or a Vision Transformer, the model from Part 4.
- The **text encoder** is a Transformer: 63M parameters, 12 layers, 512 wide, 8 heads, over a lower-cased BPE vocabulary of 49,152 tokens, with sequences capped at 76 tokens. The activation at the `[EOS]` token is the sentence's feature vector.

Each encoder ends with a single **linear** projection (W_i and W_t) into a shared space, and both outputs are L2-normalised. Once vectors have length 1, their dot product is the cosine similarity. Both encoders are trained from scratch, with no ImageNet or language-model initialisation.

```figure
two-encoders
```

Training moves the two sets of vectors so that an image and its caption land close together and away from everything else:

```figure
embedding-space
```

### 3. The N × N matrix and the symmetric loss

Take a batch of N pairs. Encode the N images and the N captions, then compute every image-caption similarity. That is an N × N matrix. The diagonal holds the N real pairs and the other N² − N cells are wrong pairings that act as negatives. The paper used **N = 32,768**, so each step has 32,768 positives and roughly 1.07 billion negatives.

```figure
similarity-matrix
```

The loss treats each row as a classification problem ("which of these N captions is mine?") and each column as one too ("which of these N images is mine?"), and averages the two cross-entropies:

```
logits[i, j] = cos(I_i, T_j) · e^t
loss_img     = cross_entropy over each row,    correct answer = i
loss_txt     = cross_entropy over each column, correct answer = j
loss         = (loss_img + loss_txt) / 2
```

This batch construction is the multi-class N-pair loss, also known as **InfoNCE**. The paper credits earlier work for it, including ConVIRT, which used it for medical images and text. CLIP is described as a simplified ConVIRT trained from scratch at much larger scale.

### 4. The learned temperature

Cosine similarities only range from −1 to 1. Fed straight into softmax, even a perfect match would barely stand out among 32,768 options. So the logits are multiplied by a scale e^t, where t is a **learned** parameter, not a tuned hyperparameter. It starts at the equivalent of a temperature of 0.07 (a scale of about 14.3) and is clipped so it never scales the logits by more than 100, which the authors found necessary for stable training.

```figure
loss-temperature
```

### 5. The whole thing in NumPy

The paper's Figure 3 gives the core of CLIP as NumPy-style pseudocode. Here it is filled in so it runs. The encoders are replaced by random features, because the loss is the interesting part:

```python
import numpy as np

def l2_normalize(x, axis=1):
    return x / np.linalg.norm(x, axis=axis, keepdims=True)

def cross_entropy_loss(logits, labels, axis):
    # softmax along `axis`, then take -log p of the correct entry
    z = logits - logits.max(axis=axis, keepdims=True)
    log_p = z - np.log(np.exp(z).sum(axis=axis, keepdims=True))
    if axis == 0:
        log_p = log_p.T                       # make rows = the thing doing the picking
    return -log_p[np.arange(len(labels)), labels].mean()

def clip_loss(I_f, T_f, W_i, W_t, t):
    # Figure 3 of the paper, line for line
    I_e = l2_normalize(I_f @ W_i, axis=1)     # [n, d_e]
    T_e = l2_normalize(T_f @ W_t, axis=1)     # [n, d_e]
    logits = I_e @ T_e.T * np.exp(t)          # [n, n] scaled cosine similarities
    labels = np.arange(len(logits))           # pair i matches pair i: the diagonal
    loss_i = cross_entropy_loss(logits, labels, axis=0)
    loss_t = cross_entropy_loss(logits, labels, axis=1)
    return (loss_i + loss_t) / 2, logits

rng = np.random.default_rng(0)
n, d_i, d_t, d_e = 8, 32, 24, 16
I_f = rng.normal(size=(n, d_i))               # stand-in image encoder outputs
T_f = rng.normal(size=(n, d_t))               # stand-in text encoder outputs
W_i = rng.normal(size=(d_i, d_e))
W_t = rng.normal(size=(d_t, d_e))
t = np.log(1 / 0.07)                          # the paper's initial temperature

loss, _ = clip_loss(I_f, T_f, W_i, W_t, t)
print(f"untrained: {loss:.2f}  (chance is log n = {np.log(n):.2f})")

# Pretend training worked: make each caption's features a noisy copy of what
# its image projects to, then solve for a W_t that maps text into that space.
target = I_f @ W_i + 0.3 * rng.normal(size=(n, d_e))
W_t_fit = np.linalg.lstsq(T_f, target, rcond=None)[0]
loss, logits = clip_loss(I_f, T_f, W_i, W_t_fit, t)
print(f"aligned:   {loss:.2f}")
print("each image picks caption:", logits.argmax(axis=1))
```

Output:

```
untrained: 5.98  (chance is log n = 2.08)
aligned:   0.00
each image picks caption: [0 1 2 3 4 5 6 7]
```

Two things worth noticing. The untrained loss is *worse* than chance: with a scale of 14.3, random cosines produce confident wrong guesses. And `labels = np.arange(n)` is the whole trick. There are no class labels anywhere, only "pair i goes with pair i". In a real training loop, the gradient of this loss flows back into both encoders and into t.

### 6. Why contrastive and not "predict the caption"?

The authors' first attempt was the obvious one: train the image model and a text Transformer to generate each image's caption. It scaled badly. In the paper's Figure 2, a 63M-parameter Transformer language model, already using twice the compute of its ResNet-50 image encoder, learned to recognise ImageNet classes **3× slower** than a simpler baseline that predicts a bag-of-words encoding of the same caption. Swapping that predictive objective for the contrastive one gave **another 4×** improvement in how fast zero-shot ImageNet accuracy rose.

```figure
contrastive-efficiency
```

The reason is that predicting the exact words is hard: the same photo could be captioned a thousand ways. Deciding which caption in the batch belongs to which image only needs the model to capture what is distinctive about each pair. That is enough signal to learn good representations, and it is much cheaper.

### 7. Zero-shot classification

Here is the part that changed how people use vision models. To classify images into any set of labels:

1. Put each label into a sentence, for example `"a photo of a {label}."`.
2. Run each sentence through the text encoder once and cache the vectors.
3. Embed the image, compute its cosine similarity with every label vector, scale, softmax.
4. The highest one is the prediction.

```figure
zero-shot
```

The paper frames this neatly: the result is a multinomial logistic regression classifier with L2-normalised inputs and weights and no bias, and the text encoder is a **hypernetwork** that generates the classifier weights from text. Seen that way, every training step was a practice run on a made-up dataset with 32,768 classes and one example per class.

With Hugging Face you can try it on your own photos. This needs `pip install transformers pillow` (plus PyTorch), and downloads the smallest public CLIP model the first time:

```python
# needs: pip install transformers pillow   (and PyTorch)
import torch
from PIL import Image
from transformers import CLIPModel, CLIPProcessor

name = "openai/clip-vit-base-patch32"
model = CLIPModel.from_pretrained(name)
processor = CLIPProcessor.from_pretrained(name)

labels = ["dog", "cat", "pizza", "bicycle"]
prompts = [f"a photo of a {label}." for label in labels]
image = Image.open("photo.jpg")                    # any local image

inputs = processor(text=prompts, images=image, return_tensors="pt", padding=True)
with torch.no_grad():
    out = model(**inputs)
probs = out.logits_per_image.softmax(dim=-1)[0]    # logits already include e^t
for label, p in zip(labels, probs):
    print(f"{label:>8}: {p:.2f}")
```

### 8. Prompt engineering and ensembling

The class name alone is a weak prompt. Some names are ambiguous (ImageNet has both construction cranes and cranes that fly, and in Oxford Pets "boxer" is a dog breed, not an athlete), and web captions are rarely a single word. The template `"A photo of a {label}."` alone improved ImageNet accuracy by **1.3%**. Task-specific templates helped too: `"A photo of a {label}, a type of pet."` for pets, `"a satellite photo of a {label}."` for satellite images, quotes around text for OCR datasets.

Ensembling goes further. The authors embed **80 different prompts** per class ("A photo of a big {label}.", "A photo of a small {label}.", …) and average the embeddings, which adds another **3.5%** on ImageNet. Because the average is taken in embedding space, you still cache one vector per class, so the ensemble costs nothing at inference. Across 36 datasets, prompt engineering plus ensembling gained almost 5 points on average, similar to what 4× more compute buys.

```figure
prompt-ensembling
```

## Results

Zero-shot accuracy against the only earlier comparable work (paper's Table 1):

| Dataset | Visual N-Grams (2017) | CLIP (zero-shot) |
|---|---|---|
| aYahoo | 72.4 | **98.4** |
| ImageNet | 11.5 | **76.2** |
| SUN | 23.0 | **58.5** |

The authors note this isn't a controlled comparison: CLIP used 10× more data, a vision model with nearly 100× more compute per prediction, and probably over 1000× the training compute. Some other headline numbers:

- **76.2% top-1 and 95% top-5** on ImageNet zero-shot, matching the original ResNet-50 (top-1) and Inception-V4 (top-5), using none of the 1.28M ImageNet training images.
- Zero-shot CLIP beats a fully supervised logistic regression on ResNet-50 features on **16 of 27** datasets, including ImageNet. It gets **99.3%** on STL10, and beats the ResNet-50 baseline by 14.5% on Kinetics700 and 7.7% on UCF101 (action recognition).
- Zero-shot CLIP matches a **4-shot** linear probe trained on its own features.
- The best model is **ViT-L/14 at 336 px**. The largest ResNet (RN50x64) took 18 days on 592 V100 GPUs. The largest ViT took 12 days on 256 V100s. All models trained for 32 epochs with a batch of 32,768.

### Robustness under distribution shift

The most interesting result to me is robustness. Models trained on ImageNet lose a lot of accuracy on new images of the same classes: a ResNet-101 makes 5× as many mistakes on natural distribution shifts as on the ImageNet validation set. The paper compares the best zero-shot CLIP with a ResNet-101 that has the same ImageNet accuracy:

| Dataset | ResNet-101 | Zero-shot CLIP | Difference |
|---|---|---|---|
| ImageNet | 76.2 | 76.2 | 0 |
| ImageNetV2 | 64.3 | 70.1 | +5.8 |
| ImageNet-R (renditions) | 37.7 | 88.9 | +51.2 |
| ObjectNet | 32.6 | 72.3 | +39.7 |
| ImageNet Sketch | 25.2 | 60.2 | +35.0 |
| ImageNet-A (adversarial) | 2.7 | 77.1 | +74.4 |

```figure
robustness
```

Across 7 natural distribution shift datasets, zero-shot CLIP models shrink the gap between ImageNet accuracy and accuracy under shift by **up to 75%**. And the opposite experiment is just as telling: fitting a logistic regression on CLIP features to ImageNet raises ImageNet accuracy by 9.2% to 85.4%, but average accuracy under shift *slightly drops*. Training on one dataset's distribution teaches a model that dataset's shortcuts.

## Limits the paper lists

- **Fine-grained and systematic tasks.** Zero-shot CLIP is poor at telling car models, flower species and aircraft variants apart, and at counting objects. On tasks unlikely to be in its data, such as the distance to the nearest car, it can be near random.
- **Truly out-of-distribution data.** It gets only **88%** on MNIST handwritten digits, and logistic regression on raw pixels beats it. Nearest-neighbour search found almost no MNIST-like images in its training set.
- **Only picks from your labels.** It chooses among the classes you give it. It can't describe an image in new words like a caption model can.
- **Data and compute.** Training saw 12.8 billion images over 32 epochs (405 years at one image per second). The authors estimate around **1000× more compute** would be needed for zero-shot CLIP to reach overall state of the art.
- **Social biases.** In probes on the FairFace dataset with deliberately harmful classes added, 4.9% of images were put into non-human classes, at uneven rates across races. 16.5% of images of men went into crime-related classes against 9.8% of women. Adding a "child" class changed the results a lot, which shows that the label set you choose shapes the harm.

## What came after

- **Text-to-image generation.** Stable Diffusion conditions its image generator on CLIP's text encoder, so your prompt literally becomes a vector in CLIP's text space. DALL·E 2 used CLIP embeddings too.
- **Vision towers for multimodal LLMs.** Many vision-language models plug a CLIP-style image encoder (often a CLIP ViT) into a language model through a small projection layer. The language model "sees" CLIP embeddings.
- **SigLIP** (Google, 2023) keeps the two-tower recipe but replaces the batch-wide softmax with a sigmoid loss on each image-text pair. No normalisation over the whole batch, which makes very large batches cheaper to shard.
- **Open reproductions** such as OpenCLIP, trained on public datasets like LAION, made the recipe available outside OpenAI.

## What it means when you build

- **Search by text, tag, dedupe.** Embed your images once with the image encoder and store the vectors in an index (Part 6 covers Faiss). Text-to-image search is embedding the query with the text encoder and finding nearest neighbours. Zero-shot tagging is the same with a fixed list of tag prompts. Near-duplicate detection is image-to-image nearest neighbours with a similarity threshold you tune on your own data.
- **Cache the label side.** Like the paper, compute each class's text embedding once (ensembled if you like) and reuse it. Adding a class is one forward pass, not a retraining job.
- **Write prompts, not just labels.** "a photo of a {label}." and a few domain-specific templates are cheap accuracy. Test them on a small labelled sample before trusting zero-shot numbers.
- **Know where it fails.** Fine-grained categories, counting, text in odd fonts, medical or satellite imagery: check before shipping, and fall back to a linear probe or fine-tuning on CLIP features when zero-shot isn't enough.
- **Mind the text limit.** The text encoder was trained on at most 76 tokens. Long product descriptions get truncated, so embed short, descriptive text.
- **It's the same pattern as RAG.** Text embedding models for retrieval are trained with exactly this recipe: two towers (or one shared one), a shared space, in-batch negatives and a temperature. If you understand CLIP's loss, you understand how your RAG embedder was trained.
- **Check for bias in your labels.** The paper shows the class list you pick changes who gets mislabelled. Don't put people-related classes in a zero-shot classifier without testing them.

## Check yourself

1. In a batch of N pairs, how many positives and how many negatives does each image get?
2. Why does the loss go both ways (rows and columns) instead of just image → caption?
3. What would happen without the learned temperature, using raw cosines in softmax?
4. How do you classify images into classes CLIP never saw named during training?
5. Why was contrastive training more efficient than generating captions?
6. Fitting CLIP to ImageNet raised ImageNet accuracy by 9.2%. Why didn't accuracy on sketches and renditions go up too?

*Answers:* (1) One positive and N − 1 negatives per image, N² − N negatives in the whole matrix. (2) Each direction gives a different softmax: a row asks "which caption is mine?", a column asks "which image is mine?". Averaging trains both encoders symmetrically. (3) Logits would only span −1 to 1, the softmax would stay nearly uniform over thousands of options, and the gradients would be weak. (4) Write each class as a prompt, embed it with the text encoder, and pick the class whose vector is closest to the image's. (5) It only has to tell which caption in the batch fits, not reproduce the exact words, which vary hugely for the same image. (6) The linear classifier learned patterns specific to the ImageNet distribution, and those don't carry over to other distributions.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 4: Vision Transformer](/blog/paper-vision-transformer) · [Part 6: Faiss](/blog/paper-faiss) →
