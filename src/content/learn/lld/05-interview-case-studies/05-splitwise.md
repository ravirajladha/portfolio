---
title: Splitwise
summary: An expense-sharing app with equal, exact and percent splits, net balances per person, and a greedy debt simplification that settles a group in few payments.
minutes: 12
level: Intermediate
---

## In one line

Every expense turns into **one number per person, their net balance**, and splitting rules are strategies that decide how an amount becomes shares.

## Requirements

Splitwise is the app my friends and I use after a Goa trip so nobody has to remember who paid for the cab. I clarify: groups or just friends? Which split types? Do we need to simplify debts? Currency? Then:

Functional:

- Add an expense: who paid, how much, among which people, and how it is split.
- Split types: equal, exact amounts, percentages. Each must add up to the total.
- Show each person's balance: positive means others owe them, negative means they owe.
- Simplify debts: produce a short list of "A pays B amount" that settles everyone.

Non-functional:

- Money must never drift by a paisa. Rounding is explicit.
- New split types (by shares, by adjustment) should be easy to add.

Deliberately left out: users and login, multiple currencies, recording settlements, notifications, editing old expenses. I say these exist and the design leaves room for them.

## Entities

| Entity | Why it exists |
|--------|---------------|
| `Split` | Abstract rule: given an amount and people, return each person's share |
| `EqualSplit`, `ExactSplit`, `PercentSplit` | The three rules |
| `Expense` | One bill: description, payer, amount, computed shares |
| `ExpenseManager` | Records expenses, keeps net balances, simplifies debts |

I store amounts as integer paise, not floats. `0.1 + 0.2` is not `0.3` in floating point, and a finance app that loses a paisa per expense is a bug report waiting to happen. Users are plain strings here; in a fuller design they would be a `User` class.

## Class design

```text
<<abstract>> Split
  + shares(amount, users) -> dict[user, int]
      ^            ^             ^
 EqualSplit   ExactSplit     PercentSplit
              - amounts      - percents

Expense
  - description, paid_by, amount, shares

ExpenseManager
  - expenses: list[Expense]
  - net: dict[user, int]      (+ is owed, - owes)
  + add_expense(desc, paid_by, amount, users, split) -> Expense
  + simplify() -> list[(debtor, creditor, amount)]
```

The split types are a [Strategy](/learn/lld/03-design-patterns/07-strategy). Each one validates its own input (exact amounts sum to total, percents sum to 100), so the manager never grows a `match split_type` block. Adding "split by shares" (2 shares for the couple, 1 for each single) is a new class, which is [Open/Closed](/learn/lld/02-solid/02-open-closed).

## Code

```python
from abc import ABC, abstractmethod
from collections import defaultdict
from dataclasses import dataclass
import heapq


class Split(ABC):
    @abstractmethod
    def shares(self, amount: int, users: list[str]) -> dict[str, int]: ...


class EqualSplit(Split):
    def shares(self, amount: int, users: list[str]) -> dict[str, int]:
        base, extra = divmod(amount, len(users))
        # the first `extra` people pay one paisa more, so the total always matches
        return {u: base + (1 if i < extra else 0) for i, u in enumerate(users)}


class ExactSplit(Split):
    def __init__(self, amounts: dict[str, int]) -> None:
        self.amounts = amounts

    def shares(self, amount: int, users: list[str]) -> dict[str, int]:
        if sum(self.amounts.values()) != amount:
            raise ValueError("exact amounts must add up to the total")
        return dict(self.amounts)


class PercentSplit(Split):
    def __init__(self, percents: dict[str, float]) -> None:
        self.percents = percents

    def shares(self, amount: int, users: list[str]) -> dict[str, int]:
        if round(sum(self.percents.values()), 6) != 100:
            raise ValueError("percents must add up to 100")
        result = {u: int(amount * p / 100) for u, p in self.percents.items()}
        first = next(iter(result))
        result[first] += amount - sum(result.values())  # rounding leftover
        return result


@dataclass
class Expense:
    description: str
    paid_by: str
    amount: int  # in paise, never floats for money
    shares: dict[str, int]


class ExpenseManager:
    def __init__(self) -> None:
        self.expenses: list[Expense] = []
        self.net: dict[str, int] = defaultdict(int)  # + means others owe you

    def add_expense(self, description: str, paid_by: str, amount: int,
                    users: list[str], split: Split) -> Expense:
        shares = split.shares(amount, users)
        expense = Expense(description, paid_by, amount, shares)
        self.expenses.append(expense)
        self.net[paid_by] += amount
        for user, share in shares.items():
            self.net[user] -= share
        return expense

    def simplify(self) -> list[tuple[str, str, int]]:
        """Greedy: biggest debtor pays biggest creditor. At most n-1 payments."""
        creditors = [(-bal, u) for u, bal in self.net.items() if bal > 0]
        debtors = [(bal, u) for u, bal in self.net.items() if bal < 0]
        heapq.heapify(creditors)
        heapq.heapify(debtors)
        payments = []
        while creditors and debtors:
            credit, creditor = heapq.heappop(creditors)
            debt, debtor = heapq.heappop(debtors)
            pay = min(-credit, -debt)
            payments.append((debtor, creditor, pay))
            if -credit > pay:
                heapq.heappush(creditors, (credit + pay, creditor))
            if -debt > pay:
                heapq.heappush(debtors, (debt + pay, debtor))
        return payments


def rupees(paise: int) -> str:
    return f"Rs {paise / 100:.2f}"


if __name__ == "__main__":
    group = ["asha", "ravi", "meera"]
    book = ExpenseManager()
    book.add_expense("Dinner", "asha", 100_000, group, EqualSplit())
    book.add_expense("Cab", "ravi", 60_000, group,
                     ExactSplit({"asha": 20_000, "ravi": 10_000, "meera": 30_000}))
    book.add_expense("Hotel", "meera", 300_000, group,
                     PercentSplit({"asha": 50, "ravi": 25, "meera": 25}))
    for user in group:
        print(user, rupees(book.net[user]))
    for debtor, creditor, amount in book.simplify():
        print(f"{debtor} pays {creditor} {rupees(amount)}")
```

Output:

```text
asha Rs -1033.34
ravi Rs -583.33
meera Rs 1616.67
asha pays meera Rs 1033.34
ravi pays meera Rs 583.33
```

## Walkthrough

1. `EqualSplit` uses `divmod`. Rs 1,000 among three is 33,333 paise each with 1 paise left over, so the first person pays 33,334. The shares always add up to the total exactly.
2. `PercentSplit` truncates each share and gives the rounding leftover to the first person. A real app might give it to the payer; the point is that the rule is written down, not accidental.
3. `add_expense` does the key move: the payer's net goes up by the full amount, and each person's net goes down by their share. The payer's own share cancels out part of what they paid. I never store "who owes whom" pairs; **a single net number per person is enough**, and the nets always sum to zero.
4. Asha paid 1,000 for dinner but owes 333.34 for it, 200 for the cab and 1,500 for the hotel, so she ends at minus 1,033.34. Meera paid the 3,000 hotel and is owed 1,616.67.
5. `simplify` puts creditors and debtors in two heaps (priority queues that hand back the largest first; Python's `heapq` is a min-heap, so I store negatives for creditors). It matches the biggest debtor with the biggest creditor, pays the smaller of the two amounts, and pushes back whoever still has a balance. Each payment settles at least one person, so a group of n people needs at most n - 1 payments.

Without simplification this group would make up to six pairwise payments. With it, two.

## Extensions interviewers ask for

### "Is greedy the minimum number of payments?"

Not always. The true minimum is NP-hard in general (it relates to splitting people into the largest number of zero-sum subgroups). Greedy gives at most n - 1, which is what real apps use. I say this honestly instead of claiming optimality.

### "Groups"

Add a `Group` with members and its own `ExpenseManager`. A person's overall balance is the sum across groups. Simplification usually runs inside one group, so you do not pay a stranger from a different group.

### "Record a settlement"

A payment from Ravi to Meera is just an expense paid by Ravi with an exact split of the full amount to Meera. No new concept needed, which is a sign the model is right.

### "Show the history behind a balance"

The `expenses` list is the source of truth; balances are derived. I could rebuild `net` from the list at any time, the same way an event-sourced system replays events. For an edit, reverse the old expense's effect and apply the new one.

### "Notify people when an expense is added"

Publish an `expense_added` event and let email or push notifiers subscribe ([Observer](/learn/lld/03-design-patterns/08-observer)). The manager should not import an email library ([Single Responsibility](/learn/lld/02-solid/01-single-responsibility)).

### "Concurrency"

Two people adding expenses to one group at once both update `net`. In memory, a lock per group around `add_expense`. In a database, insert the expense and its share rows in one transaction, and compute balances with `SUM` over shares rather than keeping a mutable counter, so there is nothing to race on.

## Interview angle

*"I model each split type as a strategy that turns an amount and a list of people into shares, and each one checks its own rule, like percents summing to 100. Money is integer paise with explicit rounding, so totals never drift. When an expense is added, the payer's net balance goes up by the amount and each participant's goes down by their share, so I only keep one number per person and they always sum to zero. To simplify debts, I put creditors and debtors in max-heaps and repeatedly match the largest of each, which settles a group in at most n minus one payments. It is not always the absolute minimum, since that problem is NP-hard, but it is what real apps do."*

**Follow-up:** "Why not store a matrix of who owes whom?"
It is n squared in size and has to be kept consistent on every expense. Net balances carry the same information needed for settling, in n numbers, and the pairwise view can be rebuilt from the expense list if a user wants it.
