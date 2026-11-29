---
title: Strategy: swap the algorithm, keep the caller
summary: Behavioural. Put each variant of a rule (discounts, delivery fees, payment routing) behind one interface, and choose which one to use at runtime instead of growing an if/elif chain.
minutes: 7
level: Beginner
---

## In one line

Strategy puts **each version of a rule in its own small object behind one interface**, so the caller picks one and runs it without caring which it is.

## A real-world picture

Getting to the airport. I can take a cab, the metro or ask a friend. The goal and the input (where I am, when my flight is) are the same. Only the *way* changes. I choose based on the day: raining, so cab; rush hour, so metro. The trip planner does not change, only the chosen route.

Words I will use:

- **Behavioural pattern**: a pattern about *how objects share work and responsibility*. Strategy, Observer, State and Command are the four here.
- **Algorithm**: a set of steps for solving something, here "how to calculate a discount".
- **Runtime**: while the program is running, as opposed to when you write the code.

## The problem

Discounts at checkout started simple and grew.

```python
def final_amount(cart_total: int, coupon: str | None, is_member: bool) -> int:
    if coupon == "FLAT100":
        return max(cart_total - 100, 0)
    elif coupon == "SAVE10":
        return cart_total - cart_total // 10
    elif coupon == "FREEDEL" and cart_total > 499:
        return cart_total - 40
    elif is_member:
        return cart_total - min(cart_total // 20, 150)
    # every sale adds another elif here
    return cart_total


print(final_amount(1000, "SAVE10", False))
```

Why it hurts:

- Every new campaign means editing this function. One wrong `elif` breaks all discounts. That is the [Open/Closed](/learn/lld/02-solid/02-open-closed) problem.
- Testing "SAVE10" means reading past every other rule.
- Marketing wanted to switch rules from an admin panel. With a hard-coded chain, that needs a deploy.

## The fix

Make each rule a small class (or function) with the same method, and let checkout receive one.

```python
from dataclasses import dataclass
from typing import Protocol


class Discount(Protocol):
    def apply(self, total: int) -> int: ...


@dataclass
class FlatOff:
    amount: int

    def apply(self, total: int) -> int:
        return max(total - self.amount, 0)


@dataclass
class PercentOff:
    percent: int
    cap: int | None = None

    def apply(self, total: int) -> int:
        off = total * self.percent // 100
        return total - (min(off, self.cap) if self.cap else off)


class NoDiscount:
    def apply(self, total: int) -> int:
        return total


COUPONS: dict[str, Discount] = {"FLAT100": FlatOff(100), "SAVE10": PercentOff(10)}


def checkout(total: int, discount: Discount) -> int:
    return discount.apply(total)


print(checkout(1000, COUPONS.get("SAVE10", NoDiscount())))
print(checkout(1000, PercentOff(5, cap=150)))   # member pricing
```

Step by step:

1. `Discount` is the contract: anything with `apply(total) -> int`.
2. `FlatOff`, `PercentOff` and `NoDiscount` are strategies. Each is tiny and testable on its own.
3. `checkout` receives a strategy and calls it. It has no idea which rule is inside.
4. `COUPONS` maps codes to strategies. It could be loaded from a database, so marketing can add `PercentOff(20)` without a code change.
5. `NoDiscount` is a "do nothing" strategy, which saves `if discount is None` checks everywhere.

In Python, **a strategy can simply be a function**. Functions are objects, so you can pass them around.

```python
from collections.abc import Callable

DeliveryFee = Callable[[float], int]


def standard_fee(km: float) -> int:
    return 30 + round(5 * km)


def rainy_day_fee(km: float) -> int:
    return standard_fee(km) + 25


def order_total(food: int, km: float, fee_rule: DeliveryFee) -> int:
    return food + fee_rule(km)


print(order_total(350, 4.2, standard_fee))
print(order_total(350, 4.2, rainy_day_fee))
```

`sorted(items, key=...)` in the standard library is Strategy too: you pass in the comparison rule.

## When not to use it

- Two branches that never change do not need a pattern. An `if` is fine.
- If strategies need very different inputs (one needs the user, one needs the weather, one needs the cart), the shared interface gets awkward. Rethink the boundary first.
- Do not make classes when a plain function will do. Use a class when the strategy needs settings (like `percent` and `cap`) or several methods.

## Where you've seen it

| Place | Strategy in disguise |
|-------|----------------------|
| Laravel | Cache, queue and mail drivers chosen by config |
| Express | Passport.js strategies: local, Google, GitHub login |
| React | Passing a `sortFn` or `renderItem` prop into a list component |
| Django | Authentication backends, password hashers |
| Spring | Injecting one of several implementations of an interface |
| SQL | The query planner choosing a join algorithm (hash, merge, nested loop) |

## Try it

Model payment routing. Write `RouteToRazorpay`, `RouteToStripe` and `CheapestRoute` strategies, each with `pick(amount: int, country: str) -> str` returning a gateway name. `CheapestRoute` should pick based on a small fee table. Write `route_payment(amount, country, strategy)` and test all three with two amounts.

## Interview angle

*"Strategy defines a family of interchangeable algorithms behind one interface and lets the caller choose one at runtime. In checkout, instead of a growing if/elif for every coupon, each discount is a small class like FlatOff or PercentOff with an apply method, and checkout just calls it. New campaigns become new strategies, not edits to old code, and each rule is tested alone. In Python a strategy is often just a function passed as an argument, like the key in sorted."*

**Follow-up:** "Strategy versus State?"
They look the same in code. With Strategy, the *caller* chooses the behaviour. With [State](/learn/lld/03-design-patterns/09-state), the object *switches its own* behaviour as its situation changes.
