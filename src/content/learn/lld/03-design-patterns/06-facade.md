---
title: Facade: one simple door to a messy subsystem
summary: Structural. Give callers one small, friendly method that coordinates several classes behind the scenes, like a single place_order() over cart, stock, payment and notifications.
minutes: 7
level: Beginner
---

## In one line

A facade is **one simple entry point that hides a group of classes**, so callers say "place this order" instead of orchestrating six services themselves.

## A real-world picture

When I order on Swiggy, I tap one button. Behind it, the restaurant gets the order, a payment is captured, a delivery partner is assigned and I get an SMS. I never talk to the kitchen, the bank or the rider directly. The app is the front desk. That front desk is a facade.

Words I will use:

- **Subsystem**: a group of classes that together do one bigger job (inventory, payments, notifications).
- **Orchestrate**: call several things in the right order and handle what happens if one fails.
- **Coupling**: how much one piece of code depends on the details of another. Less is better.

## The problem

My checkout controller knew everything about everything.

```python
class Inventory:
    def reserve(self, sku: str, qty: int) -> bool:
        return True


class PaymentService:
    def charge(self, user_id: str, amount: int) -> str:
        return "pay_1"


class Notifier:
    def send(self, user_id: str, text: str) -> None:
        print(f"to {user_id}: {text}")


def checkout_controller(user_id: str, sku: str, qty: int, price: int) -> dict:
    inventory, payments, notifier = Inventory(), PaymentService(), Notifier()
    if not inventory.reserve(sku, qty):
        return {"ok": False, "error": "out of stock"}
    payment_id = payments.charge(user_id, price * qty)
    notifier.send(user_id, f"Order confirmed, payment {payment_id}")
    return {"ok": True, "payment_id": payment_id}


print(checkout_controller("u1", "SKU-1", 2, 250))
```

Why it hurts:

- The controller is coupled to three subsystems and their call order. The mobile API and the admin panel each had their own copy.
- When we added "release stock if payment fails", I had to fix it in every copy, and I missed one.
- The controller should handle HTTP. Instead it holds the business flow. That breaks [Single Responsibility](/learn/lld/02-solid/01-single-responsibility).

## The fix

Move the flow into one class with one clear method. Callers use only that.

```python
from dataclasses import dataclass


class Inventory:
    def reserve(self, sku: str, qty: int) -> bool:
        return True

    def release(self, sku: str, qty: int) -> None:
        print(f"released {qty} x {sku}")


class PaymentService:
    def charge(self, user_id: str, amount: int) -> str:
        if amount > 10_000:
            raise RuntimeError("card declined")
        return "pay_1"


class Notifier:
    def send(self, user_id: str, text: str) -> None:
        print(f"to {user_id}: {text}")


@dataclass
class CheckoutFacade:
    inventory: Inventory
    payments: PaymentService
    notifier: Notifier

    def place_order(self, user_id: str, sku: str, qty: int, price: int) -> str:
        if not self.inventory.reserve(sku, qty):
            raise ValueError("out of stock")
        try:
            payment_id = self.payments.charge(user_id, price * qty)
        except RuntimeError:
            self.inventory.release(sku, qty)
            raise
        self.notifier.send(user_id, f"Order confirmed, payment {payment_id}")
        return payment_id


checkout = CheckoutFacade(Inventory(), PaymentService(), Notifier())
print(checkout.place_order("u1", "SKU-1", 2, 250))
try:
    checkout.place_order("u1", "SKU-9", 1, 20_000)
except RuntimeError as error:
    print("failed:", error)
```

Step by step:

1. The three subsystems are unchanged. They stay small and each does one job.
2. `CheckoutFacade` receives them through its constructor, so tests can pass fakes.
3. `place_order` holds the order of steps and the rollback rule ("release stock if payment fails") in exactly one place.
4. The web controller, the mobile API and a background job all call `place_order`. None of them knows that inventory exists.

A facade **does not lock the subsystems away**. If the admin panel genuinely needs `Inventory` directly for a stock report, it can still use it. The facade is a convenience door, not a wall.

## When not to use it

- If the caller only ever uses one class, a facade over it is just an extra name.
- Watch for the **god object**: a facade that grows to forty methods covering every part of the app. Split it per use case (`CheckoutFacade`, `RefundFacade`) instead.
- A facade should coordinate, not hide all the logic in itself. If it starts calculating taxes and discounts, move that back into a proper class.

## Where you've seen it

| Place | Facade in disguise |
|-------|--------------------|
| Laravel | Literally called Facades: `Mail::send()`, `Cache::get()` hide the container and drivers |
| Laravel / Django | "Service" classes like `OrderService::place()` called from controllers |
| React | A custom hook `useCheckout()` hiding cart, API and toast calls |
| Express | A `checkoutService.placeOrder()` module called by thin routes |
| Spring | `@Service` classes that wrap several repositories and clients |
| SQL | A stored procedure or view that hides several joins |

Laravel's facades are a slightly different thing technically (static-looking proxies to container objects), but the intent is the same: one easy door.

## Try it

Write a `RefundFacade` with one method `refund(order_id)` that calls a fake `PaymentService.refund`, `Inventory.restock` and `Notifier.send`, in that order. Add a rule: if the refund call fails, do not restock and do not notify. Then write the controller that uses it in three lines.

## Interview angle

*"A facade gives a simple interface over a set of classes. In an e-commerce checkout I would have a CheckoutFacade with place_order, which reserves stock, charges payment, rolls back stock if the payment fails, and sends the confirmation. Controllers, the mobile API and background jobs all call that one method, so the flow and its failure rules live in one place. I keep facades per use case so they don't turn into god objects."*

**Follow-up:** "Is a facade the same as a service layer?"
Very close. A service layer is usually a set of facades, one per use case, sitting between controllers and the domain classes.
