---
title: Rate limiter
summary: Limiting each user to N requests, with token bucket and sliding window algorithms kept behind one interface so the algorithm can be swapped per API.
minutes: 11
level: Intermediate
---

## In one line

A rate limiter keeps **one small counter object per user** and asks it "is this request allowed right now?", with the counting algorithm plugged in as a strategy.

## Requirements

A rate limiter decides whether a request goes through or gets HTTP 429 (Too Many Requests). Think of the OTP button on a banking app: you can tap "resend" a few times, then it makes you wait.

I ask: per user or per IP? Per API or global? Are bursts allowed? In memory on one server or shared across servers? Then:

Functional:

- `allow(user_id)` returns `True` or `False`.
- Each user has their own limit, independent of others.
- Support at least two algorithms: token bucket (allows short bursts) and sliding window (strict count in the last N seconds).
- The algorithm and its numbers are configurable per limiter.

Non-functional:

- `allow` must be fast, O(1) or close, since it runs on every request.
- Safe when many request threads call it at once.
- Testable without `sleep`, so the clock is injected.

Deliberately left out: distributed limits across servers, HTTP middleware wiring, configuration files. I cover the distributed case in extensions.

## Entities

| Entity | Why it exists |
|--------|---------------|
| `LimitAlgorithm` | Interface: `allow(now) -> bool` for one user's state |
| `TokenBucket` | A bucket of tokens that refills at a steady rate; each request spends one |
| `SlidingWindowLog` | Remembers timestamps of recent requests; allows if fewer than the limit in the window |
| `RateLimiter` | Maps user id to that user's algorithm instance; holds the lock |
| Clock | A function returning the current time; real or fake |

Two words to define. A **token bucket** is like a prepaid metro card that auto-recharges: it holds at most `capacity` rides, gains `refill_per_sec` rides every second, and each trip spends one. A sliding window log is like a bouncer with a notebook: he writes down each entry time and lets you in only if fewer than `limit` entries happened in the last `window_sec` seconds.

## Class design

```text
<<interface>> LimitAlgorithm
  + allow(now) -> bool
       ^                     ^
       |                     |
  TokenBucket           SlidingWindowLog
  - capacity            - limit
  - refill_per_sec      - window_sec
  - tokens, last        - hits: deque[float]

RateLimiter
  - make_algorithm: () -> LimitAlgorithm   (factory per user)
  - clock: () -> float
  - per_user: dict[user_id, LimitAlgorithm]
  - lock
  + allow(user_id) -> bool
```

The limiter takes a factory function instead of an algorithm instance, because every user needs a fresh one with its own state. That is a tiny [Factory](/learn/lld/03-design-patterns/01-factory). The algorithms are [Strategies](/learn/lld/03-design-patterns/07-strategy).

## Code

```python
from collections import deque
from dataclasses import dataclass, field
from threading import Lock
from typing import Callable, Protocol
import time


class LimitAlgorithm(Protocol):
    def allow(self, now: float) -> bool: ...


@dataclass
class TokenBucket:
    capacity: int            # burst size
    refill_per_sec: float    # steady rate
    tokens: float = field(init=False)
    last: float | None = field(init=False, default=None)

    def __post_init__(self) -> None:
        self.tokens = self.capacity

    def allow(self, now: float) -> bool:
        if self.last is not None:
            elapsed = now - self.last
            self.tokens = min(self.capacity, self.tokens + elapsed * self.refill_per_sec)
        self.last = now
        if self.tokens >= 1:
            self.tokens -= 1
            return True
        return False


@dataclass
class SlidingWindowLog:
    limit: int
    window_sec: float
    hits: deque[float] = field(default_factory=deque)

    def allow(self, now: float) -> bool:
        while self.hits and self.hits[0] <= now - self.window_sec:
            self.hits.popleft()
        if len(self.hits) < self.limit:
            self.hits.append(now)
            return True
        return False


class RateLimiter:
    """Keeps one algorithm instance per user; the algorithm is a strategy."""

    def __init__(self, make_algorithm: Callable[[], LimitAlgorithm],
                 clock: Callable[[], float] = time.monotonic) -> None:
        self.make_algorithm = make_algorithm
        self.clock = clock
        self.per_user: dict[str, LimitAlgorithm] = {}
        self.lock = Lock()

    def allow(self, user_id: str) -> bool:
        with self.lock:
            algo = self.per_user.get(user_id)
            if algo is None:
                algo = self.per_user[user_id] = self.make_algorithm()
            return algo.allow(self.clock())


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


if __name__ == "__main__":
    clock = FakeClock()
    bucket = RateLimiter(lambda: TokenBucket(capacity=3, refill_per_sec=1), clock)
    print("burst:", [bucket.allow("asha") for _ in range(4)])  # T T T F
    clock.now = 2.0
    print("after 2s:", [bucket.allow("asha") for _ in range(3)])  # T T F
    print("other user:", bucket.allow("ravi"))  # T, own bucket

    clock.now = 0.0
    window = RateLimiter(lambda: SlidingWindowLog(limit=2, window_sec=10), clock)
    results = []
    for t in (0, 1, 5, 10.5):
        clock.now = t
        results.append(window.allow("asha"))
    print("window:", results)  # T T F T
```

Output:

```text
burst: [True, True, True, False]
after 2s: [True, True, False]
other user: True
window: [True, True, False, True]
```

## Walkthrough

1. `TokenBucket.allow` first refills: tokens gained equals seconds since the last call times the rate, capped at capacity. It does not need a timer thread; it catches up lazily on each call. Then it spends one token if it has one.
2. In the demo, Asha bursts 4 requests at time 0 with a bucket of 3: three pass, one fails. Two seconds later she has earned 2 tokens back, so two pass.
3. `SlidingWindowLog.allow` drops timestamps older than the window from the front of a deque (a list with O(1) removal at both ends), then checks the count. At time 5 she already has 2 hits in the last 10 seconds, so it fails; at 10.5 the hit at time 0 has slid out, so it passes.
4. `RateLimiter.allow` looks up the user's algorithm, creating it on first sight, and calls it with the injected clock. **The limiter never knows which algorithm it holds**, so adding a fixed-window or leaky-bucket class needs no change here ([Open/Closed](/learn/lld/02-solid/02-open-closed)).
5. `FakeClock` lets the demo jump time without sleeping, the same idea as freezing time in a Jest or PHPUnit test.

### Which algorithm when

| Algorithm | Memory per user | Bursts | Good for |
|-----------|-----------------|--------|----------|
| Token bucket | Two numbers | Yes, up to capacity | Public APIs (Stripe, AWS use this) |
| Sliding window log | One timestamp per request in window | No, exact | Login and OTP attempts, low limits |
| Sliding window counter | Two counters | Mostly smooth | High limits where a log is too big |
| Fixed window | One counter | Double burst at window edge | Simple internal limits |

## Extensions interviewers ask for

### "Different limits for free and paid users"

Keep a map from plan to factory, e.g. `{"free": lambda: TokenBucket(10, 0.2), "pro": lambda: TokenBucket(100, 5)}`, and pick the factory from the user's plan when creating their entry. The algorithm classes do not change.

### "Memory grows with every user ever seen"

Evict idle users. Either store `per_user` in an [LRU cache](/learn/lld/05-interview-case-studies/03-lru-cache), or periodically drop entries whose bucket is full (an idle user with a full bucket behaves the same as a new user).

### "One global lock is a bottleneck"

Use one lock per user entry, or shard users across N dicts each with its own lock. Only the same user's requests then contend.

### "We have ten servers behind a load balancer"

In-memory counters per server would let a user get ten times the limit. Move the state to Redis. A sliding window maps to a sorted set per user (`ZADD` the timestamp, `ZREMRANGEBYSCORE` old ones, `ZCARD` to count), and a token bucket to a hash with tokens and last time. The read-check-write must be atomic, so I would run it as a Lua script inside Redis. The `LimitAlgorithm` interface stays; only the implementation changes, which is the payoff of [Dependency Inversion](/learn/lld/02-solid/05-dependency-inversion).

### "Where does it live?"

As middleware in front of the handlers, like Laravel's `throttle:60,1` or `express-rate-limit`, returning 429 with a `Retry-After` header.

## Interview angle

*"I keep one small state object per user and an interface with a single method, allow. Token bucket stores tokens and the last refill time; on each call it lazily adds tokens for the elapsed time, caps at capacity, and spends one. It allows controlled bursts and uses constant memory. Sliding window log keeps recent timestamps in a deque and is exact but uses memory per request, so I use it for low limits like OTP. The limiter holds a factory per plan and a lock, and the clock is injected so tests do not sleep. Across many servers, the same interface is backed by Redis with an atomic Lua script."*

**Follow-up:** "What is wrong with a fixed window counter?"
A user can send the full limit at 10:00:59 and again at 10:01:00, so twice the limit in two seconds. Sliding windows or a token bucket smooth that edge.
