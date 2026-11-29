---
title: CAP and consistency: what you give up when the network breaks
summary: CAP and PACELC in plain words, strong vs eventual consistency, read-your-writes, and how quorums with N, R and W let you tune the trade-off per system.
minutes: 9
level: Intermediate
---

## In one line

When copies of your data live on several machines, you must choose, **during a network failure, between answering with possibly stale data and refusing to answer**; and even with no failure, between speed and freshness.

## A real-world picture

A bank has two branches that share one ledger by phone. One day the phone line is cut. A customer at branch A wants to withdraw Rs 10,000.

- The cautious manager says: "I cannot confirm your balance with branch B, so no withdrawals until the line is back." Correct, but unavailable.
- The relaxed manager says: "Here is your money, we will reconcile later." Available, but the customer might withdraw the same money at branch B too.

There is no third manager who stays open and stays perfectly correct while the line is down.

Words I use here:

- Replica: a copy of the same data on another machine.
- Partition: a network failure where some machines cannot talk to others, though each is still running.
- Consistency (in CAP): every read sees the latest write, as if there were one copy.
- Availability (in CAP): every request to a working node gets an answer, not an error.
- Replication lag: how far behind a replica is, often 10 ms to a few seconds.

## The problem

You replicate for good reasons: [availability](/learn/hld/01-foundations/04-availability-and-reliability) and read scaling (see [Replication](/learn/hld/02-building-blocks/05-replication)). But the moment there are copies, they can disagree.

A Laravel app with a MySQL primary and a read replica, lag about 200 ms:

```text
 t=0 ms    user updates profile name  -> primary   (name = "Asha K")
 t=50 ms   page reloads, read         -> replica   (still "Asha")
 t=200 ms  replica catches up                      (now "Asha K")
```

The user thinks the save failed and clicks Save again. Nothing is broken; this is just what copies do. You need a clear rule for when that is acceptable.

## How it works

### CAP in plain words

CAP says: **when a partition happens (P), you pick consistency (C) or availability (A)**. Partitions are not optional in a real network, so the real choice is C or A during the failure.

```text
          replica A  --X--  replica B        (link broken)
             ^                  ^
        client 1 writes    client 2 reads

 CP choice: B refuses to answer (or answers only if it can reach a majority)
 AP choice: B answers with what it has, maybe stale; sync and resolve later
```

| Choice | Examples | Good for |
|---|---|---|
| CP | ZooKeeper, etcd, a single PostgreSQL primary, HBase | Balances, inventory counts, leader election, locks |
| AP | Cassandra, DynamoDB (default reads), DNS, CDN caches | Likes, views, feeds, shopping-cart adds, presence |

### PACELC: the part CAP leaves out

Partitions are rare. Most of the time the network is fine, and you still face a trade-off. PACELC says:

**If Partition: choose Availability or Consistency. Else: choose Latency or Consistency.**

Waiting for a replica in another zone to confirm each write adds about a millisecond in the same region, or 150 ms across continents. You either pay that wait on every write (consistency) or reply immediately and sync in the background (latency). Cassandra and DynamoDB are PA/EL by default. A synchronously replicated PostgreSQL setup is PC/EC.

### Consistency levels, strongest to weakest

| Level | Promise | Example need |
|---|---|---|
| Strong (linearizable) | Every read sees the latest write | Wallet balance, seat booking |
| Read-your-writes | You always see your own writes; others may lag | Profile edits, posting a comment |
| Monotonic reads | You never see data go backwards in time | Scrolling a chat history |
| Eventual | If writes stop, all replicas converge "soon" | Like counts, view counts, follower counts |

Read-your-writes fixes the profile bug above cheaply: after a user writes, send that user's reads to the primary for a few seconds (Laravel's `sticky` database option does exactly this), or read from a replica only if it has caught up past the user's last write position.

### Quorums: N, R, W

Leaderless stores like Cassandra let you tune consistency per request.

- N: number of replicas for each item (often 3).
- W: how many replicas must confirm a write before it counts as done.
- R: how many replicas you read from, taking the newest value.

The rule: **if R + W > N, every read overlaps at least one replica that has the latest write.**

```text
 N = 3 replicas: [r1] [r2] [r3]
 write W=2 -> lands on r1, r2           r3 is behind
 read  R=2 -> asks r2, r3               r2 has the new value -> overlap
 2 + 2 = 4 > 3  -> reads see the latest write
```

| Setting | Behaviour |
|---|---|
| N=3, W=2, R=2 | Balanced; survives one node down for both reads and writes |
| N=3, W=3, R=1 | Fast reads, but any one node down blocks writes |
| N=3, W=1, R=1 | Fastest, always available, eventual consistency (1+1 is not > 3) |

In Cassandra this is `QUORUM` vs `ONE` on each query. A real system can mix them: `QUORUM` for the orders table, `ONE` for the activity feed.

## When not to use it

- Do not quote CAP for a single-node database. With one copy there is nothing to be inconsistent with; you just have downtime.
- Do not force strong consistency everywhere. Making view counts linearizable across regions costs latency on every request for no user benefit.
- Do not choose eventual consistency for money or stock counts and hope. If two people can buy the last seat, you need a CP path for that step, even if the rest of the app is AP.
- "CA" is not a real option for a distributed system. You cannot opt out of network partitions.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Replication lag | Laravel read/write connections, RDS read replicas |
| Read-your-writes | Laravel `'sticky' => true` in `config/database.php` |
| Eventual consistency | CDN serving a cached page after you deployed |
| CP coordination | Redis `SET NX` lock with expiry (single node), etcd in Kubernetes |
| Tunable quorum | Cassandra `CONSISTENCY QUORUM` in cqlsh |
| Conflict after offline | Google Docs merging edits made on a flaky connection |

## Try it

For a ticket-booking app, list five pieces of data: seat availability, the user's booking history, movie ratings, "trending now", and the payment status. For each, pick strong, read-your-writes or eventual, and write one sentence why. Then pick N, R and W for the seats table with N = 3, so the system survives one node failure and still never double-sells.

## Interview angle

*"CAP says that during a network partition, a replicated system must choose between consistency, refusing or delaying answers it can't confirm, and availability, answering with possibly stale data. PACELC adds that even without a partition you trade latency for consistency, because waiting for replicas takes time. So I choose per data type: balances and seat inventory get strong consistency, profile edits get read-your-writes by routing a user's reads to the primary briefly, and counters and feeds are eventual. In leaderless stores I tune it with quorums: with N equal to 3, W and R of 2 means R plus W is greater than N, so reads see the latest write and one node can be down."*

**Follow-up:** "Is Cassandra AP or CP?"

It depends on the consistency level per query. At `ONE` it behaves as AP: any replica answers. At `QUORUM` on both reads and writes it gives strong reads for that data, but during a partition the minority side returns errors, which is CP behaviour. The label belongs to the configuration, not the product. More on copies in [Replication](/learn/hld/02-building-blocks/05-replication) and splitting data in [Sharding](/learn/hld/02-building-blocks/06-sharding).
