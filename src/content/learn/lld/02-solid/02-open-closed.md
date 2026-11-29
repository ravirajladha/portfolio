---
title: Open/Closed: add features without editing old code
summary: Code should be open for extension and closed for modification. How I replace growing if-else chains with small plug-in classes, and when the chain is actually fine.
minutes: 7
level: Beginner
---

## In one line

You should be able to **add new behaviour by adding new code**, not by editing code that already works.

## A real-world picture

My phone did not need a new operating system when I installed a UPI app. The phone is closed: nobody opens it up and solders in features. It is open: it has a slot (the app store and the app interface) where new things plug in.

A power strip works the same way. You do not rewire the strip to add a lamp. You plug the lamp in.

The Open/Closed Principle (OCP), the O in SOLID, asks your classes to be like that phone. Two words:

- Open for extension: there is a clear place to plug in new behaviour.
- Closed for modification: adding that behaviour does not require editing the tested class.

## The problem

Coupons at checkout. It started with one, and grew every festival.

```python
def discount(code: str, subtotal: int) -> int:
    if code == "FLAT100":
        return min(100, subtotal)
    elif code == "TENPCT":
        return subtotal // 10
    elif code == "DIWALI":
        return subtotal // 5 if subtotal >= 1000 else 0
    # next month: "FIRSTORDER", "BOGO", "CRED"...
    return 0


print(discount("TENPCT", 800))   # 80
print(discount("DIWALI", 1500))  # 300
```

Why it hurts:

- Every new campaign means editing this function, which is called on every order. One typo in a new branch breaks checkout for everyone, not just the new coupon.
- Tests for old coupons have to be re-run and re-trusted each time.
- The function grows forever, and the rules for each coupon end up tangled (shared variables, early returns).
- Two developers adding two coupons in the same sprint get a merge conflict in the same lines.

## The fix

Give each coupon its own class behind one small contract, and let checkout look them up.

```python
from typing import Protocol


class Coupon(Protocol):
    code: str

    def discount(self, subtotal: int) -> int: ...


class FlatOff:
    def __init__(self, code: str, amount: int) -> None:
        self.code, self.amount = code, amount

    def discount(self, subtotal: int) -> int:
        return min(self.amount, subtotal)


class PercentOff:
    def __init__(self, code: str, pct: int, min_order: int = 0) -> None:
        self.code, self.pct, self.min_order = code, pct, min_order

    def discount(self, subtotal: int) -> int:
        return subtotal * self.pct // 100 if subtotal >= self.min_order else 0


class Checkout:
    def __init__(self, coupons: list[Coupon]) -> None:
        self.coupons = {c.code: c for c in coupons}

    def discount(self, code: str, subtotal: int) -> int:
        coupon = self.coupons.get(code)
        return coupon.discount(subtotal) if coupon else 0


checkout = Checkout([FlatOff("FLAT100", 100), PercentOff("TENPCT", 10),
                     PercentOff("DIWALI", 20, min_order=1000)])
print(checkout.discount("TENPCT", 800), checkout.discount("DIWALI", 1500))
```

Step by step:

1. `Coupon` is the plug shape: a `code` and a `discount(subtotal)` method.
2. `FlatOff` and `PercentOff` are two kinds of coupon. Notice that `DIWALI` stopped being special code; it is just a `PercentOff` with settings. That alone removed a branch.
3. `Checkout` never changes when a new coupon arrives. It is closed.
4. A new idea like "buy one get one" is a new class, `BuyOneGetOne`, added to the list. That is the extension point, and **the tested checkout code is never reopened**.

Adding a new coupon type now looks like this, and nothing above it changes:

```python
class FirstOrder:
    code = "FIRSTORDER"

    def __init__(self, is_first: bool) -> None:
        self.is_first = is_first

    def discount(self, subtotal: int) -> int:
        return min(150, subtotal) if self.is_first else 0


print(FirstOrder(is_first=True).discount(400))  # 150
```

This shape has a name: the [Strategy](/learn/lld/03-design-patterns/07-strategy) pattern. OCP is the principle; Strategy is one common way to get it. Picking which class to create from a code string is the [Factory](/learn/lld/03-design-patterns/01-factory) pattern.

## When not to use it

- **Three stable branches are fine.** If the list of cases has not changed in a year and is unlikely to, an `if/elif` or a `match` is clearer than a class hierarchy.
- You cannot predict every change. Build the plug-in point where change has already happened twice, not everywhere it might someday.
- Sometimes data is enough. Many coupons differ only in numbers. A table row (`code, type, value, min_order`) loaded from the database beats a new class per coupon.
- Bug fixes are allowed. OCP is about adding features, not about never touching old code again.

## Where you've seen it

| OCP idea | Web world version |
|---|---|
| Plug-in points | Express and Laravel middleware: add a new one without editing the router |
| Event listeners | Laravel events and listeners, Django signals, DOM `addEventListener` |
| Drivers | Laravel cache, queue and mail drivers chosen from config |
| Component props | A React `<Button variant="...">` that accepts new render props or children |
| Plugins | WordPress hooks, webpack and Vite plugins |

Vite plugins are a nice example: the Vite core never learns about your plugin, it just calls the hooks every plugin implements.

## Try it

Add a `BuyOneGetOne` coupon to the fixed version. It needs to know the cheapest item price, so you will hit a snag: `discount(subtotal)` does not get the items.

1. Decide whether to change the `Coupon` contract to `discount(cart)`.
2. Make the change, and count how many existing classes you had to edit.

That count is the honest lesson: OCP protects you from changes you designed for, not from every change. Picking the right contract is the real skill.

## Interview angle

*"Open/Closed means a module should be open for extension but closed for modification: I should add new behaviour by writing new code, not by editing tested code. The usual smell is a growing if-else on a type, like coupon codes. I replace it with a small interface, one class per variant, and a lookup, so a new coupon is a new class and the checkout code never changes. I only do this where change actually keeps happening, because for two or three stable cases a simple conditional is clearer."*

**Follow-up:** "How do you decide where to put the extension point?"

I look at history and the roadmap. If a part of the code has changed for the same reason twice, or the product team says "we will keep adding these", that is where the seam goes. Elsewhere I keep the code simple and refactor when the second case actually arrives.
