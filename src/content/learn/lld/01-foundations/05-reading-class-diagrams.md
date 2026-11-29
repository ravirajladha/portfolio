---
title: Reading and sketching class diagrams
summary: A small, text-only way to draw classes, is-a and has-a links and multiplicity, plus the order I sketch one in during an interview.
minutes: 8
level: Beginner
---

## In one line

A class diagram is **a map of classes and the lines between them**, and you only need about five symbols to read or draw one.

## A real-world picture

Think of a cricket team sheet pinned in the dressing room. It lists who is in the squad, their role (batter, bowler, keeper), and who reports to whom. It does not show how anyone bats. It shows structure, not behaviour.

A class diagram is the same sheet for code. A few words:

- UML (Unified Modeling Language): the formal standard for these diagrams. In interviews nobody grades exact UML; clear and consistent is enough.
- Association: one class uses or refers to another.
- Aggregation: a "has-a" where the part can live on its own (a team has players; players exist without the team).
- Composition: a stronger "has-a" where the part dies with the whole (an order has line items; delete the order, the items go too).
- Multiplicity: how many on each side of a line, like `1`, `0..1`, `*` (many) or `1..*` (at least one).

## The problem

Here is a diagram I drew in my first mock interview for a food delivery app.

```text
Customer --> Order --> Restaurant --> MenuItem --> DeliveryPartner
```

Why it hurts:

- Every arrow looks the same, so the reader cannot tell "is a kind of" from "has" from "talks to".
- There are no numbers. Can an order have many items? Can a partner carry many orders?
- It reads like a flow chart of a story, not a structure. The interviewer had to ask five questions just to understand it, and that time came out of my coding time.

## The fix

The text notation I use now. It fits in a code editor, a whiteboard or a chat window.

```text
+--------------------+            +--------------------+
| Order              | 1     1..* | OrderItem          |
+--------------------+<>----------+--------------------+
| - order_id: str    |            | - name: str        |
| - status: Status   |            | - price: int       |
+--------------------+            | - qty: int         |
| + total(): int     |            +--------------------+
| + cancel(): None   |
+--------------------+
          | *
          |
          | 1
+--------------------+            +--------------------+
| Customer           |    uses    | <<interface>>      |
+--------------------+----------->| PaymentMethod      |
| - name: str        |            +--------------------+
+--------------------+            | + pay(amount): str |
                                  +--------------------+
                                      ^            ^
                                      |            |
                                 +--------+   +---------+
                                 | UpiPay |   | CardPay |
                                 +--------+   +---------+
```

How to read it:

| Symbol | Meaning | Example above |
|---|---|---|
| Box with 3 parts | Name, fields, methods | `Order` |
| `-` / `+` | Private / public | `- order_id`, `+ total()` |
| `<>----` | Has-a, the part belongs to the whole (composition) | Order owns its OrderItems |
| `---->` | Uses / depends on | Customer uses a PaymentMethod |
| `----^` (arrow head at parent) | Is-a (inherits or implements) | UpiPay is a PaymentMethod |
| `1`, `*`, `1..*` | Multiplicity | One order has one or more items; one customer has many orders |
| `<<interface>>` | A contract, not a concrete class | `PaymentMethod` |

And here is how that diagram turns into code. Each line in the picture becomes a field, a parameter or a parent class.

```python
from dataclasses import dataclass, field
from typing import Protocol


class PaymentMethod(Protocol):          # <<interface>>
    def pay(self, amount: int) -> str: ...


class UpiPay:                           # is-a PaymentMethod
    def pay(self, amount: int) -> str:
        return f"upi:{amount}"


@dataclass
class OrderItem:
    name: str
    price: int
    qty: int


@dataclass
class Order:
    order_id: str
    items: list[OrderItem]              # composition, 1..*
    status: str = "placed"              # an Enum in real code

    def total(self) -> int:
        return sum(i.price * i.qty for i in self.items)


@dataclass
class Customer:
    name: str
    orders: list[Order] = field(default_factory=list)   # 1 to *

    def checkout(self, order: Order, method: PaymentMethod) -> str:  # uses
        self.orders.append(order)
        return method.pay(order.total())


asha = Customer("Asha")
order = Order("A1", [OrderItem("Dosa", 80, 2), OrderItem("Coffee", 30, 1)])
print(asha.checkout(order, UpiPay()))  # upi:190
```

The mapping rule I keep in my head: **is-a becomes a parent class or Protocol, has-a becomes a field, uses becomes a method parameter.**

### How I sketch one in an interview

1. List nouns from the requirements. Circle the ones with their own data or rules. Those are classes.
2. Draw boxes with names only. No fields yet.
3. Draw lines and ask, for each: is-a, has-a, or uses? Add multiplicity.
4. Mark the things likely to change (payment, pricing, notifications) as `<<interface>>`.
5. Only now add the two or three key fields and methods per box.
6. Walk one use case across the diagram aloud ("customer places an order, order computes total, payment method charges").

Five minutes, not fifteen. The diagram is a tool for agreeing on structure before code, not an art project.

## When not to use it

- Do not draw every getter, setter and field. Show what explains the design.
- Skip sequence diagrams, package diagrams and the rest of UML unless asked. One class diagram is enough for most LLD rounds.
- Do not argue about aggregation vs composition notation. If unsure, write "has" on the line and move on.
- For a two-class problem, just write the code.

## Where you've seen it

| Diagram idea | Web world version |
|---|---|
| Has-many with multiplicity | Eloquent `hasMany`, Django `ForeignKey`, SQL foreign keys |
| Composition (dies with parent) | `ON DELETE CASCADE` |
| Aggregation (survives) | `ON DELETE SET NULL`, a many-to-many pivot table |
| Is-a | `class Admin extends User`, TypeScript `implements` |
| Diagram tools | ER diagrams in MySQL Workbench, dbdiagram.io, Mermaid in GitHub READMEs |

If you have drawn an ER diagram for a database, you are most of the way there. A class diagram adds methods and is-a links.

## Try it

Draw a text class diagram for a library: `Library`, `Book`, `BookCopy`, `Member`, `Loan`. Decide:

1. Which links are has-a and which are uses?
2. What is the multiplicity between `Book` and `BookCopy`? Between `Member` and `Loan`?
3. Is anything likely to change enough to deserve an `<<interface>>`? (Hint: fine rules.)

Then turn two of the boxes into dataclasses.

## Interview angle

*"I sketch a simple class diagram before coding: boxes for classes with their key fields and methods, and lines that say is-a, has-a, or uses, with multiplicity like one-to-many. Is-a becomes inheritance or an interface, has-a becomes a field, and uses becomes a method parameter. I mark the parts likely to change as interfaces. Then I walk through one use case on the diagram so the interviewer and I agree on the structure before I write code."*

**Follow-up:** "What is the difference between aggregation and composition?"

Both are has-a. In composition the part's life is tied to the whole: an order's line items disappear with the order. In aggregation the part lives independently: a team has players, but a player still exists if the team is disbanded.
