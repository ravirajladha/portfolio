---
title: Interface Segregation: small contracts, not fat ones
summary: No class should be forced to implement methods it does not need. How I split a bloated payment interface into small roles that each caller can ask for.
minutes: 7
level: Intermediate
---

## In one line

Many small, focused interfaces are better than one big one, so **no class is forced to implement methods it does not use** and no caller depends on methods it never calls.

## A real-world picture

My parents' TV remote has about sixty buttons. They use six: power, volume up, volume down, channel up, channel down, mute. When a new remote came with half the buttons doing nothing on their TV model, they got confused and called me every week.

A "senior citizen" remote with six big buttons solves it. Same TV. A smaller contract for that user.

That is the Interface Segregation Principle (ISP), the I in SOLID. Two words:

- Fat interface: one interface with many unrelated methods.
- Role interface: a small interface that describes one capability, like "can refund" or "can store".

## The problem

A payment interface that grew as the product grew.

```python
from abc import ABC, abstractmethod


class PaymentProvider(ABC):
    @abstractmethod
    def charge(self, rupees: int) -> str: ...

    @abstractmethod
    def refund(self, txn_id: str) -> bool: ...

    @abstractmethod
    def create_subscription(self, plan: str) -> str: ...


class CashOnDelivery(PaymentProvider):
    def charge(self, rupees: int) -> str:
        return f"cod_{rupees}"

    def refund(self, txn_id: str) -> bool:
        raise NotImplementedError("Refund cash at the door")

    def create_subscription(self, plan: str) -> str:
        raise NotImplementedError("No subscriptions on COD")


cod = CashOnDelivery()
print(cod.charge(250))
try:
    cod.refund("cod_250")
except NotImplementedError as err:
    print("forced stub:", err)
```

Why it hurts:

- `CashOnDelivery` had to write two fake methods just to be allowed to exist. Those stubs are traps: code that calls `refund()` on "any provider" blows up at runtime. That is also a [Liskov](/learn/lld/02-solid/03-liskov-substitution) violation, which is how these two principles connect.
- The order page only ever calls `charge()`, but it depends on an interface with subscriptions in it. Change the subscription method signature and you recompile, retest and redeploy the order page for nothing.
- Writing a test fake means implementing all three methods even to test one.

## The fix

Split the contract by role. Each class implements the roles it really has. Each caller asks only for the role it needs.

```python
from typing import Protocol


class Chargeable(Protocol):
    def charge(self, rupees: int) -> str: ...


class Refundable(Protocol):
    def refund(self, txn_id: str) -> bool: ...


class Subscribable(Protocol):
    def create_subscription(self, plan: str) -> str: ...


class CashOnDelivery:                     # only Chargeable
    def charge(self, rupees: int) -> str:
        return f"cod_{rupees}"


class RazorpayProvider:                   # all three roles
    def charge(self, rupees: int) -> str:
        return f"rzp_{rupees}"

    def refund(self, txn_id: str) -> bool:
        return True

    def create_subscription(self, plan: str) -> str:
        return f"sub_{plan}"


def place_order(payer: Chargeable, rupees: int) -> str:
    return payer.charge(rupees)


def cancel_order(refunder: Refundable, txn_id: str) -> bool:
    return refunder.refund(txn_id)


print(place_order(CashOnDelivery(), 250), place_order(RazorpayProvider(), 250))
print(cancel_order(RazorpayProvider(), "rzp_250"))
```

Step by step:

1. Three tiny Protocols, one per capability.
2. `CashOnDelivery` only implements `charge`. No stubs, no traps.
3. `place_order` asks for `Chargeable`, so both providers fit. `cancel_order` asks for `Refundable`, so a type checker will reject passing `CashOnDelivery`. **The mistake moves from a production crash to an editor warning.**
4. If one place really needs everything, you can combine roles: `class FullProvider(Chargeable, Refundable, Subscribable, Protocol): pass`.

A useful way to think about it: interfaces belong to the caller. Ask "what does this function need?" and write exactly that, rather than "what can this class do?".

## When not to use it

- Do not split one method per interface by reflex. If `get` and `put` are always used together, a single `Cache` interface is right.
- Splitting has a cost: more names to learn. Split when you see stubs, `NotImplementedError`, or callers using a tiny slice of a big interface.
- In Python, with Protocols, small roles are cheap because classes do not need to declare them. In Java or C# the same split means more `implements` lines, so teams there are a bit more cautious.

## Where you've seen it

| ISP idea | Web world version |
|---|---|
| Small contracts | Laravel's many tiny contracts: `Arrayable`, `Jsonable`, `Htmlable` |
| Role interfaces | PHP `Countable`, `ArrayAccess`, `IteratorAggregate`; Python `Sized`, `Iterable` |
| Narrow props | A React component that takes `onSave` instead of the whole `api` object |
| Fat interface smell | One `UserService` injected everywhere, used for one method in each place |
| TypeScript | `Pick<User, "id" \| "name">` to ask for only the fields you use |

Python's own `collections.abc` is a lesson in ISP: `Sized` is just `__len__`, `Iterable` is just `__iter__`, and a list happens to satisfy many of them.

## Try it

Here is a fat interface for a content platform:

```python
from typing import Protocol


class Content(Protocol):
    def render_html(self) -> str: ...
    def play(self) -> None: ...
    def word_count(self) -> int: ...


print(Content.__name__, "has 3 methods; an Article cannot play()")
```

An `Article` has text but cannot `play`. A `Podcast` can play but has no word count. Split `Content` into role interfaces, implement `Article` and `Podcast` without any `NotImplementedError`, and write one function that only needs `play`.

## Interview angle

*"Interface Segregation says clients should not be forced to depend on methods they don't use. The smell is a fat interface where some implementations throw NotImplementedError, like cash on delivery being forced to implement refunds and subscriptions. I split it into small role interfaces, such as Chargeable and Refundable, and each function asks only for the role it needs. That removes dead stubs, makes fakes for tests trivial, and turns a runtime crash into a type-checker error."*

**Follow-up:** "How is ISP different from Single Responsibility?"

SRP is about a class having one reason to change. ISP is about a caller only seeing what it needs. A class can follow SRP and still be exposed through a fat interface, and a well-split set of interfaces can be implemented by one class. Next up is the last letter, [Dependency Inversion](/learn/lld/02-solid/05-dependency-inversion).
