---
title: Replication: more than one copy of the data
summary: Leader-follower, multi-leader and leaderless replication, what each buys you, and how replication lag causes the "I just saved it, where did it go?" bug.
minutes: 9
level: Intermediate
---

## In one line

Replication means **keeping the same data on several machines**, so you can survive a machine dying and spread reads across copies, at the price of copies sometimes being slightly behind.

## A real-world picture

A school keeps the official attendance register in the principal's office. Every class teacher writes attendance only in that register. Each evening a clerk copies the day's entries into photocopied registers kept in each building, so anyone can check attendance without walking to the office. The copies can be a few hours behind. If the principal's office floods, one of the copies is promoted to be the new official register.

Words I will use:

- Leader (primary, master): the copy that accepts writes.
- Follower (replica, secondary): a copy that receives changes from the leader and serves reads.
- Replication lag: how far behind a follower is, in seconds or in number of changes.
- Failover: promoting a follower to leader when the leader dies.

## The problem

My Postgres database handles 8,000 queries per second, 90% reads, on one machine. Two things worry me.

First, capacity. Traffic doubles to 16,000 per second: 14,400 reads and 1,600 writes. One machine is at its limit. Writes alone are easy; reads are what overflow.

Second, safety. If the disk dies, I restore from last night's backup and lose up to 24 hours of orders. With an availability target of 99.95%, I have about 4.4 hours of downtime a year (0.0005 x 8,760 hours). One restore from backup can take that whole budget in one go. See [availability and reliability](/learn/hld/01-foundations/04-availability-and-reliability) for how these budgets work.

## How it works

### Leader-follower (single leader)

The common setup, and what I would reach for first.

```text
             writes                     reads
   app ------------------> +--------+   <------ app (some)
                           | leader |
                           +--------+
                     WAL stream |  (change log)
              +-----------------+-----------------+
              v                 v                 v
        +-----------+     +-----------+     +-----------+
        | follower1 |     | follower2 |     | follower3 |  <---- app reads
        +-----------+     +-----------+     +-----------+
```

The leader writes every change to its log (in Postgres, the WAL, write-ahead log) and streams it to followers, which apply it in the same order. With three followers, 14,400 reads per second split four ways is 3,600 each, comfortable again.

Replication can be:

- Synchronous: the leader waits for a follower to confirm before telling the app "saved". No data loss on failover, but each write pays an extra round trip (about 0.5 ms in one datacenter, much more across regions), and a slow follower slows every write.
- Asynchronous: the leader confirms immediately and ships changes after. Fast, but if the leader dies, the last few hundred milliseconds of writes may be lost.

Most setups use one synchronous follower and the rest asynchronous ("semi-synchronous").

### Replication lag and the vanishing-save bug

With async followers, lag is usually under 100 ms, but under heavy load it can be seconds. The classic bug: a user updates their profile (write goes to the leader), the page reloads and reads from a follower that has not caught up, and they see the old name. **Read-your-own-writes** consistency fixes this: for a few seconds after a user writes, send that user's reads to the leader, or remember the write's log position and only read from a follower that has reached it. Laravel's `sticky` database option does the first version for the rest of the request.

Other lag effects: a user refreshes twice and hits two followers at different lag, so data appears and disappears (fix: pin a user to one follower). These are the consistency trade-offs from [CAP and consistency](/learn/hld/01-foundations/05-cap-and-consistency) showing up in practice.

### Multi-leader

Several leaders accept writes, often one per region (Mumbai and Frankfurt), and replicate to each other. Users write to their nearby leader, which avoids a 150 ms cross-continent trip per write. The cost is write conflicts: two people edit the same row in two regions at once. You need a rule such as last-write-wins (by timestamp, which silently drops one edit) or merge logic. Collaborative editors and offline-first mobile apps live here.

### Leaderless

Any node accepts writes (Cassandra, DynamoDB). The client, or a coordinator, sends each write to N replicas and waits for W of them to confirm; reads ask R replicas and take the newest value. If W + R > N, at least one replica in every read has the latest write. With N = 3, W = 2, R = 2, one node can be down and both reads and writes keep working.

| Style | Writes go to | Main benefit | Main pain |
|---|---|---|---|
| Leader-follower | One leader | Simple, no conflicts | Leader is the write bottleneck; failover needs care |
| Multi-leader | A leader per region | Low-latency writes everywhere | Conflict resolution |
| Leaderless | Any W of N replicas | No failover step, high write availability | Tunable but weaker consistency, repair work |

## When not to use it

- Replication does not replace backups. If someone runs `DELETE FROM orders` by mistake, every follower deletes too, within milliseconds.
- Read replicas do not help a write-heavy system. If writes are the bottleneck, you need [sharding](/learn/hld/02-building-blocks/06-sharding).
- Multi-leader for a single-region app is complexity with no payoff.
- Sending reads to replicas when the data must be exact (payment status right after paying) creates bugs. Route those to the leader.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Leader-follower | Postgres streaming replication, MySQL replicas, AWS RDS read replicas |
| Read/write split | Laravel `'read' => [...], 'write' => [...]` connections, Django database routers |
| Read-your-own-writes | Laravel `'sticky' => true` |
| Managed failover | RDS Multi-AZ, Patroni for Postgres |
| Leaderless | Cassandra consistency levels `QUORUM`, `ONE` |

## Try it

Draw your current project's database setup. Add two read replicas on paper and list every query that must still go to the leader (anything right after a write, money, stock). Then work out the leaderless maths: with N = 5, which (W, R) pairs give W + R > N, and how many nodes can be down for each?

## Interview angle

*"I'd start with single-leader replication: all writes to one Postgres primary, streamed to two or three read replicas that take the read traffic. One replica is synchronous so failover loses no data, the rest are async for speed. Async means replication lag, so I make sure a user reads their own writes, either by routing their reads to the primary for a few seconds after a write or by checking replica position. Replicas help reads and availability but not write throughput, and they are not backups. For multi-region writes I'd look at multi-leader with conflict rules, or a leaderless store like Cassandra with quorum reads and writes."*

**Follow-up:** "What can go wrong during failover?"

The old leader might not be dead, just slow, and if both act as leader you get split brain, two sources of truth. Tools use fencing (cutting the old leader off) and a consensus or lease so only one leader exists. Also, with async replication, the promoted follower may be missing the last writes, which you must accept or prevent with a synchronous replica.
