---
title: Message queues: do it later, reliably
summary: Why slow work should leave the request path, the difference between a queue and a log, Kafka versus RabbitMQ and SQS, delivery guarantees, consumer groups and back-pressure.
minutes: 10
level: Intermediate
---

## In one line

A message queue lets one service **hand off work as a message and move on**, while other services pick it up and process it at their own pace, even if they are slow or briefly down.

## A real-world picture

At a busy dosa restaurant, the waiter does not wait at the stove. He puts the order slip on the kitchen rail and goes to the next table. Cooks take slips in order; if orders pile up, the rail gets long but nothing is lost, and the manager can add a cook. Separately, every order is written in a day book, which the accountant and the inventory clerk each read at their own pace, keeping their own bookmark.

The rail is a queue. The day book is a log. Words I will use:

- Producer: the service that sends messages. Consumer: the one that processes them.
- Broker: the server in the middle that stores messages (RabbitMQ, Kafka, SQS).
- Ack (acknowledgement): the consumer telling the broker "done, you can forget this message".
- Offset: a consumer's bookmark in a log, the position of the last message it has processed.

## The problem

At checkout my Laravel app saves the order, charges the card, then sends an email (300 ms), an SMS (400 ms), an analytics update (200 ms) and a warehouse call (250 ms). The user waits over a second, and if the SMS provider is down, checkout fails even though the payment went through.

Now scale: a flash sale gives 3,000 orders per second for 10 minutes. The warehouse API can handle 500 per second. Called directly, it falls over within seconds and the checkouts calling it time out. With a queue in between, the backlog grows by 2,500 messages per second, 1.5 million after 10 minutes (2,500 x 600), and the warehouse drains it over the next 50 minutes (1.5 million / 500 per second = 3,000 s). Nothing is lost and checkout stays fast. **The queue absorbs the spike so the slowest service sets the pace of its own work, not of the user's request.**

## How it works

```text
  checkout API                       broker                         consumers
  +----------+   publish           +----------------------+
  | save     |  "OrderPlaced" ---> | topic: orders        | ---> email worker   (group: email)
  | charge   |                     |  p0 [m1 m4 m7 ...]   | ---> sms worker     (group: sms)
  | publish  |                     |  p1 [m2 m5 m8 ...]   | ---> warehouse x3   (group: warehouse)
  +----------+                     |  p2 [m3 m6 m9 ...]   |
   returns in ~50 ms               +----------------------+
```

### Queue vs log

A classic queue (RabbitMQ, SQS) hands each message to one consumer and deletes it once acked: a to-do list. A log or stream (Kafka, Kinesis, Redis Streams) appends messages to a file and keeps them for days. Each consumer group keeps its own offset, so email, SMS and analytics read the same messages independently, and a new consumer can replay last week's events.

| | RabbitMQ / SQS (queue) | Kafka (log) |
|---|---|---|
| After processing | Message deleted | Message kept until retention (e.g. 7 days) |
| Many independent readers | Need one queue per reader (fan-out exchange, SNS) | Built in: one consumer group per reader |
| Ordering | Mostly per queue, weakened by retries | Strict within a partition |
| Replay old messages | No | Yes, reset the offset |
| Throughput | Thousands to tens of thousands per second per queue | Hundreds of thousands per second per cluster and up |
| Good for | Background jobs, task distribution, routing rules | Event streams, many subscribers, audit trails |

### Consumer groups and partitions

A Kafka topic is split into partitions. Within a consumer group, each partition is read by exactly one consumer, so 3 partitions means at most 3 busy consumers per group. Messages with the same key (say `order_id`) go to the same partition and stay in order. Create enough partitions up front, say 12, to grow into.

### Delivery guarantees

| Guarantee | Meaning | How |
|---|---|---|
| At most once | May lose, never duplicates | Ack before processing |
| At least once | Never lose, may duplicate | Ack after processing; a crash before ack means redelivery |
| Exactly once | Each effect happens once | Only inside one system (Kafka transactions); across systems you fake it |

In practice I use at least once and make consumers idempotent: processing the same message twice has the same effect as once. Store the message ID in a `processed_messages` table with a unique index and skip duplicates. More in [idempotency, retries and timeouts](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts). Messages that keep failing go to a dead-letter queue after, say, 5 attempts, so one bad message does not block the rest.

### Back-pressure

If consumers fall behind for hours, the backlog grows without limit. Alert on consumer lag, then scale consumers out, slow producers down, or shed low-priority messages. A queue moves the problem in time; it does not make a slow consumer fast.

## When not to use it

- When the user needs the answer now. "Is this coupon valid?" must be a direct call.
- A queue adds a broker to run, eventual consistency, and harder debugging, since one request becomes a trail across services. You will want tracing from [observability](/learn/hld/03-architecture-patterns/06-observability).
- Kafka for 50 jobs a minute is heavy machinery; Laravel queues on Redis or SQS are plenty.
- If strict global ordering matters across all messages, you are down to one partition and one consumer, which caps throughput.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Background job queue | Laravel queues and Horizon, Celery, Sidekiq, BullMQ |
| Fan-out events | Laravel events with queued listeners, SNS to several SQS queues |
| Log / stream | Kafka, AWS Kinesis, Redis Streams |
| Dead-letter queue | Laravel `failed_jobs` table, SQS DLQ |
| Retries with limits | Laravel `$tries` and `$backoff` on a job |

Queues are the base of [event-driven architecture](/learn/hld/03-architecture-patterns/02-event-driven-architecture), and the [notification system](/learn/hld/04-interview-case-studies/05-notification-system) case study is built on one.

## Try it

Take a checkout or signup flow you have built and mark each step "needed now" or "can wait a minute". Move the second group behind a queue on paper. Then do the spike maths: if your peak is 10 times normal for 15 minutes and a consumer handles 100 messages per second, how many consumers keep the backlog under 5 minutes?

## Interview angle

*"I'd take everything the user doesn't need to wait for out of the request path and publish an event to a queue. That keeps the API fast and lets a slow or failing downstream service catch up without breaking checkout, because the queue absorbs spikes. For simple background jobs I'd use SQS or RabbitMQ; when several services need the same events or I want replay, Kafka, with partitions keyed by order ID for ordering. I'd assume at-least-once delivery, make consumers idempotent with a processed-ID table, send poison messages to a dead-letter queue, and alert on consumer lag."*

**Follow-up:** "How do you make sure the order is saved and the event is published, not just one?"

The outbox pattern. In the same database transaction that saves the order, insert the event into an `outbox` table. A separate relay reads the outbox and publishes to the broker, marking rows as sent. If the relay crashes it publishes again, which is fine because consumers are idempotent.
