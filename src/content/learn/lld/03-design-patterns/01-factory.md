---
title: Factory: one place that decides which class to build
summary: Creational. Move the "which class do I create?" decision into one function or class, so the rest of the code just asks for a payment gateway and gets one.
minutes: 7
level: Beginner
---

## In one line

A factory is **one place that decides which concrete class to create**, so callers ask for "a payment gateway" and never write `if provider == "stripe"` themselves.

## A real-world picture

Think of the counter at a Swiggy cloud kitchen. You order "a biryani". You do not walk into the kitchen and pick which chef, which pot and which recipe. The counter takes the order, decides who makes it, and hands you a box.

A few words I will use:

- **Concrete class**: a real class you can create objects from, like `StripeGateway`.
- **Interface**: the promise every option keeps, like "has a `charge()` method". See [Interfaces and contracts](/learn/lld/01-foundations/04-interfaces-and-contracts).
- **Creational pattern**: a pattern about *how objects get made*. Factory, Builder and Singleton are the three in this category.

## The problem

In my checkout code the gateway choice was copied into every place that needed to charge money.

```python
class RazorpayGateway:
    def charge(self, amount: int) -> str:
        return f"razorpay charged {amount}"


class StripeGateway:
    def charge(self, amount: int) -> str:
        return f"stripe charged {amount}"


def checkout(country: str, amount: int) -> str:
    if country == "IN":
        gateway = RazorpayGateway()
    else:
        gateway = StripeGateway()
    return gateway.charge(amount)


def refund_retry(country: str, amount: int) -> str:
    # same if/else, copied again
    if country == "IN":
        gateway = RazorpayGateway()
    else:
        gateway = StripeGateway()
    return gateway.charge(amount)


print(checkout("IN", 500))
```

Why it hurts:

- The `if/else` lives in many places. When we added PayU for one region, I had to find every copy.
- `checkout` knows the names of every gateway class. It should only care that *something* can charge.
- Testing is awkward. To use a fake gateway I had to patch class names inside the function.

## The fix

Pull the decision into one function. Everyone else calls it.

```python
from typing import Protocol


class PaymentGateway(Protocol):
    def charge(self, amount: int) -> str: ...


class RazorpayGateway:
    def charge(self, amount: int) -> str:
        return f"razorpay charged {amount}"


class StripeGateway:
    def charge(self, amount: int) -> str:
        return f"stripe charged {amount}"


_GATEWAYS: dict[str, type[PaymentGateway]] = {
    "IN": RazorpayGateway,
    "US": StripeGateway,
}


def make_gateway(country: str) -> PaymentGateway:
    gateway_class = _GATEWAYS.get(country, StripeGateway)
    return gateway_class()


def checkout(country: str, amount: int) -> str:
    return make_gateway(country).charge(amount)


print(checkout("IN", 500))
print(checkout("DE", 900))
```

Step by step:

1. `PaymentGateway` is the contract. Any class with `charge()` fits. `Protocol` means Python checks the shape, not the family tree.
2. `_GATEWAYS` is a lookup table instead of an `if/else` chain. Adding PayU is one new line.
3. `make_gateway` is the factory. It is the only code that knows concrete class names.
4. `checkout` now depends on the contract, not on Razorpay or Stripe. That is the [Dependency Inversion](/learn/lld/02-solid/05-dependency-inversion) idea in small.

Python has its own little factories too. A **classmethod used as a named constructor** is the most common one. `dict.fromkeys()` and `datetime.fromtimestamp()` are both factories built into the standard library.

```python
from dataclasses import dataclass


@dataclass
class Money:
    paise: int

    @classmethod
    def from_rupees(cls, rupees: float) -> "Money":
        return cls(round(rupees * 100))

    @classmethod
    def from_string(cls, text: str) -> "Money":
        return cls.from_rupees(float(text.replace("Rs", "").strip()))


print(Money.from_rupees(12.5))
print(Money.from_string("Rs 99"))
```

Here the class itself offers clear names for each way of building it, instead of one constructor with confusing flags.

## When not to use it

- If there is only one class and no real chance of a second, `RazorpayGateway()` is fine. A factory for one option is ceremony.
- Do not build an "abstract factory of factories" for a small app. I did once. Nobody, including me, could follow it a month later.
- If the choice depends on many inputs, a factory can grow into a giant `if` blob. That is a sign you need configuration or the [Strategy](/learn/lld/03-design-patterns/07-strategy) pattern instead.

## Where you've seen it

| Place | Factory in disguise |
|-------|---------------------|
| Laravel | `Model::factory()` for test data, `Storage::disk('s3')` picks a driver |
| React | `React.createElement(type, props)` chooses what to render |
| Express | `express()` returns a ready app object |
| Django | `get_user_model()` returns whichever user class is configured |
| Spring | `BeanFactory` creates and wires beans |
| SQL drivers | `connect("postgres://...")` picks the right driver from the URL |

## Try it

Add a notification factory. Write `EmailNotifier`, `SmsNotifier` and `PushNotifier`, each with `send(user_id: str, text: str) -> str`. Write `make_notifier(channel: str)` using a dictionary. Then make it raise a clear `ValueError` for an unknown channel instead of silently falling back. Ask yourself which behaviour you would want in production, and why.

## Interview angle

*"A factory puts the decision of which concrete class to create in one place. Callers depend on an interface, like PaymentGateway, and ask the factory for one. In a checkout system I would map country or merchant settings to Razorpay or Stripe inside the factory, so adding a new gateway means one new class and one new entry, not edits all over the codebase. In Python I often use a simple function with a dictionary, or a classmethod like Money.from_rupees as a named constructor. I would not add a factory when there is only one implementation."*

**Follow-up:** "How is a factory different from Strategy?"
A factory is about *creating* the right object. Strategy is about *using* interchangeable behaviour. They often work together: the factory picks the strategy, the caller runs it.
