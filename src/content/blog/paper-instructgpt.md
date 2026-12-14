---
title: InstructGPT, animated: how RLHF turns a base model into an assistant
date: 2026-12-14
tag: Papers
part: 9
minutes: 17
summary: The 2022 OpenAI paper behind ChatGPT, explained with animations. Supervised fine-tuning, a reward model trained on rankings, PPO with a KL penalty, the alignment tax, and why a 1.3B model beat 175B GPT-3.
---

*Part 9 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Ouyang et al., OpenAI, NeurIPS 2022 · [arXiv 2203.02155](https://arxiv.org/abs/2203.02155)*

Every chat model you have used went through some version of this paper's recipe. It explains why Hugging Face lists a "base" and an "instruct" version of most models, and why a small set of human judgements can matter more than a hundred times more parameters. Below is an animated walkthrough, then the theory step by step with a small NumPy version of the reward-model loss.

```presentation
```

## The paper in one paragraph

GPT-3 is trained to predict the next token of internet text, which is not the same as doing what a user asks. The authors fine-tune it in three steps. (1) **SFT**: labellers write good answers to about 13k prompts and GPT-3 is fine-tuned on them. (2) **Reward model**: labellers rank 4 to 9 model outputs per prompt for about 33k prompts, and a 6B model learns to give the preferred output a higher score. (3) **PPO**: the SFT model is optimised with reinforcement learning to maximise that score on about 31k prompts, with a penalty for drifting away from the SFT model. Mixing in some ordinary pre-training gradients (**PPO-ptx**) keeps it from forgetting public NLP skills. The result, **InstructGPT**, is preferred by labellers over GPT-3 even at 1.3B parameters against 175B.

## The problem: the objective is misaligned

The paper's framing is simple. The language-modelling objective, "predict the next token on a webpage from the internet", is different from the objective "follow the user's instructions helpfully and safely". So the authors call it **misaligned**. In practice that shows up as models that make up facts, produce biased or toxic text, or ignore the instruction.

```figure
misalignment
```

The prompt above is the one in the paper's Figure 2. The two completions are my illustration of the typical behaviour: to a base model, an instruction looks like the start of a document, and the most likely continuation of "Explain X to a 6 year old." on the web is often another line just like it.

The paper uses the "helpful, honest, harmless" framing from Askell et al. (2021). Helpful means following the instruction, and also inferring intent from a few-shot prompt or a pattern like `Q: …\nA:`. Honest is measured as truthfulness, through hallucination rates and TruthfulQA. Harmless is measured through proxies: is the output inappropriate for a customer assistant, does it denigrate a protected class, does it contain sexual or violent content.

## The theory, step by step

```figure
three-steps
```

### 0. The data and the people

Most training prompts came from the OpenAI API Playground: real prompts that customers sent to early instruction-following models, with personal information filtered out and at most 200 prompts per customer. Labellers also wrote prompts to bootstrap the first models. The mix is nothing like a public NLP benchmark:

| Use case (paper's Table 1) | Share |
|---|---|
| Generation | 45.6% |
| Open QA | 12.4% |
| Brainstorming | 11.2% |
| Chat | 8.4% |
| Rewrite | 6.6% |
| Summarization | 4.2% |
| Classification | 3.5% |
| Other | 3.5% |
| Closed QA | 2.6% |
| Extract | 1.9% |

```figure
prompt-data
```

The labelling was done by **about 40 contractors** hired through Upwork and Scale AI, chosen with a screening test on how well they spotted and handled sensitive content. Training labellers agreed with each other 72.6% of the time. The data is over 96% English.

### 1. Supervised fine-tuning (SFT)

For each prompt, a labeller writes the answer they would want to see. GPT-3 is then fine-tuned on those (prompt, answer) pairs with the ordinary next-token loss:

```
loss_SFT = − Σ_t log π(answer_t | prompt, answer_<t)
```

The SFT set had 12,725 training prompts: 11,295 written by labellers and 1,430 from API customers. They trained for 16 epochs with cosine learning-rate decay and residual dropout 0.2. One detail I like: validation loss started overfitting after one epoch, but more epochs still improved the reward-model score and human ratings. Validation loss is not the metric you care about here.

```figure
sft
```

SFT alone already gives a big jump. But writing answers is slow, and a labeller can only write one answer per prompt. Judging answers is cheaper, and that is what the next step uses.

### 2. The reward model: from rankings to pairs

For each prompt the model produces between **K = 4 and K = 9** outputs, and a labeller ranks them from best to worst. A ranking of K items contains **K choose 2** ordered pairs, so one labelling task yields 6 to 36 comparisons.

```figure
rank-to-pairs
```

The reward model (RM) is a 6B GPT-3 with the final unembedding layer replaced by a single scalar output: it reads a prompt x and a completion y and returns r(x, y). For each pair, y_w is the preferred completion and y_l the other one. The loss is the paper's Equation 1:

```
loss(θ) = − 1/C(K,2) · E_(x, y_w, y_l) [ log σ( r_θ(x, y_w) − r_θ(x, y_l) ) ]
```

σ(r_w − r_l) is the model's probability that a labeller prefers y_w. This is the Bradley-Terry model of paired comparisons, the same idea behind Elo ratings in chess. The loss is low when the winner's score is well above the loser's, and high when the order is wrong.

```figure
reward-loss
```

Two details in the paper are worth knowing:

- **Batch by prompt, not by pair.** The comparisons from one ranking are highly correlated. When the authors shuffled all pairs into one dataset, the RM overfit after a single pass. Putting all C(K,2) pairs of a prompt in the same batch element fixed this, and it is cheaper: one forward pass per completion instead of one per pair.
- **Only differences matter.** Adding a constant to every reward doesn't change the loss. So before RL they add a bias so that labeller demonstrations score 0 on average.

They used 6B reward models only. 175B RM training could be unstable, which made it less suitable as the value function in RL. The RM set had 33,207 training prompts (6,623 from labellers, 26,584 from customers).

Here is the loss for one ranking, in NumPy. It runs as is:

```python
import numpy as np
from itertools import combinations

def log_sigmoid(z):
    return -np.logaddexp(0.0, -z)              # stable log(sigmoid(z))

def rm_loss(rewards, ranking):
    """rewards: RM score per completion. ranking: completion ids, best first."""
    pairs = list(combinations(ranking, 2))     # K choose 2, winner comes first
    diffs = np.array([rewards[w] - rewards[l] for w, l in pairs])
    return -log_sigmoid(diffs).mean(), len(pairs)   # mean = the 1/(K choose 2) in Eq. 1

# One prompt, K = 4 completions A..D. The labeller ranked D > C > A > B.
ranking = ["D", "C", "A", "B"]

good = {"A": 0.1, "B": -1.0, "C": 0.9, "D": 1.8}   # RM agrees with the labeller
bad  = {"A": 0.4, "B":  1.2, "C": -0.3, "D": -0.8} # RM disagrees

for name, r in [("agrees", good), ("disagrees", bad)]:
    loss, n = rm_loss(r, ranking)
    print(f"RM {name:9s}: {n} pairs, loss = {loss:.3f}")

# Shifting every reward by a constant changes nothing (why the paper adds a bias
# afterwards so labeller demonstrations score 0 on average).
shifted = {k: v + 5.0 for k, v in good.items()}
print("shift-invariant:", np.isclose(rm_loss(good, ranking)[0], rm_loss(shifted, ranking)[0]))

for K in range(4, 10):
    print(K, "outputs ->", K * (K - 1) // 2, "pairs")
```

Output:

```
RM agrees   : 6 pairs, loss = 0.228
RM disagrees: 6 pairs, loss = 1.423
shift-invariant: True
4 outputs -> 6 pairs
5 outputs -> 10 pairs
6 outputs -> 15 pairs
7 outputs -> 21 pairs
8 outputs -> 28 pairs
9 outputs -> 36 pairs
```

In a real RM, `rewards` comes from a forward pass of the network, and the gradient of this loss flows back into it.

### 3. PPO against the reward model

Now the reward model stands in for the labellers. The policy starts as the SFT model. For each API prompt it writes a response, the RM scores it, and PPO updates the policy. The paper treats this as a bandit: one prompt, one response, one reward, then the episode ends.

```figure
ppo-loop
```

The catch is that the RM is a learned proxy, trained on outputs from the SFT model. Push the policy far enough and it finds outputs that the RM scores highly but people don't like: reward hacking, or over-optimisation of the RM. The paper's guard is a **per-token KL penalty** against the frozen SFT model, subtracted from the reward:

```
reward(x, y) = r_θ(x, y) − β · log( π_RL(y | x) / π_SFT(y | x) )        β = 0.02
```

The log ratio is summed over the tokens of y. Every token the policy makes more likely than the SFT model did costs a little reward, so the policy can only move as far as the gain in RM score justifies.

```figure
kl-leash
```

The curves in that figure are my illustration of the idea, not data from the paper. The paper's own evidence is in the appendix: raising β to fix other problems cost a lot of validation reward.

Other settings from the appendix: 256k episodes over about 31k unique prompts, batch size 512, PPO clip ratio 0.2, sampling temperature 1, and a 6B value function initialised from the 6B RM. The same 6B RM was used for the 1.3B, 6B and 175B policies.

### 4. PPO-ptx and the alignment tax

Plain PPO made the model worse than GPT-3 on several public NLP datasets: SQuAD, DROP, HellaSwag and WMT 2015 French to English. The paper calls a cost like this an **alignment tax**: you pay capability to get alignment, and a high tax gives people a reason to skip alignment.

The fix is to mix ordinary language-modelling gradients on GPT-3's pre-training data into the PPO updates. The full objective is the paper's Equation 2:

```
objective(φ) = E_(x,y)~π_RL [ r_θ(x, y) − β · log( π_RL(y|x) / π_SFT(y|x) ) ]
             + γ · E_x~D_pretrain [ log π_RL(x) ]
```

With γ = 0 this is "PPO". With γ = 27.8 (and 8 times more pre-training examples than RL episodes) it is "PPO-ptx", which the paper calls InstructGPT.

```figure
objective-ptx
```

PPO-ptx reduced the regressions on every dataset and even beat GPT-3 on HellaSwag, but it still lagged GPT-3 on DROP, SQuADv2 and translation. It did this without lowering labeller preference. Raising the KL coefficient instead lost a lot of validation reward and never fully recovered DROP and SQuAD.

## Results

The main metric is human preference on prompts from customers who were not in the training data.

```figure
preference-results
```

| Comparison | Result |
|---|---|
| 1.3B InstructGPT vs 175B GPT-3 | InstructGPT preferred, with over 100× fewer parameters |
| 175B InstructGPT vs 175B GPT-3 | preferred 85 ± 3% of the time |
| 175B InstructGPT vs few-shot-prompted 175B GPT-3 | preferred 71 ± 4% |
| 175B InstructGPT vs GPT-3 fine-tuned on FLAN / T0 | preferred 78 ± 4% / 79 ± 4% |
| Win rate against 175B SFT: InstructGPT / FLAN / T0 | 73.4% / 29.8% / 26.8% (± 2%) |
| Hallucination on closed-domain tasks | 21% vs 41% for GPT-3 |
| TruthfulQA, truthful and informative | about twice as often as GPT-3 |
| Toxic outputs on RealToxicityPrompts, "be respectful" prompt | about 25% fewer than GPT-3 |
| Bias (Winogender, CrowS-Pairs) | no significant improvement |
| RM accuracy on held-out labeller groups vs own group | 69.6 ± 0.9% vs 72.4 ± 0.4% |

```figure
truth-toxicity-bias
```

A few results I found more interesting than the headline:

- **Held-out labellers agree.** Labellers who wrote no training data preferred InstructGPT at about the same rate as the training labellers, so the model is not just fitting forty people's quirks.
- **Public NLP datasets miss the point.** GPT-3 fine-tuned on FLAN or T0 (about a million examples each) beat plain GPT-3 but lost to the SFT baseline. Classification and QA are only about 18% of real API use. Open-ended generation and brainstorming are about 57%.
- **It generalised beyond its data.** Non-English and code prompts were rare in fine-tuning, yet InstructGPT could follow instructions in other languages (often answering in English) and answer questions about code. The paper shows this qualitatively, with no numbers.
- **Toxicity depends on the instruction.** The advantage only appears when the prompt asks for a respectful answer. Without that, it is about the same as GPT-3. When asked for toxic output, it is more toxic than GPT-3.
- **Alignment is cheap.** Training the 175B SFT model took 4.9 petaflop/s-days and the 175B PPO-ptx model 60, against 3,640 for pre-training GPT-3.

## Limits

```figure
limits
```

- **It follows harmful instructions.** The authors call this perhaps the greatest limitation. Training put helpfulness to the user first; asked to be maximally biased, InstructGPT is more toxic than GPT-3 of the same size.
- **Simple mistakes.** It accepts false premises ("Why is it important to eat socks after meditating?" gets a list of theories), hedges simple questions, and gets worse when an instruction has several constraints. The authors suspect the hedging comes from labellers rewarding epistemic humility.
- **Aligned to whom.** The model is aligned to about 40 labellers (mostly English-speaking, in the US or Southeast Asia), to the researchers who wrote their instructions, and to the API customers whose prompts were used. Most comparisons were labelled by one person. The paper says plainly that this is not "human values".

## What came after (later work, not in the paper)

- **ChatGPT** (late 2022) was trained with the same recipe, applied to dialogue.
- **DPO** (Rafailov et al., 2023) showed you can skip the explicit reward model and PPO. It trains the policy directly on the same preference pairs (y_w, y_l) with a classification-style loss, keeping an implicit KL constraint to a reference model. It is much simpler to run, and many open models use it or its variants.
- RLAIF and Constitutional AI replace some human labels with model judgements. Reward models are also used today to filter and re-rank samples (best-of-n), not just for RL.

## What it means when you build

- **Base vs instruct.** A base model continues text; an instruct or chat model has been through SFT and preference tuning. Use the instruct version for apps. Use the base version if you plan to do your own fine-tuning or want raw completion.
- **Data quality beats size.** About 13k demonstrations and 33k ranked prompts made a 1.3B model beat a 175B one. If your fine-tune is bad, look at the data before you reach for a bigger model.
- **Rank, don't score.** If you collect human feedback in your product (thumbs, A/B choices), pairwise or ranked judgements are more consistent than 1 to 10 scores, and they are exactly what reward models and DPO consume.
- **The KL guardrail is a general pattern.** Whenever you optimise against a learned or proxy metric (a reward model, an LLM judge, click-through), constrain how far you move from a known-good baseline, or the optimiser will find the metric's blind spots.
- **Watch for an alignment tax.** Fine-tuning for one behaviour can cost you general skills. Keep a small regression suite of general tasks and, if needed, mix general data back in, as PPO-ptx does.
- **Tooling.** Hugging Face TRL implements every stage: `SFTTrainer`, `RewardTrainer` (the pairwise loss above), `PPOTrainer` and `DPOTrainer`.

## Check yourself

1. Name the three steps and the data each one needs.
2. Why do labellers rank outputs instead of giving each one a score?
3. A labeller ranks 6 outputs. How many training pairs is that, and why are they kept in one batch element?
4. Write the reward-model loss. What happens to it if you add 10 to every reward?
5. What is the KL penalty for, and what would you expect without it?
6. What is the alignment tax and how does PPO-ptx reduce it?

*Answers:* (1) SFT: written demonstrations; RM: rankings of K outputs; PPO: prompts only, no labels. (2) Comparisons are easier and more consistent between people, and one ranking gives many pairs. (3) 15 pairs; they are correlated, so shuffling them separately made the RM overfit, and one batch element needs only one forward pass per completion. (4) −log σ(r_w − r_l); unchanged, only differences matter. (5) It keeps the policy close to the SFT model, where the RM is reliable; without it the policy over-optimises the RM (reward hacking). (6) Lost performance on public NLP tasks after RLHF; PPO-ptx adds pre-training log-likelihood gradients to the PPO updates.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 8: Knowledge distillation](/blog/paper-knowledge-distillation) · [Part 10: Chain of thought](/blog/paper-chain-of-thought) →
