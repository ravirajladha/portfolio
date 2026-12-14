---
title: Distilling the Knowledge in a Neural Network, animated: how a small model learns from a big one
date: 2026-12-14
tag: Papers
part: 8
minutes: 15
summary: Hinton, Vinyals and Dean's distillation paper, explained with animations and a temperature slider. Soft targets and dark knowledge, softmax temperature, why the soft loss is multiplied by T², the MNIST and speech results, and how the same idea makes today's small LLMs.
---

*Part 8 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Hinton, Vinyals, Dean, Google, NIPS 2014 Deep Learning Workshop · [arXiv 1503.02531](https://arxiv.org/abs/1503.02531)*

Most models you call in production are smaller than the model that taught them. This short paper is where that habit comes from: train something big and slow, then train a small model to copy its probabilities rather than the labels. Below is a 4-minute animated walkthrough, then the theory in more depth with a NumPy version of the loss you can run.

```presentation
```

## The paper in one paragraph

The best accuracy usually comes from something too expensive to serve: an ensemble of models, or one huge model with heavy dropout. The authors argue that what such a model *knows* is not its weights but its input-to-output mapping, including the probabilities it gives to wrong answers. So they train a small **student** to match the big **teacher**'s output distribution. To make the tiny probabilities visible they raise the **temperature** of the softmax, train the student at the same temperature, and add a small loss on the true labels. On MNIST a distilled small net makes 74 test errors against 146 when trained normally. On a production speech model, one distilled model keeps most of the gain of a 10-model ensemble. The paper also trains **specialist** models for classes a big generalist confuses.

## The problem: the model you train is not the model you should ship

The paper opens with insects. A larva is built to eat; the adult is built to fly and reproduce. Training and deployment have the same split. Training can churn through huge, redundant datasets for weeks on many machines. Deployment has to answer many users quickly on a fixed budget. Yet we usually ship the same kind of model we trained.

```figure
larva-adult
```

The cleanest example is an ensemble. Train ten models with different random starts, average their predictions, and accuracy goes up almost for free. But each request now runs ten models. The question the paper answers is: can one model of normal size get most of that accuracy?

```figure
ensemble-cost
```

Caruana and colleagues had shown in 2006 that you can compress an ensemble into one model. This paper generalises their method and explains why it works.

## The theory, step by step

### 1. Dark knowledge: the wrong answers matter

A classifier trained with cross-entropy learns to put almost all probability on the correct class. But it still gives every other class some probability, and those small numbers are not random. The paper's example: an image of a BMW has a tiny chance of being called a garbage truck, but that is still many times more likely than calling it a carrot.

On MNIST, one particular 2 might get probability 10⁻⁶ of being a 3 and 10⁻⁹ of being a 7. Another 2 might get the reverse. That says which 2s look like 3s and which look like 7s, which is exactly the kind of similarity structure a student needs in order to generalise like the teacher. A hard label ("this is a 2") carries none of it. Hinton later called this **dark knowledge**.

```figure
dark-knowledge
```

Here is the catch. In a cross-entropy loss, a target of 10⁻⁶ contributes almost nothing. The information is there, but at T = 1 the student can't feel it.

### 2. Softmax with temperature

The fix is one extra number. The usual softmax turns logits zᵢ into probabilities qᵢ. Divide the logits by a temperature T first:

```
qᵢ = exp(zᵢ / T) / Σⱼ exp(zⱼ / T)
```

T = 1 is the normal softmax. A larger T shrinks the gaps between logits, so the distribution gets flatter and the small classes come up. The teacher produces **soft targets** at a high T, and the student is trained at the same T. After training, the student runs at T = 1 like any other model.

```figure
temperature
```

Try it yourself. The logits below are made up, chosen so that at T = 1 they give the paper's 10⁻⁶ for "3" and 10⁻⁹ for "7". Notice how fast the order of the small classes becomes visible.

```figure
temperature-slider
```

Temperature is not a trick unique to distillation. It is the same knob you set when sampling from an LLM: `temperature=0.2` sharpens the next-token distribution, `temperature=1.5` flattens it.

### 3. The training objective

If the transfer set has labels (the paper mostly reuses the original training set), the student does better when it also learns the true labels. The paper found a weighted sum of two losses works better than mixing the label into the soft targets:

- **Soft loss**: cross-entropy between the teacher's soft targets p and the student's softmax at the **same high T**.
- **Hard loss**: ordinary cross-entropy with the true label, using the **same student logits at T = 1**, with a considerably lower weight.

```
loss = T² · CE(p_T, q_T) + w · CE(y, q₁)
```

```figure
distillation-objective
```

Why add the hard loss at all? The student is small and can't match the soft targets exactly. The paper notes that erring in the direction of the correct answer turns out to help.

### 4. Why multiply by T²

The gradient of the soft loss with respect to a student logit is (Eq. 2 in the paper):

```
∂C/∂zᵢ = (1/T) · (qᵢ − pᵢ)
```

There is a 1/T in front, and the difference qᵢ − pᵢ itself shrinks roughly like 1/T as the distributions flatten. Together the gradient scales as **1/T²**. If you raise T from 2 to 10 without compensating, the soft loss gets about 25 times weaker relative to the hard loss, and you are no longer running the experiment you think you are. Multiplying the soft loss by T² keeps the balance roughly fixed while you tune T.

```figure
t-squared
```

### 5. Matching logits is a special case

Before this paper, Caruana's group trained the student to minimise the squared difference between student and teacher **logits**. Hinton et al. show that this is what distillation becomes at high temperature. If T is large compared with the logits, and the logits are zero-meaned for each case, the gradient simplifies to (Eq. 4):

```
∂C/∂zᵢ ≈ (zᵢ − vᵢ) / (N T²)
```

which is the gradient of ½(zᵢ − vᵢ)², scaled. At lower temperatures, distillation pays much less attention to logits far below the average. That can be good, because those logits are barely constrained by the teacher's own training and may be noise. The experiments agree: when the MNIST student had 300 or more units per layer, every T above 8 gave similar results, but with only 30 units per layer, T between **2.5 and 4** worked clearly better.

```figure
logit-matching
```

### 6. The loss in code

Here is the loss in NumPy, plus a check of the two claims above: the gradient shrinks like 1/T², and at high T it equals logit matching. I use KL divergence for the soft part instead of cross-entropy. They differ by the teacher's entropy, which is a constant, so the gradient is the same and the loss reads 0 when the student matches. It runs as is:

```python
import numpy as np

def softmax(z, T=1.0):
    z = z / T
    z = z - z.max(axis=-1, keepdims=True)      # stable
    e = np.exp(z)
    return e / e.sum(axis=-1, keepdims=True)

def distill_loss(student_logits, teacher_logits, labels, T=4.0, hard_weight=0.1):
    """Soft loss at temperature T (times T^2) plus a lower-weighted hard loss at T = 1."""
    p = softmax(teacher_logits, T)                         # soft targets
    log_q_T = np.log(softmax(student_logits, T))           # student at the same T
    soft = (p * (np.log(p) - log_q_T)).sum(axis=-1).mean() * T**2  # KL(p || q), rescaled
    log_q_1 = np.log(softmax(student_logits, 1.0))         # student at T = 1
    hard = -log_q_1[np.arange(len(labels)), labels].mean() # usual cross-entropy
    return soft + hard_weight * hard

def soft_grad(student_logits, teacher_logits, T):
    """Eq. 2 of the paper: dC/dz_i = (q_i - p_i) / T for one case."""
    return (softmax(student_logits, T) - softmax(teacher_logits, T)) / T

rng = np.random.default_rng(0)
N = 10                                        # 10 classes
v = rng.normal(scale=3, size=N); v -= v.mean()      # teacher logits, zero-meaned
z = v + rng.normal(scale=1, size=N); z -= z.mean()  # student logits, a bit off

print(f"loss: {distill_loss(z[None], v[None], np.array([v.argmax()])):.3f}")

print(" T   |grad|    |grad| x T^2")
for T in [1, 2, 5, 10, 20]:
    g = np.abs(soft_grad(z, v, T)).sum()
    print(f"{T:3d}  {g:.5f}   {g * T**2:.3f}")

# High-temperature limit (Eq. 4): the gradient approaches (z - v) / (N T^2)
T = 100
print(np.allclose(soft_grad(z, v, T), (z - v) / (N * T**2), atol=1e-6))
```

Output on my machine:

```
loss: 0.333
 T   |grad|    |grad| x T^2
  1  0.15738   0.157
  2  0.08982   0.359
  5  0.02046   0.512
 10  0.00577   0.577
 20  0.00153   0.611
True
```

The raw gradient falls by a factor of about 100 from T = 1 to T = 20. Times T², it levels off once T is large compared with the logits, as the paper says.

In PyTorch the same loss is a few lines. I didn't run this one (no torch on this machine), but it mirrors the NumPy version line for line:

```python
import torch.nn.functional as F

def distill_loss(student_logits, teacher_logits, labels, T=4.0, hard_weight=0.1):
    soft = F.kl_div(F.log_softmax(student_logits / T, dim=-1),
                    F.softmax(teacher_logits / T, dim=-1),
                    reduction="batchmean") * T * T
    hard = F.cross_entropy(student_logits, labels)
    return soft + hard_weight * hard
```

Run the teacher under `torch.no_grad()` so no gradients flow into it.

## Results

### MNIST

The teacher was a net with two hidden layers of 1200 ReLU units, heavily regularised with dropout and weight constraints, and trained on inputs jittered by up to two pixels. The student had two layers of 800 units and no regularisation at all.

| Model | Test errors |
|---|---|
| Teacher: 2 × 1200, dropout, jittered inputs | 67 |
| Student: 2 × 800, trained on hard labels | 146 |
| **Student: 2 × 800, distilled at T = 20** | **74** |

```figure
mnist-results
```

The student closed 72 of the 79-error gap. The transfer set had no jittered images, yet the student picked up what the teacher had learned from them.

Then the authors removed **every 3** from the transfer set. The student had never seen a 3, and still made only 206 test errors, 133 of them on the 1010 threes in the test set. Most of those came from the bias of the 3 class being too low. Raising that bias by 3.5 gave 109 errors, 14 of them on 3s: **98.6%** of test 3s correct. With a transfer set of only 7s and 8s, the student made 47.3% errors, falling to 13.2% after lowering the 7 and 8 biases by 7.6.

```figure
mythical-three
```

One honest caveat: the bias offsets were chosen to optimise performance on the test set. It is a demonstration of what the soft targets contain, not a fair test score.

### Speech recognition

This is the result that made people pay attention, because it was a production system: a slightly older version of the Android voice search acoustic model. 8 hidden layers of 2560 ReLU units, a softmax over 14,000 HMM states, about 85M parameters, trained on about 2000 hours of English (about 700M examples). They trained 10 copies with different random starts, then distilled the ensemble into one model of the same size, trying T in {1, 2, 5, 10} with a relative weight of 0.5 on the hard-target loss.

| System | Test frame accuracy | Word error rate |
|---|---|---|
| Baseline | 58.9% | 10.9% |
| 10× ensemble | 61.1% | 10.7% |
| **Distilled single model** | **60.8%** | **10.7%** |

```figure
speech-results
```

More than 80% of the ensemble's frame-accuracy gain moved into the single model, and the word error rate matched the ensemble's. The paper compares this with related work that distilled at T = 1 on unlabelled data and closed only 28% of the gap between a large and a small model.

### Soft targets as a regulariser

To show how much information soft targets carry, the authors trained the same 85M-parameter speech model on only **3%** of the data (about 20M examples).

| System and training set | Train frame accuracy | Test frame accuracy |
|---|---|---|
| Baseline, 100% of data | 63.4% | 58.9% |
| Baseline, 3% of data | 67.3% | 44.5% |
| **Soft targets, 3% of data** | 65.4% | **57.0%** |

```figure
three-percent
```

With hard labels the model overfit badly and needed early stopping at 44.5%. With soft targets from a model trained on all the data, it simply converged at 57.0%, about 2 points short of the full-data model, without early stopping.

### Specialists on JFT

JFT is an internal Google dataset of 100M images with 15,000 labels. The baseline model had trained for about six months; an ensemble was out of the question. Instead the authors trained **specialists**: each one starts from the generalist's weights and focuses on a cluster of classes the generalist confuses (for example bridges, suspension bridges and viaducts), with all other classes lumped into one "dustbin" class. Clusters came from K-means on the covariance of the generalist's predictions, so no labels were needed to find them. Each specialist trained in days, independently of the others.

```figure
specialists
```

| System | Conditional test accuracy | Test accuracy |
|---|---|---|
| Baseline | 43.1% | 25.0% |
| + 61 specialist models (300 classes each) | 45.9% | 26.1% |

That is a 4.4% relative gain in top-1 accuracy, and the gain grew with the number of specialists covering a class. The authors say plainly that they had not yet distilled the specialists back into one net. The specialists also differ from a mixture of experts (Part 7): there is no learned gate during training, so they parallelise trivially.

## Limits and what came after

- **Temperature and weights are hyper-parameters.** The paper gives no universal T. MNIST used 20, small students preferred 2.5 to 4, speech tried 1 to 10.
- **The student still needs a teacher worth copying,** and a transfer set that covers the inputs you care about. The 3s experiment works because the other digits' soft targets describe 3s.
- **Same-size students.** In the speech result the student is as big as each ensemble member. Distillation doesn't promise a 10× smaller model with the same accuracy; how much you can shrink depends on the task.

What came after is most of applied model compression. **DistilBERT** distilled BERT into a smaller Transformer for classification and embeddings. Many small open LLMs are trained partly on the outputs of larger models. For generation, the common modern form is **sequence-level distillation**: have a strong model write answers to many prompts, then fine-tune a small model on those answers. That is distillation with hard targets from a teacher, which loses the soft distribution but needs only API access. When you have the teacher's logits, you can still use the paper's soft loss per token.

## What it means when you build

- **Distil to cut inference cost.** If a big model is accurate enough but too slow or expensive per request, a distilled student is often the cheapest fix. It stacks with **quantization**: distillation shrinks the architecture, quantization shrinks the numbers.
- **Keep the teacher's probabilities, not just its answers.** If you label data with a big model, save the full distribution (or the top-k logprobs). Soft labels carry far more per example than the argmax.
- **Fewer labels go further.** The 3% experiment means a good teacher can make a small, cheaply labelled transfer set useful. Unlabelled in-domain data can serve as a transfer set too.
- **Check the teacher's licence.** Several commercial model terms forbid using outputs to train competing models. Open-weight models vary as well. Read the terms before you fine-tune on a model's outputs.
- **Calibrate after.** The student's class biases can be off, as the missing-3 experiment shows. Check calibration and per-class accuracy on held-out data.

## Check yourself

1. What does raising the softmax temperature do, and why does the student need it?
2. Why is the soft loss multiplied by T²?
3. The student is trained at T = 4. What temperature does it use in production?
4. In what limit does distillation become logit matching, and why might a lower T be better for a small student?
5. How could the MNIST student get 98.6% of 3s right without ever seeing a 3?
6. You want a small chatbot model and only have API access to a large one. What kind of distillation can you do, and what do you lose?

*Answers:* (1) It flattens the distribution, so the tiny probabilities on wrong classes become large enough to affect the loss and teach similarity structure. (2) Its gradients scale as 1/T², so without it the soft loss fades relative to the hard loss as T rises. (3) T = 1. (4) When T is large compared with the logits (and logits are zero-meaned); a lower T ignores very negative logits, which are noisy and hard for a small model to fit. (5) The soft targets for other digits, such as 2s, 5s and 8s that look a bit like 3s, describe what a 3 looks like; only the 3 class's bias needed fixing. (6) Sequence-level distillation: fine-tune on the large model's generated outputs. You lose the soft distribution over alternatives, and you must check the licence.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 7: Mixture of Experts](/blog/paper-mixture-of-experts) · [Part 9: InstructGPT](/blog/paper-instructgpt) →
