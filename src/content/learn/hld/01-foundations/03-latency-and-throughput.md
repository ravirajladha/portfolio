---
title: Latency and throughput: how fast vs how much
summary: The latency numbers I keep in my head, why p99 matters more than the average, how throughput differs from latency, and Little's law in plain words for sizing worker pools.
minutes: 8
level: Beginner
---

## In one line

Latency is **how long one request takes**; throughput is **how many requests the system finishes per second**, and you have to watch both because improving one can hurt the other.

## A real-world picture

Think of a toll plaza on the Mumbai-Pune expressway.

- Latency is how long one car waits from joining the queue to leaving the booth.
- Throughput is how many cars cross the plaza per minute.

Opening more booths raises throughput without making any single car faster. A slow FASTag reader at one booth raises latency for everyone in that lane, even if total throughput looks fine on the dashboard.

Words I use here:

- Percentile (p50, p95, p99): sort all request times; p99 is the time that 99 percent of requests beat. p50 is the median.
- Tail latency: the slow end, p99 and above.
- Concurrency: how many requests are in progress at the same moment.

## The problem

Averages lie. Here is 100 requests to one API: 90 take 20 ms, 8 take 80 ms, 2 hit a cold cache and take 2 seconds.

```python
import statistics

latencies_ms = [20] * 90 + [80] * 8 + [2000] * 2
cuts = statistics.quantiles(latencies_ms, n=100, method="inclusive")
print(f"mean {statistics.mean(latencies_ms):.0f} ms")
print(f"p50  {cuts[49]:.0f} ms, p95 {cuts[94]:.0f} ms, p99 {cuts[98]:.0f} ms")
```

Output: mean 64 ms, p50 20 ms, p95 80 ms, p99 2000 ms. The mean says "fine". The p99 says one user in fifty waits two seconds.

It gets worse with fan-out (one page calling many services in parallel). If a page calls 10 backend services and each has a 1 percent chance of being slow, the chance the page is slow is:

```text
1 - 0.99^10 = 1 - 0.904 = ~9.6 percent
```

So **a 1-in-100 problem in each service becomes a 1-in-10 problem for the user**. That is why big companies set targets on p99, not the average.

## How it works

### Latency numbers I keep in my head

| Operation | Rough time |
|---|---|
| Read from main memory | ~100 ns |
| Read 4 KB from SSD | ~100 us |
| Round trip inside one datacenter | ~0.5 ms |
| Redis GET over the network | ~0.5 to 1 ms |
| Indexed PostgreSQL query | ~1 to 5 ms |
| Spinning disk seek | ~10 ms |
| Round trip Mumbai to US east coast | ~150 to 200 ms |

The ratios matter more than the exact values. Memory is about 1,000x faster than SSD. SSD is about 5x faster than a network hop. One cross-continent call costs as much as 300 same-datacenter calls. So a page that makes 5 sequential calls to a US-hosted API from Mumbai burns about 750 ms before doing any work.

### A request's latency is the sum of its steps

```text
 user ---> CDN/edge ---> load balancer ---> app ---> Redis ---> Postgres
          10-40 ms         ~0.5 ms         2 ms      1 ms        5 ms
                                         (code)   (cache miss)  (query)
 total server side ~ 8.5 ms; the user's own network is usually the biggest part
```

Things that cut latency: caching (skip the database), CDNs (move data closer), doing calls in parallel instead of one after another, and fewer round trips (batch queries instead of N+1).

### Throughput

Throughput is limited by the slowest stage, like the narrowest pipe in a chain. If app servers can do 10,000 QPS but the database handles 3,000 writes per second, the system does 3,000 writes per second. Adding app servers changes nothing. You find the bottleneck, then add caching, replicas, queues or shards at that stage.

### Little's law in plain words

**Requests in flight = arrival rate x time each request takes.**

```text
L = lambda x W
2,000 requests/s x 0.05 s = 100 requests in progress at any moment
```

This sizes pools. If each PHP-FPM worker or database connection handles one request at a time, I need at least 100 of them, plus headroom.

It also explains outages. Suppose the database slows down and each request now takes 500 ms:

```text
2,000 x 0.5 = 1,000 requests in flight
```

The pool of 150 connections is full, new requests queue, queueing adds more waiting, and latency climbs further. **A slow dependency turns into a full outage through Little's law.** Timeouts and circuit breakers exist to break this loop; see [Idempotency, retries and timeouts](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts).

## When not to use it

- Do not optimise latency nobody feels. Going from 8 ms to 4 ms server side means little when the user's mobile network adds 150 ms.
- Batching raises throughput but adds latency: Kafka producers wait a few milliseconds to fill a batch. Good for logs and analytics, wrong for a payment confirmation.
- Percentiles need enough data. A p99 over 50 requests is noise.
- Averages are fine for capacity planning (total CPU, total bandwidth). Use percentiles for user experience.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Tail latency | Laravel Telescope or New Relic showing a few very slow requests |
| N+1 round trips | Eloquent lazy loading fixed with `with()` |
| Parallel calls | `Promise.all` in Node or React instead of awaiting one by one |
| Throughput bottleneck | Queue workers falling behind on a sale day |
| Little's law | `pm.max_children` in PHP-FPM, database connection pool size |
| Moving data closer | Serving the React bundle from CloudFront |

## Try it

An API gets 1,500 requests per second. Each request spends 20 ms in app code and makes two database calls of 15 ms each, one after the other.

1. What is the server-side latency per request?
2. Using Little's law, how many requests are in flight?
3. If the two database calls ran in parallel, how do both numbers change?

(Check: 50 ms and 75 in flight; then 35 ms and about 53.)

## Interview angle

*"Latency is the time for one request; throughput is requests completed per second. I track latency as percentiles, mainly p99, because averages hide the slow tail, and with fan-out a rare slow call in each service becomes a common slow page. For throughput, the system is only as fast as its narrowest stage, usually the database. I also use Little's law: requests in flight equal arrival rate times latency. At 2,000 QPS and 50 ms that is 100 concurrent requests, which sizes my worker and connection pools, and it shows why a slow dependency can exhaust pools and take everything down."*

**Follow-up:** "How would you reduce p99 specifically?"

Find what the slow requests have in common, usually cache misses, garbage-collection pauses, or one slow dependency. Then fix that cause, add timeouts so one slow call can't hold a request forever, and for read-only calls consider hedged requests: send a second copy after p95 time and take whichever answers first. Next: [Availability and reliability](/learn/hld/01-foundations/04-availability-and-reliability).
