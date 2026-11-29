---
title: Dependency Inversion: depend on contracts, not on details
summary: Business logic should not import the database, the SMS vendor or the clock directly. How I flip those dependencies with small interfaces and constructor injection.
minutes: 8
level: Intermediate
---

## In one line

High-level business rules and low-level details should both **depend on an abstraction that the business side owns**, not on each other.

## A real-world picture

A restaurant manager says "I need 20 kg of onions every morning". The manager does not say "Ramu from Koyambedu market must bring them on his blue scooter". If Ramu retires, the restaurant switches to another supplier and the manager's process does not change.

The manager wrote the requirement (the abstraction). Suppliers fit themselves to it (the details). The kitchen never depends on a particular supplier.

That is the Dependency Inversion Principle (DIP), the D in SOLID. A few words:

- High-level module: code that holds business rules, like "place an order".
- Low-level module: code that talks to the outside world, like MySQL, Twilio or the file system.
- Abstraction: an interface describing what is needed, without how.
- Dependency injection (DI): passing a dependency in from outside (usually through the constructor) instead of creating it inside. DI is a technique; DIP is the principle it serves.
- Inversion: normally business code points at the database. With DIP, the database adapter points at an interface defined next to the business code. The arrow flips.

## The problem

```python
import datetime


class MySqlOrders:
    def insert(self, order_id: str, total: int) -> None:
        print(f"INSERT INTO orders VALUES ('{order_id}', {total})")


class TwilioSms:
    def send(self, phone: str, text: str) -> None:
        print(f"twilio -> {phone}: {text}")


class OrderService:
    def __init__(self) -> None:
        self.db = MySqlOrders()       # creates its own details
        self.sms = TwilioSms()

    def place(self, order_id: str, total: int, phone: str) -> None:
        if datetime.datetime.now().hour >= 23:
            raise ValueError("Kitchen closed")
        self.db.insert(order_id, total)
        self.sms.send(phone, f"Order {order_id} confirmed")


try:
    OrderService().place("A1", 250, "98xxxxxx01")
except ValueError as err:
    print(err)
```

Why it hurts:

- The business rule ("no orders after 11 pm") is chained to MySQL, Twilio and the system clock. You cannot test it without all three, and the test result changes with the time of day.
- Moving from Twilio to another SMS vendor means editing `OrderService`, the most important class in the app.
- The dependency arrows point from the valuable code to the replaceable code. Details are in charge.

## The fix

Let the business side declare what it needs. Details plug in from outside.

```python
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


class OrderStore(Protocol):        # owned by the business side
    def save(self, order_id: str, total: int) -> None: ...

class Messenger(Protocol):
    def send(self, phone: str, text: str) -> None: ...

class Clock(Protocol):
    def now(self) -> datetime: ...


@dataclass
class OrderService:
    store: OrderStore
    messenger: Messenger
    clock: Clock

    def place(self, order_id: str, total: int, phone: str) -> None:
        if self.clock.now().hour >= 23:
            raise ValueError("Kitchen closed")
        self.store.save(order_id, total)
        self.messenger.send(phone, f"Order {order_id} confirmed")
```

The business class now imports nothing about MySQL, Twilio or the real clock. Here are the details, plus fakes for a test:

```python
# continues from the block above
class MySqlStore:
    def save(self, order_id: str, total: int) -> None:
        print(f"INSERT INTO orders VALUES ('{order_id}', {total})")

class FakeStore:
    def __init__(self) -> None:
        self.rows: dict[str, int] = {}
    def save(self, order_id: str, total: int) -> None:
        self.rows[order_id] = total

class FakeMessenger:
    def __init__(self) -> None:
        self.sent: list[str] = []
    def send(self, phone: str, text: str) -> None:
        self.sent.append(text)

class FixedClock:
    def __init__(self, hour: int) -> None:
        self.hour = hour
    def now(self) -> datetime:
        return datetime(2026, 1, 1, self.hour)


store, sms = FakeStore(), FakeMessenger()
OrderService(store, sms, FixedClock(hour=20)).place("A1", 250, "98xxxxxx01")
print(store.rows, sms.sent)
OrderService(MySqlStore(), sms, FixedClock(hour=12)).place("A2", 400, "98xxxxxx02")
```

Step by step:

1. The three Protocols live next to `OrderService`. The business side wrote the requirement, like the manager's "20 kg of onions".
2. `OrderService` receives its dependencies through the constructor. It never calls `MySqlStore()` or `datetime.now()` itself.
3. In production, a small piece of wiring code (often `main.py` or a DI container) builds `OrderService(MySqlStore(), TwilioMessenger(), SystemClock())`.
4. In tests, fakes make the time rule testable at 8 pm and 11 pm, instantly, with no database.

The arrows now point inward: **details depend on the business, never the other way round**. I wrote up how I use this in a real project in [Pure core, thin edges](/learn/lld/04-from-my-projects/01-pure-core-thin-edges).

## When not to use it

- Do not abstract stable, harmless things. You do not need a `StringFormatter` interface around f-strings, or a `MathProvider` around `round`.
- For a small script or a prototype, direct calls are fine. Inject when you need a test fake or a second implementation.
- A DI container is optional. Passing objects into constructors by hand is DI too, and is often clearer in small apps.
- Avoid "interface for every class" mirrors. One abstraction per real boundary (storage, messaging, time, payment) is the usual sweet spot.

## Where you've seen it

| DIP idea | Web world version |
|---|---|
| Constructor injection | Laravel controllers type-hinting a service; Spring `@Autowired`; NestJS providers |
| Binding abstraction to detail | Laravel service providers: `$this->app->bind(PaymentGateway::class, RazorpayGateway::class)` |
| Fakes in tests | Laravel `Mail::fake()`, `Http::fake()`, `Carbon::setTestNow()` |
| Request-scoped dependencies | FastAPI `Depends()` |
| React | Context providers passing an API client down, so components do not import `axios` directly |

`Carbon::setTestNow()` in Laravel is the same idea as `FixedClock`: time is a dependency, and tests should control it.

## Try it

1. Write a `ConsoleMessenger` that prints instead of sending, and wire it into `OrderService` without editing `OrderService`.
2. Write two tests (plain `assert` is fine): one where `FixedClock(hour=23)` makes `place` raise, one where `FixedClock(hour=9)` saves the order.
3. Count how many lines of `OrderService` you changed. The answer should be zero.

## Interview angle

*"Dependency Inversion says high-level business logic shouldn't depend on low-level details like a specific database or SMS vendor; both should depend on an abstraction, and the business side owns that abstraction. In practice I define small interfaces like OrderStore, Messenger and Clock next to the business code, inject real implementations through the constructor in production, and pass fakes in tests. That makes the core rules testable in milliseconds and lets me swap vendors without touching business code."*

**Follow-up:** "What is the difference between dependency inversion and dependency injection?"

Inversion is the design rule: depend on abstractions, and let details point toward the business. Injection is one way to deliver the concrete object at runtime, by passing it in rather than creating it inside. You can inject without inverting (passing a concrete `MySqlStore` type everywhere), but DIP is what makes injection worth doing.
