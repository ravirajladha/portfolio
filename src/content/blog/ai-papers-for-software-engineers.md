---
title: 10 AI papers every software engineer should read, summarised
date: 2026-12-14
tag: Papers
minutes: 13
summary: BPE, the Transformer, BERT, ViT, CLIP, Faiss, Mixture-of-Experts, distillation, InstructGPT and chain of thought. For each one, the idea in plain words, the number that matters, and what it changes about how you build.
---

You can ship LLM features without reading a single paper. But each time I hit something odd, like a model that can't count the letters in a word, an MoE model that's cheap per token but won't fit on my GPU, or a vector search that misses obvious matches, the explanation was in one of about ten papers.

This is my reading list, in an order where each paper builds on the one before. For each one: the problem, the idea, the result I checked in the PDF, and what it means when you're building.

**Each paper now has its own deep-dive post** with an animated, narrated walkthrough (play it like a video) and the theory step by step with animated figures:

| Part | Deep dive |
|---|---|
| 1 | [BPE: how text becomes tokens](/blog/paper-bpe-subword-units) |
| 2 | [Attention Is All You Need: the Transformer](/blog/paper-attention-is-all-you-need) |
| 3 | [BERT: pre-train once, fine-tune everywhere](/blog/paper-bert) |
| 4 | [ViT: an image is worth 16×16 words](/blog/paper-vision-transformer) |
| 5 | [CLIP: images and text in one space](/blog/paper-clip) |
| 6 | [Faiss: billion-scale similarity search](/blog/paper-faiss) |
| 7 | [Mixture-of-Experts: more parameters, same compute](/blog/paper-mixture-of-experts) |
| 8 | [Knowledge distillation: teacher and student](/blog/paper-knowledge-distillation) |
| 9 | [InstructGPT: how a base model becomes an assistant](/blog/paper-instructgpt) |
| 10 | [Chain of thought: reasoning from the prompt](/blog/paper-chain-of-thought) |

The summaries below are the short version. My longer study notes, with self-check questions and small exercises, are in [my AI/ML repo](https://github.com/ravirajladha/applied-ai-ml-portfolio/tree/master/papers).

## 1. Subword units (BPE): how text becomes tokens

*Sennrich et al., 2015 · [arXiv 1508.07909](https://arxiv.org/abs/1508.07909)*

Translation models had a fixed word vocabulary, and any word outside it became `<unk>`. Names, numbers and German compounds were lost. The fix was to build the vocabulary from **subword pieces** with Byte Pair Encoding: start from characters, repeatedly merge the most frequent adjacent pair, and stop after a fixed number of merges. Common words stay whole, rare ones get split (`low` + `est`), and nothing is ever unknown. It beat the dictionary back-off baseline by up to 1.3 BLEU.

**Why you care:** GPT, Llama and most LLMs use a BPE variant. Tokens, not words, are what you pay for and what fills the context window. It also explains odd behaviour: the model never sees letters, so it can't count them reliably, and Hindi text costs more tokens per word than English. Always count tokens with the model's own tokenizer.

→ [Read the animated deep dive](/blog/paper-bpe-subword-units)

## 2. Attention Is All You Need: the Transformer

*Vaswani et al., 2017 · [arXiv 1706.03762](https://arxiv.org/abs/1706.03762)*

RNNs read tokens one at a time, so training couldn't run in parallel across a sequence. The Transformer drops recurrence: in **self-attention**, every token builds a query, key and value, and attends to every other token in one step with `softmax(QKᵀ/√d)·V`. Several heads run in parallel, positional encodings add word order, and the encoder and decoder each stack six layers. It set a new state of the art in translation (28.4 BLEU English→German, 41.8 English→French) after 3.5 days on 8 GPUs.

**Why you care:** every LLM is this architecture. Attention costs grow with the **square of the sequence length**, which is why long context is expensive and why KV caches and FlashAttention exist. Training is parallel, but generation still produces one token per forward pass, which is where your latency per output token comes from.

→ [Read the animated deep dive](/blog/paper-attention-is-all-you-need)

## 3. BERT: pre-train once, fine-tune everywhere

*Devlin et al., 2018 · [arXiv 1810.04805](https://arxiv.org/abs/1810.04805)*

Take the Transformer's **encoder**, hide 15% of the words in a sentence, and train it to fill them in using context from both sides (plus a next-sentence task). Then fine-tune the same weights for each task with one small output layer. It set the state of the art on 11 NLP tasks, including GLUE 80.5 (+7.7 points) and SQuAD F1 93.2.

**Why you care:** this made "pre-train once, fine-tune cheaply" the default. Encoder models are still the right choice for classification, NER and **embeddings for search and RAG**. They are a fraction of the size and cost of a generative LLM. Not every text problem needs a model that generates text.

→ [Read the animated deep dive](/blog/paper-bert)

## 4. ViT: an image is worth 16×16 words

*Dosovitskiy et al., 2020 · [arXiv 2010.11929](https://arxiv.org/abs/2010.11929)*

Cut an image into 16×16 patches, treat each patch as a token, and feed them to a plain Transformer. Trained on ImageNet alone it loses to CNNs, because it has none of their built-in assumptions about images. Pre-trained on 300M images it beats them: 88.55% on ImageNet with less training compute.

**Why you care:** one architecture now handles text, images and audio. That's how multimodal LLMs "see": a ViT-style encoder turns the image into tokens. The general lesson I keep: a less constrained model needs more data. With a small dataset, start from a pre-trained model.

→ [Read the animated deep dive](/blog/paper-vision-transformer)

## 5. CLIP: images and text in one space

*Radford et al., 2021 · [arXiv 2103.00020](https://arxiv.org/abs/2103.00020)*

Train an image encoder and a text encoder together on 400M image-caption pairs from the web. In each batch, every image has to pick its own caption out of 32,768 (a **contrastive loss**). Afterwards you can classify with no training: embed "a photo of a dog", "a photo of a cat" and so on, and pick the label closest to the image. Zero-shot, it matched a ResNet-50 on ImageNet (76.2%) without seeing a single ImageNet training image.

**Why you care:** text-to-image search, zero-shot tagging and near-duplicate detection only need two encoders and a vector index. CLIP's text encoder also guides Stable Diffusion. The same two-encoders-one-space pattern is how the text embedding models in RAG are trained.

→ [Read the animated deep dive](/blog/paper-clip)

## 6. Faiss: billion-scale similarity search on GPUs

*Johnson, Douze, Jégou, 2017 · [arXiv 1702.08734](https://arxiv.org/abs/1702.08734)*

Once everything is an embedding, you need the nearest neighbours of a query among millions or billions of vectors. Faiss does this with three ideas: an **inverted file index** (k-means clusters, so you search only the closest `nprobe` of them), **product quantization** (compress each vector to a few bytes of codebook ids), and a GPU k-selection algorithm that runs at up to 55% of peak. It was 8.5× faster than earlier GPU methods and built a k-NN graph over a billion vectors in under 12 hours on 4 GPUs.

**Why you care:** this is the engine under vector databases and RAG retrieval. Approximate search trades **recall against latency and memory**, so `nlist`, `nprobe` and code size are knobs to tune and measure on your own data. When retrieval "misses obvious matches", check recall@k before you blame the embeddings.

→ [Read the animated deep dive](/blog/paper-faiss)

## 7. Mixture-of-Experts: more parameters, same compute

*Shazeer et al., 2017 · [arXiv 1701.06538](https://arxiv.org/abs/1701.06538)*

Instead of one feed-forward block, use thousands of **experts** and a small gating network that sends each input to only a few of them (noisy top-k). Parameters grow with the number of experts, but compute per token stays roughly flat. Extra losses stop the gate from overloading a few favourite experts. Models with up to 137B parameters beat the state of the art in language modelling and translation at lower compute.

**Why you care:** Mixtral and DeepSeek-V3 are MoE models. "47B total, 13B active" means **memory scales with total parameters and compute with active ones**. They're cheap per token but need a lot of GPU memory to host. The load-balancing problem is the same as a hot shard in a database, solved with an auxiliary loss instead of rehashing.

→ [Read the animated deep dive](/blog/paper-mixture-of-experts)

## 8. Knowledge distillation: a big teacher, a small student

*Hinton, Vinyals, Dean, 2015 · [arXiv 1503.02531](https://arxiv.org/abs/1503.02531)*

Train a big model or ensemble, then train a small model to copy its **soft probabilities**, raised to a high temperature so the small ones show. "This 2 looks slightly like a 3" is information a hard label throws away. On MNIST, a small net makes 146 errors trained normally and 74 when distilled (the big net makes 67). In speech recognition, one distilled model kept almost all the gain of a 10-model ensemble.

**Why you care:** DistilBERT and most "mini" and small open models are distilled. It's one of the main ways to **cut inference cost**. The common LLM version today: generate answers with a strong model and fine-tune a small one on them. Check the teacher's licence first.

→ [Read the animated deep dive](/blog/paper-knowledge-distillation)

## 9. InstructGPT: how a base model becomes an assistant

*Ouyang et al., 2022 · [arXiv 2203.02155](https://arxiv.org/abs/2203.02155)*

GPT-3 predicts internet text. It doesn't follow instructions. The fix has three steps: (1) **SFT** on about 13k human-written demonstrations, (2) a **reward model** trained on human rankings of several outputs, (3) **PPO** to maximise that reward, with a KL penalty that keeps the model near the SFT version so it can't game the reward model. Labellers preferred the 1.3B InstructGPT over the 175B GPT-3, with 100× fewer parameters.

**Why you care:** this is the recipe behind ChatGPT and the reason Hugging Face lists separate base and instruct models. Use the instruct one for apps. A small set of good human data mattered more than 100× the parameters. DPO now often replaces the reward model and PPO stage, but it trains on the same preference pairs.

→ [Read the animated deep dive](/blog/paper-instructgpt)

## 10. Chain of thought: better reasoning from the prompt alone

*Wei et al., 2022 · [arXiv 2201.11903](https://arxiv.org/abs/2201.11903)*

Put worked examples in the prompt that show the steps ("Roger started with 5 balls. 2 cans of 3 is 6. 5 + 6 = 11"), and the model writes out its own steps before answering. With eight such examples, PaLM 540B went from 17.9% to 56.9% on GSM8K math problems, beating a fine-tuned GPT-3 with a verifier. It only works at large scale, around 100B parameters and up. Smaller models write fluent nonsense.

**Why you care:** this led to "let's think step by step", self-consistency voting, and today's reasoning models. Reasoning tokens are output tokens you pay for and wait for, so use them for multi-step problems, not lookups. In production, ask for the reasoning, then a final answer in a fixed format, and parse only the answer.

→ [Read the animated deep dive](/blog/paper-chain-of-thought)

## How they fit together

A typical LLM feature today uses nearly all ten: BPE tokens go into a Transformer, possibly with MoE layers, that was instruction-tuned on human preferences. It reasons step by step when the task needs it, retrieves context through an embedding model and a Faiss-style index, reads images through a ViT/CLIP encoder, and gets served as a distilled small model wherever cost matters.

If you only have time for three, read **Attention Is All You Need**, **InstructGPT** and **Faiss**. Those three explain most of what happens between a user's prompt and the answer they get back.
