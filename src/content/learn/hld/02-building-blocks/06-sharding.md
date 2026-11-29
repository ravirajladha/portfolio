---
title: Sharding: splitting one database into many
summary: Range, hash and directory-based sharding, how to pick a shard key, what hot keys are, and why resharding is the part everyone underestimates.
minutes: 9
level: Intermediate
---

## In one line

Sharding means **splitting your data across several databases by a key**, so each one holds and serves only a slice, which lets writes and storage grow past what one machine can take.

## A real-world picture

A passport office in a big city gets too busy for one counter hall. It opens three halls: surnames A to H, I to P, Q to Z. Each hall has its own staff and its own files. You go to the hall for your surname and everything about you is there. But if most people in the city have surnames starting with S, hall three is packed while hall one is idle. And opening a fourth hall means moving thousands of files.

Words I will use:

- Shard (partition): one slice of the data on its own database server.
- Shard key: the field that decides which shard a row goes to (user ID, tenant ID).
- Hot key or hot shard: one key or shard getting far more traffic than the rest.
- Resharding: changing the number of shards or their boundaries and moving data.

## The problem

Replication fixed reads in [the previous lesson](/learn/hld/02-building-blocks/05-replication), but every write still goes to one leader. Take an order system:

- 20 million orders a day is about 230 writes per second on average (2 x 10^7 / 86,400), maybe 2,000 per second at peak with order items and payment rows. One primary can do that.
- Storage is the slower crisis: 20 million orders x 2 KB (order plus items) = 40 GB per day, or about 14.6 TB a year. Indexes, backups and schema changes on a 15 TB table become painful: adding a column or an index can take hours.

Now a chat or IoT system with 50,000 writes per second. No single primary takes that, no matter how many replicas you add. That is when sharding becomes necessary.

## How it works

```text
                     app
                      |
              +---------------+
              | shard router  |   shard = f(user_id)
              +---------------+
             /        |        \
     +---------+ +---------+ +---------+
     | shard 0 | | shard 1 | | shard 2 |   each one: leader + replicas
     | users   | | users   | | users   |
     | 0,3,6.. | | 1,4,7.. | | 2,5,8.. |
     +---------+ +---------+ +---------+
```

The router can be a library in the app, a proxy (Vitess for MySQL, Citus for Postgres), or built into the database (Cassandra, DynamoDB, MongoDB).

### Three ways to map keys to shards

| Method | Rule | Good | Bad |
|---|---|---|---|
| Range | `user_id` 1 to 1M on shard 0, 1M to 2M on shard 1 | Range scans are cheap ("orders from March") | New IDs or recent dates all land on the last shard |
| Hash | `hash(user_id) % N` | Even spread | Range queries hit every shard; changing N moves most keys |
| Directory | A lookup table: `tenant 42 -> shard 3` | Full control, can move one tenant | The directory is extra infrastructure and must be fast and highly available |

### Choosing the shard key

The single most important decision is to **pick a shard key that matches your main query**. If almost every query is "this user's orders", shard by `user_id`, and all of one user's data sits on one shard, so the query touches one database. If you shard orders by `order_id` instead, "show my orders" must ask every shard and merge results (a scatter-gather), which gets slower as shards grow.

Good shard keys have high cardinality (many distinct values), spread evenly, and appear in most queries. In a B2B SaaS app, `tenant_id` is the usual choice.

### Hot keys

Even with hashing, one key can be huge. A celebrity with 50 million followers, or one enterprise tenant that is 30% of all traffic. Hashing spreads keys, not load per key. Fixes: give that tenant its own shard (easy with a directory), split the key with a suffix (`post:99:0` to `post:99:9`, spreading writes over 10 keys and summing on read), or put a cache in front for read-heavy hot keys.

### Resharding

With `hash(key) % N`, going from 4 to 5 shards changes the shard for about 80% of keys, since a key stays put only when `hash % 4 == hash % 5`. Moving 80% of 15 TB is 12 TB of copying while live traffic continues. Ways to make this cheaper:

- Many logical shards on few machines: create 256 logical shards up front, place 64 on each of 4 servers. Growing means moving whole logical shards to new servers, not rehashing every row.
- [Consistent hashing](/learn/hld/02-building-blocks/07-consistent-hashing): adding a node moves only about 1/N of the keys.
- Double-write migration: write to old and new location, backfill, verify, switch reads, then stop writing the old one.

### What you give up

Cross-shard joins become application code. Cross-shard transactions need sagas or two-phase commit (see [distributed transactions and sagas](/learn/hld/03-architecture-patterns/04-distributed-transactions-and-sagas)). Unique constraints across shards and auto-increment IDs stop working; you switch to IDs like Snowflake or UUIDs.

## When not to use it

- Shard last, not first. Before sharding, try indexes, caching, read replicas, archiving old rows, and a bigger machine. A single Postgres server with 64 cores and 1 TB of RAM goes a long way.
- If your queries mostly cut across all users (analytics, admin reports), sharding by user makes them worse. Send those to a warehouse instead.
- Under a few hundred GB and a few thousand writes per second, sharding usually costs more engineering time than it saves.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Tenant per database | Multi-tenant Laravel packages with a database per tenant |
| Hash sharding built in | DynamoDB partition key, Cassandra partition key, MongoDB hashed shard key |
| Sharding proxy | Vitess (YouTube, Slack), Citus for Postgres |
| Range partitions on one server | Postgres declarative partitioning by month |
| Non-sequential IDs | UUIDs, Twitter Snowflake IDs, Laravel `HasUlids` |

## Try it

For a food delivery app, list three candidate shard keys for the orders table: `order_id`, `customer_id`, `restaurant_id`. For each, write which of these queries hit one shard and which hit all: "my past orders", "a restaurant's orders today", "order 123 status". Then find the hot key risk in each choice. A big chain restaurant on a sale day is a good one to think about.

## Interview angle

*"I'd shard only when one primary can't hold the writes or the data size, after trying replicas, caching and archiving. The key decision is the shard key: it should be in most queries so they hit one shard, and spread load evenly, so for a SaaS app that is usually tenant ID, and for a consumer app user ID. I'd prefer hash-based placement with many logical shards mapped to fewer physical servers, or consistent hashing, so adding capacity moves a small fraction of data. I'd plan for hot keys by isolating big tenants, and accept that cross-shard joins and transactions move into the application."*

**Follow-up:** "How would you add shards without downtime?"

Pre-split into many logical shards so growth means moving whole logical shards. For each move: start copying the shard to the new server, stream ongoing changes, verify counts and checksums, briefly pause writes for that shard or use double writes, flip the router entry, then delete the old copy.
