---
title: Byte pair encoding, animated: how text becomes tokens
date: 2026-12-14
tag: Papers
part: 1
minutes: 14
summary: The 2016 paper that gave us subword tokens, explained with animations. Why word vocabularies fail on rare words, the BPE merge loop on the paper's own toy example, joint BPE for names, the real results, and what tokens mean for cost and odd model behaviour today.
---

*Part 1 of my series on [10 AI papers every software engineer should read](/blog/ai-papers-for-software-engineers). Paper: Sennrich, Haddow, Birch, University of Edinburgh, ACL 2016 · [arXiv 1508.07909](https://arxiv.org/abs/1508.07909)*

Before a model reads a single word of your prompt, a tokenizer cuts the text into pieces. That tokenizer is almost always some form of byte pair encoding, and this is the paper that brought it into neural NLP. It is short, the core algorithm is 20 lines of Python, and it explains a lot of things you run into when you build with LLMs: why you are billed per token, and why models can't count the letters in a word.

```presentation
```

## The paper in one paragraph

Neural translation models in 2015 had a fixed vocabulary of 30 000 to 50 000 words. Any other word became UNK, and the usual fix was a back-off dictionary that copied or looked up the source word. The authors replace words with **subword units**: frequent words stay whole and rare words are split into pieces the model already knows. To decide what the pieces are they adapt **byte pair encoding** (BPE), a 1994 compression algorithm: start from characters and keep merging the most frequent adjacent pair. The number of merges sets the vocabulary size, and any word can be written with the result, so the model becomes open-vocabulary. On WMT 2015 English→German and English→Russian the subword models beat the dictionary baseline by up to 1.1 and 1.3 BLEU, and translated rare and unseen words much better.

## The problem: a fixed list of words

A word-level model keeps one embedding per word. That table can't grow forever, so the vocabulary is cut at the most frequent words and everything else maps to one shared UNK token. Translation is an open-vocabulary problem, though: new names, compounds and numbers turn up all the time.

```figure
unk-problem
```

The standard patch was to align each UNK in the output with a source word and then copy that word or look it up in a dictionary. That works for a name like *Obama* between English and German. It breaks when the alphabet changes (*Mirzayeva* has to become *Мирзаева* in Russian) and when one source word maps to several target words or the other way round. With no patch at all, the paper's WUnk system scores **0.0** unigram F1 on words it never saw in training.

The insight is in Section 3. The authors took 100 rare German tokens (outside the 50 000 most frequent) and asked how a human translator would handle them. Most turned out to be translatable from smaller parts:

```figure
rare-words
```

- **Compounds** (56): *Sonnensystem* = *Sonne* + *System*, "solar system".
- **Names** (21): copied, or transliterated when the alphabet differs.
- **Loanwords and cognates** (6): *claustrophobia* → *Klaustrophobie*, regular letter-level changes.
- **Transparent affixes** (5): *sweetish* = *sweet* + *-ish* → *süßlich* = *süß* + *-lich*.

So if the model sees the pieces, it can learn to translate the pieces.

## The theory, step by step

### 1. Words, characters, or something in between

There are two obvious ways to avoid UNK, and both have a cost.

- **Words**: short sequences, but a huge vocabulary, and the long tail is still unknown.
- **Characters**: a tiny vocabulary and nothing is ever unknown, but sequences get much longer. The encoder-decoder's cost grows at least linearly with length, and attention has to link positions that are further apart.

Subword units sit between the two. The paper's Table 1 shows it on the German training data:

```figure
granularity
```

| Segmentation | Tokens | Types (vocabulary) | Unknown tokens in newstest2013 |
|---|---|---|---|
| none (words) | 100 m | 1 750 000 | 1079 |
| characters | 550 m | 3 000 | 0 |
| character bigrams | 306 m | 20 000 | 34 |
| character trigrams | 214 m | 120 000 | 59 |
| BPE | 112 m | 63 000 | 0 |
| BPE (joint) | 111 m | 82 000 | 32 |

BPE makes the text only about 12% longer than whole words, with a vocabulary 28 times smaller and no unknown tokens. (The 32 unknowns for joint BPE are pieces that only occurred on the English side; footnote 10 puts them at 0.05% of test tokens.)

### 2. Learning the merges

BPE learns its vocabulary from data. The paper's version works on a word-frequency dictionary, not on running text, because pairs never cross word boundaries:

1. Split every word into characters and add an **end-of-word symbol**. The paper writes it as `·` in its figure and `</w>` in the code. It lets the tokenizer tell *est* at the end of *newest* from *est* inside *establish*, and lets you rebuild the original words.
2. Count every pair of adjacent symbols, weighted by how often the word occurs.
3. Replace the most frequent pair (`A`, `B`) everywhere with a new symbol `AB`.
4. Repeat for a fixed number of merges.

Here is the paper's own toy dictionary: *low* 5 times, *lower* 2, *newest* 6, *widest* 3.

```figure
bpe-start
```

Count the pairs. `e s` appears in *newest* (6) and *widest* (3), so 9. Two other pairs, `s t` and `t ·`, also reach 9. The paper's code uses Python's `max()`, which keeps the first one it counted, so `e s` wins.

```figure
pair-counts
```

Merge it, recount, and repeat. After ten merges the frequent word *newest* is a single symbol, and the frequent ending *est·* is one too.

```figure
merge-loop
```

This is Algorithm 1 from the paper, unchanged except for the prints, plus a small `segment` function that applies the merges to new words. It runs as is with plain Python:

```python
import re, collections

def get_stats(vocab):
    pairs = collections.defaultdict(int)
    for word, freq in vocab.items():
        symbols = word.split()
        for i in range(len(symbols) - 1):
            pairs[symbols[i], symbols[i + 1]] += freq
    return pairs

def merge_vocab(pair, v_in):
    v_out = {}
    bigram = re.escape(' '.join(pair))
    p = re.compile(r'(?<!\S)' + bigram + r'(?!\S)')
    for word in v_in:
        w_out = p.sub(''.join(pair), word)
        v_out[w_out] = v_in[word]
    return v_out

# The paper's toy dictionary: word (split into characters + end-of-word) -> count
vocab = {'l o w </w>': 5, 'l o w e r </w>': 2,
         'n e w e s t </w>': 6, 'w i d e s t </w>': 3}

symbols = {s for w in vocab for s in w.split()}
print('start:', len(symbols), 'symbols')

merges = []
for i in range(10):
    pairs = get_stats(vocab)
    best = max(pairs, key=pairs.get)       # ties: the pair seen first wins
    vocab = merge_vocab(best, vocab)
    merges.append(best)
    symbols.add(''.join(best))
    print(f'{i + 1:2d}  {best[0]} + {best[1]}  (count {pairs[best]})  vocab {len(symbols)}')

def segment(word, merges):
    """Apply the learned merges, in order, to a new word."""
    syms = list(word) + ['</w>']
    for a, b in merges:
        i = 0
        while i < len(syms) - 1:
            if syms[i] == a and syms[i + 1] == b:
                syms[i:i + 2] = [a + b]
            else:
                i += 1
    return syms

for w in ['lowest', 'slowest', 'newer']:
    print(w, '->', segment(w, merges))
```

Output:

```
start: 11 symbols
 1  e + s  (count 9)  vocab 12
 2  es + t  (count 9)  vocab 13
 3  est + </w>  (count 9)  vocab 14
 4  l + o  (count 7)  vocab 15
 5  lo + w  (count 7)  vocab 16
 6  n + e  (count 6)  vocab 17
 7  ne + w  (count 6)  vocab 18
 8  new + est</w>  (count 6)  vocab 19
 9  low + </w>  (count 5)  vocab 20
10  w + i  (count 3)  vocab 21
lowest -> ['low', 'est</w>']
slowest -> ['s', 'low', 'est</w>']
newer -> ['new', 'e', 'r', '</w>']
```

The paper notes that the real implementation indexes all pairs and updates the counts incrementally instead of rescanning the whole dictionary each time. The reference code is at [github.com/rsennrich/subword-nmt](https://github.com/rsennrich/subword-nmt).

### 3. Applying the merges to new text

At test time you don't learn anything. You split each word into characters and replay the learned merges **in the order they were learned**. A word that was never in the training data still comes out as known pieces:

```figure
segment-unseen
```

*lowest* was not in the toy dictionary, but it comes out as `low` + `est·`, two symbols the model has seen. *newer* only partly merges (`new` `e` `r` `·`), because ten merges never learned `er`. In the worst case a word falls back to single characters. The paper's own example (Figure 1, a slightly different toy dictionary) segments the unseen *lower* into `low` `er·`.

The only symbols that can still be unknown are characters never seen in training, or a rare edge case the paper's footnote 3 describes: a symbol like `safeguar` whose every occurrence in training got merged further into `safeguard`. The authors saw none at test time.

### 4. The one hyperparameter

Every merge adds one symbol, so:

```
final vocabulary size = initial characters + number of merges
```

That makes the number of merges the single setting. Zero merges is a character model. With enough merges every word in the training data becomes one symbol, which is a word model again. The paper used **59 500 merges** for separate BPE and **89 500** for joint BPE.

```figure
vocab-tradeoff
```

The authors say their choice was "somewhat arbitrary" and that a smaller subword vocabulary can actually work better, because subword units are less sparse than words. Picking the vocabulary size well is still a judgement call today.

### 5. Joint BPE: one set of merges for both languages

You can learn BPE separately on the source and target text, or once on both together, which the paper calls **joint BPE**. Separate encodings are a little more compact. Joint BPE makes segmentation consistent: the same name is split into the same pieces on both sides, so the model can learn a piece-by-piece mapping. For English→Russian they transliterated the Russian text to Latin letters (ISO-9), learned the merges on the combined text, then transliterated the merges back to Cyrillic.

```figure
joint-bpe
```

The examples in the animation are real outputs from the paper's Table 5. With separate encodings, *Mirzayeva* splits as `Mirz|ayeva` on the English side and `Мир|за|ева` on the Russian side. The translation still came out right, but these mismatches cause errors elsewhere: *rakfisk* came out as *прафиск* (a п added, a к lost) because the training data had pairs like *p|rak|ri|ti* → *пра|крит|и*, from which the model learned *rak* → *пра*. The joint system split them consistently and produced *ракфиска*, the reference.

## Results

WMT 2015, newstest2015, unigram F1 for ensembles of 8 models. Rare = outside the top 50 000 training words, OOV = never seen in training.

| System | EN→DE BLEU (ens.) | EN→DE F1 rare | EN→DE F1 OOV | EN→RU BLEU (ens.) | EN→RU F1 rare | EN→RU F1 OOV |
|---|---|---|---|---|---|---|
| WUnk (words, UNK) | 22.8 | 20.4 | 0.0 | 22.4 | 25.2 | 0.0 |
| WDict (words + back-off dictionary) | 24.2 | 36.8 | **36.8** | 22.8 | 26.5 | 6.6 |
| C2-50k (character bigrams) | **25.3** | 40.5 | 30.9 | **24.1** | 27.8 | 17.4 |
| BPE-60k | 24.5 | 40.9 | 29.3 | 23.6 | **29.7** | 15.6 |
| BPE-J90k (joint) | 24.7 | **41.8** | 33.6 | **24.1** | **29.7** | **18.3** |

```figure
results
```

A few honest notes, all from the paper:

- Every subword system beats the word baselines on rare words. Joint BPE is the best on rare words in both directions.
- On unseen English→German words the dictionary baseline still wins (36.8), because a high proportion of them are names and copying a name works between English and German. In English→Russian copying fails and the subword models are about three times better.
- The best English→German BLEU came from character bigrams (25.3), not BPE. Joint BPE had the best chrF3 (54.1). The paper says all the subword segmentations are viable and all beat the back-off baseline.
- Rare and unseen words are only 9–11% of the test sets, so the overall BLEU gain (0.3 to 1.3 over WDict for the subword ensembles) understates how much better those words got.

## What came after

The algorithm in today's tokenizers is still this loop: count pairs, merge the top one, repeat. What changed is the starting alphabet and the engineering.

- **Byte-level BPE** (GPT-2 and most OpenAI models since): start from raw bytes instead of characters. Any string in any script is a sequence of bytes, so even an emoji or a character never seen in training has a representation. Nothing is ever unknown.
- **SentencePiece** (Google; used by T5, early Llama models and many multilingual models): learns from raw text without splitting on spaces first, and turns the space into a visible `▁` symbol so text round-trips exactly. It offers BPE and a unigram language-model alternative.
- **tiktoken**: OpenAI's fast BPE implementation. The encodings (`cl100k_base`, `o200k_base`) are fixed lists of merges, the same idea as `merges` in the code above.

You can see the gap between a toy tokenizer and a real one in a few lines. This needs `pip install tiktoken` (it downloads the encoding on first use), and I haven't printed the output here, so run it and look:

```python
import tiktoken

enc = tiktoken.get_encoding("cl100k_base")
for text in ["lowest", "newest", "Abwasserbehandlungsanlage",
             "strawberry", "1234567", "नमस्ते दुनिया"]:
    ids = enc.encode(text)
    pieces = [enc.decode_single_token_bytes(i).decode("utf-8", "replace") for i in ids]
    print(f"{len(ids):2d} tokens  {pieces}")
```

Things to look for: frequent English words tend to be a single token, the German compound breaks into several pieces, the number splits into chunks of a few digits that ignore place value, and the Hindi text costs more tokens than its length in English suggests (some tokens are partial UTF-8 bytes, which show up as `�`).

## What it means when you build

- **You pay per token, and the context window is in tokens.** Estimates in words are wrong by a factor that depends on language and content. Count with the model's own tokenizer before you set limits, size RAG chunks or quote a price.
- **The model doesn't see letters.** It sees `[low][est·]`, not `l o w e s t`. Counting letters, reversing strings, rhyming and spelling tasks are hard for that reason. If you need character-level behaviour, do it in code or spell the input out.
- **Numbers split by frequency, not by place value.** A long number becomes uneven chunks, and the same digits can split differently in different contexts. Do arithmetic in a tool, and be careful with IDs and amounts in prompts.
- **Non-English text costs more.** Merges are learned from the training mix. If it is mostly English, other languages and scripts keep shorter pieces, so the same sentence uses more tokens: higher cost, less fits in the context, and often slower generation.
- **Tokenizers are part of the model.** A model only works with the tokenizer it was trained with. Fine-tuning can't change it without new embeddings, and two models' token counts for the same text are not comparable.
- **Whitespace and case matter.** "hello", " hello" and "Hello" are usually different tokens. Stray spaces or odd formatting in prompts change the token sequence the model sees.

## Check yourself

1. Why is a character-level model open-vocabulary but slow, and a word-level model fast but closed? Where does BPE sit?
2. What does the number of merges control, and what are the two extremes?
3. What is the end-of-word symbol for?
4. With the toy dictionary above, how is *widest* segmented after ten merges? Why isn't it one symbol?
5. Why did joint BPE help English→Russian names more than English→German?
6. Why might the same paragraph cost more tokens in Hindi than in English with a GPT tokenizer?

*Answers:* (1) Characters never hit an unknown symbol but make sequences more than five times longer; words keep text short but anything outside the list is UNK. BPE keeps frequent words whole and splits rare ones, so text is close to word length and nothing is unknown. (2) The vocabulary size, since each merge adds one symbol: zero merges is characters, unlimited merges is whole words. (3) It marks word-final pieces so *est* at the end of a word differs from *est* inside one, and so the original spacing can be restored. (4) `wi d est·`: *widest* occurs only 3 times, so after `w + i` the pairs `wi d` and `d est·` would have needed more merges. (5) German shares the Latin alphabet, so a name can be copied whole; Russian needs transliteration, which only works if the pieces line up on both sides. (6) The merges were learned mostly on English text, so Devanagari is covered by fewer, shorter merges and needs more pieces per word.

---

**Series:** [Index](/blog/ai-papers-for-software-engineers) · [Part 2: Attention Is All You Need](/blog/paper-attention-is-all-you-need) →
