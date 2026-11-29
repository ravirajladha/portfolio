---
title: Notification system
summary: Design a shared service that sends email, SMS and push for every team in a company, with templates, user preferences, retries with provider failover, deduplication, and priority queues so an OTP never waits behind a sale blast.
minutes: 13
level: Intermediate
---

## In one line

A notification system is **one front door that checks preferences and dedups, then separate priority queues per channel**, with workers that retry, fail over between providers and record every status.

## Requirements

Picture the dispatch room of a courier company. Parcels (notifications) arrive from many shops (internal teams). The desk checks the address book (preferences), refuses duplicates, puts urgent medicine in the express lane and festival flyers in the bulk lane, and the riders (channel workers) retry if nobody answers the door. Terms:

- **Channel**: the way a message travels: email, SMS, mobile push, in-app.
- **Provider**: the outside company that actually delivers it, like Amazon SES or SendGrid for email, MSG91 or Twilio for SMS, FCM and APNs for push.
- **Template**: a stored message with placeholders, like `Your order {{order_id}} has shipped`.

Functional:

- Internal services send a notification by event type and user id, not by raw text.
- Email, SMS and push, with per-channel templates in multiple languages.
- Users control preferences per category (orders, offers, security) and channel; marketing respects quiet hours (no promotional SMS at 2 am).
- Track status: queued, sent, delivered, failed, opened.
- Scheduled and bulk sends (a campaign to 50 million users).

Non-functional:

- **Transactional messages (OTP, payment alerts) go out in seconds, even during a marketing blast.**
- At-least-once delivery with dedup, so users rarely get duplicates and never silently miss an OTP.
- Highly available; a single provider outage must not stop sends.
- Cost aware: SMS costs money per message, so do not send what the user opted out of.

Out of scope: building our own SMTP or SMS gateway, the campaign authoring UI, A/B testing of copy.

## Estimates

Assume an Indian e-commerce app with 100 million users.

- Per day: 50M push, 20M email, 5M SMS = 75M notifications. 75M / 86,400 ≈ **870 per second** on average.
- Campaign peak: 50M push in one hour = 50,000,000 / 3,600 ≈ **14,000 per second** on one channel, while OTPs still need to flow.
- OTP traffic: say 2M a day ≈ 25 per second, small but latency critical.
- Status log: about 1 KB per notification (ids, channel, template, timestamps, provider response). 75M x 1 KB = **75 GB a day**, about 27 TB a year; keep 90 days hot and archive the rest to S3.
- Preferences: 100M users x around 200 bytes = 20 GB, which fits in a cache.

## API

```text
POST /v1/notifications
  headers: Idempotency-Key: order-8812-shipped
  body: { "user_id": 42, "type": "order_shipped", "priority": "high",
          "data": { "order_id": "8812", "eta": "2 Dec" },
          "channels": ["push", "email"]   (optional; default from type) }
  202: { "notification_id": "n_77a1", "status": "queued" }

POST /v1/campaigns   { "segment_id": "...", "type": "diwali_sale", "send_at": "..." }
GET  /v1/notifications/{id}             -> status per channel
PUT  /v1/users/{id}/preferences         { "offers": { "sms": false, "push": true } }
POST /v1/providers/{name}/webhook       delivery reports from providers
```

202 Accepted is deliberate: the caller gets an id immediately and the actual send is asynchronous.

## Data model

```text
templates   (type, channel, locale, version, subject, body, is_active)
preferences (user_id, category, channel, enabled, quiet_start, quiet_end)
devices     (user_id, device_token, platform, last_seen)       for push
notifications (notification_id, idempotency_key UNIQUE, user_id, type,
               priority, payload, created_at)
deliveries  (notification_id, channel, provider, status, attempts,
             provider_msg_id, updated_at)
```

Templates and preferences are small and read constantly, so PostgreSQL with a Redis cache in front. The notifications and deliveries log is append-heavy, so Cassandra or a partitioned PostgreSQL table by day.

## High-level design

```text
 order svc  payment svc  campaign svc
      \          |          /
       v         v         v
     +-----------------------+    prefs + templates (cache)
     |  notification API     |<---------------------------+
     | validate, dedup,      |                            |
     | prefs, render         |---> notifications log      |
     +----------+------------+                            |
                | publish by channel + priority
     +----------v------------------------------------------+
     | Kafka: push.high push.bulk sms.high sms.bulk email.* |
     +----+-------------+--------------+--------------------+
          |             |              |
     push workers   sms workers    email workers  -- retry topic --> DLQ
          |             |              |
     FCM / APNs    MSG91 | Twilio   SES | SendGrid
          |             |              |
          +------ delivery webhooks ---+--> status updater --> deliveries
```

Walkthrough: the order service calls the API with an idempotency key. The API rejects duplicates, loads the user's preferences and drops disabled channels, renders the template for the user's language, writes a row to the log, and publishes one message per channel to the right priority topic. Channel workers consume, call the provider, and record "sent". Providers later call our webhook with "delivered" or "bounced", and the status updater writes that to `deliveries`. Campaigns go through the same API but are expanded into batches by a scheduler and always land on the bulk topics.

## Deep dives

### 1. Priority: OTPs must never wait

If everything shares one queue, a 50M push campaign puts 50 million messages ahead of a login OTP. So I **split topics by channel and priority** and give the high-priority topics their own worker pool that is never shared with bulk. Bulk workers are also throttled on purpose: a token bucket per provider (see [rate limiting](/learn/hld/02-building-blocks/09-api-gateway-and-rate-limiting)) keeps us inside provider quotas, so a campaign cannot exhaust the SMS account's rate and block OTPs. Promotional messages also pass a per-user frequency cap ("at most 3 offers a day") and quiet-hours check, which may delay them to the morning instead of dropping them.

### 2. Retries, failover and the dead-letter queue

Providers fail in different ways, and each needs a different response:

| Failure | Action |
|---------|--------|
| Timeout or 5xx | Retry with exponential backoff and jitter |
| 429 rate limited | Back off, slow the worker's token bucket |
| Provider down for minutes | Circuit breaker opens, switch to the backup provider |
| Invalid number, bounced email, dead push token | Do not retry; mark failed, clean up the token |

Retries go to a delay topic (retry after 10 s, 1 min, 10 min) so the main topic keeps flowing. After the last attempt the message goes to a **dead-letter queue** (DLQ, a parking area for messages that kept failing) with an alert. OTPs have a short time-to-live: an OTP that cannot be sent in 60 seconds is useless, so its retry chain is short and its fallback is a different channel (SMS fails, try voice or push). The patterns are the same ones in [idempotency, retries and timeouts](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts).

### 3. Deduplication with at-least-once delivery

Kafka and retries give **at-least-once** delivery: a message can be processed twice, for example if a worker sends an SMS and crashes before committing its offset. Exactly-once across an external SMS provider is not possible, so I make duplicates rare and cheap:

- **At the API**: the caller's `Idempotency-Key` has a unique constraint, and a Redis `SET key NX EX 86400` gives a fast check. A retried "order shipped" call returns the original id.
- **At the worker**: before calling the provider, the worker does `SET sent:{notification_id}:{channel} NX`. If the key exists, someone already sent it; skip. The tiny gap between sending and setting the key is the accepted risk.
- **Content dedup**: for noisy sources (the same price-drop alert fired five times), collapse by `(user_id, type, entity_id)` within a window.

## Bottlenecks and trade-offs

- **Preference lookups** on every send are the hottest read; cached in Redis, with the cache invalidated on update. A stale cache for a few seconds could send one unwanted message; legally required opt-outs (like DND registry checks for SMS in India) are checked against the source of truth.
- **Campaign fan-out** is the biggest load. Expanding a segment of 50M users into messages is done by a batch job in chunks, not by one API call per user.
- **Provider cost and quotas** shape the design as much as our own servers do. Routing across two SMS providers balances price, delivery rate and failover.
- **Status storage** grows fast; time-partitioned tables and TTLs keep it bounded. Monitoring send latency per priority and DLQ size is the [observability](/learn/hld/03-architecture-patterns/06-observability) that tells me the system is healthy.
- **Ordering** is not guaranteed across channels, and usually not needed. If "order shipped" must come before "out for delivery", I partition by user id so a user's messages are processed in order.

This is a textbook [event-driven](/learn/hld/03-architecture-patterns/02-event-driven-architecture) service: producers do not know or care about channels and providers.

## Interview angle

*"Other services call one notification API with an event type, user id and an idempotency key. The API dedups, checks the user's preferences and quiet hours, renders the template, logs it, and publishes to Kafka topics split by channel and priority. Each channel has worker pools that call providers like SES, MSG91 and FCM, with OTP traffic on a dedicated high-priority path so a 50-million-user campaign never delays it. Failures retry with backoff through delay topics, fail over to a backup provider behind a circuit breaker, and end in a dead-letter queue. Delivery is at-least-once, so I dedup at the API and again at the worker."*

**Follow-up:** "How do you guarantee a user never gets the same SMS twice?"
I can't fully guarantee it with an external provider, because a crash between the provider call and recording success is always possible. I make it rare with idempotency keys and a per-notification sent marker, and I keep the window between sending and marking as small as possible.
