---
title: CQRS and event sourcing: separate the reading from the writing
summary: CQRS keeps one model for changing data and another shaped for reading it. Event sourcing stores every change as an event and rebuilds state from them. When each helps, and why they are often overkill.
minutes: 9
level: Advanced
---

## In one line

CQRS means **writes and reads use different models, often different databases**; event sourcing means **you store the list of changes, not the current state**, and compute state by replaying them.

## A real-world picture

A bank branch keeps two things. The ledger book records every deposit and withdrawal, line by line, in strict order, and nobody ever erases a line. The passbook printout and the branch's daily summary sheet are views made from that ledger, shaped for whoever reads them. If the summary sheet gets coffee spilled on it, the clerk reprints it from the ledger.

The ledger is event sourcing. Having a separate, read-friendly summary is CQRS.

Words I use here:

- CQRS: Command Query Responsibility Segregation. Commands change data; queries read it; they get separate models.
- Write model: the normalised, rule-checking side (PostgreSQL tables with constraints).
- Read model or projection: a copy of the data reshaped for one screen or query, built from changes.
- Event store: an append-only table or log of events, the source of truth in event sourcing.
- Snapshot: a saved state at some point, so you replay only the events after it.

## The problem

An e-commerce seller dashboard. Writes are modest: about 50 orders per second at peak. Reads are heavy and varied: 5,000 queries per second, filtered by status, date, city, product, with totals and full-text search on customer names.

One PostgreSQL schema has to serve both:

- Normalised tables are good for writes, but the dashboard query joins orders, items, products, customers and payments. At 5,000 QPS that is the database's whole CPU.
- Indexes for every filter combination slow down every write. Ten indexes on `orders` means ten index updates per insert.
- Full-text search and faceted counts ("324 orders in Pune") are not what a row store is built for.

A separate problem: an auditor asks, "what was this wallet's balance on 3 March, and which change made it go negative?" If the table only stores `balance = 300`, that history is gone. Overwriting state loses the story.

## How it works

### CQRS

```text
  commands (place, cancel)                  queries (dashboard, search)
          |                                           ^
          v                                           |
 +-------------------+   OrderPlaced,   +---------------------------+
 | write model       |   OrderShipped   | read models               |
 | PostgreSQL        |----------------->| Elasticsearch (search)    |
 | normalised, rules |   via Kafka or   | Redis (counters)          |
 | ~50 writes/s      |   CDC            | denormalised order rows   |
 +-------------------+                  +---------------------------+
                                           ~5,000 reads/s, lag ~1 s
```

1. Commands go to the write side, which checks rules (stock available, valid address) inside a normal transaction.
2. Each change is published as an event, through Kafka or change data capture (CDC, a tool like Debezium that reads the database's change log).
3. Projectors (small consumers) update each read model, shaped exactly like the screen needs: one flat document per order in Elasticsearch, a counter per city in Redis.
4. Reads hit the read models and never touch the write database.

The price is lag. The read side is typically 100 ms to a few seconds behind, so it is **eventually consistent**. After placing an order, the dashboard may not show it for a second. The usual fix is read-your-writes on the write side for the screen right after the action; see [CAP and consistency](/learn/hld/01-foundations/05-cap-and-consistency).

### Event sourcing

Instead of updating a `balance` column, append an event for every change:

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class WalletEvent:
    kind: str      # "Credited" or "Debited"
    amount: int    # in paise


def balance(events: list[WalletEvent]) -> int:
    total = 0
    for event in events:
        total += event.amount if event.kind == "Credited" else -event.amount
    return total


log = [
    WalletEvent("Credited", 50_000),   # added Rs 500
    WalletEvent("Debited", 12_000),    # paid Rs 120 for lunch
    WalletEvent("Debited", 8_000),     # Rs 80 auto ride
]
print(balance(log))          # current state: 30000 paise
print(balance(log[:2]))      # state "as of" the second event: 38000
```

What this buys:

- Full audit trail, for free. Every change is a row with a timestamp and who did it.
- Time travel. Replay up to any point to see past state, as the last line shows.
- New read models later. Need a "monthly spend by category" view next year? Replay all events into it.

Replaying gets slow: a wallet with 100,000 events takes a while to fold. So you save a **snapshot** every, say, 1,000 events, and replay only from the latest snapshot. That caps work at 1,000 events per load.

Event sourcing and CQRS fit together naturally: the event store is the write model, and projections are the read models. But each can be used without the other.

## When not to use it

- Most CRUD apps need neither. A Laravel app with a read replica and a cache handles a lot. CQRS adds a broker, projectors and lag to debug.
- Event sourcing makes simple things hard: "fix a typo in the customer's name" becomes a new event; deleting personal data for privacy laws needs careful design (often encrypting per user and throwing away the key).
- Changing event shapes is painful. Old events live forever, so every version must still be readable.
- If users cannot tolerate even a second of staleness on a screen, a separate read store needs extra work for that screen.

I reach for CQRS when reads and writes have very different shapes or loads, and event sourcing when history is the product: ledgers, wallets, order status timelines, audit-heavy domains.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Separate read model | Syncing MySQL rows into Elasticsearch or Algolia via Laravel Scout |
| Projection | A nightly job building a `daily_sales` summary table |
| Event store | An `order_status_history` table that is only ever inserted into |
| CDC | Debezium streaming the MySQL binlog into Kafka |
| Event sourcing everywhere | Git: commits are events, your working tree is a projection |
| Snapshot | Redux state rebuilt from actions, with saved state on reload |

## Try it

Model a cricket match scorecard with event sourcing. Events: `RunsScored(runs)`, `Wicket`, `Extra(runs)`. Write a function that folds a list of events into `(total_runs, wickets)`. Then add a second projection, "runs per over", from the same events without changing the first one. Notice you did not touch the stored events at all.

## Interview angle

*"CQRS separates the write model from the read model. Writes go to a normalised database that enforces rules; changes are published as events or through change data capture, and projectors build read models shaped for each query, like Elasticsearch for search and Redis for counters. That lets reads and writes scale and evolve separately, at the cost of eventual consistency, usually under a second. Event sourcing stores every change as an immutable event and derives current state by replaying, with snapshots to keep it fast. That gives a full audit trail and lets you build new views later. I'd use them for ledgers or read-heavy dashboards, not for ordinary CRUD."*

**Follow-up:** "How do you handle a projector that crashed and missed events?"

Projectors track their own position in the event stream, like a Kafka offset. On restart they continue from the last saved position, and since delivery is at least once, the projection update must be idempotent, for example an upsert keyed by order ID with the event version. If a projection is corrupted, I drop it and rebuild it by replaying from the start. Related: [Event-driven architecture](/learn/hld/03-architecture-patterns/02-event-driven-architecture).
