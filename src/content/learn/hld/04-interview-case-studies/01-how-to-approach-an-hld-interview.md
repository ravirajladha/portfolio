---
title: How to approach an HLD interview
summary: A repeatable plan for a 45 to 60 minute system design round, with a minute-by-minute table, the sentences I say out loud at each step, and the mistakes that sink most candidates.
minutes: 9
level: Beginner
---

## In one line

A system design round is graded on **how you drive an open problem to a reasonable design**, so I follow the same five steps every time: requirements, estimates, API and data, high-level design, then deep dives.

## A real-world picture

Think of an architect meeting a family who wants a house. A good architect does not start drawing walls. They ask how many people live there, whether grandparents visit, what the budget is, and whether the plot floods in the monsoon. Only then do they sketch rooms, and only after the sketch do they argue about plumbing.

The interviewer is that family, and they are deliberately vague. A few words I use below:

- **HLD (high-level design)**: boxes and arrows for a whole system: services, databases, caches, queues.
- **Functional requirement**: what the system does ("users can send a message").
- **Non-functional requirement**: how well it does it (latency, availability, scale, consistency).
- **Back-of-envelope estimate**: rough arithmetic that tells you whether you need one server or a thousand.
- **Deep dive**: zooming into one hard part and defending a choice.

## The problem

When I first practised, I heard "design WhatsApp", said "WebSockets, Node, MongoDB, Redis", and started drawing. Twenty minutes later the interviewer asked "how many users?" and my design was off by three orders of magnitude. There is no single right answer in HLD. What hurts is:

- **No scope**: you design everything, so you design nothing well.
- **No numbers**: you cannot justify sharding, caching or a queue.
- **Silence**: the interviewer cannot grade thinking they cannot hear.
- **No trade-offs**: every choice has a cost, and naming it is the senior signal.

## How it works

Here is the plan I use for a 45 minute round. For 60 minutes I keep the same proportions and spend the extra time in deep dives.

| Minutes | Step | Output on the whiteboard |
|---------|------|--------------------------|
| 0 to 5 | Clarify requirements | 3 to 5 functional, 3 to 4 non-functional, an out-of-scope list |
| 5 to 10 | Estimates | QPS, storage per year, read/write ratio, peak factor |
| 10 to 15 | API and data model | 3 to 5 endpoints, main tables or key-value shapes |
| 15 to 25 | High-level design | One diagram, walked through for the main read and write path |
| 25 to 40 | Deep dives | 2 or 3 hard parts, each with options and a choice |
| 40 to 45 | Wrap up | Bottlenecks, failure cases, what I would do next |

```text
  clarify --> estimate --> API + data --> diagram --> deep dives --> wrap up
    5 min       5 min        5 min        10 min       15 min        5 min
     |            |                          |             |
     |            +-- numbers justify -------+             |
     +-- scope decides which deep dives matter ------------+
```

### What I say out loud at each step

**Requirements.** "Before I design, I want to pin down scope. Is this one-to-one chat only, or groups too? Do we need read receipts? What scale are we targeting, roughly daily active users?" Then I write the list and say "I'll leave out search and voice calls unless you want them."

**Estimates.** "Let me do rough numbers so the design is grounded. 100 million daily users, 40 messages each, that's 4 billion a day. A day is about 86,400 seconds, call it 100,000, so roughly 40,000 writes per second on average, maybe 3x at peak, so 120,000." I always round to friendly numbers and say so. See [back-of-envelope estimation](/learn/hld/01-foundations/02-back-of-envelope-estimation) for the cheat sheet.

**API and data.** "The core API is `POST /messages` and a WebSocket for delivery. The main table is messages keyed by conversation id and a sortable message id." The API forces me to say what data moves, which catches gaps early.

**High-level design.** I draw the simplest diagram that works, then walk one request through it: "A user sends a message, it hits the [load balancer](/learn/hld/02-building-blocks/01-load-balancers), goes to a chat server, gets written to the store, then pushed to the recipient's connection." Then the read path.

**Deep dives.** "The hardest parts here are ordering and offline delivery. Which would you like me to go deeper on?" Letting the interviewer pick shows I know what is hard, and they often have a rubric item they want to hit.

**Wrap up.** "The main bottleneck is the hot partition for large groups. If I had more time I'd add monitoring on delivery lag and a dead-letter queue for failed pushes."

### Common mistakes I watch for in myself

| Mistake | What to do instead |
|---------|--------------------|
| Jumping to tools ("use Kafka") | Say the need first ("I need a durable buffer"), then the tool |
| Estimating for 10 minutes | Three or four numbers is enough; move on |
| Drawing 20 boxes at once | Start with 5, add boxes only when a requirement demands one |
| Ignoring the interviewer's hints | A hint is a rubric item; follow it |
| Saying "it scales" | Say how: [sharding](/learn/hld/02-building-blocks/06-sharding) by what key, [caching](/learn/hld/02-building-blocks/02-caching) what data |
| One "best" answer | Give two options, pick one, name the cost |
| Forgetting failure | Ask "what if this box dies?" for every box on the diagram |

## When not to use it

The template is a guide, not a script. If the interviewer says "assume the requirements, show me the storage layer", I skip ahead; insisting on my plan looks rigid. For an AI round like a [RAG system](/learn/hld/05-ai-systems/01-rag-system), estimates shift from QPS to tokens and GPU cost, but the order stays the same.

## Where you've seen it

| HLD step | What a web developer already does |
|----------|-----------------------------------|
| Clarify requirements | Grooming a Jira ticket before estimating it |
| Estimates | Checking if a Laravel app on one server can take a sale-day spike |
| API and data model | Writing routes and migrations before controllers |
| High-level design | The architecture diagram in a project README |
| Deep dives | A PR review where someone asks "what about concurrency here?" |
| Wrap up | The "known issues" section of a release note |

## Try it

Set a 45 minute timer and pick [URL shortener](/learn/hld/04-interview-case-studies/02-url-shortener). Talk out loud (record yourself on the phone) and follow the table. Afterwards, check: did I write an out-of-scope list? Did I compute QPS and storage? Did I name one trade-off per deep dive? Whatever step ran over is the one to practise next.

## Interview angle

*"I start by clarifying scope: the core features, the scale, and what matters most among latency, availability and consistency, and I write down what I'm leaving out. Then I do quick estimates so my choices are justified by numbers. I sketch the API and data model, draw a simple high-level design, and walk the main read and write paths through it. Then I pick the two or three hardest parts, ideally with your input, and for each I give options, choose one, and name the cost. I finish with bottlenecks and failure modes."*

**Follow-up:** "What if you don't know a technology I ask about?"
I say so, then reason from first principles: what properties it must have (durable, ordered, partitioned) and how I'd get them with tools I do know. Honest reasoning scores better than bluffing.
