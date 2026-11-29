---
title: Idempotency, retries and timeouts: failing safely
summary: Networks drop replies, so clients retry, and retries can charge a customer twice. How idempotency keys make retries safe, why backoff needs jitter, how to pick timeouts, and how a circuit breaker stops a slow dependency from taking you down.
minutes: 9
level: Intermediate
---

## In one line

Every network call can time out without telling you whether it worked, so **set a timeout, retry with backoff and jitter, make the operation idempotent so a retry is harmless, and stop calling a dependency that is clearly down**.

## A real-world picture

You pay a shopkeeper by UPI and the app spins, then says "request timed out". Did the money go? You do not know. If you pay again you might pay twice. A sensible shopkeeper says, "Show me the transaction ID; if it already reached me, I will not charge you again." That transaction ID is an idempotency key.

Words I use here:

- Idempotent: doing it twice has the same effect as doing it once. `SET status = 'paid'` is idempotent; `balance = balance - 100` is not.
- Idempotency key: a unique ID the client sends with a request, so the server can recognise a repeat.
- Timeout: the longest you will wait for a reply before giving up.
- Exponential backoff: waiting longer after each failed try (0.1 s, 0.2 s, 0.4 s...).
- Jitter: randomness added to the wait so clients do not retry in sync.
- Circuit breaker: a switch that stops calls to a failing dependency for a while.

## The problem

Three failures I have seen or read about in real systems:

1. Double charge. The checkout calls the payment service, which charges Rs 1,499 and replies, but the reply is lost. The client times out, retries, and the customer pays Rs 2,998.
2. Retry storm. A database blips for one second. 10,000 clients all retry exactly 1 second later, then 2 seconds later, together. The recovering database gets hit with a wall of 10,000 requests each time and falls over again.
3. Retry amplification. The app retries a call 3 times, the service it calls retries its own call 3 times, and that one retries the database 3 times. One user request can become 3 x 3 x 3 = 27 database calls, exactly when the database is struggling.

And without timeouts at all: a dependency hangs, each request holds a worker for 30 seconds, and by [Little's law](/learn/hld/01-foundations/03-latency-and-throughput) at 1,000 requests per second that needs 30,000 workers. The pool runs out in under a second.

## How it works

```text
 client                                   payment service
   | POST /charges  Idempotency-Key: k1      |
   |---------------------------------------->| key k1 new: charge, save (k1 -> pay_1)
   |      x  reply lost                      |
   | wait 0.1 s + jitter, retry with k1      |
   |---------------------------------------->| key k1 seen: return saved pay_1
   |<----------------------------------------|   no second charge
```

### 1. Idempotency keys

- The client creates the key once per user intent (one checkout), not per attempt, and sends it on every retry.
- The server stores key, request hash and response, with a unique constraint on the key, usually for 24 hours. A repeat returns the saved response.
- If a second request with the same key arrives while the first is still running, return 409 Conflict or wait; never run both.
- If the same key arrives with a different body, reject it. That is a client bug.

### 2. Backoff with jitter

Exponential backoff with a cap: wait `min(cap, base x 2^attempt)`. With base 100 ms and cap 2 s: 100, 200, 400, 800, 1,600 ms. "Full jitter" picks a random wait between zero and that number, so 10,000 clients spread over the whole window instead of arriving at the same millisecond.

Here are both ideas together:

```python
import random
import time
import uuid

random.seed(7)
charges: dict[str, str] = {}          # idempotency key -> payment id (server side)
lost_reply = iter([True, True, False])  # the first two replies get lost


def charge(key: str, amount: int) -> str:
    if key not in charges:            # first time we see this key: move money
        charges[key] = f"pay_{len(charges) + 1}"
    if next(lost_reply):              # simulate the network dropping the reply
        raise TimeoutError("reply lost on the way back")
    return charges[key]


def with_retries(call, attempts: int = 5, base: float = 0.1, cap: float = 2.0):
    for attempt in range(attempts):
        try:
            return call()
        except TimeoutError:
            if attempt == attempts - 1:
                raise
            delay = random.uniform(0, min(cap, base * 2 ** attempt))  # full jitter
            print(f"attempt {attempt + 1} failed, waiting {delay:.3f}s")
            time.sleep(delay / 10)    # scaled down so the demo is quick


key = str(uuid.uuid4())               # made once per checkout, reused on retries
print(with_retries(lambda: charge(key, 1499)))
print("charges recorded:", len(charges))
```

It retries twice, prints `pay_1`, and **records exactly one charge** despite three attempts.

Retry rules I follow: retry only on errors that might be temporary (timeouts, 503, 429 with its `Retry-After`), never on 400 or 401; retry only idempotent operations; retry at one layer only, usually the edge; and keep a retry budget, for example retries may add at most 10 percent extra load.

### 3. Timeouts

Pick a timeout from the dependency's real latency, not a round number. If its p99 is 300 ms, a 500 ms timeout catches real hangs without cutting off normal slow requests. The caller's overall deadline must cover its own retries: two tries of 500 ms plus backoff fits inside a 1.5 s budget. Pass the remaining deadline downstream so inner services do not keep working on a request the user abandoned.

### 4. Circuit breaker

When a dependency is clearly down, calling it just wastes threads and adds load. A breaker has three states: closed (calls go through), open (fail immediately for a cooldown), half-open (let one trial call through; success closes it, failure re-opens).

```python
import time


class CircuitBreaker:
    def __init__(self, threshold: int = 3, cooldown: float = 0.2) -> None:
        self.threshold, self.cooldown = threshold, cooldown
        self.failures, self.opened_at = 0, 0.0

    def call(self, fn):
        if self.failures >= self.threshold:
            if time.monotonic() - self.opened_at < self.cooldown:
                raise RuntimeError("circuit open: failing fast")
            self.failures = self.threshold - 1          # half-open: allow one trial
        try:
            result = fn()
        except Exception:
            self.failures += 1
            if self.failures >= self.threshold:
                self.opened_at = time.monotonic()
            raise
        self.failures = 0                                # success closes it
        return result


def down() -> str:
    raise ConnectionError("sms provider down")


breaker = CircuitBreaker()
for i in range(5):
    try:
        breaker.call(down)
    except Exception as exc:
        print(i, type(exc).__name__, exc)
time.sleep(0.25)
print(breaker.call(lambda: "sent"))                      # trial succeeds, closed again
```

Calls 0 to 2 hit the provider and fail; calls 3 and 4 fail fast without touching it; after the cooldown, a trial succeeds and the circuit closes. While open, serve a fallback: a cached value, a queued retry, or "SMS will arrive shortly".

## When not to use it

- Do not retry non-idempotent calls without a key. A retry on `POST /transfer` without one is how double payments happen.
- Do not retry inside a user's request for long. Past a second or two, put the work on a queue and tell the user it is in progress.
- Do not add breakers around every in-process call or a local database with one replica; there is no alternative to fall back to, so failing fast only changes the error message.
- Retries hide bugs if you never look at them. Count retries as a metric.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Idempotency key | Stripe and Razorpay `Idempotency-Key` header |
| Retry with backoff | Laravel `retry(5, fn, 100)`, `$tries` and `backoff()` on queued jobs |
| Timeouts | Guzzle `timeout` option, `AbortController` in `fetch` |
| Unique constraint as guard | `UNIQUE(order_id)` on the payments table |
| Circuit breaker | Resilience4j in Spring, Envoy and Istio outlier detection |
| Rate-limit retry | HTTP 429 with `Retry-After`; see [Rate limiter](/learn/lld/05-interview-case-studies/04-rate-limiter) |

## Try it

Change the first sketch so `charge` does not check the key (always create a new payment). Run it and count the charges. Then make the server reject a reused key whose amount differs from the original, and test it with amount 1,599 on the retry.

## Interview angle

*"Any remote call can time out without telling you whether it succeeded, so I design for retries. Every call gets a timeout based on the dependency's p99. Writes that matter, like payments, carry an idempotency key created once per user action; the server stores the key and its response under a unique constraint, so a retry returns the same result instead of charging twice. Retries use exponential backoff with jitter so clients don't hit a recovering service in sync, happen at one layer only, and only for temporary errors. And a circuit breaker stops calling a dependency that is clearly down, failing fast with a fallback until a trial call succeeds."*

**Follow-up:** "Where do you store idempotency keys, and for how long?"

In the same database as the result, inserted in the same transaction, so the key and the effect commit together. Redis alone is risky: if it loses the key, a retry charges again. I keep keys for about 24 hours, longer than any client would retry. Related: [Distributed transactions and sagas](/learn/hld/03-architecture-patterns/04-distributed-transactions-and-sagas) and [Payment system](/learn/hld/04-interview-case-studies/08-payment-system).
