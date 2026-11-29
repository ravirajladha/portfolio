---
title: Search autocomplete
summary: Design type-ahead suggestions like Google or Flipkart search: a trie with the top-k queries stored at every prefix, built offline from search logs, served from memory in milliseconds, cached hard at the edge, and lightly personalised.
minutes: 12
level: Intermediate
---

## In one line

Autocomplete is fast because **the answers are computed before anyone types**: an offline job turns search logs into a trie where every prefix node already holds its top 10 suggestions, so serving a keystroke is a walk of a few characters and a list copy.

## Requirements

It is like the chaiwala outside my old office. By the time I said "one...", he was already pouring "one cutting, less sugar", because he had seen that order a thousand times. He did not think on the spot; he had pre-sorted the likely orders in his head. Autocomplete keeps that pre-sorted list for every possible start of a query.

Functional:

- As the user types, show up to 10 suggestions for the current prefix.
- Rank by popularity, with fresher trends (a match today, a phone launch) boosted.
- Light personalisation: my own recent searches show up first.
- Block offensive or legally removed suggestions.

Non-functional:

- **Under about 100 ms end to end** per keystroke, or it feels laggy; server time under 10 to 20 ms.
- Very high read volume, writes only from batch jobs.
- Suggestions can be a few minutes to an hour stale. Availability matters more than freshness ([CAP](/learn/hld/01-foundations/05-cap-and-consistency)).

Out of scope: the search results page itself, spelling correction, multiple languages and transliteration (I mention them at the end).

## Estimates

For a large Indian e-commerce or search app:

- 100 million daily users x 10 searches a day = 1 billion searches/day.
- With client debouncing (wait about 150 ms after the last key), about 6 requests per search: 6 billion requests/day.
- 6,000,000,000 / 86,400 = about 70,000 requests/s average, peak at 3x = about 200,000 requests/s.

Data:

- Distinct queries seen in a month: maybe 500 million, most typed once. Keep the 20 million that cross a minimum count.
- 20 million x 20 characters average = 400 million characters, but prefixes are shared, so say 100 million trie nodes.
- Each node: children map plus a top-10 list of references, about 200 B: 100,000,000 x 200 B = **about 20 GB**.

That fits in memory on a large machine, so I replicate it across many servers rather than invent a clever distributed structure. If it grows, I shard by prefix.

## API

```text
GET /suggest?q=iph&limit=10&user=u123
-> 200 {"prefix": "iph", "suggestions": ["iphone 16", "iphone 15", ...]}
   Cache-Control: public, max-age=300     (when no user param)
```

On the write side there is no public API. Search events go to a log: `{user_id, query, ts, clicked}` onto Kafka.

## Data model

| Store | What |
|-------|------|
| Kafka -> S3 | Raw search logs, partitioned by hour |
| Aggregates table (Spark output, Parquet) | `query, count_7d, count_1h, score` |
| Trie snapshot file (S3) | Serialized trie with top-k per node, versioned `trie-2026-11-30-14.bin` |
| Serving nodes (memory) | The loaded trie |
| Redis | Per-user recent queries (last 20), trending overrides, block list |

## High-level design

```text
                         WRITE PATH (offline, every hour)
 Search box ──► search service ──► Kafka "searches" ──► S3 logs
                                                         │
                               Spark job: count, decay, filter, top-k
                                                         │
                                       trie builder ──► S3 trie snapshot vN
                                                         │ (nodes pull and swap)
                         READ PATH (online)              ▼
 Browser cache ──► CDN (short prefixes) ──► Suggest API ──► Suggest nodes [trie vN in RAM]
                                                │
                                                └──► Redis (user history, trending, blocklist)
```

Walkthrough:

1. Every completed search is logged to Kafka. Nothing on the keystroke path writes anything.
2. Hourly, a Spark job reads the window of logs, counts queries, applies time decay and filters, and produces a score per query.
3. A builder creates a fresh trie with the top 10 at every node and writes it to S3 as a versioned snapshot.
4. Suggest nodes download the new snapshot, load it beside the old one, and **swap a pointer** atomically. A bad build can be rolled back by pointing at the previous version.
5. A keystroke request hits the browser cache, then the CDN, then a suggest node, which walks the trie, merges a few personal results from Redis, and returns.

## Deep dives

### 1. Trie with top-k stored at each prefix

A trie (prefix tree) has one node per character position; walking `i -> p -> h` lands on the node for "iph". A plain trie would then have to search the whole subtree below for the best completions, which for "i" is millions of queries. So I **store the top k at every node** during the build. The read is O(length of prefix), and the cost moves to build time and memory.

```python
from dataclasses import dataclass, field


@dataclass
class TrieNode:
    children: dict[str, "TrieNode"] = field(default_factory=dict)
    top: list[tuple[int, str]] = field(default_factory=list)  # (count, query)


class Autocomplete:
    def __init__(self, k: int = 3) -> None:
        self.root = TrieNode()
        self.k = k

    def add(self, query: str, count: int) -> None:
        node = self.root
        for ch in query:
            node = node.children.setdefault(ch, TrieNode())
            node.top.append((count, query))
            node.top.sort(key=lambda item: (-item[0], item[1]))
            del node.top[self.k:]  # keep only the best k at every prefix

    def suggest(self, prefix: str) -> list[str]:
        node = self.root
        for ch in prefix:
            node = node.children.get(ch)
            if node is None:
                return []
        return [query for _, query in node.top]


if __name__ == "__main__":
    counts = {"iphone 16": 900, "iphone 15": 700, "ipl score": 1500,
              "ipl schedule": 800, "iphone charger": 300}
    ac = Autocomplete(k=3)
    for query, count in counts.items():
        ac.add(query, count)
    print(ac.suggest("ip"))     # ['ipl score', 'iphone 16', 'ipl schedule']
    print(ac.suggest("iph"))    # ['iphone 16', 'iphone 15', 'iphone charger']
    print(ac.suggest("ipx"))    # []
```

This sketch inserts one query at a time, which is fine for a build job. In production the counts are final before the build, so I sort queries by score once and fill each node's list until it has k entries. A simpler alternative that interviewers accept: skip the trie and store `prefix -> top 10` directly as a key-value map in Redis or RocksDB, one key per prefix up to about 20 characters. Same idea, less code, a bit more memory.

### 2. Offline aggregation and freshness

Raw counts favour old, steady queries forever. The score uses **time decay**: `score = sum(count_in_hour x 0.9^hours_ago)`, so yesterday's spike fades within a couple of days. The job also drops queries below a minimum count (privacy and noise), removes block-listed phrases, and normalises case and spaces.

Hourly rebuilds miss a breaking spike ("ipl auction" at 3 pm). For that I run a small streaming job on Kafka with a 5-minute window. Queries whose rate jumps far above their usual level go into a Redis "trending" set with a short TTL, and the suggest node blends them in at serve time. Two paths, one slow and complete, one fast and small: the usual batch plus stream split.

### 3. Caching and personalisation

The traffic is extremely skewed: one- and two-character prefixes are a tiny set (about 36 + 36 x 36 = 1,332 keys for letters and digits) and get a large share of requests. Three layers:

- **Browser**: keep results for prefixes already typed in this session, so backspace costs nothing.
- **CDN**: cache non-personalised responses for 5 minutes ([CDN](/learn/hld/02-building-blocks/03-cdn), [caching](/learn/hld/02-building-blocks/02-caching)). Short prefixes hit almost every time.
- **Node**: the trie is already in memory, about 1 microsecond per character.

Personalisation breaks CDN caching, so I keep it thin: the response is global top 10 (cacheable) plus the user's own matching recent queries from Redis, merged on the client or by a small API call. Recent searches are about 20 strings per user, cheap to store. Heavier personal ranking (location, past purchases) is a re-ranking step on the top 50 candidates, closer to a [recommendation system](/learn/hld/05-ai-systems/04-recommendation-system).

## Bottlenecks and trade-offs

| Decision | Gain | Cost |
|----------|------|------|
| Top-k stored per node | O(prefix) reads | Memory, and the trie must be rebuilt to change rankings |
| Hourly batch rebuild | Simple, consistent snapshot | Up to an hour stale; needs the trending side path |
| Full replication of the trie | Any node answers any prefix | Every node needs about 20 GB RAM; shard by prefix range if it grows |
| CDN caching | Absorbs most short-prefix traffic | Personal results must be fetched separately |
| Client debounce | About 3x fewer requests | Up to 150 ms added before the first suggestion |

Sharding by first letter is uneven ("s" has far more queries than "x"), so I shard by ranges sized from real counts, like `a-ba`, `bb-cz`, with a small routing table, the same idea as [sharding](/learn/hld/02-building-blocks/06-sharding) by key range.

## Interview angle

*"Reads are about 200,000 per second and must return in a few milliseconds, so I precompute everything. Search logs go to Kafka and S3; an hourly Spark job counts queries with time decay and filters noise and blocked phrases; a builder makes a trie where every prefix node stores its top 10, and serving nodes load the new snapshot and swap it in atomically. A request is then a walk down a few characters, O of the prefix length, from memory. The trie is about 20 GB, so I replicate it. Short prefixes are cached at the CDN and in the browser, the client debounces keystrokes, a small streaming job injects trending queries, and personalisation is the user's recent searches merged on top so the global part stays cacheable."*

**Follow-up:** "How do you handle typos or Hinglish like 'iphon' or 'kurta for men' typed as 'kurtha'?"
Before the trie lookup I add a fuzzy step: try prefixes within one edit distance or use a phonetic key, and keep a mapping of common misspellings learned from logs (people who typed X then clicked Y). Transliteration is a separate normalising step before lookup.
