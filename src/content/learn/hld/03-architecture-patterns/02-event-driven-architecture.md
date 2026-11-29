---
title: Event-driven architecture: announce, don't call
summary: Services publish facts like OrderPlaced and others react on their own time. How it cuts latency and coupling, what Kafka topics, partitions and consumer groups do, and the duplicates and ordering problems it brings.
minutes: 8
level: Intermediate
---

## In one line

In event-driven architecture a service **announces that something happened, and any number of other services react to it**, instead of the first service calling each of them and waiting.

## A real-world picture

In a school, the principal does not walk to every classroom to say the exam is postponed. She makes one announcement on the PA system. Teachers, the canteen and the transport desk each hear it and do their own thing. She does not know or care who is listening, and if the transport desk is out for lunch, they hear the recording later.

Words I use here:

- Event: a record of a fact that already happened, named in past tense: `OrderPlaced`, `PaymentFailed`.
- Producer: the service that publishes an event.
- Consumer: a service that reacts to it.
- Broker: the middleman that stores and delivers events (Kafka, RabbitMQ, AWS SNS with SQS).
- Topic: a named stream of events, like `orders`.

## The problem

Here is a checkout endpoint that calls everything directly, the way my first Laravel apps did:

```text
 POST /orders
   save order               20 ms
   -> inventory service     50 ms
   -> email service         80 ms
   -> SMS service          120 ms
   -> loyalty points        40 ms
   -> analytics             30 ms
   total                  ~340 ms, and it fails if ANY of them fails
```

Why it hurts:

- Latency adds up. The user waits for an SMS provider that has nothing to do with whether the order is placed.
- Availability multiplies down. Five dependencies at 99.9 percent each: 0.999^5 = 99.5 percent. The SMS provider's bad day becomes your checkout's bad day.
- Coupling. Adding a "notify the restaurant" step means editing and redeploying the orders service, owned by another team.
- Load spikes travel. A sale sends 5,000 orders per second straight into the email service, which can only handle 500.

## How it works

The orders service does only what must be done before replying, then publishes one event:

```text
                       +---------------------+
 POST /orders -> save  |  Kafka topic        |
 order, publish ------>|  "orders"           |----> inventory consumer
 reply 201 (~25 ms)    |  partition 0  [...] |----> email consumer  (own pace)
                       |  partition 1  [...] |----> loyalty consumer
                       |  partition 2  [...] |----> analytics consumer
                       +---------------------+
```

What changes:

1. The user waits about 25 ms, not 340 ms.
2. If the email service is down for ten minutes, events wait in Kafka and are processed when it returns. Checkout keeps working.
3. A new team can subscribe to `orders` without the orders team changing anything.
4. **The broker absorbs spikes.** 5,000 events per second arrive; the email consumer drains them at 500 per second and catches up after the rush.

### How Kafka spreads the work

- A topic is split into partitions. Each partition is an ordered, append-only log.
- Events with the same key (say `order_id` or `user_id`) always go to the same partition, so they stay in order relative to each other.
- A consumer group is a set of instances of one consumer service. Each partition is read by exactly one instance in the group, so 12 partitions allow up to 12 parallel email workers.
- Each group tracks its own position (offset), so analytics can be hours behind while inventory is current.

Sizing: if one email worker handles 100 events per second and peak is 3,000, I need 30 workers, so at least 30 partitions. Partition count is easy to set high early and painful to change later.

### Two event styles

| Style | Event contains | Trade-off |
|---|---|---|
| Notification | `{"type": "OrderPlaced", "order_id": 991}` | Small, but consumers call back to fetch details |
| Event-carried state | Full order: items, total, address | Consumers are independent, but events are bigger and schema changes ripple |

### The problems it brings

- Duplicates. Brokers deliver at least once: a consumer may crash after acting but before saving its offset, and get the event again. **Every consumer must be idempotent**, so processing twice has the same effect as once. See [Idempotency, retries and timeouts](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts).
- Ordering is only per partition. `OrderCancelled` can overtake `OrderPlaced` if they have different keys.
- Lost events. If you save the order and then crash before publishing, the event never goes out. The outbox pattern fixes this; see [Distributed transactions and sagas](/learn/hld/03-architecture-patterns/04-distributed-transactions-and-sagas).
- Poison messages. One malformed event that always crashes the consumer blocks its partition. After a few retries, move it to a dead-letter queue (a side queue for failed messages) and alert.
- Harder debugging. There is no single stack trace. You need a correlation ID on every event and tracing; see [Observability](/learn/hld/03-architecture-patterns/06-observability).

## When not to use it

- When the caller needs the answer now. "Is this coupon valid?" must be a direct call, not an event.
- When the flow must be all-or-nothing and immediate, like debiting a wallet and confirming in the same request.
- Small apps. A Laravel queue job is already enough; running a Kafka cluster for 50 orders a day is a cost with no payoff.
- When nobody can say who consumes an event. Too many events with unclear owners become a hidden web of dependencies that is harder to follow than direct calls.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Event plus listeners | Laravel `event(new OrderPlaced($order))` with listeners |
| Async consumer | `ShouldQueue` listeners on Redis or SQS, Celery tasks |
| In-process version | The [Observer pattern](/learn/lld/03-design-patterns/08-observer) |
| Broker | Kafka, RabbitMQ, AWS SNS to SQS fan-out |
| Dead-letter queue | Laravel `failed_jobs` table, SQS DLQ |
| Browser version | `addEventListener` and custom DOM events in React apps |

## Try it

Take a "user signs up" flow that currently does: create user, send welcome email, create a free-trial subscription, add to the CRM, post to a Slack channel.

1. Decide which steps must happen before replying and which can be events.
2. Name the event and decide what fields it carries.
3. Pick a partition key, and say what goes wrong if two events for the same user land in different partitions.

## Interview angle

*"In event-driven design a service does its core work, publishes a past-tense event like OrderPlaced to a broker such as Kafka, and returns. Other services consume it independently. That cuts user-facing latency, isolates failures because the broker buffers events while a consumer is down, smooths load spikes, and lets new consumers join without changing the producer. The costs are at-least-once delivery, so consumers must be idempotent; ordering only within a partition, so I key by order or user ID; and harder debugging, so I add correlation IDs and tracing. I keep synchronous calls for anything the user needs an answer to right now."*

**Follow-up:** "Kafka or RabbitMQ?"

RabbitMQ is a classic queue: messages are removed once acknowledged, with flexible routing, good for task distribution. Kafka is a durable log: events are kept for days, many consumer groups read the same stream at their own pace, and you can replay history, which suits event streams and analytics. More in [Message queues](/learn/hld/02-building-blocks/08-message-queues).
