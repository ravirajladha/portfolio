---
title: How to approach an LLD interview round
summary: The step-by-step method I use for a 45 to 60 minute low-level design round, from clarifying questions to concurrency, plus the mistakes that sink most candidates.
minutes: 9
level: Intermediate
---

## In one line

An LLD round is not a coding test, it is a **guided conversation that ends in working code**, so I follow the same seven steps every time and let the interviewer steer inside them.

## A real-world picture

Think of a tailor stitching a shirt. A good tailor does not grab the scissors first. He asks what the shirt is for (office or wedding), takes measurements, cuts the big pieces, stitches the main seams, and only then adds pockets and buttons. If you ask for a change halfway, he can do it, because the base is sound.

An LLD interview works the same way. **Requirements** are the measurements. Entities (the nouns of the problem, like Car, Spot, Ticket) are the big pieces. Relationships (who owns whom, who talks to whom) are the seams. Extensions are the pockets the interviewer asks for at the end.

## The problem

Here is what I used to do, and what I see many web developers do. The interviewer says "Design a parking lot". I nod and start typing a `ParkingLot` class with forty methods. Ten minutes later the interviewer asks "What about trucks?" or "Two gates at once?" and the whole thing has to be torn up.

That hurts for three reasons:

- I solved a problem nobody asked for, and missed the one they cared about.
- The interviewer never saw my thinking, only a pile of code.
- I left no time for the part that separates a mid-level from a senior answer: extensibility and concurrency.

## The fix

I split a 45 minute round roughly like this. In a 60 minute round I stretch the code and extension steps.

| Step | Minutes | What I say and do |
|------|---------|-------------------|
| 1. Clarify requirements | 5 | Ask questions, write functional and non-functional lists, say what I am leaving out |
| 2. Entities | 3 | Underline the nouns, keep the ones with behaviour or state |
| 3. Relationships | 3 | Has-a, is-a, uses; one-to-many; who owns lifecycle |
| 4. Class diagram | 5 | Text diagram with key fields and methods only |
| 5. Core flows in code | 15-20 | Two or three main use cases, runnable, with a tiny demo |
| 6. Extensions | 5-7 | Show where a new rule plugs in without editing old code |
| 7. Concurrency | 3-5 | Name the race, put the lock in the right place |

Step 1, clarify. I ask about scale (one building or a chain), actors (who uses it), and the two or three things that must work. Then I say out loud: "I will leave out payments and login unless you want them." **Scoping is a skill they grade.**

Step 2 and 3, entities and relationships. I list nouns, then drop the ones that are only data with no behaviour, or fold them into a field. I prefer composition over inheritance here, see [Composition over inheritance](/learn/lld/01-foundations/03-composition-over-inheritance).

Step 4, class diagram. A text diagram is enough. If you need a refresher on the arrows, see [Reading class diagrams](/learn/lld/01-foundations/05-reading-class-diagrams).

Step 5, code the core flow. I write the smallest version that runs, with the rule most likely to change behind an interface. A small example of that shape, a library issuing books:

```python
from dataclasses import dataclass
from typing import Protocol


@dataclass
class Book:
    isbn: str
    title: str


@dataclass
class Member:
    member_id: str
    name: str


class FinePolicy(Protocol):
    def fine(self, days_late: int) -> int: ...


class FlatFine:
    def fine(self, days_late: int) -> int:
        return 10 * max(0, days_late)


class Library:
    def __init__(self, fine_policy: FinePolicy) -> None:
        self.fine_policy = fine_policy
        self.loans: dict[str, str] = {}  # isbn -> member_id

    def issue(self, book: Book, member: Member) -> None:
        if book.isbn in self.loans:
            raise ValueError(f"{book.title} is already issued")
        self.loans[book.isbn] = member.member_id

    def give_back(self, book: Book, days_late: int) -> int:
        del self.loans[book.isbn]
        return self.fine_policy.fine(days_late)


if __name__ == "__main__":
    library = Library(FlatFine())
    book = Book("978-0134685991", "Effective Java")
    library.issue(book, Member("M1", "Asha"))
    print("Fine:", library.give_back(book, days_late=3))
```

The fine rule is a [Strategy](/learn/lld/03-design-patterns/07-strategy) injected through the constructor ([Dependency Inversion](/learn/lld/02-solid/05-dependency-inversion)). When the interviewer says "premium members pay half", I add a class and edit nothing ([Open/Closed](/learn/lld/02-solid/02-open-closed)).

Step 6, extensions. I pre-empt one: "If pricing changes per city, only this class changes." It shows I designed for change instead of reacting to it.

Step 7, concurrency. I name the shared state ("two gates booking the same spot") and say where the lock goes and why it is that narrow. Most candidates skip this and it costs them.

## Common mistakes and when to bend the method

Mistakes I have made or watched others make:

- Pattern stuffing: Using Singleton, Factory and Observer because they exist. Every pattern needs a sentence of "because".
- God class: One `System` class that does everything. Split by reason to change ([Single Responsibility](/learn/lld/02-solid/01-single-responsibility)).
- Silent coding: Typing for ten minutes without talking. Narrate decisions, not keystrokes.
- Floats for money: Use integer paise.
- No demo: Code that is never called is a sketch. A five-line `__main__` proves it works.

When to bend: some companies (Flipkart, Swiggy machine coding rounds) want 90 minutes of working code and care less about the diagram, so I shorten steps 2 to 4 and code sooner. Others want only a diagram and APIs, so I skip running code and go deeper on extensions. **Ask in the first minute which kind of round it is.**

## Where you've seen it

| Interview step | Web developer equivalent |
|----------------|--------------------------|
| Clarify requirements | Grooming a Jira ticket before estimating |
| Entities | Eloquent models or Django models |
| Relationships | `hasMany`, `belongsTo`, foreign keys in SQL |
| Class diagram | ER diagram before writing migrations |
| Strategy behind an interface | Laravel service container binding an interface to a class |
| Concurrency | `SELECT ... FOR UPDATE` or a Redis lock in a checkout API |

## Try it

Set a 45 minute timer and design a vending machine using the seven steps. Write the requirement list first, then a text class diagram, then code `insert_coin`, `select_item` and `dispense`. Save your timestamps for each step and see where the time leaked.

## Interview angle

*"I treat LLD as a conversation with checkpoints. I spend the first five minutes clarifying what must work and what is out of scope. Then I pull out entities and their relationships, draw a quick class diagram, and confirm it with you before coding. I code two or three core flows end to end with a small demo, and I keep the rules most likely to change, like pricing or allocation, behind interfaces so new rules are new classes. In the last few minutes I talk about extensions and about concurrency: which state is shared, where the race is, and where the lock goes."*

**Follow-up:** "What if you run out of time before the code is done?"
I would rather have one flow fully working than three half done. I say which parts are stubbed, and describe in one sentence how each would be filled in.
