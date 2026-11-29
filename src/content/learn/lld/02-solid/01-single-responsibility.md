---
title: Single Responsibility: one reason to change
summary: A class should answer to one kind of change. How I spot classes doing too much, and how I split them without creating a mess of tiny files.
minutes: 7
level: Beginner
---

## In one line

A class should have **one reason to change**, meaning one group of people or rules that would ask you to edit it.

## A real-world picture

In a busy restaurant the chef cooks, the cashier bills, and the delivery partner delivers. When GST rates change, only the cashier's process changes. When the menu changes, only the chef is affected. Nobody retrains the delivery partner because paneer tikka got a new recipe.

Now imagine one person doing all three jobs. Every change, from tax rules to recipes to delivery zones, lands on that one person, and a mistake in one job spills into the others.

That is the Single Responsibility Principle (SRP), the S in SOLID. Two words:

- SOLID: five design principles collected by Robert C. Martin: Single responsibility, Open/closed, Liskov substitution, Interface segregation, Dependency inversion.
- Responsibility: not "does one thing" but "serves one actor", one source of change requests (finance, the product team, ops).

## The problem

A class I have written in some form in almost every project.

```python
from dataclasses import dataclass


@dataclass
class Order:
    order_id: str
    items: list[tuple[str, int, int]]  # (name, price, qty)
    email: str


class OrderService:
    def __init__(self) -> None:
        self.db: dict[str, int] = {}
        self.sent: list[str] = []

    def place(self, order: Order) -> int:
        subtotal = sum(price * qty for _, price, qty in order.items)
        total = round(subtotal * 1.05)  # 5% GST
        self.db[order.order_id] = total  # persistence
        self.sent.append(f"To {order.email}: you paid Rs {total}")  # email
        return total


svc = OrderService()
print(svc.place(Order("A1", [("Dosa", 80, 2)], "asha@example.com")))
print(svc.sent)
```

Why it hurts:

- Three different teams can force an edit here: finance (tax and discounts), the backend team (moving from MySQL to Postgres), and marketing (email wording). Each edit risks breaking the other two.
- To test the GST maths you have to set up a database and a mailer, or fake them.
- You cannot reuse the price calculation elsewhere, say for showing a cart total before checkout, without dragging the database and email along.

## The fix

Split by reason to change, then let one small class coordinate.

```python
from dataclasses import dataclass, field


@dataclass
class Order:
    order_id: str
    items: list[tuple[str, int, int]]
    email: str


class PriceCalculator:                      # changes when finance rules change
    GST = 0.05

    def total(self, order: Order) -> int:
        subtotal = sum(price * qty for _, price, qty in order.items)
        return round(subtotal * (1 + self.GST))


@dataclass
class OrderRepository:                      # changes when storage changes
    rows: dict[str, int] = field(default_factory=dict)

    def save(self, order_id: str, total: int) -> None:
        self.rows[order_id] = total


@dataclass
class ReceiptMailer:                        # changes when messaging changes
    sent: list[str] = field(default_factory=list)

    def send(self, email: str, total: int) -> None:
        self.sent.append(f"To {email}: you paid Rs {total}")
```

And the class that ties them together:

```python
# continues from the block above
@dataclass
class PlaceOrder:                           # coordinates, holds no business rules
    prices: PriceCalculator
    repo: OrderRepository
    mailer: ReceiptMailer

    def __call__(self, order: Order) -> int:
        total = self.prices.total(order)
        self.repo.save(order.order_id, total)
        self.mailer.send(order.email, total)
        return total


place = PlaceOrder(PriceCalculator(), OrderRepository(), ReceiptMailer())
print(place(Order("A1", [("Dosa", 80, 2)], "asha@example.com")))
print(PriceCalculator().total(Order("cart", [("Coffee", 30, 3)], "")))  # reuse
```

Step by step:

1. `PriceCalculator` holds only money rules. It has no idea a database exists, so testing it is one line.
2. `OrderRepository` holds only storage. Swapping to a real database touches only this class.
3. `ReceiptMailer` holds only messaging. Marketing's wording changes stay here.
4. `PlaceOrder` is the use case. It reads like the business story: price it, save it, tell the customer.
5. The cart page can now reuse `PriceCalculator` on its own.

The quick test I use: **describe the class in one sentence without saying "and"**. "Calculates order totals" passes. "Calculates totals and saves orders and emails receipts" fails.

## When not to use it

- Do not split by method count. A class with ten methods that all serve finance is fine. A class with two methods serving two teams is not.
- Early on, one class is often right. If tax, storage and email are all trivial and nobody else uses them, splitting is premature. Split when the second reason to change actually shows up.
- Too fine a split gives "ravioli code": dozens of three-line classes where you cannot follow a feature. If you need six files open to understand one action, merge some back.
- Coordinators like `PlaceOrder` are allowed to know several classes. Their one responsibility is the workflow.

## Where you've seen it

| SRP idea | Web world version |
|---|---|
| Thin controllers | Laravel controller calls a service or action class instead of holding logic |
| Repository | Laravel repositories, Spring Data repositories, Django model managers |
| Form validation on its own | Laravel `FormRequest`, Django forms |
| Separate mail class | Laravel `Mailable`, Django email templates |
| Single-purpose hooks | React custom hooks like `useCart()` vs one giant component |
| Use case classes | Laravel "action" classes like `CreateInvoice` |

The fat controller is the classic SRP smell in web apps. Moving logic into a service is the first refactor I learned, and it is exactly this principle.

## Try it

Here is a class doing too much:

```python
class UserReport:
    def __init__(self, users: list[dict]) -> None:
        self.users = users

    def build(self) -> str:
        active = [u for u in self.users if u["active"]]  # filtering rule
        lines = [f"{u['name']},{u['email']}" for u in active]  # CSV format
        return "name,email\n" + "\n".join(lines)


print(UserReport([{"name": "Asha", "email": "a@x.in", "active": True}]).build())
```

Split it so that changing "who counts as active" and changing "CSV to JSON" touch different classes. Then add a JSON formatter without editing the filter.

## Interview angle

*"Single Responsibility means a class should have one reason to change, which really means it serves one actor, like finance or the storage layer. If an order service calculates tax, saves to the database and sends emails, three different teams can force edits to it, and each edit risks the others. I split it into a price calculator, a repository and a mailer, and keep a thin use-case class that coordinates them. That makes each piece easy to test and reuse. I don't split on day one, though; I split when a second reason to change appears."*

**Follow-up:** "Doesn't SRP lead to too many classes?"

It can, if you read it as "one method per class". The rule is about reasons to change, not size. I group code that changes together and separate code that changes for different reasons, which keeps the class count reasonable. See how this pays off in [Open/Closed](/learn/lld/02-solid/02-open-closed).
