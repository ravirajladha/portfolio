---
title: URL shortener
summary: Design a bit.ly style service end to end, with base62 ids, the counter versus hashing debate, a read-heavy cache, and click analytics that never slow down the redirect.
minutes: 12
level: Intermediate
---

## In one line

A URL shortener is a **huge, read-heavy key-value lookup**: turn a long URL into a short unique code once, then redirect millions of times from a cache.

## Requirements

A short link like `sho.rt/8sud2` maps to a long one like `https://shop.example.in/sale/diwali?utm=...`. Think of a cloakroom token at a wedding hall: you hand over a big bag, get a small numbered token, and anyone with the token gets the bag back.

Functional:

- Create a short link for a long URL, optionally with a custom alias and an expiry date.
- Visiting the short link redirects to the long URL.
- The link owner can see click counts by day, country and referrer.

Non-functional:

- Redirects are fast: under about 20 ms at the server, since every click waits on us.
- Very high availability for redirects (a dead link breaks someone's campaign). Creating links can be slightly less available.
- Codes are short and not easy to guess in sequence.
- Analytics can lag by a minute; redirects must never wait for analytics.

Out of scope: user accounts and billing, link previews, malware scanning (I mention it at the end), editing a link's target.

## Estimates

Assume 100 million new links a month and a read-to-write ratio of 100:1.

- Writes: 100M / (30 x 86,400 ≈ 2.6M seconds) ≈ **40 writes per second**.
- Reads: 40 x 100 = **4,000 redirects per second**, maybe 12,000 at peak (3x).
- Storage: about 500 bytes per row (long URL, code, owner, timestamps). 100M x 12 = 1.2 billion links a year, x 500 B = **600 GB a year**, 3 TB over five years.
- Code length: base62 has 62 symbols. 62^6 ≈ 57 billion and 62^7 ≈ 3.5 trillion. Five years is 6 billion links, so **7 characters** gives a lot of headroom.
- Cache: daily redirects ≈ 4,000 x 86,400 ≈ 350 million. Clicks follow a power law, so if I cache the hottest 20 million links at 500 B each, that is 10 GB, which fits in one Redis node (I'd run a small cluster for availability).

The headline: writes are tiny, reads are large, and the data is simple. That points at a key-value store plus a cache.

## API

```text
POST /api/links
  body: { "long_url": "...", "alias": "diwali24" (optional), "expires_at": "..." (optional) }
  201: { "code": "8sud2", "short_url": "https://sho.rt/8sud2" }

GET /{code}
  302 Location: <long_url>      (404 if unknown, 410 if expired)

GET /api/links/{code}/stats?from=2026-11-01&to=2026-11-30
  200: { "clicks": 18234, "by_day": [...], "by_country": [...] }
```

301 versus 302 matters. A **301 (permanent)** lets browsers cache the redirect, so repeat clicks never reach us: cheaper, but we lose those clicks in analytics. A **302 (temporary)** sends every click through us. Since analytics is a requirement, I pick 302 and say why.

## Data model

```text
links                                   clicks_daily (analytics store)
  code        string  (primary key)       code        string
  long_url    string                      day         date
  owner_id    bigint                      country     string
  created_at  timestamp                   clicks      counter
  expires_at  timestamp | null            primary key (code, day, country)
```

Every lookup is by `code`, no joins, no range scans. That fits a key-value or wide-column store like DynamoDB or Cassandra, sharded by `code`. PostgreSQL also works fine at 600 GB a year, with read replicas; I would start there and move later if needed. See [SQL vs NoSQL](/learn/hld/02-building-blocks/04-sql-vs-nosql) and [sharding](/learn/hld/02-building-blocks/06-sharding).

## High-level design

```text
                      +--------------------+
 browser --GET /x-->  |   CDN / edge (opt)  |
                      +---------+----------+
                                |
                        +-------v-------+
                        | load balancer |
                        +---+-------+---+
                            |       |
                 +----------v--+  +-v-------------+
                 | redirect svc|  | create svc    |---> id range service
                 +--+-------+--+  +------+--------+     (hands out blocks)
                    |       |            |
              +-----v--+    |      +-----v------+
              | Redis  |<---+----->|  links DB  |
              | cache  |  miss     | (sharded)  |
              +--------+           +------------+
                    |
                    +--click event--> Kafka --> stream job --> clicks_daily
```

Walkthrough of the write path: the create service validates the URL, gets the next numeric id from its local block, encodes it to base62, writes `(code, long_url)` to the database, and returns the short URL.

Walkthrough of the read path: the redirect service checks Redis for the code. On a hit (most of the time) it returns a 302 in a couple of milliseconds. On a miss it reads the database, fills the cache with a TTL, and redirects. Either way it drops a small click event onto [Kafka](/learn/hld/02-building-blocks/08-message-queues) without waiting, so analytics never adds latency.

Read and write services are separate so a burst of link creation cannot slow redirects, and each scales on its own.

## Deep dives

### 1. Generating the short code: counter or hash

**Option A: hash the long URL.** Take MD5 or SHA-256 of the URL, base62 the result, keep the first 7 characters. Same URL gives the same code, which deduplicates for free. The problem is collisions: two URLs can share 7 characters, so every insert must check and retry with a salt. At billions of rows that check is a database round trip on every write, and it gets worse as the table fills.

**Option B: a counter.** Give every link a unique integer and base62 encode it. No collisions by construction. Here is the encoder:

```python
ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
BASE = len(ALPHABET)  # 62


def encode(n: int) -> str:
    if n < 0:
        raise ValueError("id must be non-negative")
    if n == 0:
        return ALPHABET[0]
    chars = []
    while n > 0:
        n, rem = divmod(n, BASE)
        chars.append(ALPHABET[rem])
    return "".join(reversed(chars))


def decode(code: str) -> int:
    n = 0
    for ch in code:
        n = n * BASE + ALPHABET.index(ch)
    return n


if __name__ == "__main__":
    for row_id in [1, 61, 62, 125_000_000, 62**7 - 1]:
        code = encode(row_id)
        assert decode(code) == row_id
        print(row_id, "->", code)
    # 1 -> 1, 61 -> Z, 62 -> 10, 125000000 -> 8sud2, 3521614606207 -> ZZZZZZZ
```

A single global counter is a bottleneck and a single point of failure. The fix is **range allocation**: a small id service (a row in PostgreSQL, or Redis `INCRBY`, or ZooKeeper) hands each create server a block of 10,000 ids. The server uses them from memory and asks for a new block when empty. At 40 writes per second that is one coordination call every few minutes. If a server crashes, its unused ids are lost, which is fine; we have trillions.

Two problems remain with counters. Sequential codes are guessable (`8sud2`, `8sud3`...), which lets someone crawl every link. I scramble the id before encoding with a reversible bit-mixing function (a small Feistel network or multiply by a large number that shares no factor with 62^7, modulo 62^7), so consecutive ids look random but stay unique. And the same long URL gets two codes; I accept that, or keep an optional `long_url_hash -> code` index if dedup matters.

My choice: **counter with range allocation plus scrambling**. Custom aliases go through the same table with a unique constraint, so a taken alias simply fails the insert.

### 2. Caching the redirect

The working set follows a power law: a link shared on a big WhatsApp group gets millions of clicks in an hour, then dies. Cache-aside with Redis and LRU eviction fits (see [caching](/learn/hld/02-building-blocks/02-caching)). A few details:

- Cache negative results ("no such code") for a short TTL, so bots scanning random codes do not hammer the database.
- Respect `expires_at`: set the cache TTL to the smaller of the default and the link's remaining life.
- For a truly viral link, put a [CDN](/learn/hld/02-building-blocks/03-cdn) in front with a short cache time (say 60 seconds). We lose a little click accuracy but the origin is protected. Edge logs can be shipped to analytics to recover those counts.

### 3. Analytics without slowing redirects

The redirect handler publishes `{code, ts, ip_country, referrer, user_agent}` to Kafka fire-and-forget, partitioned by `code`. A stream job (Flink, or a simple consumer group) aggregates into per-minute counters and writes to `clicks_daily` in Cassandra or ClickHouse. If Kafka is briefly down, the redirect still succeeds; I buffer in memory and drop on overflow, because a lost click is cheaper than a failed redirect. This is the classic [event-driven](/learn/hld/03-architecture-patterns/02-event-driven-architecture) split between the hot path and the reporting path.

## Bottlenecks and trade-offs

| Decision | Gain | Cost |
|----------|------|------|
| 302 instead of 301 | Every click is counted | Every click costs us a request |
| Counter + ranges | No collisions, cheap writes | Needs an id service; codes must be scrambled |
| Hashing | Natural dedup, no coordination | Collision checks on every write |
| Redis cache | Single-digit ms redirects | Stale data if a link is deleted; needs invalidation |
| Async analytics | Redirect latency unaffected | Counts lag and can drop a few events |

Hot keys are the main bottleneck: one viral code can overload a single Redis shard. Replicating hot keys across shards or the CDN layer handles it. Abuse is the other: phishing links need a scanning step before a link goes live, and creation needs [rate limiting](/learn/hld/02-building-blocks/09-api-gateway-and-rate-limiting) per user and IP.

## Interview angle

*"It's a read-heavy key-value system: about 40 creates and 4,000 redirects per second, with 600 GB of new data a year. For ids I use a counter with range allocation, so each app server takes a block of ids and base62 encodes them; seven characters gives 3.5 trillion codes. I scramble ids so codes aren't sequential. Redirects go through a Redis cache with negative caching and return 302 so I can count clicks. Click events go to Kafka asynchronously and get aggregated into a separate analytics store, so analytics never adds latency to a redirect."*

**Follow-up:** "Why not just use the database auto-increment?"
It works on one node, but once the table is sharded, each shard has its own sequence and they collide. Range allocation from one id service gives globally unique ids with one cheap call per block instead of per insert.
