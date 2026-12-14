---
title: BERT, animated: masked language models and the encoder that ate NLP
date: 2026-12-14
tag: Papers
part: 3
minutes: 16
summary: The 2018 paper that made "pre-train once, fine-tune everywhere" the default, explained with animations. Why a bidirectional model can't be trained like GPT, masked LM and the 80/10/10 rule, next sentence prediction, the four fine-tuning shapes, and why encoders still run your search and classification.
---

*Part 3 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Devlin, Chang, Lee, Toutanova, Google AI Language, NAACL 2019 · [arXiv 1810.04805](https://arxiv.org/abs/1810.04805)*

Part 2 built the Transformer, an encoder and a decoder. GPT kept the decoder. BERT kept the encoder and found a way to pre-train it on raw text so that every word sees both its left and its right context. If you have ever used a text classifier, a named-entity tagger, or the embedding model behind a RAG pipeline, you've used a descendant of this paper. Below is a 4½-minute animated walkthrough, then the theory with a NumPy version of the masking you can run.

```presentation
```

## The paper in one paragraph

Pre-trained language models in 2018 read text in one direction. OpenAI GPT is a left-to-right Transformer. ELMo runs a left-to-right and a right-to-left LSTM separately and concatenates them. BERT is a Transformer **encoder** pre-trained with two self-supervised tasks: a **masked language model** (hide 15% of tokens and predict them from both sides) and **next sentence prediction** (does sentence B follow sentence A?). After pre-training you add one small output layer and fine-tune all the weights on your task. With that recipe, one model set a new state of the art on eleven NLP tasks, from sentiment to question answering, without any task-specific architecture.

## The problem: language models only look one way

A standard language model predicts the next word, so it can only use the words before it. For generation that's fine. For understanding it's a handicap. In "the bank of the **river**", the word *bank* is only resolved by what comes after it. Question answering is worse: to mark the answer inside a paragraph, each paragraph word needs to see the question *and* the words around it on both sides.

```figure
directions
```

ELMo gets both directions, but shallowly. Each direction is a separate model, and they only meet at the output. No layer inside either model ever combines left and right context. BERT's claim is that a **deep** bidirectional model, one that mixes both sides in every layer, is strictly more powerful.

So why didn't anyone just train a Transformer encoder as a normal language model? Because with attention in both directions, the word you are predicting is already in the input. The paper says each word would "indirectly see itself". In a two-layer model, layer 1 at the position of *hairy* holds *hairy*, and layer 2 at the position of *is* can attend to it. Predicting the next word becomes copying.

```figure
see-itself
```

## The theory, step by step

### 1. Masked language model

The fix is to remove the answer from the input. Pick some tokens, replace them with a `[MASK]` symbol, and train the model to recover the originals. The paper credits the idea to the Cloze test (Taylor, 1953), the fill-in-the-blank exercise from reading comprehension.

```figure
masked-lm
```

The details:

- **15%** of WordPiece tokens in each sequence are chosen at random.
- The final hidden vector at each chosen position goes through a softmax over the vocabulary (30,000 WordPiece tokens), exactly like a normal LM output layer.
- The loss is cross-entropy **only at the chosen positions**. Unlike a denoising autoencoder, the model doesn't reconstruct the whole input.

```
loss_MLM = − Σ over chosen positions i of  log P(original token at i | corrupted sequence)
```

The price is efficiency. A left-to-right LM gets a training signal from every token. MLM gets one from 15% of them, so it needs more steps. The paper's Appendix C.1 shows MLM does converge a little slower, but it beats the left-to-right model in accuracy almost from the start.

### 2. The 80/10/10 rule

If every chosen token became `[MASK]`, there would be a mismatch: the model sees `[MASK]` in pre-training but never in fine-tuning, when it reads real sentences. So a chosen token is replaced with:

- `[MASK]` **80%** of the time: *my dog is hairy* → *my dog is [MASK]*
- a **random token** 10% of the time: → *my dog is apple*
- **itself** (unchanged) 10% of the time: → *my dog is hairy*

```figure
mask-80-10-10
```

Each part has a job. The masked 80% is the main learning signal. Because the model doesn't know which tokens were swapped for random ones, it can't trust any input token blindly and has to build a contextual representation of *every* token. The unchanged 10% pulls predictions toward the word actually observed. Random replacement touches only 1.5% of all tokens (10% of 15%), which the authors say doesn't seem to hurt language understanding.

Here is the procedure in NumPy. It runs as is:

```python
import numpy as np

MASK_ID = 103          # id of [MASK] in bert-base-uncased
VOCAB = 30_000         # the paper's WordPiece vocabulary size

def mask_tokens(ids, special, rng, p=0.15):
    """BERT masking: choose 15% of positions, then 80% [MASK], 10% random, 10% unchanged."""
    ids = np.array(ids)
    labels = np.full_like(ids, -100)                    # -100 = "no loss here"
    can_pick = ~np.isin(ids, special)                    # never pick [CLS] / [SEP]
    chosen = (rng.random(ids.shape) < p) & can_pick
    labels[chosen] = ids[chosen]                         # the model must recover these

    roll = rng.random(ids.shape)
    to_mask = chosen & (roll < 0.8)                      # 80%: [MASK]
    to_rand = chosen & (roll >= 0.8) & (roll < 0.9)      # 10%: a random token
    # remaining 10% of chosen: left as they are
    out = ids.copy()
    out[to_mask] = MASK_ID
    out[to_rand] = rng.integers(1000, VOCAB, to_rand.sum())
    return out, labels

rng = np.random.default_rng(0)
ids = rng.integers(1000, VOCAB, size=1_000_000)          # a fake corpus of token ids
out, labels = mask_tokens(ids, special=[101, 102], rng=rng)

chosen = labels != -100
print(f"chosen for prediction: {chosen.mean():.3%}")
print(f"  -> [MASK]:    {(out[chosen] == MASK_ID).mean():.1%}")
print(f"  -> unchanged: {(out[chosen] == ids[chosen]).mean():.1%}")
print(f"  -> random:    {((out[chosen] != ids[chosen]) & (out[chosen] != MASK_ID)).mean():.1%}")
print(f"random tokens as a share of ALL tokens: {((out != ids) & (out != MASK_ID)).mean():.2%}")
```

Output on my machine:

```
chosen for prediction: 14.968%
  -> [MASK]:    80.2%
  -> unchanged: 9.9%
  -> random:    9.9%
random tokens as a share of ALL tokens: 1.48%
```

The `-100` label is the convention PyTorch's `CrossEntropyLoss` (and Hugging Face) use for "ignore this position", so the loss only sees the chosen 15%. This is almost line for line what `DataCollatorForLanguageModeling` in `transformers` does.

Does the split matter? Appendix C.2 tries other mixes. Fine-tuning turned out to be robust to them. The feature-based setting, where BERT's weights stay frozen, was not:

| [MASK] / same / random | MNLI dev (fine-tune) | NER dev (fine-tune) | NER dev (feature-based) |
|---|---|---|---|
| **80 / 10 / 10** (BERT) | 84.2 | **95.4** | **94.9** |
| 100 / 0 / 0 | 84.3 | 94.9 | 94.0 |
| 80 / 0 / 20 | 84.1 | 95.2 | 94.6 |
| 80 / 20 / 0 | 84.4 | 95.2 | 94.7 |
| 0 / 20 / 80 | 83.7 | 94.8 | 94.6 |
| 0 / 0 / 100 | 83.6 | 94.9 | 94.6 |

Always using `[MASK]` costs almost a point on frozen-feature NER, because the model never learns good representations for unmasked words. Always using random tokens is worse too.

### 3. Next sentence prediction

Question answering and natural language inference are about the *relation* between two texts, which a language model doesn't directly learn. So BERT also trains on pairs. For each example, sentence B is the real next sentence 50% of the time (label `IsNext`) and a random sentence from the corpus the other 50% (`NotNext`). The two examples from the paper's appendix:

```
[CLS] the man went to [MASK] store [SEP] he bought a gallon [MASK] milk [SEP]      -> IsNext
[CLS] the man [MASK] to the store [SEP] penguin [MASK] are flight ##less birds [SEP] -> NotNext
```

```figure
nsp
```

The final hidden vector of `[CLS]`, called **C**, goes into a two-way classifier. The task is easy (the final model gets 97 to 98%), but the paper's ablation shows that removing it hurts QNLI, MNLI and SQuAD. The pre-training loss is the sum of the mean MLM loss and the mean NSP loss. One footnote is worth remembering: C is **not** a meaningful sentence embedding without fine-tuning, because NSP is all it was trained on.

### 4. Input representation

One format covers single sentences and pairs:

```
[CLS] sentence A [SEP] sentence B [SEP]
```

Each token's input vector is the **sum** of three learned embeddings:

- a **token** embedding from a 30,000-token WordPiece vocabulary (rare words split into pieces: *playing* → `play ##ing`)
- a **segment** embedding, E_A or E_B, saying which sentence the token belongs to
- a **position** embedding, learned (not the sinusoids from Part 2), for up to 512 positions

```figure
input-embeddings
```

`[CLS]` is always first and its final vector is used for classification. `[SEP]` closes each sentence. Note that a "sentence" here is any span of contiguous text, often much longer than a linguistic sentence. GPT also used `[SEP]` and `[CLS]`, but only introduced them at fine-tuning time. BERT learns them, and the A/B embeddings, during pre-training.

### 5. Pre-training: data and model sizes

BERT is "almost identical" to the original Transformer encoder, so the paper only gives the sizes. L is the number of layers, H the hidden size, A the number of attention heads. The feed-forward size is always 4H.

| | BERT-Base | BERT-Large |
|---|---|---|
| Layers L | 12 | 24 |
| Hidden size H | 768 | 1024 |
| Heads A | 12 | 16 |
| Feed-forward size | 3072 | 4096 |
| Parameters | 110M | 340M |
| Pre-training hardware | 4 Cloud TPUs (16 chips) | 16 Cloud TPUs (64 chips) |
| Pre-training time | 4 days | 4 days |

```figure
pretraining
```

The data was BooksCorpus (800M words) plus English Wikipedia (2,500M words, text passages only). The authors stress using whole documents, not a shuffled sentence-level corpus, so the model sees long contiguous text. Training ran for 1,000,000 steps with batches of 256 sequences × 512 tokens (128,000 tokens), about 40 epochs over the 3.3 billion words. Because attention is quadratic in length (Part 2), 90% of the steps used sequences of 128 tokens and only the last 10% used 512, to learn the later position embeddings. Adam with learning rate 1e-4, 10,000 warm-up steps, dropout 0.1 and GELU activations.

BERT-Base was deliberately the same size as OpenAI GPT so the two could be compared. The main architectural difference is the attention mask: GPT's is causal, BERT's is not.

### 6. Fine-tuning: four task shapes

For each task you plug the task's inputs into the same sequence format, add one output layer, and train **all** parameters end to end for a few epochs.

```figure
fine-tune-tasks
```

- **(a) Sentence pair classification** (MNLI, QQP, QNLI, STS-B, MRPC, RTE, SWAG): pack both texts as A and B, take C, and apply a new weight matrix W of shape K × H, where K is the number of labels. Loss: `log(softmax(C·Wᵀ))`.
- **(b) Single sentence classification** (SST-2, CoLA): the same, with only sentence A.
- **(c) Question answering** (SQuAD): question as A, paragraph as B. Learn a start vector S and an end vector E.
- **(d) Token tagging** (CoNLL-2003 NER): each token's final vector Tᵢ goes into a classifier over the tag set. The paper uses the first sub-token of each word and no CRF.

The span head for SQuAD is worth seeing in detail, because it's the whole trick behind extractive QA:

```
P_start(i) = exp(S·Tᵢ) / Σⱼ exp(S·Tⱼ)        same with E for the end
span score(i, j) = S·Tᵢ + E·Tⱼ,  for j ≥ i
```

```figure
qa-span
```

For SQuAD 2.0, where some questions have no answer, the "no answer" span is simply start = end = `[CLS]`. The model predicts an answer only when the best real span beats the no-answer score by a threshold tuned on the dev set.

Fine-tuning is cheap. The paper's recommended search is batch size 16 or 32, learning rate 5e-5, 3e-5 or 2e-5, and 2 to 4 epochs. Every result in the paper can be reproduced in at most 1 hour on a single Cloud TPU, or a few hours on a GPU, from the same pre-trained checkpoint. BERT-Large was sometimes unstable on small datasets, so the authors ran several random restarts and kept the best on dev.

You can try the masked LM head directly with Hugging Face (`pip install transformers torch`; this downloads about 440 MB the first time):

```python
from transformers import pipeline

fill = pipeline("fill-mask", model="bert-base-uncased")
for r in fill("the man went to the [MASK] to buy a gallon of milk."):
    print(f"{r['token_str']:>10}  {r['score']:.3f}")
```

### 7. Feature-based vs fine-tuning

Fine-tuning isn't the only way to use BERT. You can also freeze it, extract activations, and train a separate model on top, the way ELMo is used. That's useful when the task doesn't fit an encoder, or when you want to compute expensive features once and run many cheap experiments. The paper tests this on CoNLL-2003 NER, feeding frozen BERT-Base features into a two-layer BiLSTM:

| BERT-Base on CoNLL-2003 NER | Dev F1 |
|---|---|
| Fine-tuning (all weights) | 96.4 |
| Features: embeddings only | 91.0 |
| Features: last hidden layer | 94.9 |
| Features: second-to-last hidden | 95.6 |
| Features: weighted sum of all 12 layers | 95.5 |
| Features: weighted sum of last four | 95.9 |
| **Features: concat last four hidden** | **96.1** |

Concatenating the top four layers gets within 0.3 F1 of full fine-tuning. Frozen BERT features are nearly as good, and the last layer alone is not the best one to take.

## Results

GLUE test set (Table 1). F1 for QQP and MRPC, Spearman correlation for STS-B, accuracy for the rest. The average excludes the problematic WNLI set.

| System | MNLI (m/mm) | QQP | QNLI | SST-2 | CoLA | STS-B | MRPC | RTE | Average |
|---|---|---|---|---|---|---|---|---|---|
| Pre-OpenAI SOTA | 80.6/80.1 | 66.1 | 82.3 | 93.2 | 35.0 | 81.0 | 86.0 | 61.7 | 74.0 |
| BiLSTM+ELMo+Attn | 76.4/76.1 | 64.8 | 79.8 | 90.4 | 36.0 | 73.3 | 84.9 | 56.8 | 71.0 |
| OpenAI GPT | 82.1/81.4 | 70.3 | 87.4 | 91.3 | 45.4 | 80.0 | 82.3 | 56.0 | 75.1 |
| BERT-Base | 84.6/83.4 | 71.2 | 90.5 | 93.5 | 52.1 | 85.8 | 88.9 | 66.4 | 79.6 |
| **BERT-Large** | **86.7/85.9** | **72.1** | **92.7** | **94.9** | **60.5** | **86.5** | **89.3** | **70.1** | **82.1** |

On the official leaderboard, BERT-Large scored 80.5 against GPT's 72.8. The biggest jumps are on the smallest datasets: CoLA (8.5k training examples) goes from 45.4 to 60.5, RTE (2.5k) from 56.0 to 70.1.

Question answering (test F1):

| Task | Previous best | BERT-Large | Human |
|---|---|---|---|
| SQuAD v1.1 | 91.7 (#1 leaderboard ensemble) | **93.2** (ensemble + TriviaQA) · 91.8 single | 91.2 |
| SQuAD v2.0 | 78.0 (#1 single) | **83.1** single | 89.5 |

On SWAG (commonsense sentence completion), BERT-Large reached 86.3% test accuracy, 8.3 points above GPT.

### Ablations: what actually mattered

Table 5 keeps the data, size (BERT-Base) and fine-tuning fixed and removes one thing at a time:

| Dev set | MNLI-m | QNLI | MRPC | SST-2 | SQuAD F1 |
|---|---|---|---|---|---|
| BERT-Base | 84.4 | 88.4 | 86.7 | 92.7 | 88.5 |
| No NSP | 83.9 | 84.9 | 86.5 | 92.6 | 87.9 |
| Left-to-right LM, no NSP (≈ GPT) | 82.1 | 84.3 | 77.5 | 92.1 | 77.8 |
| + BiLSTM on top | 82.1 | 84.1 | 75.7 | 91.6 | 84.9 |

```figure
ablation
```

Removing NSP hurts QNLI most (−3.5), with smaller drops on MNLI and SQuAD. Switching to left-to-right costs 9.2 points on MRPC and 10.7 on SQuAD, where token-level answers need right-hand context. A BiLSTM on top recovers part of SQuAD and hurts GLUE. The authors also point out that two separate one-way models, ELMo style, would cost twice as much and could never let an answer word condition on the question.

Model size (Table 6) gives the other headline: bigger was strictly better on every dataset tried, including MRPC with only 3,600 labelled examples.

```figure
model-size
```

| L | H | A | MLM perplexity | MNLI-m | MRPC | SST-2 |
|---|---|---|---|---|---|---|
| 3 | 768 | 12 | 5.84 | 77.9 | 79.8 | 88.4 |
| 6 | 768 | 3 | 5.24 | 80.6 | 82.2 | 90.7 |
| 6 | 768 | 12 | 4.68 | 81.9 | 84.8 | 91.3 |
| 12 | 768 | 12 | 3.99 | 84.4 | 86.7 | 92.9 |
| 12 | 1024 | 16 | 3.54 | 85.7 | 86.9 | 93.3 |
| 24 | 1024 | 16 | 3.23 | 86.6 | 87.8 | 93.7 |

In 2018 the common belief was that a small dataset needs a small model. BERT showed that, with enough pre-training, a bigger model fine-tuned on a few thousand examples still wins. That observation is part of why the field went on to scale everything.

## Limits, and what came after

- **NSP was questioned quickly.** RoBERTa (Liu et al., 2019) trained longer on more data with dynamic masking, dropped NSP, and did better. The paper only compared "with NSP" against "without NSP" on the same input format, so it couldn't see that.
- **[MASK] is still a mismatch.** The 80/10/10 rule softens it. ELECTRA later replaced masking with "spot the replaced token", which learns from every position instead of 15%.
- **It doesn't generate.** An encoder has no natural way to write text left to right. GPT-style decoders won that job, and T5 kept both halves.
- **Length is capped at 512 tokens** because of the learned position embeddings and the n² attention cost from Part 2. Long documents have to be chunked.
- **It got smaller.** DistilBERT used knowledge distillation (Part 8 of this series) to make a smaller, faster BERT, and ALBERT shared parameters across layers.
- **It became the embedding engine.** The paper warns that C isn't a sentence embedding out of the box. Sentence-BERT (Reimers and Gurevych, 2019) fine-tuned BERT in a siamese setup so that pooled outputs could be compared with cosine similarity. Most embedding models behind vector search today come from that line.

## What it means when you build

- **Encoder for understanding, decoder for generating.** Classification, NER, intent detection, reranking and embeddings are encoder jobs. A BERT-Base-sized model has 110M parameters, small enough to run on a CPU, and is far cheaper per request than calling a generative LLM to answer "is this spam?".
- **Pre-train once, fine-tune per task.** You'll almost never pre-train. Start from a public checkpoint, fine-tune for 2 to 4 epochs with a learning rate around 2e-5 to 5e-5, and keep the best run on a dev set. The paper's whole hyperparameter search fits in an afternoon.
- **A few thousand labels can be enough.** The MRPC and RTE results show a pre-trained encoder does well with small labelled sets. Collect a few thousand good labels before reaching for anything bigger.
- **Don't use raw [CLS] as a sentence embedding.** Use a model trained for embeddings (sentence-transformers) for semantic search and RAG retrieval. Raw BERT vectors compare poorly with cosine similarity.
- **Tokenization shows up in token tasks.** WordPiece splits rare words, so a NER model has to map labels back from sub-tokens to words (the paper labels the first sub-token). That's the same subword story as Part 1.
- **Mind the 512-token window.** Long documents need chunking, and how you chunk changes retrieval quality more than most model swaps.

## Check yourself

1. Why can't you pre-train a bidirectional Transformer with an ordinary "predict the next word" objective?
2. What fraction of tokens is chosen for prediction, and what happens to a chosen token?
3. Why not replace every chosen token with `[MASK]`?
4. What are the three embeddings added together at the input, and what is each for?
5. Which new parameters does fine-tuning add for SQuAD? How does SQuAD 2.0 handle "no answer"?
6. In the ablation, which single change hurt most, and on which tasks?

*Answers:* (1) With attention in both directions, the target word is in the input, so a higher layer can copy it from a lower one: each word "sees itself". (2) 15%. It becomes `[MASK]` 80% of the time, a random token 10%, and stays unchanged 10%. (3) `[MASK]` never appears during fine-tuning, so the model would learn representations that only work for masked positions. The random and unchanged cases force a good representation of every token. (4) Token (which WordPiece), segment (sentence A or B) and position (where in the sequence). (5) Only a start vector S and an end vector E; "no answer" is a span that starts and ends at `[CLS]`. (6) Training left-to-right instead of with MLM: −9.2 on MRPC and −10.7 F1 on SQuAD.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 2: Attention Is All You Need](/blog/paper-attention-is-all-you-need) · [Part 4: Vision Transformer](/blog/paper-vision-transformer) →
