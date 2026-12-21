---
title: I built a study mentor that only answers from my notes. It broke six times.
date: 2026-12-21
tag: LLMs & Agents
minutes: 9
summary: A local RAG mentor over my BITS NLP class notes, on a 1B model with no GPU and no API key. Each version failed in a new way, from an invented due date to a flipped fact. Here is what broke, what fixed it, and the code.
---

I asked a small LLM: "Should I start with agentic RAG for my project?" It told me to try "agnostic RAG (Relative Advantage Grid)".

So I gave it my class notes: 40,848 words of my BITS NLP Applications notes, six sessions. The model is `llama3.2:1b` with `nomic-embed-text` for embeddings, both running in Ollama on my laptop's CPU. No GPU, no API key. It took six versions to get a mentor I trust, and each version failed in a way I didn't expect. The walkthrough below shows the real outputs of every version.

```presentation
```

## What a RAG mentor is

**RAG** (retrieval-augmented generation) means: before the model answers, your code searches your own documents and pastes the best matches into the prompt. The model then answers from those passages instead of from memory. For a study mentor that is exactly the point. My notes know that the mid-sem is closed book; no public model does.

The pipeline:

1. Split the notes at `##`/`###` headings into chunks of about 120 words, so one chunk holds one idea.
2. Embed every chunk once with `nomic-embed-text` and cache the vectors.
3. Embed the question with the same model. (Different models give vectors in different spaces, and the similarity scores mean nothing.)
4. Take the top 4 chunks by cosine similarity.
5. Give them to the LLM and ask for an answer.

That is v1. It took an evening. The rest of this post is about why v1 is not enough.

## What broke, version by version

| Version | Change | What happened |
|---|---|---|
| bare model | no retrieval | "RAG" = "Relative Advantage Grid"; generic exam tips about "data structures, algorithms" |
| v1 | retrieval + "answer only from the notes", cutoff 0.55 (a guess) | "When is assignment 2 due?" (not in my notes) → "due in two weeks." The bare model had said it didn't know. RAG made it **more** confident. |
| v2 | logged real scores, cutoff 0.72; word-overlap check | due date fixed. New bug: "Is the mid-sem open book?" → "Yes". My notes say closed. The check passed it because "open book" is in my notes, for the end-sem. |
| v3 | model must quote its evidence, code checks the quote | right evidence, but the model refused to explain: "illegal to use copyrighted material". They are my own notes. |
| v4 | prompt reframed: "rewrite a line from the student's own notes" | explanations came back; evidence picks still weak |
| v5 | model picks the evidence sentence by number | worse. It kept picking #2 (position bias). |
| v6 | code ranks sentences and copies the top 2; model only rephrases; guard checks the rephrase against the evidence | right evidence on all 4 questions, nothing invented |

## The three fixes that mattered

### 1. A relevance gate from real scores

My on-topic questions scored 0.77 to 0.80 against their best chunk. The off-topic one (the assignment due date) scored 0.67. My guessed cutoff of 0.55 let it through, and the model filled the gap with an invented answer. A cutoff in the gap, 0.72, fixed it:

```python
if best < MIN_SCORE:   # 0.72; guard in code, not only in the prompt
    answer = "Not in your notes. Closest match scored only %.2f, so I won't guess." % best
```

Four questions is not a calibration. The number depends on the embedding model and the notes, so set yours from your own in-scope **and** out-of-scope questions.

### 2. Evidence first, copied by code

With a 1B model, letting the model choose or type out the evidence failed twice: it mis-copied quotes, and when it picked by number it kept picking #2. Cosine similarity picked better. So in v6 the model never touches the evidence:

```python
cands = [(i + 1, x) for i, (_, c) in enumerate(hits) for x in sentences(c["text"])]
qv = embed([question], "query")[0]
sv = embed([x for _, x in cands], "doc")
top = [cand for cand, _ in sorted(zip(cands, sv), key=lambda z: -cosine(qv, z[1]))[:3]]
best = top[:2]                       # the evidence IS the top-ranked sentences
quote = " ".join(x for _, x in best)
```

The student always sees the evidence and the session it came from. The model's rephrase is shown under it, if it survives the guard.

### 3. A guard on the rephrase

```python
def grounded(answer, evidence):
    tok = lambda t: re.findall(r"[a-z0-9]+(?:\.[0-9]+)?", t.lower())
    ctx = set(tok(evidence))
    words = [w for w in tok(answer) if w not in STOP and len(w) > 2]
    numbers = re.findall(r"\d+(?:\.\d+)?", answer)
    polarity = {"not", "no", "never", "yes", "open", "closed", "always", "cannot"}
    if any(n not in ctx for n in numbers) or any(w in polarity and w not in ctx for w in tok(answer)):
        return 0.0
    return sum(w in ctx for w in words) / max(len(words), 1)
```

If less than 60% of the rephrase's key words are in the evidence, or it adds a number or a yes/no the evidence doesn't have, the rephrase is dropped. An early version left "not" in the stopword list, so "Mid-sem is **not** closed book" would have passed. Negations have to count.

This is the guard's best moment. For "Should I start with agentic RAG?", the evidence was the professor's rule: *naive first, graph if you need relationships, agentic only if nothing else gives good results*. The model's rephrase said: "You should start with agentic RAG for your project." Only 39% of its key words were in the evidence. Blocked. I got the rule instead.

## Final run

| Question | Bare 1B model | RAG v1 | RAG v6 |
|---|---|---|---|
| Is the mid-sem open book? | generic tips | pasted the note | "Mid-sem is closed book (30%), end-sem is open book (35%)." with its session |
| Why can a correct answer get faithfulness 0? | made up | garbled | the right line from my notes (rephrase dropped) |
| When is assignment 2 due? (not in notes) | "not aware" | "due in two weeks" | "Not in your notes. Closest match scored only 0.67, so I won't guess." |
| Should I start with agentic RAG? | "Relative Advantage Grid" | not run | bad advice blocked, rule shown |

## Honest limits

- 4 questions, one run per version, temperature 0. This is a debugging log, not a benchmark.
- The guard is word overlap. It catches negations and yes/no flips, but it would still pass two facts swapped around ("mid-sem open, end-sem closed"). An NLI model or an LLM judge is the next step, as is a cross-encoder reranker for picking evidence.
- With a 1B model the guard drops most rephrases, so the mentor is mostly "find the right line and show it". For exam prep from my own notes, that's what I want.

## If you build one

1. Set your relevance cutoff from real in-scope and out-of-scope questions, not a guess.
2. Show the evidence first, then the answer.
3. Put guards in code. A prompt rule is a request, not a guarantee.
4. Small model? Let embeddings choose. Let the LLM only phrase.

RAG isn't "add a vector DB". It's deciding what the model is not allowed to do.
