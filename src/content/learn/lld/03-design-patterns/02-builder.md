---
title: Builder: assemble a complex object step by step
summary: Creational. When an object has many optional parts, build it one readable step at a time instead of calling a constructor with twelve arguments.
minutes: 7
level: Beginner
---

## In one line

A builder lets you **assemble a complex object one named step at a time**, and checks it is valid only at the end.

## A real-world picture

Ordering at a Subway counter. You do not shout fourteen words in one breath. You say "wheat bread", then "paneer", then "no onion", then "toast it". The person behind the counter collects each choice and hands over the finished sandwich only when you say "that's it".

Words I will use:

- **Constructor**: the `__init__` method that runs when you create an object.
- **Telescoping constructor**: a constructor with so many optional arguments that calls become unreadable.
- **Fluent interface**: methods that return `self`, so you can chain calls like `.a().b().c()`.

## The problem

My e-commerce checkout built an order request for the payment step like this.

```python
class CheckoutRequest:
    def __init__(self, user_id, items, coupon=None, gift_wrap=False,
                 address=None, pickup_store=None, notes="", cod=False):
        self.user_id = user_id
        self.items = items
        self.coupon = coupon
        self.gift_wrap = gift_wrap
        self.address = address
        self.pickup_store = pickup_store
        self.notes = notes
        self.cod = cod


request = CheckoutRequest("u1", [("SKU-1", 2)], None, True, "MG Road", None, "", True)
print(request.gift_wrap, request.cod)
```

Why it hurts:

- Reading that last call, I cannot tell what `True`, `None`, `True` mean without opening the class.
- Nothing stops me passing both `address` and `pickup_store`, which makes no sense.
- Every new option makes every call site longer and easier to get wrong.

## The fix

Keep the final object simple and frozen. Put the step-by-step assembly and the checks in a separate builder.

```python
from dataclasses import dataclass, field


@dataclass(frozen=True)
class CheckoutRequest:
    user_id: str
    items: tuple[tuple[str, int], ...]
    address: str | None
    pickup_store: str | None
    cod: bool


@dataclass
class CheckoutBuilder:
    user_id: str
    _items: list[tuple[str, int]] = field(default_factory=list)
    _address: str | None = None
    _pickup: str | None = None
    _cod: bool = False

    def add_item(self, sku: str, qty: int) -> "CheckoutBuilder":
        self._items.append((sku, qty))
        return self

    def deliver_to(self, address: str) -> "CheckoutBuilder":
        self._address = address
        return self

    def pickup_from(self, store: str) -> "CheckoutBuilder":
        self._pickup = store
        return self

    def cash_on_delivery(self) -> "CheckoutBuilder":
        self._cod = True
        return self

    def build(self) -> CheckoutRequest:
        if not self._items:
            raise ValueError("cart is empty")
        if (self._address is None) == (self._pickup is None):
            raise ValueError("choose exactly one of delivery or pickup")
        if self._cod and self._pickup:
            raise ValueError("cash on delivery needs a delivery address")
        return CheckoutRequest(self.user_id, tuple(self._items),
                               self._address, self._pickup, self._cod)


request = (CheckoutBuilder("u1").add_item("SKU-1", 2)
           .deliver_to("MG Road").cash_on_delivery().build())
print(request)
```

That snippet is a little longer than most, but it is the whole pattern. Coupons and gift wrap would be two more methods of the same shape. Step by step:

1. `CheckoutRequest` is the product. It is `frozen`, so once built it cannot be changed by accident.
2. `CheckoutBuilder` holds the half-finished state. Each method sets one thing and returns `self`, which gives the readable chain at the bottom.
3. `build()` is the one gate. All the rules ("exactly one of delivery or pickup") live there, not scattered across callers.
4. The call site now reads like a sentence. A new teammate can understand it without opening the class.

In Python, you often do not need a full builder. **Keyword arguments with defaults already solve most of the readability problem.** A dataclass with `gift_wrap: bool = False` and a call like `CheckoutRequest(user_id="u1", gift_wrap=True)` is clear. `dataclasses.replace(obj, coupon="SAVE10")` gives you a modified copy. I reach for a builder only when there are **rules across fields** or the object is built in stages over time.

## When not to use it

- Three or four fields: use a dataclass with keyword arguments. A builder is extra code to maintain.
- If every field is required, a builder adds nothing. The constructor already forces you to give them all.
- Builders hide mistakes until `build()`. If you want errors at the exact line, plain keyword arguments plus a `__post_init__` check can be better.

## Where you've seen it

| Place | Builder in disguise |
|-------|---------------------|
| Laravel | Query builder: `DB::table('orders')->where(...)->orderBy(...)->get()` |
| Django | QuerySets: `Order.objects.filter(...).exclude(...).order_by(...)` |
| Express | Chaining `res.status(201).json(body)` |
| Spring | `ResponseEntity.ok().header(...).body(...)`, Lombok `@Builder` |
| SQL | Writing a query clause by clause, then running it |
| Tests | "Test data builders" like `an_order().with_coupon().build()` |

## Try it

Write an `EmailBuilder` for a notification service with `to()`, `cc()`, `subject()`, `body()` and `attach()`. `build()` should fail if there is no recipient or no subject. Then rewrite the same thing as a dataclass with keyword defaults and a `__post_init__` check. Which one would you rather maintain? Write down one reason.

## Interview angle

*"Builder separates constructing a complex object from the object itself. Instead of a constructor with many optional arguments, the builder exposes named steps like add_item or deliver_to, collects state, and validates everything once in build. I use it when there are cross-field rules, for example in a checkout where you must pick exactly one of delivery or pickup. In Python, keyword arguments and dataclasses cover the simple cases, so I only add a builder when the rules or staged construction justify it."*

**Follow-up:** "How is Builder different from Factory?"
A factory decides *which* class to create, usually in one call. A builder decides *how* to assemble one object over several steps.
