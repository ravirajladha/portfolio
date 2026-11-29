---
title: Distributed transactions and sagas: all-or-nothing across services
summary: Once orders, payments and inventory live in different databases, one BEGIN/COMMIT cannot cover them. How two-phase commit works and why it is rarely used, how sagas undo work with compensating steps, and how the outbox pattern stops lost events.
minutes: 9
level: Advanced
---

## In one line

When one business action spans several services, you either **lock everything and commit together (two-phase commit)** or **do each step separately and undo the earlier ones if a later one fails (a saga)**.

## A real-world picture

Booking a family trip: train tickets, a hotel and a cab. No travel agent can book all three in one magic step. A sensible agent books the train, then the hotel, then the cab. If the cab company has nothing, the agent does not pretend; they cancel the hotel and the train, paying any cancellation fee. The trip ends either fully booked or fully cancelled, just not instantly.

Words I use here:

- Transaction: a group of changes that all happen or none do (ACID: atomic, consistent, isolated, durable).
- Two-phase commit (2PC): a protocol where a coordinator asks every database "can you commit?" and only then says "commit".
- Saga: a sequence of local transactions, each with a compensating action that undoes it.
- Compensation: a business-level undo, like a refund, not a database rollback.
- Outbox: a table in the service's own database where events are written in the same transaction as the data.

## The problem

In a monolith, placing an order was one transaction:

```text
BEGIN
  insert order
  decrement stock
  insert payment
COMMIT        -- all three or none
```

After splitting into services, each has its own database:

```text
 order service  -> orders_db     (insert order)        OK
 payment service -> payments_db  (charge Rs 1,499)     OK
 inventory service -> stock_db   (reserve 1 unit)      FAILS: out of stock
```

Now the customer is charged for an item that cannot ship. There is no shared `ROLLBACK`. At 2,000 orders per second, even a 0.1 percent failure rate in the last step is 2 broken orders every second, about 170,000 a day.

## How it works

### Option 1: two-phase commit

```text
            coordinator
   phase 1: "prepare?" ---> orders_db   "yes" (locks rows)
                       ---> payments_db "yes" (locks rows)
                       ---> stock_db    "yes" (locks rows)
   phase 2: "commit!"  ---> all three commit, release locks
```

If anyone says "no" in phase 1, everyone aborts. It gives real atomicity, but:

- Locks are held across network round trips. At ~1 ms per hop and three participants, rows stay locked for several milliseconds, and much longer if one participant is slow.
- If the coordinator crashes after "prepare", participants sit holding locks, unable to decide alone. This is the blocking problem.
- Many modern stores (Kafka, Cassandra, most SaaS payment APIs) do not support it at all. You cannot ask a payment gateway to "prepare".

So **2PC is used inside a single database system or between a few databases you control**, rarely across microservices.

### Option 2: a saga

Each step commits locally. If a step fails, run compensations for the steps already done, in reverse:

```text
 happy path:   create order -> charge payment -> reserve stock -> confirm order
                 (PENDING)       (CHARGED)        (RESERVED)      (CONFIRMED)

 failure:      create order -> charge payment -> reserve stock FAILS
                                     |
               cancel order  <-  refund payment  <-  compensate in reverse
               (CANCELLED)        (REFUNDED)
```

Two ways to run a saga:

| Style | How | Good when |
|---|---|---|
| Choreography | Each service listens for events and emits the next (`PaymentCharged` triggers inventory) | 2 to 4 steps, few teams |
| Orchestration | One orchestrator service tells each step what to do and tracks state | Many steps, need one place to see where an order is |

Things that matter in practice:

1. Visible intermediate states. The order is `PENDING` until the saga finishes; the UI says "confirming your order", not "done". This is the price of no global lock: other requests can see the half-finished state.
2. Compensations must be safe to retry. A refund sent twice is a real loss, so every step uses an idempotency key; see [Idempotency, retries and timeouts](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts).
3. Order steps to minimise pain. Reserve stock before charging money: releasing a reservation is cheap, a refund takes days and annoys customers.
4. Some steps cannot be undone, like an email that was sent. Put those last.

### The outbox pattern: do not lose the event

A saga step usually means "update my database, then publish an event". Two separate actions can half-fail:

```text
 save order to DB  OK
 publish to Kafka  -> process crashes   => order exists, nobody hears about it
```

The fix is to write the event into an `outbox` table in the **same local transaction** as the data:

```text
 BEGIN
   insert into orders (...)
   insert into outbox (event_type, payload) values ('OrderCreated', {...})
 COMMIT                                   -- both or neither

 relay process (polling every ~100 ms, or Debezium CDC):
   read unsent outbox rows -> publish to Kafka -> mark sent
```

If the relay crashes after publishing but before marking the row, the event goes out twice. That is fine as long as consumers are idempotent: the outbox gives **at-least-once delivery**, never zero.

## When not to use it

- If the data can live in one database, keep it there and use a normal transaction. Splitting orders and payments into separate services just to then rebuild atomicity with a saga is self-inflicted pain.
- Sagas give eventual consistency. For "exactly this many seats, never oversold", keep the critical check inside one service's database transaction (for example `UPDATE seats SET held_by = ? WHERE id = ? AND held_by IS NULL`).
- Do not build your own orchestrator engine for a three-step flow. A state column on the order and a few event handlers is enough; tools like Temporal help only when flows get long.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Local transaction | Laravel `DB::transaction(function () { ... })` |
| Compensation | Razorpay or Stripe refund API after a failed fulfilment |
| Orchestrated saga | A Laravel job chain with a `status` column on the order |
| Outbox | Laravel "transactional outbox" packages, or saving jobs to a DB queue in the same transaction |
| CDC relay | Debezium reading the MySQL binlog into Kafka |
| Pending state | "Payment processing, do not refresh" pages |

## Try it

Design a saga for "book a movie ticket": hold seat, charge wallet, issue ticket, send SMS.

1. Write the compensation for each step (one may have none).
2. Reorder the steps so the hardest-to-undo step comes as late as possible.
3. Decide which steps write to an outbox, and what the consumer does if it receives the same `SeatHeld` event twice.

## Interview angle

*"Once each service owns its database, one transaction can't span them. Two-phase commit gives true atomicity with a prepare and a commit phase, but it holds locks across the network, blocks if the coordinator dies, and most brokers and third-party APIs don't support it, so I rarely use it between microservices. Instead I use a saga: each step commits locally and has a compensating action, like a refund, that runs in reverse if a later step fails. I'd orchestrate it for anything over a few steps, keep the order in a visible pending state, make every step idempotent, and use the outbox pattern so the database change and its event are written in one local transaction and the event is never lost."*

**Follow-up:** "What if the compensation itself fails?"

Retry it with backoff, because it is idempotent. If it still fails after the retry limit, park it in a dead-letter queue and alert a human, with the saga marked as stuck in a known state. For money, a daily reconciliation job compares our ledger with the payment provider and catches anything left. More in [Payment system](/learn/hld/04-interview-case-studies/08-payment-system).
