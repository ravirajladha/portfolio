---
title: Interfaces and contracts in Python
summary: An interface is a promise about which methods exist. Python gives two ways to write that promise, typing.Protocol and abc.ABC, and I use both for different reasons.
minutes: 8
level: Beginner
---

## In one line

An interface is **a written promise of which methods a class offers**, so the code that calls it never needs to know which class it got.

## A real-world picture

Every wall socket in my house has the same shape. I can plug in a phone charger, a mixer or a laptop. The socket does not know or care what the device is. It only promises: two or three pins, 230 volts.

That shape is the interface. The devices are implementations. The electrician who wired the house (the caller) only had to follow the socket standard, not learn every appliance.

A few words:

- Interface: a list of method names and signatures, with no real logic.
- Implementation: a concrete class that actually provides those methods.
- Contract: the interface plus the expected behaviour ("`charge` returns a transaction id or raises").
- Duck typing: Python's habit of saying "if it has a `charge` method, I will call it", without checking the class.

## The problem

A checkout that talks to one payment provider directly.

```python
class RazorpayClient:
    def create_payment(self, paise: int) -> str:
        return f"rzp_{paise}"


class Checkout:
    def __init__(self) -> None:
        self.client = RazorpayClient()  # hard-wired

    def pay(self, rupees: int) -> str:
        return self.client.create_payment(rupees * 100)


print(Checkout().pay(499))
```

Why it hurts:

- `Checkout` knows the Razorpay class name and its method name and its unit (paise). Adding Stripe, which has a different method and works in its own way, means editing checkout code.
- In a unit test you cannot run checkout without the real client, unless you monkey-patch.
- Nobody wrote down what a "payment provider" must offer. The rules live in one developer's head.

## The fix

Write the promise down, then make checkout depend on the promise.

Option 1: `typing.Protocol`. A protocol is a structural interface: any class with matching methods counts, even if it never mentions the protocol.

```python
from typing import Protocol


class PaymentGateway(Protocol):
    def charge(self, rupees: int) -> str: ...


class RazorpayGateway:
    def charge(self, rupees: int) -> str:
        return f"rzp_{rupees * 100}"


class FakeGateway:  # for tests
    def __init__(self) -> None:
        self.charged: list[int] = []

    def charge(self, rupees: int) -> str:
        self.charged.append(rupees)
        return "fake_txn"


class Checkout:
    def __init__(self, gateway: PaymentGateway) -> None:
        self.gateway = gateway

    def pay(self, rupees: int) -> str:
        return self.gateway.charge(rupees)


print(Checkout(RazorpayGateway()).pay(499))
fake = FakeGateway()
Checkout(fake).pay(10)
print(fake.charged)  # [10]
```

Neither gateway inherits from anything. A type checker such as mypy will still complain if you pass something without a `charge(rupees: int) -> str` method. At runtime Python does not check by default.

Option 2: `abc.ABC`. An abstract base class is a nominal interface: a class counts only if it explicitly inherits from it, and Python refuses to create objects that forgot a method.

```python
from abc import ABC, abstractmethod


class PaymentGateway(ABC):
    @abstractmethod
    def charge(self, rupees: int) -> str: ...

    def charge_with_receipt(self, rupees: int) -> str:  # shared helper
        return f"receipt for {self.charge(rupees)}"


class StripeGateway(PaymentGateway):
    def charge(self, rupees: int) -> str:
        return f"pi_{rupees}"


class BrokenGateway(PaymentGateway):
    pass  # forgot charge()


print(StripeGateway().charge_with_receipt(499))
try:
    BrokenGateway()
except TypeError as err:
    print("refused:", err)
```

How I choose between them:

| | `typing.Protocol` | `abc.ABC` |
|---|---|---|
| How a class qualifies | Has the right methods (structural) | Inherits explicitly (nominal) |
| Checked when | By a type checker, before running | At object creation, at runtime |
| Can share code | Not really meant for it | Yes, concrete helper methods |
| Works with classes you do not own | Yes | No, you cannot make them inherit |
| Best for | Thin "I need something that can X" seams | A family of classes you write, with shared logic |

My default is a Protocol at the boundary between my code and anything I might swap. I reach for an ABC when the implementations share real code, or when I want a loud runtime error if someone forgets a method.

One more thing: the method list is only half the contract. **Write the behaviour in a docstring too**: units, what it returns, what it raises. "Charges in rupees, returns a transaction id, raises `PaymentDeclined`" is the part that keeps implementations honest.

## When not to use it

- One implementation, no tests that need a fake, no plan for a second one: skip the interface. You can extract it later in five minutes.
- Do not mirror every class with an `IThing` interface out of habit. That is Java ceremony, not design.
- Keep interfaces small. A `PaymentGateway` with twenty methods forces every implementation to fake the ones it does not support. See [Interface Segregation](/learn/lld/02-solid/04-interface-segregation).

## Where you've seen it

| Idea | Web world version |
|---|---|
| Interface | Laravel contracts (`Illuminate\Contracts\Cache\Repository`), TypeScript `interface`, Java `interface` |
| Structural typing | TypeScript: any object with the right shape fits the interface, just like `Protocol` |
| Binding an implementation | Laravel `$this->app->bind(Contract::class, Impl::class)`, Spring `@Autowired` |
| Fake for tests | Laravel `Mail::fake()`, Jest mocks |
| ABC style | Django `BaseCommand` requiring `handle()` |

TypeScript interfaces and Python Protocols are close cousins. If you have written `function pay(g: PaymentGateway)` in TypeScript, you already think this way.

## Try it

1. Add a `refund(txn_id: str) -> bool` method to the Protocol version.
2. Implement it in `RazorpayGateway` and `FakeGateway`.
3. Leave it out of one class, install nothing, and notice that Python still runs. Then add `@runtime_checkable` from `typing` to the protocol and try `isinstance(RazorpayGateway(), PaymentGateway)`.

Note what `isinstance` checks and what it does not (it checks names, not signatures).

## Interview angle

*"An interface is a contract that says which methods an object provides, so calling code depends on the contract and not a concrete class. In Python I have two tools. typing.Protocol is structural: any class with matching methods satisfies it, and a type checker verifies that. abc.ABC is nominal: classes must inherit from it, Python blocks instantiation if an abstract method is missing, and it can hold shared code. I use Protocols for seams like payment gateways or repositories, which also makes testing easy with a fake, and ABCs for a family of classes that share behaviour."*

**Follow-up:** "Python is dynamically typed. Why bother with interfaces at all?"

Because the contract exists whether you write it down or not. Writing it as a Protocol or ABC makes it visible, lets tools catch mistakes before production, and tells the next developer exactly what a new implementation must provide.
