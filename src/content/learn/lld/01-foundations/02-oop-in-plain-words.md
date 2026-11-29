---
title: OOP in plain words: the four pillars
summary: Encapsulation, abstraction, inheritance and polymorphism, explained with a bank counter and small Python code instead of textbook definitions.
minutes: 8
level: Beginner
---

## In one line

Object-oriented programming (OOP) means **bundling data with the rules that protect it**, then letting different objects answer the same request in their own way.

## A real-world picture

Picture a bank counter.

- You never walk into the vault and change your balance yourself. You hand a slip to the cashier, and the cashier follows the rules. That is encapsulation: data is kept behind a counter, and only approved actions can change it.
- You do not know how the core banking software posts a transaction. You only know "deposit" and "withdraw". That is abstraction: showing the simple handle, hiding the machinery.
- A savings account and a current account are both accounts. They share most behaviour but differ in a few rules. That is inheritance: a new class reusing and adjusting an existing one.
- When the manager says "everyone, apply this month's interest", each account type does it differently, but the manager says the same sentence to all of them. That is polymorphism: one call, many behaviours.

## The problem

Here is how I used to write this kind of thing: plain dictionaries and functions scattered around.

```python
account = {"owner": "Asha", "balance": 1000}


def withdraw(acc: dict, amount: int) -> None:
    acc["balance"] -= amount


withdraw(account, 300)
account["balance"] = -5000  # nothing stops this
print(account)
```

Why it hurts:

- Any line of code anywhere can set `balance` to anything. There is no counter, just an open vault.
- The rule "you cannot overdraw" has no home. Each developer will write it (or forget it) in their own function.
- When a second account type arrives, you start writing `if acc["type"] == "savings"` in every function.

## The fix

Let me rebuild it one pillar at a time.

Step 1, encapsulation: keep the data behind methods.

```python
class Account:
    def __init__(self, owner: str, balance: int = 0) -> None:
        self.owner = owner
        self._balance = balance  # leading underscore: "internal, do not touch"

    @property
    def balance(self) -> int:
        return self._balance

    def deposit(self, amount: int) -> None:
        if amount <= 0:
            raise ValueError("Deposit must be positive")
        self._balance += amount

    def withdraw(self, amount: int) -> None:
        if amount > self._balance:
            raise ValueError("Insufficient funds")
        self._balance -= amount


acc = Account("Asha", 1000)
acc.withdraw(300)
print(acc.balance)  # 700
```

Python has no truly private fields. The underscore is a team agreement, and the read-only `balance` property makes the safe path the easy path. The overdraft rule now lives in exactly one place.

Steps 2 to 4, abstraction, inheritance and polymorphism together:

```python
from abc import ABC, abstractmethod


class Account(ABC):
    def __init__(self, owner: str, balance: float) -> None:
        self.owner = owner
        self._balance = balance

    @property
    def balance(self) -> float:
        return self._balance

    @abstractmethod
    def monthly_interest(self) -> float: ...

    def apply_interest(self) -> None:
        self._balance += self.monthly_interest()


class SavingsAccount(Account):
    def monthly_interest(self) -> float:
        return self._balance * 0.04 / 12


class CurrentAccount(Account):
    def monthly_interest(self) -> float:
        return 0.0


accounts: list[Account] = [SavingsAccount("Asha", 12000), CurrentAccount("Ravi", 5000)]
for a in accounts:
    a.apply_interest()  # same call, different behaviour
    print(a.owner, round(a.balance, 2))
```

Step by step:

- Abstraction: `Account` says what every account can do (`apply_interest`) without saying how interest is worked out. `ABC` and `@abstractmethod` mean you cannot create a plain `Account`; you must pick a real type.
- Inheritance: `SavingsAccount` and `CurrentAccount` reuse `__init__`, `balance` and `apply_interest` for free. They only write the one method that differs.
- Polymorphism: the loop does not check types. It calls `apply_interest()` and each object does the right thing. Adding a `FixedDepositAccount` later needs **zero changes to the loop**.

## When not to use it

- Not everything needs a class. A pure function like `gst(amount)` is perfectly fine as a function. Wrapping it in `GstCalculator` just adds ceremony.
- **Deep inheritance trees hurt.** Three or more levels (`Account > SavingsAccount > SeniorSavingsAccount > ...`) become hard to follow. The next lesson, [Composition over inheritance](/learn/lld/01-foundations/03-composition-over-inheritance), shows the usual escape.
- Getters and setters for every field is not encapsulation. If a setter lets anyone write any value, you have built a vault with the door open. Expose actions (`deposit`), not raw fields.
- Plain data can stay plain. For a record with no rules, a `@dataclass` is enough.

## Where you've seen it

| Pillar | Web world version |
|---|---|
| Encapsulation | Eloquent `$fillable` / `$guarded`, Django model methods, React component state you only change through `setState` |
| Abstraction | `Storage::put()` in Laravel hiding S3 vs local disk; `fetch()` hiding sockets |
| Inheritance | `class User extends Model`, `class OrderController extends Controller` |
| Polymorphism | Laravel notification channels (`toMail`, `toSms`), Express middleware all sharing `(req, res, next)` |

## Try it

Add a `FixedDepositAccount` to the second snippet:

1. It pays 7 percent a year.
2. `withdraw` (add it to the base class first) should raise an error for fixed deposits before maturity. Give the class a `matured: bool` flag.
3. Put it in the `accounts` list and confirm the loop works without changes.

If you had to edit the loop, something leaked. Look for an `isinstance` check that crept in.

## Interview angle

*"Encapsulation means an object owns its data and only changes it through methods that enforce the rules, like an account that refuses to overdraw. Abstraction means callers see a simple interface and not the internals. Inheritance lets a subclass reuse a parent's behaviour and change only what differs. Polymorphism means I can call the same method on different objects and each responds in its own way, so the calling code does not need if-else chains on type. Together they let me add new types without editing the code that uses them."*

**Follow-up:** "Abstraction and encapsulation sound the same. What is the difference?"

Encapsulation is about **protecting** state: keep the data inside and guard how it changes. Abstraction is about hiding complexity: show only the operations a caller needs. A class usually does both, but you can have one without the other.
