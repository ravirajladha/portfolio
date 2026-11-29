---
title: RAG system: chat with company documents
summary: Designing retrieval-augmented generation end to end: ingestion and chunking, embeddings in an HNSW index, hybrid search with reranking, prompt assembly with citations, access control, caching and evaluation.
minutes: 14
level: Intermediate
---

## In one line

A RAG system **finds the few passages that answer a question and hands only those to an LLM**, so the model answers from your documents (with citations) instead of from memory.

## Requirements

RAG means retrieval-augmented generation: retrieve relevant text first, then generate an answer with that text pasted into the prompt. Think of an open-book exam. The student (the LLM) is fluent but forgetful; the librarian (retrieval) runs to the shelves, brings back three pages, and the student writes the answer from those pages and says which page each line came from.

The case: an internal assistant for a company of about 20,000 employees, over HR policies, engineering wikis and PDFs.

Functional:

- Ingest documents from Confluence, Google Drive and uploaded PDFs; pick up edits and deletions.
- A user asks a question in natural language and gets a streamed answer with citations (links to the source passages).
- A user must only ever see content they are allowed to open in the source system.
- Thumbs up / down on each answer.

Non-functional:

- First token in under about 2 seconds; full answer in under about 8 seconds.
- Answers grounded in retrieved text; "I don't know" is better than a confident wrong answer.
- Document changes visible in search within about 15 minutes.

Out of scope: fine-tuning the model, multi-turn agent workflows that take actions, and image understanding inside PDFs.

## Estimates

Corpus:

- 200,000 documents x roughly 3,000 tokens each = **600M tokens** of text.
- Chunks of 400 tokens with 50 tokens of overlap, so each new chunk starts 350 tokens later: 600M / 350 = roughly **1.7M chunks**.
- One embedding of 768 float32 numbers = 768 x 4 bytes = about 3 KB. 1.7M x 3 KB = roughly **5.2 GB** of vectors.
- HNSW graph links: with M = 16, the bottom layer keeps up to 32 neighbour ids x 4 bytes = 128 bytes per vector, so 1.7M x 128 B = about 220 MB. Index total roughly 5.5 GB: it fits in RAM on one machine.
- Chunk text at about 1.6 KB each: 1.7M x 1.6 KB = roughly 2.7 GB in PostgreSQL.

Traffic:

- 20,000 users x 10 questions a day = 200,000 questions/day. Squeezed into an 8-hour workday: 200,000 / 28,800 s = about 7 QPS, and with a 3x peak, **roughly 20 QPS**.
- Prompt per question: 8 chunks x 400 tokens + 500 for instructions and the question = about 3,700 input tokens, plus about 300 output tokens. 200,000 x 4,000 = **roughly 800M LLM tokens a day**. The LLM is the cost centre; retrieval is cheap.

Initial ingestion: embedding 600M tokens at a conservative 20,000 tokens/second on one GPU takes 30,000 s, roughly 8 hours. A one-time overnight job.

## API

```text
POST /v1/ask            { question, conversation_id? }
  -> stream of events: token..., citations [{chunk_id, doc_title, url, snippet}], done
POST /v1/feedback       { answer_id, rating: up|down, comment? }
POST /v1/sources/sync   { source_id }        (admin: force a re-sync)
```

The user identity comes from the auth token, never from the request body, because it drives access control.

## Data model

| Table | Key columns |
|-------|-------------|
| `documents` | doc_id, source, url, title, content_hash, acl_groups[], updated_at, deleted |
| `chunks` | chunk_id, doc_id, position, text, token_count, acl_groups[], embedding_model |
| vector index | chunk_id -> vector(768), with `acl_groups` as a filterable field |
| keyword index | chunk_id -> text (BM25), with `acl_groups` |
| `answers` | answer_id, user_id, question, chunk_ids[], answer_text, model, latency_ms, rating |

The vector index can be pgvector inside PostgreSQL at this size, or Qdrant, Milvus, or Elasticsearch/OpenSearch kNN if I want one system for both keyword and vector search.

## High-level design

```text
 INGESTION (async)                                  QUERY (sync)
 ---------------------------------                  ----------------------------------
 Confluence / Drive / PDFs                          User
        | webhooks + nightly crawl                    | POST /v1/ask (JWT)
        v                                             v
 [Connector workers] --> Kafka "doc-changed"       [Ask API] --> answer cache (Redis)
        |                                             | 1. embed question
        v                                             | 2. hybrid search, filtered by user's groups
 [Parse + clean] -> [Chunker] -> [Embedder (GPU)]     v
        |                              |          [Vector index] + [BM25 index]
        v                              v              | top 50 each, fused (RRF)
 PostgreSQL (docs, chunks)   Vector + BM25 index      v
                                                   [Reranker] -> top 8
                                                      v
                                                   [Prompt builder] -> [LLM gateway] -> stream
                                                      v
                                                   answers table, traces, eval sampling
```

Walkthrough:

1. Connectors receive change webhooks (plus a nightly full crawl to catch missed events) and put `doc-changed` events on Kafka. Workers fetch the document, compare `content_hash`, and skip it if nothing changed.
2. The parser turns HTML and PDF into clean text with headings. The chunker splits by headings first, then by size, copying the document's title and `acl_groups` onto each chunk.
3. The embedder batches chunks through an embedding model on a GPU and writes vectors to the index. Old chunks for that `doc_id` are deleted in the same job, so edits do not leave stale passages behind.
4. At query time the API embeds the question, runs vector and keyword search in parallel, both filtered by the user's groups, fuses the two lists, and sends the top 50 to a reranker.
5. The top 8 chunks go into the prompt with ids. The LLM streams the answer; the API checks the citations, then emits them.

## Deep dives

### Chunking and the HNSW index

Chunk size is a trade-off. Too small (100 tokens) and a chunk loses its context ("it must be approved by them"). Too large (2,000 tokens) and one chunk mixes three topics, so its embedding is a blurry average and the prompt fills with noise. I start around 300 to 500 tokens, split on headings, with a small overlap so a sentence cut at a boundary still appears whole in one chunk, and I prefix each chunk with its document title and section heading.

Exact nearest-neighbour search compares the question with all 1.7M vectors: 1.7M x 768 multiply-adds, roughly 1.3 billion operations, around 100 ms or more per query on a CPU. **HNSW (Hierarchical Navigable Small World)** is a layered graph where each vector links to its closest neighbours: search starts at a sparse top layer, hops greedily towards the question, and drops down layers, touching only a few thousand vectors. It is approximate: it might miss a true neighbour, and the `ef_search` setting trades recall (often 95 to 99 percent) against latency. The cost is memory (the whole graph lives in RAM) and slower inserts.

### Hybrid search and reranking

Embeddings are good at meaning ("time off when my child is born" matches "parental leave") but weak at exact tokens: an error code `ERR-4012`, a product SKU, a person's name. BM25 keyword search is the opposite. So I run both and fuse the lists with Reciprocal Rank Fusion, which only needs ranks, not comparable scores.

Then a **reranker**, a cross-encoder model that reads the question and a chunk together and scores how well the chunk answers it. It is much more accurate than comparing two separate embeddings, but too slow to run on 1.7M chunks, so it only sees the top 50. Reranking 50 short pairs on a GPU is roughly 50 to 150 ms.

```python
import math


def chunk_words(text: str, size: int = 200, overlap: int = 40) -> list[str]:
    words = text.split()
    step = size - overlap
    return [" ".join(words[i:i + size]) for i in range(0, max(len(words) - overlap, 1), step)]


def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return dot / norm if norm else 0.0


def rrf(rankings: list[list[str]], k: int = 60) -> list[str]:
    scores: dict[str, float] = {}
    for ranking in rankings:
        for rank, chunk_id in enumerate(ranking, start=1):
            scores[chunk_id] = scores.get(chunk_id, 0.0) + 1 / (k + rank)
    return sorted(scores, key=scores.get, reverse=True)


if __name__ == "__main__":
    policy = " ".join(f"word{i}" for i in range(450))
    chunks = chunk_words(policy)
    print(len(chunks), [len(c.split()) for c in chunks])  # 3 [200, 200, 130]
    print(round(cosine([1.0, 2.0, 0.0], [2.0, 4.0, 0.1]), 4))  # 0.9998
    keyword_hits = ["leave-policy#4", "travel#2", "leave-policy#1"]
    vector_hits = ["leave-policy#1", "leave-policy#4", "payroll#7"]
    print(rrf([keyword_hits, vector_hits]))
    # ['leave-policy#4', 'leave-policy#1', 'travel#2', 'payroll#7']
```

The chunker here counts words, not tokens, to stay standard-library only. A chunk found by both searches rises to the top even if neither ranked it first.

### Access control, citations and evaluation

Access control must happen **at retrieval, as a filter**, not after the answer. If a salary spreadsheet reaches the prompt, the LLM may paraphrase it, and no output filter reliably catches a paraphrase. Each chunk carries the `acl_groups` of its document; the query filters on the user's groups (from the identity provider, cached for a few minutes). When permissions change in the source, the connector updates the chunk metadata just like a content edit.

For citations, each chunk goes into the prompt with an id like `[c3]`, and the instructions say: answer only from the sources, cite ids, say you don't know if the sources don't cover it. After generation I check every cited id was actually in the prompt and drop any that were not.

Evaluation is the test suite. I keep a golden set of about 200 real questions with the chunks that should answer them, and track retrieval recall@8 (did the right chunk make the top 8?) separately from answer quality (is it correct and faithful to the sources?). Answer quality uses an LLM as a judge with a rubric, spot-checked by humans, plus thumbs-down rate in production. Every change to chunk size, embedding model or prompt runs against the golden set before release.

## Bottlenecks and trade-offs

- **LLM cost and latency dominate.** Fewer, better chunks (thanks to reranking) cut input tokens. An answer cache in Redis keyed by (normalised question, user's group set, index version) helps for repeated questions like "how many leaves do I get"; including the groups in the key stops one user's cached answer leaking to another. See [caching](/learn/hld/02-building-blocks/02-caching).
- **Re-embedding is a migration.** Changing the embedding model means re-embedding all 1.7M chunks (the 8-hour job again) into a new index, then switching reads over. I store `embedding_model` per chunk and never mix vectors from two models in one index.
- **Freshness vs cost.** Webhooks give minutes; the nightly crawl is the safety net. The event pipeline is a normal [message queue](/learn/hld/02-building-blocks/08-message-queues) design with idempotent, hash-checked workers.
- **pgvector vs a dedicated vector database.** At 1.7M vectors, pgvector keeps one database and one ACL model. At hundreds of millions, or with heavy filtering, a dedicated engine with [sharding](/learn/hld/02-building-blocks/06-sharding) is worth the extra moving part.
- **Long context is not a replacement.** Even with a large context window, sending the whole corpus is impossible (600M tokens), and stuffing 100k tokens into every prompt costs roughly 25 times my 4,000-token budget.

## Interview angle

*"I split it into an async ingestion path and a sync query path. Ingestion: connectors publish change events, workers parse, chunk on headings at roughly 400 tokens with overlap, embed, and write to an HNSW vector index and a BM25 index, with each chunk carrying its document's ACL groups. For 200k documents that is about 1.7M chunks and about 5 GB of vectors, so it fits on one node. Query: embed the question, run vector and keyword search in parallel filtered by the user's groups, fuse with reciprocal rank fusion, rerank the top 50 with a cross-encoder, and put the top 8 into the prompt with ids so the model can cite them. I evaluate retrieval recall and answer faithfulness separately on a golden set, and the main cost is LLM tokens, so I cache answers keyed by question, permission set and index version."*

**Follow-up:** "The answers are wrong. How do you debug it?"
First I check whether the right chunk was retrieved at all, using the trace of retrieved chunk ids. If it was not, it is a retrieval problem: chunking, missing keyword search, or a filter. If it was retrieved but the answer is still wrong, it is a prompt or model problem. Splitting the metrics that way tells me which half to fix.
