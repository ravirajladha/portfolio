---
title: Liskov Substitution: subclasses must keep the promise
summary: If code works with a parent type, it must keep working with any child type. How I catch subclasses that quietly break the contract, with a notification example.
minutes: 7
level: Intermediate
---

## In one line

Anywhere you use a parent type, **you should be able to drop in any subtype without the caller noticing a difference** in what is promised.

## A real-world picture

I book a cab on an app and choose "any car". A hatchback arrives, or a sedan, or an EV. All fine: each one takes me from A to B with my luggage. That is the promise of "car".

Now imagine an "economy car" that only runs on weekdays, or refuses rides longer than 5 km. It is technically a car, but my "any car" booking is broken. I would now have to check the car type before booking, which defeats the whole point of "any".

That is the Liskov Substitution Principle (LSP), the L in SOLID, named after Barbara Liskov. A few words:

- Subtype: a class that inherits from, or implements, a parent type.
- Precondition: what must be true before a method is called ("message is a non-empty string").
- Postcondition: what the method guarantees afterwards ("returns True once delivered").
- Substitutable: you can swap one in for another and callers still work.

The rule in those words: a subtype may not demand more (stronger preconditions) and may not deliver less (weaker postconditions) than its parent.

## The problem

A base notifier, and an SMS notifier that looked reasonable when I wrote it.

```python
class Notifier:
    def send(self, to: str, message: str) -> bool:
        """Deliver any non-empty message. Returns True when sent."""
        print(f"email to {to}: {message}")
        return True


class SmsNotifier(Notifier):
    def send(self, to: str, message: str) -> bool:
        if len(message) > 160:
            raise ValueError("SMS limit is 160 characters")
        print(f"sms to {to}: {message}")
        return True


def alert_all(notifiers: list[Notifier], message: str) -> None:
    for n in notifiers:
        n.send("asha", message)


long_text = "Your order has shipped. " * 10
try:
    alert_all([Notifier(), SmsNotifier()], long_text)
except ValueError as err:
    print("broke the caller:", err)
```

Why it hurts:

- The parent promises "any non-empty message". The child demands "at most 160 characters". That is a stronger precondition, so it breaks the promise.
- `alert_all` was written and tested against `Notifier`. It did nothing wrong, yet it crashes.
- The usual "fix" is worse: `if isinstance(n, SmsNotifier): message = message[:160]` inside `alert_all`. Now every caller has to know about every subtype, which undoes polymorphism and breaks [Open/Closed](/learn/lld/02-solid/02-open-closed) as well.

## The fix

Make the subtype honour the parent's contract. Here, the SMS notifier handles long text itself, by splitting it into parts.

```python
from typing import Protocol


class Notifier(Protocol):
    def send(self, to: str, message: str) -> bool:
        """Deliver any non-empty message. Returns True when sent."""
        ...


class EmailNotifier:
    def send(self, to: str, message: str) -> bool:
        print(f"email to {to}: {message[:30]}...")
        return True


class SmsNotifier:
    LIMIT = 160

    def send(self, to: str, message: str) -> bool:
        parts = [message[i:i + self.LIMIT] for i in range(0, len(message), self.LIMIT)]
        for n, part in enumerate(parts, start=1):
            print(f"sms {n}/{len(parts)} to {to}: {part[:20]}...")
        return True


def alert_all(notifiers: list[Notifier], message: str) -> None:
    for n in notifiers:
        assert n.send("asha", message)


alert_all([EmailNotifier(), SmsNotifier()], "Your order has shipped. " * 10)
```

Step by step:

1. The contract is written down in the docstring: any non-empty message, returns True when sent.
2. `SmsNotifier` accepts everything the contract allows. The 160-character limit is its own private problem, solved inside.
3. `alert_all` stays simple. No type checks.

Sometimes the subtype honestly cannot keep the promise. Then **the fix is to change the hierarchy, not to bend the caller**. If a channel truly cannot deliver long text, the contract should say so for everyone (for example a `max_length` property every notifier exposes), or the SMS channel should not claim to be a general `Notifier` at all.

Signs that LSP is being broken:

| Smell | Example |
|---|---|
| Subclass raises `NotImplementedError` for an inherited method | `CashOnDelivery.refund_online()` |
| Caller checks `isinstance` before calling | `if isinstance(n, SmsNotifier)` |
| Subclass accepts fewer inputs | Only positive amounts, only short text |
| Subclass returns less | Returns `None` where parent returns a list |
| Subclass has surprising side effects | A cached repository that never refreshes |

## When not to use it

- LSP is not optional where you use inheritance or interfaces; it is the condition for polymorphism to be safe. But you do not need to over-document every trivial class.
- Do not force an is-a relationship just to reuse code. If a "child" cannot keep the parent's promise, prefer [composition](/learn/lld/01-foundations/03-composition-over-inheritance).
- Different performance is fine. A slower implementation still substitutes, unless speed is part of the contract.

## Where you've seen it

| LSP idea | Web world version |
|---|---|
| Swappable drivers | Laravel cache drivers: Redis, file and array must all honour `get`/`put` the same way |
| Broken substitution | A "read-only" storage driver that throws on `put()` |
| Contract tests | One shared test suite run against every implementation of a repository interface |
| Covariant returns | TypeScript lets a subtype return a narrower type, never a wider one |
| HTTP | Any proxy or CDN in front of your API must not change what a `200` means |

The contract test idea is the most practical thing I took from LSP: write the tests against the interface, then run them for every implementation.

## Try it

You have `class Storage` with `save(key, data) -> None` and `load(key) -> bytes`. Someone adds `ReadOnlyStorage(Storage)` whose `save` raises `PermissionError`.

1. Write a function `backup(storages: list[Storage])` and watch it break.
2. Fix it by changing the hierarchy: split a `Reader` contract from a `Writer` contract.

You will notice the fix looks like the next lesson, [Interface Segregation](/learn/lld/02-solid/04-interface-segregation). The two principles often travel together.

## Interview angle

*"Liskov Substitution says that objects of a subtype must be usable anywhere the parent type is expected, without breaking the caller. In practice a subtype cannot demand more, like rejecting inputs the parent accepts, and cannot deliver less, like returning nothing or throwing NotImplementedError. A classic smell is the caller checking isinstance before calling a method. My fix is either to make the subtype honour the contract internally, or, if it truly can't, to change the hierarchy so it isn't pretending to be that type."*

**Follow-up:** "Is a Square a Rectangle?"

Mathematically yes, in code often no. If `Rectangle` lets you set width and height separately, a `Square` that forces them equal breaks code that sets width to 4, height to 5 and expects area 20. Make both immutable, or give them a common `Shape` parent instead.
