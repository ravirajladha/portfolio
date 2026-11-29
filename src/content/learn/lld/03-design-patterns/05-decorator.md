---
title: Decorator: add behaviour by wrapping, not editing
summary: Structural. Wrap an object (or a function) in another with the same interface to add logging, retries or caching, without touching the original. Python's @ syntax is the function version.
minutes: 8
level: Beginner
---

## In one line

A decorator **wraps an object in another object with the same interface** and adds one extra behaviour before or after passing the call through.

## A real-world picture

A gift shop wraps a box. Then a courier puts it in a padded envelope. Then a label goes on top. The gift inside never changed. Each layer added one thing, and from the outside it is still "a parcel" you can hand to anyone.

Words I will use:

- **Same interface**: the wrapper has the same methods as the thing it wraps, so callers cannot tell the difference.
- **Cross-cutting concern**: something many parts of the code need, like logging, timing, retries or caching.
- **Higher-order function**: a function that takes a function and returns a new one.

## The problem

I needed logging and retries around my notification senders. I did it with subclasses.

```python
class EmailNotifier:
    def send(self, to: str, text: str) -> str:
        return f"email to {to}: {text}"


class LoggedEmailNotifier(EmailNotifier):
    def send(self, to: str, text: str) -> str:
        print(f"[log] sending to {to}")
        return super().send(to, text)


class RetryingLoggedEmailNotifier(LoggedEmailNotifier):
    def send(self, to: str, text: str) -> str:
        for _ in range(3):
            try:
                return super().send(to, text)
            except ConnectionError:
                pass
        raise ConnectionError("gave up")

# ...and the same three classes again for SMS, and again for push


print(RetryingLoggedEmailNotifier().send("a@x.in", "Order shipped"))
```

Why it hurts:

- **Class explosion.** Three channels times every combination of extras means many near-identical classes.
- Order is fixed by the class tree. Want retry *outside* logging for SMS but inside for email? New classes.
- Logging code is copied per channel instead of written once.

## The fix

Write each extra once, as a wrapper that holds any notifier.

```python
from typing import Protocol


class Notifier(Protocol):
    def send(self, to: str, text: str) -> str: ...


class SmsNotifier:
    def send(self, to: str, text: str) -> str:
        return f"sms to {to}: {text}"


class Logged:
    def __init__(self, inner: Notifier) -> None:
        self.inner = inner

    def send(self, to: str, text: str) -> str:
        print(f"[log] sending to {to}")
        return self.inner.send(to, text)


class Retrying:
    def __init__(self, inner: Notifier, attempts: int = 3) -> None:
        self.inner, self.attempts = inner, attempts

    def send(self, to: str, text: str) -> str:
        for _ in range(self.attempts - 1):
            try:
                return self.inner.send(to, text)
            except ConnectionError:
                pass
        return self.inner.send(to, text)


notifier: Notifier = Retrying(Logged(SmsNotifier()))
print(notifier.send("+91-98450", "Your OTP is 4821"))
```

Step by step:

1. `Logged` and `Retrying` each hold an `inner` notifier and have the same `send` method.
2. Each one does its extra job, then calls `inner.send`. The last attempt in `Retrying` lets the real error escape.
3. I stack them however I like: `Retrying(Logged(...))` or `Logged(Retrying(...))`. Two wrappers work with every channel, so three channels need five classes, not nine.
4. `SmsNotifier` never changed. That is [Open/Closed](/learn/lld/02-solid/02-open-closed) in action.

**Python's `@` decorators are the same idea applied to functions.** `@retry` takes a function and returns a wrapped function with the same signature. `functools.wraps` copies the original name and docstring onto the wrapper.

```python
import functools
import time
from collections.abc import Callable


def timed(func: Callable) -> Callable:
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        result = func(*args, **kwargs)
        print(f"{func.__name__} took {time.perf_counter() - start:.4f}s")
        return result
    return wrapper


@functools.cache          # standard library decorator: remember results
def delivery_fee(distance_km: int) -> int:
    return 20 + 5 * distance_km


@timed
def place_order(order_id: str) -> str:
    return f"placed {order_id}, fee {delivery_fee(4)}"


print(place_order("ORD-9"))
print(place_order.__name__)   # still "place_order", thanks to wraps
```

`@timed` above a function is just shorthand for `place_order = timed(place_order)`. The standard library has many ready ones: `functools.cache`, `functools.lru_cache`, `property`, `staticmethod`, `classmethod`, `contextlib.contextmanager`.

## When not to use it

- Deep stacks are hard to debug. A traceback through five wrappers takes time to read. Keep it to two or three.
- Order matters and is easy to get wrong. Caching outside auth can serve one user's data to another.
- If only one class ever needs the extra behaviour, just put it in that class.
- A wrapper must keep the full interface. If the real class has ten methods, the wrapper needs all ten, or callers break.

## Where you've seen it

| Place | Decorator in disguise |
|-------|-----------------------|
| Laravel | Middleware wraps each request: auth, throttle, CORS |
| Express | `app.use(middleware)` layers around route handlers |
| React | Higher-order components like `withAuth(Component)` |
| Django | `@login_required`, `@cache_page` on views |
| Spring | `@Transactional`, `@Cacheable` via proxies around beans |
| Java IO | `BufferedReader(new FileReader(...))` |

## Try it

Write a function decorator `@retry(times=3)` that retries on `ConnectionError`. It needs one extra level of nesting because it takes an argument. Apply it to a `charge_card()` function that fails randomly with `random.random() < 0.5`. Then add `@timed` on top and check the order of the printed lines.

## Interview angle

*"A decorator wraps an object in another object with the same interface to add behaviour like logging, retries or caching, without editing the original or creating a subclass for every combination. For notifications I would have Logged and Retrying wrappers that work with any channel and can be stacked in any order. Python's @ syntax is the same idea for functions, for example functools.cache, and web middleware in Express or Laravel is the same idea for requests."*

**Follow-up:** "Decorator versus inheritance?"
Inheritance fixes the extras at compile time, one class per combination. Decorators compose at runtime, so a few wrappers cover every combination.
