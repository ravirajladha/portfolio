---
title: API gateway and rate limiting across many servers
summary: What an API gateway does at the edge of a system, and how to enforce one rate limit across ten gateway nodes with a shared Redis counter.
minutes: 9
level: Intermediate
---

## In one line

An API gateway is **the single front door that handles the boring but critical checks for every request** (auth, rate limits, routing) so each service behind it does not have to, and rate limiting there needs a shared counter because the door has many hinges.

## A real-world picture

A large office tower has one reception. Security checks your ID, the receptionist looks up which floor you need, gives you a visitor pass that works for today only, and turns you away if you have already visited ten times today. The offices upstairs never check IDs themselves; they trust reception. If the tower has four reception desks at four entrances, they must share one visitor register, or someone can visit ten times at each desk.

Words I will use:

- Gateway: a reverse proxy in front of your services that applies shared policies.
- Rate limit: a cap like "100 requests per minute per API key". Over the cap, the gateway answers `429 Too Many Requests`.
- Atomic operation: one that happens as a single step, so two servers cannot interleave inside it.

## The problem

My app has grown into 8 services: users, catalogue, orders, payments, search, and a few more. Without a gateway, each one validates JWTs, handles CORS, logs requests, and counts requests per user. That is 8 copies of security-sensitive code in 3 languages, and when the auth rule changes, I change it 8 times.

Rate limiting has a sharper problem. Say the limit is 100 requests per minute per API key, and I count in each gateway node's memory. Traffic is spread by a [load balancer](/learn/hld/02-building-blocks/01-load-balancers) across 10 gateway nodes. A client spreading requests evenly gets 100 per node, so 10 x 100 = 1,000 per minute before anything says no. The limit is off by a factor of ten, and it changes every time I scale the gateway up or down.

## How it works

```text
   clients
      |
  load balancer
      |
  +---------+---------+---------+
  | gw-1    | gw-2    | ...gw-10|    each request: auth, rate check, route
  +---------+---------+---------+
        \        |         /
         \       |        /       INCR rl:{key}:{minute}   (~0.5 ms)
          +-------------+
          |   Redis     |         one shared counter per key per window
          +-------------+
      |         |          |
   orders    catalogue   payments  ... services trust the gateway's headers
```

### What a gateway does

| Duty | Example |
|---|---|
| Routing | `/api/orders/*` to the orders service, `/api/search/*` to search |
| Authentication | Validate the JWT once, pass `X-User-Id` downstream |
| Rate limiting and quotas | 100 requests per minute free, 1,000 paid |
| TLS termination | HTTPS outside, plain HTTP or mTLS inside |
| Request shaping | Aggregate two service calls into one response for mobile (BFF, backend for frontend) |
| Observability | Access logs, request IDs, latency metrics in one place |
| Protection | Request size limits, IP blocklists, timeouts, circuit breakers |

### Distributed rate limiting with Redis

The fix for the 10x problem is to keep **one counter per key in a shared store** that all gateway nodes talk to. Redis is the usual choice: it is in memory, single-threaded per key, and `INCR` is atomic, so two gateways incrementing at the same moment never lose a count.

Fixed window, the simplest version, in a short sketch. `FakeRedis` stands in for a real Redis so it runs anywhere:

```python
import time


class FakeRedis:
    """Stands in for Redis: INCR and EXPIRE on one shared store."""

    def __init__(self) -> None:
        self.data: dict[str, int] = {}
        self.expires: dict[str, float] = {}

    def incr(self, key: str) -> int:
        if key in self.expires and time.time() >= self.expires[key]:
            self.data.pop(key, None)
            self.expires.pop(key, None)
        self.data[key] = self.data.get(key, 0) + 1
        return self.data[key]

    def expire(self, key: str, seconds: int) -> None:
        self.expires[key] = time.time() + seconds


def allow(redis: FakeRedis, api_key: str, limit: int = 5, window: int = 60) -> bool:
    bucket = int(time.time() // window)          # which minute are we in
    key = f"rl:{api_key}:{bucket}"
    count = redis.incr(key)                      # atomic in real Redis
    if count == 1:
        redis.expire(key, window)                # old windows clean themselves up
    return count <= limit


shared = FakeRedis()                             # every gateway node talks to this
print([allow(shared, "team-42") for _ in range(7)])
```

It prints five `True` then two `False`. In real Redis I would run `INCR` and `EXPIRE` together in a Lua script or a `MULTI` block, so a crash between them never leaves a key without expiry.

Fixed windows let a burst through at the boundary: 100 requests at 10:00:59 and 100 more at 10:01:00 is 200 in two seconds. A sliding window (a sorted set of timestamps, or two windows weighted by overlap) or a token bucket smooths this. The algorithms themselves, behind one interface, are in the [rate limiter case study](/learn/lld/05-interview-case-studies/04-rate-limiter); at the HLD level the point is where the state lives.

### The numbers

Each check is one Redis round trip, about 0.5 ms in the same datacenter. At 50,000 requests per second across the gateway fleet, Redis sees 50,000 operations per second, which one Redis node handles (it does around 100,000 simple operations per second). Memory: 1 million active keys x about 100 bytes is 100 MB. If Redis becomes the bottleneck, shard counters by key across a Redis Cluster.

What if Redis is down? Decide up front: fail open (allow traffic, risk abuse) for most APIs, fail closed (reject) for expensive ones like OTP sending. Some teams keep a loose local limit per node as a fallback.

## When not to use it

- A monolith with one public API does not need a separate gateway; Nginx plus middleware in the app covers it.
- The gateway must not hold business logic. "Apply a discount if..." belongs in a service, or the gateway becomes a second monolith every team must edit.
- Every request now takes one extra hop and one Redis call. For internal service-to-service traffic, a gateway is often the wrong place; a service mesh or plain client libraries fit better.
- Per-node limits are fine when exact limits do not matter, such as basic abuse protection with a generous cap.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Gateway | Kong, AWS API Gateway, Nginx, Envoy, Spring Cloud Gateway |
| Per-route limits | Laravel `throttle:60,1` middleware, `RateLimiter::for('api', ...)` |
| Shared counters | Laravel's limiter with the Redis cache store, `express-rate-limit` with a Redis store |
| 429 with retry hint | `Retry-After` and `X-RateLimit-Remaining` headers |
| Auth at the edge | Gateway JWT plugin, AWS Cognito authorizers |

## Try it

Run the sketch, then change it to a sliding window using two counters: the current minute and the previous one, weighted by how much of the previous minute still overlaps. Work out how many requests your version allows in the "59th second plus first second" burst. Then decide fail open or fail closed for three endpoints in a project of yours: login, search, and send OTP.

## Interview angle

*"I'd put an API gateway in front of the services to handle routing, JWT validation, TLS, request IDs and rate limiting in one place, and keep business logic out of it. For rate limiting across many gateway nodes, local counters don't work: with ten nodes a client gets ten times the limit. So I keep the counter in Redis, keyed by API key and time window, using atomic INCR with an expiry, or a Lua script for a sliding window or token bucket. That's one sub-millisecond round trip per request. If Redis is unavailable I fail open for normal APIs and closed for costly ones like sending OTPs."*

**Follow-up:** "Doesn't Redis become a single point of failure?"

It can, so I run it with a replica and automatic failover, and shard by key with Redis Cluster if load grows. Losing a few seconds of counts during failover just means a short window of slightly loose limits, which is acceptable for rate limiting. That trade-off is a nice example of [availability over consistency](/learn/hld/01-foundations/05-cap-and-consistency).
