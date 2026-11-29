---
title: SQL vs NoSQL: choosing by access pattern
summary: Relational, key-value, document, wide-column and graph databases in plain words, what each is good and bad at, and the questions I ask before picking one.
minutes: 9
level: Beginner
---

## In one line

Pick a database by **how you will read and write the data**, not by what is fashionable; relational is the default, and the others earn their place by fitting one access pattern much better.

## A real-world picture

Think of ways to store things at home. A filing cabinet with labelled folders and an index card system (relational) lets you answer almost any question, slowly but correctly. A row of numbered lockers (key-value) is instant if you know the number and useless if you do not. A box per person holding everything about them (document) is great when you always want "everything about Asha". A huge ledger with one page per shop and a line per sale, in time order (wide-column), is great for "last 100 sales of shop 42". A string board connecting photos of friends (graph) answers "friends of friends" at a glance.

Words I will use:

- Schema: the agreed shape of the data (tables, columns, types).
- Join: combining rows from two tables on a matching key.
- ACID: transactions that are Atomic, Consistent, Isolated and Durable, so a payment either fully happens or not at all.

## The problem

Most systems start on MySQL or PostgreSQL, and many should stay there. Problems show up at the edges:

- Chat messages: 50 million users, 40 messages a day each, is 2 billion writes a day, or about 23,000 writes per second on average (2 x 10^9 / 86,400). One Postgres primary will not take that comfortably, and the main query is always "latest 50 messages in conversation X".
- Session or cart lookups at 100,000 reads per second, always by one ID, never joined.
- "People you may know" needs 3 hops of friendship. In SQL that is three self-joins over a billion-row table.

Each of these is one very specific access pattern at a volume where a general-purpose database is doing extra work you do not need.

## How it works

```text
  relational        key-value        document              wide-column                 graph
  +----+-------+    key -> value     { "_id": "u1",        partition: chat_id=9         (Asha)--friend--(Ravi)
  | id | name  |    "cart:u1"->blob    "name": "Asha",      +-------------+-------+        |               |
  +----+-------+    "sess:ab"->blob    "addresses": [...], | sent_at     | text  |      friend          works_at
  | 1  | Asha  |                       "orders": [...] }    | 10:01       | hi    |        |               |
  +----+-------+                                            | 10:02       | hello |     (Meera)       (Flipkart)
                                                            +-------------+-------+
```

| Type | Examples | Great at | Weak at |
|---|---|---|---|
| Relational | PostgreSQL, MySQL | Joins, transactions, ad-hoc queries, constraints | Scaling writes beyond one primary needs sharding |
| Key-value | Redis, DynamoDB (simple use) | Get/put by key in about a millisecond | Any query not by key |
| Document | MongoDB, Firestore | Whole-object reads, flexible fields | Joins across documents, multi-document transactions are costly |
| Wide-column | Cassandra, ScyllaDB, HBase | Huge write volume, "rows in this partition sorted by time" | Ad-hoc queries; you design tables per query |
| Graph | Neo4j, Amazon Neptune | Multi-hop relationships | Bulk analytics, simple CRUD at scale |

### How I choose

I ask five questions:

1. What are the top three queries, exactly? If I cannot write them down, I pick Postgres and keep options open.
2. Do I need transactions across several records? Payments, inventory, bookings: relational.
3. What is the write rate? Under about 5,000 writes per second, one well-tuned Postgres is usually fine. Tens of thousands per second of append-mostly data points to Cassandra-style stores.
4. Is the data shaped like one object per ID? Product catalogues with varying attributes suit documents, though Postgres `JSONB` often does the job.
5. Are relationships the query? Fraud rings, social graphs: graph database, often next to a main relational store.

Most real systems are **polyglot**: Postgres for orders and users, Redis for sessions and caches, Elasticsearch for search, maybe Cassandra for messages. Each store owns one job.

"NoSQL scales, SQL does not" is too simple. NoSQL stores mostly scale by making you design around partition keys up front, which is the same idea as [sharding](/learn/hld/02-building-blocks/06-sharding) done for you. Many also default to weaker consistency, which links to [CAP and consistency](/learn/hld/01-foundations/05-cap-and-consistency).

## When not to use it

- Do not pick MongoDB because "schema is annoying". The schema still exists; it just moves into application code where nobody enforces it.
- Do not pick Cassandra for a startup with 10,000 users. You give up joins and ad-hoc queries to solve a problem you do not have.
- A graph database for one "followers" list is overkill; a join table handles it.
- Adding a second database means a second backup plan, a second failure mode, and keeping data in sync. Count that cost.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Relational | Laravel Eloquent on MySQL, Django ORM on Postgres |
| Key-value | Laravel cache and session on Redis |
| Document | MongoDB with Mongoose in Express apps, Firebase Firestore |
| Flexible fields in SQL | Postgres `JSONB` columns, Laravel `$casts = ['meta' => 'array']` |
| Wide-column | Discord's message store (Cassandra, later ScyllaDB) |

## Try it

Take an app you have built. Write its five most frequent queries in plain English and estimate the reads and writes per second for each at 100 times today's users. For each query, name the database type that fits best. If Postgres is the answer for four out of five, that is the normal result, and the fifth is your candidate for a specialised store.

## Interview angle

*"I choose a database by access pattern. My default is PostgreSQL, because it gives transactions, joins and flexible querying, and with replicas and caching it handles more than most products need. I move specific data to specialised stores when one pattern dominates at high volume: Redis for key lookups like sessions, Cassandra for huge append-heavy data like chat messages partitioned by conversation, Elasticsearch for full-text search, and a graph database for multi-hop relationship queries. Payments and inventory stay relational because they need ACID transactions."*

**Follow-up:** "When would you pick a document store over Postgres?"

When the data really is one self-contained object per ID, the fields vary a lot between records, and I read and write the whole object together, like a product catalogue with category-specific attributes. Even then I check whether a Postgres `JSONB` column covers it, because that keeps transactions and joins for the rest of the data.
