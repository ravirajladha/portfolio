---
title: News feed
summary: Design an Instagram or LinkedIn style home feed, covering fan-out on write versus fan-out on read, the celebrity problem, a simple ranking pipeline, and cursor pagination that does not repeat posts.
minutes: 13
level: Intermediate
---

## In one line

A news feed is **a per-user list of post ids, built ahead of time for normal users and merged at read time for celebrities**, then ranked and paged with a cursor.

## Requirements

A **feed** is the scrolling list of posts from people you follow. Think of a newspaper vendor in your colony: for most houses he drops the same few papers at the door every morning (pre-built), but for the one rare magazine everyone wants he keeps a stack at his stall and hands it out when people come by (fetched on demand). That split is the whole design.

Functional:

- A user can publish a post (text, plus image or video links).
- A user sees a home feed of posts from accounts they follow, newest or ranked.
- The feed scrolls infinitely: load 20 posts, then the next 20.

Non-functional:

- Feed load under about 200 ms at p99 (99 out of 100 requests are faster).
- High availability; it is fine if a new post takes a few seconds to appear for followers (eventual consistency).
- Read-heavy: people scroll far more than they post.

Out of scope: comments and likes storage (I treat likes as a ranking signal only), stories, ads, search, media upload pipeline (that lives in [blob storage](/learn/hld/02-building-blocks/10-blob-storage-and-search)).

## Estimates

- 200 million daily active users, each opening the feed 10 times a day: 2 billion feed reads / 86,400 ≈ **23,000 reads per second**, around 70,000 at peak.
- 1 in 10 users posts once a day: 20 million posts / 86,400 ≈ **230 posts per second**.
- Average 200 followers. Fan-out on write means 20M x 200 = 4 billion feed inserts a day ≈ **46,000 inserts per second**. That is the real write load, not the 230.
- Feed cache: keep the latest 500 post ids per user, 8 bytes each = 4 KB per user. 200M x 4 KB = **800 GB**, a sharded Redis cluster of a few dozen nodes.
- Post bodies: about 1 KB of text and metadata, 20M a day = 20 GB a day, 7 TB a year. Media goes to S3 behind a CDN.

## API

```text
POST /api/posts
  body: { "text": "...", "media_ids": ["m_91"] }
  201: { "post_id": "p_8812" }

GET /api/feed?limit=20&cursor=<opaque string>
  200: { "posts": [ {post_id, author, text, media_urls, created_at, like_count} ],
         "next_cursor": "eyJ0Ijo..." | null }

POST /api/users/{id}/follow      DELETE /api/users/{id}/follow
```

The cursor is opaque on purpose: clients just send back what they got, so I can change what is inside it later.

## Data model

```text
posts (Cassandra or sharded PostgreSQL, key: post_id)
  post_id (time-sortable, e.g. Snowflake), author_id, text, media, created_at

follows (graph table, two indexes)
  follower_id, followee_id, created_at
  by follower: who do I follow     by followee: who follows me

feed:{user_id} (Redis sorted set)
  member = post_id, score = created_at      trimmed to newest 500

users
  user_id, name, follower_count, is_celebrity (follower_count > threshold)
```

**Snowflake ids** are 64-bit numbers with a timestamp in the top bits, so sorting by id is sorting by time and each server can create them without coordination.

## High-level design

```text
 client --POST post--> [LB] --> post service --> posts DB
                                     |
                                     +--> Kafka "post_created"
                                               |
                                        fan-out workers  <-- follows (by followee)
                                               |
                                  ZADD feed:{follower} for each follower
                                               v
                                       +---------------+
 client --GET feed--> [LB] --> feed service --> | Redis feeds  |
                                     |          +---------------+
                                     +--> celebrity posts (posts DB / cache)
                                     +--> ranker --> hydrate posts --> response
```

Write path: the post service stores the post and emits an event on [Kafka](/learn/hld/02-building-blocks/08-message-queues). Fan-out workers look up the author's followers and push the post id into each follower's Redis feed, trimming to 500. This is asynchronous, so posting returns immediately.

Read path: the feed service reads the top few hundred ids from the user's Redis feed, merges in recent posts from celebrities the user follows, ranks them, takes one page, then **hydrates** (fetches the full post objects, authors and counts, mostly from a post cache) and returns them with a cursor.

## Deep dives

### 1. Fan-out on write versus fan-out on read

**Fan-out on write (push):** when someone posts, copy the id into every follower's feed. Reads are a single cache lookup, very fast. Writes are expensive, and wasted on followers who never log in.

**Fan-out on read (pull):** store posts only once. At read time, fetch the people I follow, get their recent posts, and merge. Writes are trivial; reads are slow, since following 500 accounts means 500 lookups per feed load at 23,000 loads a second.

| | Push | Pull |
|---|------|------|
| Read latency | Low (one Redis read) | High (many reads + merge) |
| Write cost | followers x posts | One insert |
| Wasted work | Inactive followers | None |
| Freshness | Seconds of delay | Always fresh |

Since reads outnumber posts 100 to 1, I default to **push**, with two tweaks: skip fan-out to users inactive for 30 days (build their feed by pull if they return), and cap the feed at 500 ids.

### 2. The celebrity problem

A cricketer with 50 million followers posts once. Push means 50 million Redis writes for one post, which at 46,000 per second takes the whole fleet roughly 18 minutes and delays everyone else's posts. So the design is **hybrid**: accounts above a threshold (say 100,000 followers) are not fanned out. At read time the feed service fetches the user's followed celebrities (usually a handful), pulls their last few posts from a hot cache keyed by author, and merges them with the pre-built feed. Celebrity posts are read by millions, so that per-author cache has a very high hit rate.

### 3. Ranking and pagination

Chronological is the simple baseline. Ranked feeds run in two stages, the same shape as a [recommendation system](/learn/hld/05-ai-systems/04-recommendation-system):

1. **Candidates**: the 500 ids from Redis plus celebrity posts.
2. **Scoring**: a model or a weighted formula over features like affinity (how often I interact with this author), post age, engagement so far, and content type. Score = for example `affinity x engagement / (age_hours + 2)^1.5`.

Ranking costs latency, so I score only a few hundred candidates and cache the ranked list per user for a few minutes.

Pagination must not use `OFFSET`. If new posts arrive between page 1 and page 2, offsets shift and the user sees duplicates. Instead the **cursor encodes the last item seen**, and the next page asks for items strictly after it:

```python
import base64
import json
from dataclasses import dataclass


@dataclass
class Post:
    post_id: int
    created_at: int  # epoch seconds


def make_cursor(post: Post) -> str:
    raw = json.dumps({"t": post.created_at, "id": post.post_id}).encode()
    return base64.urlsafe_b64encode(raw).decode()


def read_cursor(cursor: str) -> tuple[int, int]:
    data = json.loads(base64.urlsafe_b64decode(cursor))
    return data["t"], data["id"]


def next_page(feed: list[Post], cursor: str | None, size: int) -> tuple[list[Post], str | None]:
    # feed is sorted newest first by (created_at, post_id)
    if cursor:
        t, pid = read_cursor(cursor)
        feed = [p for p in feed if (p.created_at, p.post_id) < (t, pid)]
    page = feed[:size]
    return page, (make_cursor(page[-1]) if len(page) == size else None)


if __name__ == "__main__":
    feed = [Post(i, 1000 + i // 2) for i in range(10, 0, -1)]
    page1, cur = next_page(feed, None, 4)
    feed.insert(0, Post(99, 2000))  # a new post arrives between requests
    page2, _ = next_page(feed, cur, 4)
    print([p.post_id for p in page1])  # [10, 9, 8, 7]
    print([p.post_id for p in page2])  # [6, 5, 4, 3], no duplicates
```

The `post_id` tie-breaker matters because two posts can share a timestamp. In Redis this becomes `ZREVRANGEBYSCORE feed:{u} (score -inf LIMIT 0 20`. For ranked feeds, the cursor instead holds a ranked-list snapshot id plus a position, so the order stays stable while the user scrolls.

## Bottlenecks and trade-offs

- **Fan-out lag:** a spike of posts (election results, IPL final) backs up the Kafka topic. Fan-out workers scale horizontally by partition, and lag is a key metric to watch in [observability](/learn/hld/03-architecture-patterns/06-observability).
- **Hot Redis shards:** feeds are sharded by `user_id` with [consistent hashing](/learn/hld/02-building-blocks/07-consistent-hashing), which spreads load; celebrity author caches are replicated because they are read by everyone.
- **Deletes and unfollows:** pushed ids linger in feeds. I filter at hydration time (skip deleted posts or unfollowed authors) rather than scrubbing millions of feeds.
- **Consistency:** a follower may see a post a few seconds late. That is an accepted trade-off for availability, in [CAP](/learn/hld/01-foundations/05-cap-and-consistency) terms.
- **Cache loss:** if Redis feeds are lost, rebuild lazily by pull for users who come back. The source of truth is always the posts and follows tables.

## Interview angle

*"Reads are about 100 times more frequent than posts, so I precompute feeds: when someone posts, async workers push the post id into each follower's Redis sorted set, capped at 500. That breaks for celebrities, so accounts above a follower threshold are not fanned out; their recent posts are pulled from a hot cache and merged at read time. Ranking is a two-stage step over a few hundred candidates. Pagination uses an opaque cursor holding the last timestamp and post id, so new posts don't cause duplicates the way OFFSET would."*

**Follow-up:** "How do you pick the celebrity threshold?"
From the numbers: the threshold where one post's fan-out takes longer than my freshness target, or where most of those followers are inactive. I make it a config value and tune it from fan-out lag metrics.
