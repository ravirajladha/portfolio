---
title: What LLD is, and how to use this track
summary: Low-level design is about the classes, methods and relationships inside one service. Here is how it differs from system design, what interviewers look for, and the order I study it in.
minutes: 6
level: Beginner
---

## In one line

Low-level design (LLD) is deciding **which classes exist, what each one owns, and how they talk to each other** inside a single program.

## A real-world picture

Think of opening a restaurant.

High-level design (HLD) is the city plan: how many branches, where the central kitchen sits, how delivery partners reach each branch, what happens when one branch is flooded with orders on a Friday night. Boxes and arrows between big pieces.

Low-level design is one kitchen: who takes the order, who cooks, who plates, what the order ticket looks like, and what happens when the tandoor guy is on leave. People, their jobs, and the hand-offs between them.

A few words I will use a lot:

- Class: a blueprint for objects, like the job description "cashier".
- Object: one real thing made from a class, like Ramesh, today's cashier.
- Responsibility: the one job a class is trusted to do.
- Relationship: how two classes are connected (one owns the other, one uses the other, one is a kind of the other).

## LLD vs HLD

| | High-level design (system design) | Low-level design |
|---|---|---|
| Zoom level | Many services, databases, queues | One service, its classes |
| Typical question | "Design Twitter's feed for 300M users" | "Design a parking lot" or "Design an LRU cache" |
| Output | Box-and-arrow architecture diagram | Class diagram plus working code |
| Talks about | Scaling, sharding, caching, availability | Responsibilities, interfaces, patterns, extensibility |
| Measured by | Does it survive load? | Is it easy to change and test? |

As a web developer I had been doing LLD for years without the name. Every time I split a fat Laravel controller into a service class and a repository, that was a low-level design decision. What I lacked was the vocabulary and the habits that make those decisions on purpose instead of by accident.

## What interviewers check

An LLD round is usually 45 to 60 minutes. You get a vague prompt and are expected to end with a class design and some real code. From what I have read and been through, they are checking five things:

1. Clarifying requirements. Do you ask what is in scope before drawing anything?
2. Finding entities. Can you pull nouns (Vehicle, Slot, Ticket) out of a story and turn them into classes?
3. Assigning responsibilities. Does each class do one clear job, or is there a god class doing everything?
4. Designing for change. When they say "now add electric vehicle charging", does your design bend or break?
5. Writing clean code. Clear names, small methods, type hints, and something that actually runs.

Notice that **"knows 23 patterns by heart" is not on the list**. Patterns help, but only as a vocabulary for decisions you can already justify.

Here is the kind of thing an interviewer is happy to see early: a tiny, honest model of the domain.

```python
from dataclasses import dataclass
from enum import Enum


class VehicleSize(Enum):
    SMALL = 1
    LARGE = 2


@dataclass
class Slot:
    slot_id: str
    size: VehicleSize
    occupied: bool = False

    def can_fit(self, size: VehicleSize) -> bool:
        return not self.occupied and size.value <= self.size.value


slots = [Slot("A1", VehicleSize.SMALL), Slot("B1", VehicleSize.LARGE)]
free = [s.slot_id for s in slots if s.can_fit(VehicleSize.LARGE)]
print(free)  # ['B1']
```

Nothing clever. But the rule "can this vehicle fit here?" lives on the slot, where it belongs, and not in some 200-line `park()` function.

## How to use this track

I wrote this track in the order I wish I had learned it. Each part builds on the one before.

| Part | What it gives you | Start at |
|---|---|---|
| 1. Foundations | The OOP words and diagrams everything else assumes | [OOP in plain words](/learn/lld/01-foundations/02-oop-in-plain-words) |
| 2. SOLID | Five rules for classes that are easy to change | [Single Responsibility](/learn/lld/02-solid/01-single-responsibility) |
| 3. Design patterns | Named, reusable shapes for common problems | [Factory](/learn/lld/03-design-patterns/01-factory) |
| 4. From my projects | The same ideas in code I actually shipped | [Pure core, thin edges](/learn/lld/04-from-my-projects/01-pure-core-thin-edges) |
| 5. Interview case studies | Full problems solved end to end | [How to approach an LLD interview](/learn/lld/05-interview-case-studies/01-how-to-approach-an-lld-interview) |

Every lesson has the same shape: a one-line idea, an everyday picture, broken code, fixed code, when not to use it, where you have already seen it in web frameworks, a short exercise, and an interview answer you can say out loud.

My advice for reading it:

- **Run the code.** Every snippet is plain Python 3.12 with no installs. Paste it, run it, break it.
- Do the "Try it" before moving on. Fifteen minutes of typing beats an hour of reading.
- Say the interview answer aloud. It feels silly. It is also the fastest way to find the parts you do not really understand.
- Do not rush to patterns. If Parts 1 and 2 feel solid, patterns become obvious. If they do not, patterns become memorised trivia.

## Where you've seen it

| LLD idea | Web world version |
|---|---|
| Splitting responsibilities | Laravel controller vs service vs repository |
| Interfaces | Laravel contracts, TypeScript interfaces, Spring `@Service` beans |
| Composition | React components built from smaller components |
| Design for change | Adding a new payment gateway without touching checkout code |
| Entities | Your Eloquent or Django models |

## Try it

Pick an app you use daily, like Swiggy or a movie booking app. In 15 minutes, write down:

1. Five nouns that would become classes.
2. One sentence per class saying what it is responsible for.
3. One change the business might ask for next month, and which class would have to change.

If your answer to step 3 is "almost all of them", that is exactly the pain this track is about.

## Interview angle

*"Low-level design is the design inside one service: which classes exist, what each is responsible for, and how they depend on each other. System design is the zoomed-out view of services, databases and scaling. In an LLD round I start by clarifying requirements and scope, pull out the main entities, give each class one clear responsibility, and keep the parts that are likely to change behind interfaces so new features are additions, not rewrites. Then I write clean, runnable code and walk through a use case to show it works."*

**Follow-up:** "How is LLD different from just writing code?"

Writing code answers "does it work today?". LLD answers "will it still be easy to change in six months, when the requirements move?". It is the planning step that decides where each piece of logic lives before you type it.
