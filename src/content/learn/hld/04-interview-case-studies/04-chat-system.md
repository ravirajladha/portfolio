---
title: Chat system
summary: Design a WhatsApp style messenger with WebSocket gateways, presence, sent, delivered and read receipts, per-conversation ordering, group chat fan-out and reliable offline delivery.
minutes: 14
level: Advanced
---

## In one line

A chat system is **long-lived connections on gateway servers, plus a durable per-conversation log with sequence numbers**, so every device can catch up from the last number it saw.

## Requirements

Think of a post office with a sorting room. Each letter gets a number stamped per conversation, is filed in that conversation's pigeonhole, and the postman delivers it if you are home; if not, it waits and you collect everything after the last number you have. A few terms:

- **WebSocket**: a single TCP connection that stays open, so the server can push to the client at any time (HTTP is client-asks-server-answers).
- **Presence**: showing whether a contact is online or "last seen at".
- **Receipt**: a status update for a message: sent (one tick), delivered (two ticks), read (blue ticks).

Functional:

- One-to-one messages and group chats (up to 1,000 members).
- Sent, delivered and read receipts.
- Online and last-seen presence.
- Users who are offline get their messages when they reconnect, plus a push notification.
- Multiple devices per user (phone and web).

Non-functional:

- Low latency: under about 200 ms end to end within a region when both are online.
- **No message is lost, and messages in a conversation appear in the same order on every device.**
- Highly available; presence can be slightly stale.

Out of scope: end-to-end encryption details (I mention it), voice and video calls, media upload (goes to [blob storage](/learn/hld/02-building-blocks/10-blob-storage-and-search) with a link in the message), search.

## Estimates

- 500 million daily users, 40 messages each: 20 billion messages a day / 86,400 ≈ **230,000 messages per second**, about 700,000 at peak.
- Message size around 200 bytes with metadata: 20B x 200 B = **4 TB a day**. Keeping 30 days of history on the server is 120 TB, so it must be sharded.
- Concurrent connections: if 30% are online at peak, that is 150 million open WebSockets. A tuned gateway holds about 50,000 connections comfortably, so **about 3,000 gateway servers**.
- Each connection costs memory (buffers, session state), roughly 20 to 50 KB, so 50,000 connections is 1 to 2.5 GB per server, which is fine.

## API

Most traffic is frames on the WebSocket, not REST calls.

```text
client -> server
  send     { client_msg_id, conversation_id, body }
  ack      { conversation_id, seq, type: "delivered" | "read" }
  sync     { conversation_id, after_seq }

server -> client
  sent     { client_msg_id, conversation_id, seq, server_ts }   (one tick)
  message  { conversation_id, seq, sender_id, body, server_ts }
  receipt  { conversation_id, seq, user_id, type }
  presence { user_id, status, last_seen }

REST: POST /api/groups, POST /api/groups/{id}/members, GET /api/conversations
```

## Data model

```text
messages (Cassandra, partition key: conversation_id, clustering: seq)
  conversation_id, seq, sender_id, body, server_ts, client_msg_id

conversation_members
  conversation_id, user_id, role, last_read_seq, last_delivered_seq

user_inbox (per user, what to sync)
  user_id, conversation_id, latest_seq

sessions (Redis)
  user_id -> [ {device_id, gateway_id} ]        presence:{user_id} -> last_seen
```

A wide-column store like Cassandra fits: writes are huge, reads are "the latest N messages in this conversation", and the partition key keeps a conversation together. Receipts are not stored per message; storing `last_delivered_seq` and `last_read_seq` per member is enough, because everything at or below that number has the same status.

## High-level design

```text
 phone A                                                   phone B
    |  WebSocket                                     WebSocket |
 +--v--------+      +-------------+      +--------------+  +---v--------+
 | gateway 1 |----->| chat service|----->| messages DB  |  | gateway 7  |
 +-----------+      | (assign seq)|      | (Cassandra)  |  +---^--------+
                    +------+------+      +--------------+      |
                           |                                   |
                           +--> Kafka "deliver" --> router ----+
                                                      |
                                    sessions (Redis): B -> gateway 7
                                                      |
                                    B offline? --> push service (FCM / APNs)
```

Walkthrough: A's phone sends a frame to gateway 1, which forwards it to the chat service. The chat service assigns the next sequence number for that conversation, writes the message to Cassandra, and only then replies "sent" to A (one tick). It publishes a delivery event; the router looks up B's devices in the session store, finds gateway 7, and pushes the message down B's socket. B's phone replies with a "delivered" ack, which updates `last_delivered_seq` and flows back to A as two ticks. If B has no live session, the router asks the push service to send a notification.

Gateways are kept thin: they hold sockets and forward frames, so they can be restarted or scaled without touching business logic. The [load balancer](/learn/hld/02-building-blocks/01-load-balancers) must support long-lived connections (layer 4, or Nginx with WebSocket upgrade).

## Deep dives

### 1. Message ordering and no duplicates

Client clocks are wrong, and two messages can race through different gateways, so I never order by client time. Instead **one owner assigns a per-conversation sequence number**. The chat service routes all messages for a conversation to the same partition (Kafka partition or service instance chosen by hashing `conversation_id`), which increments a counter in order. Global ordering across conversations is not needed and would not scale.

Retries cause duplicates: if the "sent" ack is lost, A's phone resends. The `client_msg_id` (a UUID made on the phone) makes the write idempotent: if the chat service has already stored that id for the conversation, it returns the existing seq instead of writing again. This is the [idempotency](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts) pattern. On the receiving side, the client keeps messages keyed by seq, so a redelivery is a no-op.

### 2. Offline delivery and multiple devices

The rule is simple: **the server log is the source of truth, and pushes are only a speed-up**. Each device remembers the highest seq it has per conversation. On reconnect it sends `sync` with `after_seq`, and the server returns everything newer, paginated. The user inbox table tells the device which conversations changed, so it does not query all of them.

This handles every failure the same way: a dropped socket, a gateway crash, a phone off for a week, or a new web session. Push notifications through FCM or APNs only wake the app; the app then syncs. I never rely on the notification carrying the message.

### 3. Group chat and presence

For groups, the message is **stored once** in the group's conversation partition, then fanned out to members. With a cap of 1,000 members, fan-out on write is fine: the router looks up online members' gateways and pushes, and offline members get an inbox update. At 700,000 messages per second with an average group of 20, delivery events are in the millions per second, which is why the router is a horizontally scaled consumer group. Read receipts in a large group are aggregated ("read by 12") rather than sent as individual events to every member.

Presence is the sneaky expensive part. Broadcasting every online and offline change to every contact is a storm. So:

- The open socket is the heartbeat; the gateway marks the user online in Redis with a TTL and refreshes it every 30 seconds or so.
- Presence is **pull-on-view**: when I open a chat with B, my client subscribes to B's presence, and only subscribers get updates.
- "Last seen" is written when the socket closes or the TTL expires. A few seconds of staleness is acceptable.

## Bottlenecks and trade-offs

| Area | Choice | Cost |
|------|--------|------|
| Ordering | Per-conversation seq from one owner | That owner is a hot spot for very busy groups |
| Storage | Cassandra partitioned by conversation | Very large groups make big partitions; bucket by month |
| Delivery | Store first, then push | Slightly higher latency than push-first, but no loss |
| Presence | TTL in Redis, subscribe on view | Presence can be up to 30 s stale |
| Gateways | Thin, stateless except sockets | A gateway crash drops 50,000 sockets, which all reconnect at once |

That last row is a real risk: a reconnect storm. Clients reconnect with jittered backoff, and gateways can be drained gracefully during deploys. End-to-end encryption changes the server's role to storing opaque blobs, but ordering, receipts and sync work the same way. Across regions, each user has a home region and cross-region messages pay the ~150 ms hop, which is a [CAP](/learn/hld/01-foundations/05-cap-and-consistency) trade-off in favour of availability.

## Interview angle

*"Clients hold WebSockets to thin gateway servers, about 3,000 of them for 150 million concurrent users. A session store in Redis maps each user's devices to gateways. When a message arrives, the chat service assigns a per-conversation sequence number, writes it to Cassandra partitioned by conversation, acks 'sent', and then routes it to the recipient's gateways or triggers a push if they're offline. Devices sync by asking for everything after the last seq they have, which handles offline, reconnects and multiple devices with one mechanism. Client message ids make retries idempotent. Receipts are just last-delivered and last-read seq per member."*

**Follow-up:** "Why not order messages by server timestamp?"
Different servers' clocks drift by milliseconds, and two messages in the same millisecond tie. A single sequence per conversation gives a total order with no ties, and it doubles as the sync cursor.
