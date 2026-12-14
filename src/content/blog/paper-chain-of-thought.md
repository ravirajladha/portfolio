---
title: Chain-of-thought prompting, animated: how worked examples make LLMs reason
date: 2026-12-14
tag: Papers
part: 10
minutes: 15
summary: The 2022 paper that showed a prompt with worked examples can more than triple an LLM's maths score. Standard vs chain-of-thought prompts, why it only works in big models, the ablations that explain it, and what it means for cost, latency and parsing in production.
---

*Part 10 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Wei et al., Google Brain, NeurIPS 2022 · [arXiv 2201.11903](https://arxiv.org/abs/2201.11903)*

This is the paper behind "let's think step by step" and, a few steps later, behind the reasoning models that think before they answer. Its method fits in one sentence: put the working, not just the answer, into your few-shot examples. The interesting part is everything around that sentence. It only works in large models, the reasons it works can be tested, and it changes what you pay for and what you parse when you build on an LLM.

```presentation
```

## The paper in one paragraph

Few-shot prompting means showing a model a handful of question → answer examples and then a new question. It works well for simple tasks and badly for multi-step reasoning, and making the model bigger hardly helps. The authors change the examples to question → **chain of thought** → answer, where the chain of thought is a few sentences of working written in plain language. The model copies the format and writes its own working before its answer. With eight such examples and no fine-tuning, PaLM 540B goes from 17.9% to 56.9% on GSM8K, a set of grade-school maths word problems, which beat the best fine-tuned system at the time. The effect only appears in models of roughly 100B parameters and up. Below that, chain of thought doesn't help and often hurts.

## The problem: scale didn't fix reasoning

By 2021 bigger language models were better at almost everything. Multi-step reasoning was the exception. The paper cites Rae et al. (2021) for this and shows it on GSM8K: with standard prompting, PaLM at 8B, 62B and 540B parameters solves 4.9%, 9.6% and 17.9% of problems. The best result then, 55%, came from a GPT-3 fine-tuned on GSM8K's training set plus a separately trained verifier.

```figure
flat-scaling
```

Two ideas were already around. Models could be trained or fine-tuned to produce a natural-language rationale before the answer (Ling et al. 2017, Cobbe et al. 2021), which works but needs a large set of hand-written rationales for each task. And few-shot prompting (GPT-3) needs no training at all, but it was poor at reasoning and its scaling curve on these tasks was flat. The paper combines the two: few-shot prompting, where each example carries a rationale.

## The theory, step by step

### 1. Standard prompting vs chain-of-thought prompting

Here is the paper's Figure 1. A standard prompt shows a question and its answer, then asks a new question. The model is asked to produce the answer directly:

```figure
standard-prompt
```

The model writes "The answer is 27." The right answer is 23 − 20 + 6 = 9. Now the same prompt, except the example answer includes the working:

```figure
cot-prompt
```

The model copies the pattern: 23 − 20 = 3, 3 + 6 = 9, "The answer is 9." Nothing else changed. The model, the weights, the decoding (greedy) and the question are the same.

The full prompt in the paper has eight such examples for maths, written by the authors without tuning, and the same eight are used for every maths benchmark except the multiple-choice one. As a template:

```
Q: <example question 1>
A: <step> <step> <step>. The answer is <answer 1>.
...                                     (8 exemplars)
Q: <new question>
A:                                      ← the model writes steps, then "The answer is ..."
```

### 2. Why it might help

The paper argues for four properties:

1. **Decomposition.** A multi-step problem becomes a sequence of one-step problems, each of which the model can already do.
2. **Variable computation.** A Transformer does a fixed amount of work per token. More tokens before the answer means more computation, and harder problems naturally get longer chains.
3. **Interpretability.** You can read where the reasoning went wrong. The authors are careful here: the chain suggests how the model got its answer, it does not fully describe what the network computed.
4. **No training.** Any large enough off-the-shelf model can do it from a few examples in the prompt.

The first two are hypotheses. Section 5 below shows the ablations that test them.

### 3. It only works in big models

The authors ran the same prompts on three families: LaMDA (422M to 137B), GPT-3 (350M to 175B; the paper uses the InstructGPT-era `text-*-001` and `text-davinci-002` models) and PaLM (8B, 62B, 540B). On GSM8K:

```figure
emergence
```

For every family, chain of thought (gold) is flat or *below* standard prompting (grey) for small models, then climbs steeply at the largest sizes. The paper calls it an **emergent ability** of scale: it doesn't show up gradually, it appears at around 100B parameters.

Small models don't fail silently. They write fluent chains that don't hold together, and that makes them worse than just guessing an answer. LaMDA 420M drops from 2.6% to 0.4%, GPT-3 6.7B from 4.0% to 2.4%.

```figure
fluent-but-wrong
```

The authors also read chains by hand. For LaMDA 137B on GSM8K, of 50 problems it got right, 48 had a logically and mathematically correct chain and 2 reached the right answer by coincidence. Of 50 it got wrong, 46% had chains that were almost correct (a calculator error, a symbol mapping error, or one missing step) and 54% had major errors of understanding or coherence. Comparing PaLM 62B with 540B, scaling fixed a large share of the one-step-missing and semantic errors.

That error profile suggested a cheap fix: let Python do the arithmetic. Running each equation in the generated chain through an external calculator (post hoc, with `eval`) lifts PaLM 540B from 56.9% to 58.6% on GSM8K and LaMDA 137B from 14.3% to 17.8%. That is an early version of what tool use does now.

### 4. A runnable example: build the prompt, parse the answer

The part of chain of thought you write as an engineer is the prompt and the parser. The model's reasoning is free text, so you parse only the fixed answer line. This runs as is with plain Python:

```python
import re

EXEMPLARS = [
    ("Roger has 5 tennis balls. He buys 2 more cans of tennis balls. "
     "Each can has 3 tennis balls. How many tennis balls does he have now?",
     "Roger started with 5 balls. 2 cans of 3 tennis balls each is 6 tennis balls. "
     "5 + 6 = 11.",
     "11"),
    ("The cafeteria had 23 apples. If they used 20 to make lunch and bought 6 more, "
     "how many apples do they have?",
     "The cafeteria had 23 apples originally. They used 20 to make lunch. "
     "So they had 23 - 20 = 3. They bought 6 more apples, so they have 3 + 6 = 9.",
     "9"),
]

def build_prompt(question, exemplars=EXEMPLARS):
    """Few-shot chain-of-thought prompt: Q, reasoning, then a fixed answer line."""
    parts = [f"Q: {q}\nA: {steps} The answer is {ans}.\n" for q, steps, ans in exemplars]
    parts.append(f"Q: {question}\nA:")
    return "\n".join(parts)

# "The answer is 1,234.5" -> captures "1,234.5". Allows a sign, $ and thousands separators.
ANSWER = re.compile(r"the answer is\s*\$?\s*(-?[\d,]*\.?\d+)", re.IGNORECASE)

def parse_answer(response):
    """Return the number after the LAST 'The answer is', or None. Ignore the reasoning."""
    # stop at the first new exemplar the model may have started writing on its own
    response = response.split("\nQ:")[0]
    hits = ANSWER.findall(response)
    if not hits:
        return None
    num = hits[-1].replace(",", "")
    value = float(num)
    return int(value) if value.is_integer() else value

if __name__ == "__main__":
    print(build_prompt("A shop had 15 pens. It sold 7 and got 4 more. How many pens now?"))
    print("---")
    samples = [
        "The shop had 15 pens. 15 - 7 = 8. 8 + 4 = 12. The answer is 12.",
        "First 15 - 7 = 8, then 8 + 4 = 12. the answer is $1,200.50 total.",
        "I think the answer is 3... wait, 15 - 7 + 4 = 12. The answer is 12.\nQ: next question...The answer is 99.",
        "15 - 7 + 4 = 12 pens.",   # no fixed answer line: treat as a failure, don't guess
    ]
    for s in samples:
        print(repr(parse_answer(s)))
```

The parser prints `12`, `1200.5`, `12` and `None`. The third sample is the one that matters in practice: the model changes its mind mid-chain and then keeps going into an invented next question. Taking the **last** answer line before any new `Q:` gets 12, not 3 or 99. The fourth returns `None` rather than grabbing the last number in the text. A missing answer line is a failure you want to count, not hide.

### 5. Ablations: what actually does the work

If chain of thought helps, is it because of the steps, or because of something simpler? The paper tests three alternatives on LaMDA 137B (and PaLM 540B in Figure 5):

- **Equation only.** The model writes just the equation, then the answer. If chain of thought is really "write the maths down", this should work as well.
- **Variable compute only.** The model writes a string of dots as long as the equation would be, then the answer. This gives it the extra tokens, so the extra computation, without any content.
- **Reasoning after the answer.** The chain comes after the answer. If the benefit were just "the examples remind the model of relevant knowledge", this would still help.

```figure
ablations
```

On GSM8K all three stay at the baseline: 5.4%, 6.4% and 6.1% against 6.5% for standard prompting, while chain of thought gets 14.3%. The conclusions: extra tokens alone are not the reason, the order matters (reasoning has to come *before* the answer, so the answer can depend on it), and natural language matters. Equation only does help on easier one- or two-step datasets, where the equation is easy to read off the question. The paper's example of where it fails: "In the second 20 minutes, he scores 25% more points" becomes `(4 + 20 * 0.25) = 6` as an equation, while the chain works out 4 × 1.25 = 5 and a total of 9.

### 6. Robustness: is this just one good prompt?

Prompting results are notoriously fragile; the paper cites GPT-3 on SST-2 ranging from 54.3% to 93.4% just by reordering examples. So the authors had two other co-authors write chains for the same eight questions, wrote a deliberately concise version, and sampled three sets of eight exemplars from GSM8K's own crowd-written solutions.

```figure
robustness
```

Every variant beats standard prompting by a wide margin on GSM8K. Results also held across exemplar orders and numbers of exemplars, and the GSM8K-sampled exemplars worked on the other maths datasets too, so the examples don't need to come from the test distribution. The appendix is honest that wording still matters: on the coin-flip task, annotator A's chains score 99.6% and annotator C's 71.4%, with standard prompting at 50.0%. And one task (reversing a list of five items) was only solved by one of three co-authors' prompts.

### 7. Commonsense and symbolic reasoning

Chain of thought is just language, so it applies beyond maths. On five commonsense benchmarks, PaLM 540B gains on all of them, by very different amounts:

```figure
commonsense
```

The biggest jumps are on tasks with several hops: StrategyQA (implicit multi-step questions like "would a pear sink in water?"), date arithmetic, and sports plausibility, where 95.4% beats the paper's figure of 84% for an unaided sports enthusiast. On CSQA the gain is minimal. One inconsistency to flag: the main text quotes PaLM 540B on StrategyQA as 75.6% against a prior best of 69.4%, while Table 4 in the same version lists 77.8%. I've used the table.

The symbolic tasks are toy problems built to test generalisation. **Last-letter concatenation**: "Lady Gaga" → "ya". **Coin flip**: a coin is heads up, some people flip it, is it still heads up? The exemplars only ever show two words or two flips; the test then uses three and four.

```figure
symbolic-length
```

With two words, PaLM 540B goes from 7.6% to 99.4% on last letters. With four words, which it never saw in an example, standard prompting scores 0.0% and chain of thought 63.0%. On coin flips with four people, standard prompting is at 54.8% (a coin toss) and chain of thought at 90.2%. The chain gives the model a procedure it can run for more steps than the examples showed.

## Results

GSM8K and the other maths benchmarks, accuracy in %, from Tables 1 and 2:

| Model | GSM8K | SVAMP | ASDiv | AQuA | MAWPS |
|---|---|---|---|---|---|
| Prior best (fine-tuned) | 55 | 57.4 | 75.3 | 37.9 | 88.4 |
| LaMDA 137B, standard → CoT | 6.5 → 14.3 | 29.5 → 37.5 | 40.1 → 46.6 | 25.5 → 20.6 | 43.2 → 57.9 |
| GPT-3 175B, standard → CoT | 15.6 → 46.9 | 65.7 → 68.9 | 70.3 → 71.3 | 24.8 → 35.8 | 72.7 → 87.1 |
| Codex, standard → CoT | 19.7 → **63.1** | 69.9 → 76.4 | 74.0 → **80.4** | 29.5 → **45.3** | 78.7 → 92.6 |
| PaLM 540B, standard → CoT | 17.9 → 56.9 | 69.4 → **79.0** | 72.1 → 73.9 | 25.2 → 35.8 | 79.2 → **93.3** |

Commonsense and symbolic, PaLM 540B, standard → CoT (Tables 4 and 5):

| Task | Standard | Chain of thought |
|---|---|---|
| CSQA | 78.1 | 79.9 |
| StrategyQA | 68.6 | 77.8 |
| Date understanding | 49.0 | 65.3 |
| Sports understanding | 80.5 | 95.4 |
| SayCan (robot planning) | 80.8 | 91.7 |
| Last letters, 2 words / 4 words | 7.6 / 0.0 | 99.4 / 63.0 |
| Coin flip, 2 / 4 people | 98.1 / 54.8 | 100.0 / 90.2 |

Two patterns stand out. Gains are largest where the baseline is lowest and the problem has the most steps: GSM8K more than doubles for the largest GPT-3 and PaLM, while on MAWPS's single-step subset (SingleOp) gains are very small or negative. And the gains are not uniform across models: with the same prompts, chain of thought did not help GPT-3 on CSQA or StrategyQA, and LaMDA 137B got worse on AQuA (25.5 → 20.6). The appendix sums it up: chain of thought helps most when the task needs several steps, the model is large, and standard prompting's scaling curve is flat.

## Limits, and what came after

The paper lists its own limitations, and they still apply:

- **It isn't proof of reasoning.** The chain imitates a human thought process. Whether the network is "reasoning" is left open.
- **No guarantee the chain is correct.** Wrong chains can lead to right answers and the other way round.
- **Annotation cost.** Eight examples are cheap. Writing chains for a fine-tuning set is not.
- **Only large models.** That makes it expensive to serve.

The next steps came quickly. These are later papers, not this one:

- **Zero-shot chain of thought** (Kojima et al., 2022) dropped the exemplars entirely: append "Let's think step by step." to the question.
- **Self-consistency** (Wang et al., 2022, which this paper already cites as follow-up work) samples many chains at a non-zero temperature and takes the majority final answer. It trades more tokens for more accuracy.
- **Reasoning models** (OpenAI's o1 in 2024, DeepSeek-R1 in 2025, and others) are trained with reinforcement learning to produce long chains before answering. The "show your work" behaviour moved from the prompt into the weights, and the chain is often hidden or summarised.

Later work also found that a written chain is not always a faithful account of how the model got its answer. The paper's own caution, "a window, not a full account", turned out to be the right framing.

## What it means when you build

- **Use it for multi-step tasks only.** Maths, multi-hop questions, planning, anything where a human would write notes. For lookups, classification and one-step extraction it adds tokens and little accuracy, sometimes none: on single-step SingleOp problems the paper saw tiny or negative changes.
- **Reasoning tokens are output tokens.** You pay for them and you wait for them. A 150-token chain in front of a 5-token answer is 30× the output cost and generation time of the answer alone (my example, not from the paper). With reasoning models you also pay for thinking tokens you may never see. Budget for it, and set a cap where the API offers one.
- **Ask for a fixed final-answer format and parse only that.** "End with: The answer is N." Then extract the last match, as in the snippet above. Never regex the reasoning for numbers, and count a missing answer line as a failure.
- **Give the model a calculator.** The paper's own error analysis found arithmetic slips; an external calculator fixed some of them. Today that's tool calling or code execution.
- **Keep the trace, don't trust it.** Log chains: they are the best debugging signal you have for why an answer went wrong. But a clean chain is not a correctness check. Evaluate final answers against ground truth, and don't show raw chains to users as if they were justification.
- **Test your exemplars.** Different annotators moved coin-flip accuracy from 71.4% to 99.6%. If you write few-shot chains, write a few variants and measure them on a held-out set.
- **Model size matters more than the prompt.** On a small model, chain of thought can make things worse. If you are on a small model and need reasoning, a bigger model, a reasoning model or a tool call is a better lever than a cleverer prompt.

## Check yourself

1. What is the only difference between a standard few-shot prompt and a chain-of-thought prompt?
2. Why do small models get *worse* with chain of thought?
3. The "variable compute only" ablation outputs dots. What hypothesis does it test, and what did it show?
4. Why does "reasoning after the answer" not help, even though the prompt contains the same reasoning?
5. In the symbolic tasks, what does "out of domain" mean and why is that result interesting?
6. You add chain of thought to a support-ticket classifier and cost triples with no accuracy gain. What does the paper predict, and what would you do?

*Answers:* (1) The exemplar answers include the intermediate reasoning steps in natural language before the final answer. (2) They produce fluent but illogical chains, and the final answer follows the bad chain. (3) That the benefit comes from extra tokens, i.e. extra computation. It scored about the same as the baseline, so extra compute alone is not the reason. (4) The answer is generated before the reasoning, so it can't depend on it. (5) The test inputs have more steps (3 or 4 words or flips) than any exemplar (2); chain of thought lets the model carry the procedure further. (6) Classification is a one-step task with little headroom, exactly where the paper saw small or no gains; drop chain of thought, or keep it only for the hard cases you can detect.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part 9: InstructGPT](/blog/paper-instructgpt) · [Back to the index: how the ten fit together](/blog/ai-papers-for-software-engineers) →
