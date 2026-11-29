---
title: Caching: keep the hot answers close
summary: Cache-aside, write-through and write-back, how TTLs and eviction keep a cache honest, and the two classic failures: stampedes and stale data after invalidation.
minutes: 9
level: Beginner
---

## In one line

A cache is **a small, fast copy of data you read often**, kept in front of a slower source so most reads never reach that source.

## A real-world picture

A chai stall near an office makes tea fresh, which takes 4 minutes. At 11 am every day forty people want the same cutting chai, so the owner makes a big kettle at 10:55 and pours from it. Pouring takes 10 seconds. The kettle is the cache. If he makes too much it goes cold and gets thrown out (expiry). If the kettle is small, he only keeps the most popular tea in it (eviction). If the recipe changes, he must empty the kettle or people get the old taste (invalidation).

Words I will use:

- Hit / miss: the data was in the cache (hit) or was not and had to be fetched (miss).
- TTL (time to live): how many seconds an entry may live before it is treated as stale.
- Eviction: throwing entries out when the cache is full. LRU (least recently used) removes the entry untouched for the longest.

## The problem

A product page on my store runs 6 SQL queries, about 30 ms total on PostgreSQL. At 5,000 page views per second that is 30,000 queries per second. One Postgres primary comfortably handles maybe 5,000 to 10,000 simple queries per second, so the database falls over well before the sale peaks.

Now the numbers for Redis: a `GET` inside the same datacenter costs about 0.5 ms (mostly the network round trip; the lookup in memory is around 100 ns). If 95% of product reads hit Redis, the database sees only 5% of 5,000 = 250 page views per second, or 1,500 queries per second. Same hardware, six times under its limit. Average latency drops too: 0.95 x 0.5 ms + 0.05 x 30 ms is about 2 ms instead of 30 ms.

That is the whole case for caching: **hit ratio is the number that matters**. A cache with a 50% hit ratio only halves the load; one with 99% cuts it a hundredfold.

## How it works

### Cache-aside (lazy loading)

The app owns the logic. This is what I use 90% of the time.

```text
  read:   app --GET--> Redis --hit--> return
                         |
                        miss
                         v
          app --SELECT--> Postgres --> app --SET key ttl=300--> Redis

  write:  app --UPDATE--> Postgres, then app --DEL key--> Redis
```

On a write I delete the key rather than update it. The next read reloads fresh data. Deleting is safer than setting, because two concurrent writers setting the cache can leave the older value in place.

### Write-through and write-back

| Pattern | On write | Pros | Cons |
|---|---|---|---|
| Cache-aside | Write DB, delete cache key | Simple, cache holds only what is read | First read after a write is a miss |
| Write-through | Write cache and DB together, synchronously | Cache always fresh | Slower writes, caches data nobody reads |
| Write-back (write-behind) | Write cache only; flush to DB later in batches | Very fast writes | Lose the cache, lose the data |

Write-back is how CPU caches and some counters work ("likes" counted in Redis and flushed every 10 seconds). I only use it where losing a few seconds of data is acceptable.

### TTL and eviction

Every key gets a TTL, even if I also delete on write, because some invalidation will eventually be missed and the TTL is the safety net. Product data: 5 minutes. A user's feed: 30 seconds. Exchange rates: 60 seconds. When memory is full, Redis evicts by policy, typically `allkeys-lru`. Sizing: 1 million products x 2 KB each is 2 GB, which fits on one Redis node easily.

### Stampede

A popular key (the home page) expires. In the next 50 ms, 1,000 requests all miss and all run the same 30 ms query. The database gets a burst it was never sized for. Fixes:

- Lock on miss: the first request takes a short Redis lock (`SET lock:key NX EX 5`) and rebuilds; the others wait briefly or serve the old value.
- Jittered TTLs: 300 s plus a random 0 to 30 s, so a batch of keys loaded together do not expire together.
- Refresh ahead: rebuild popular keys in the background before they expire.

### Invalidation

The hard part. If one product appears in the product page, the category list, and search results, an update must delete all three keys. I keep key names predictable (`product:42`, `category:7:page:1`) and accept that some lists will be stale until their TTL runs out. Where staleness is not acceptable, like stock count at checkout, I read from the database directly. This connects to the consistency trade-offs in [CAP and consistency](/learn/hld/01-foundations/05-cap-and-consistency).

## When not to use it

- Data that is written more than read (an audit log) gains nothing from a cache.
- Values that must be exactly correct right now: bank balance, seat availability at the moment of booking. Cache the browsing, not the commit.
- If the database query is already 2 ms and load is low, a cache adds a second system to run, monitor and keep consistent. Add an index first.
- Caching per-user data with low reuse gives a poor hit ratio and fills memory with entries read once.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Cache-aside | Laravel `Cache::remember('product:42', 300, fn() => ...)` |
| Delete on write | Model observers calling `Cache::forget()` |
| Stampede lock | Laravel `Cache::lock()`, Django `cache.add()` as a lock |
| Browser cache with TTL | `Cache-Control: max-age=300` |
| In-process cache | Python `functools.lru_cache`, React Query's stale time |

## Try it

Take one slow page in a project of yours. Measure its query time, guess the hit ratio (how many views per change?), and do the arithmetic for database load at 10x traffic with and without a cache. Then list every cache key that must be deleted when that page's main record changes. If the list is longer than three, write down which ones you will let expire by TTL instead. The [LRU cache case study](/learn/lld/05-interview-case-studies/03-lru-cache) shows the eviction side in code.

## Interview angle

*"I'd put Redis in front of the database using cache-aside: read from the cache, on a miss read the database and set the key with a TTL, and on writes update the database then delete the key. The goal is a high hit ratio; at 95% the database sees a twentieth of the reads. Every key gets a TTL as a safety net for missed invalidations, with some jitter. For hot keys I protect against stampedes with a lock so only one request rebuilds. And I never use the cache for the final decision on things like stock or balance; those go to the source of truth."*

**Follow-up:** "Why delete the key on write instead of updating it?"

Two requests can update the same row at nearly the same time, and their cache writes can land in the opposite order to their database writes, leaving the old value cached indefinitely. Deleting means the next read loads whatever the database holds now. There is still a tiny race window, which the TTL bounds.
