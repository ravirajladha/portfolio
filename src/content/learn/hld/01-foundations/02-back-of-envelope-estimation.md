---
title: Back-of-envelope estimation: numbers before boxes
summary: How I turn "20 million daily users" into requests per second, peak load, storage per year and bandwidth, with powers of two and one worked example done start to finish.
minutes: 8
level: Beginner
---

## In one line

Back-of-envelope estimation is **rough arithmetic that tells you which parts of a design actually need scaling**, done in two minutes with round numbers.

## A real-world picture

Before a wedding, the caterer asks one question: how many guests? Five hundred guests means two cooks, one tandoor and rented plates. Five thousand guests means a different kitchen, a different supplier and a queue system at the buffet. The caterer does not need the exact count. Knowing whether it is 500 or 5,000 changes everything.

Words I use here:

- DAU: daily active users, people who open the app at least once a day.
- QPS: queries (requests) per second hitting your servers.
- Peak factor: how much busier the busiest hour is than the average (usually 2x to 5x).
- Read:write ratio: how many reads happen for each write. Most consumer apps are read-heavy, 10:1 to 100:1.

## The problem

Without numbers, every design looks the same: "add a cache, add a queue, shard the database". That is guessing. Two systems with the same features can need totally different designs:

| System | Writes/s | Design pressure |
|---|---|---|
| College notice board, 5,000 users | under 1 | One server, one Postgres. Done. |
| Food app reviews, 20M users | ~30 at peak | Reads dominate. Cache and CDN matter. |
| Payment ledger, 50M users | ~5,000 at peak | Write path, durability, sharding matter. |

A number on the board also stops a common interview trap: designing for Google scale when the question said "an internal tool".

## How it works

### The one shortcut that matters

A day has 86,400 seconds. I round it to **100,000 (10^5) seconds**. So:

```text
requests per day / 100,000 = average QPS
1 million per day   ->   ~10 QPS
100 million per day ->   ~1,000 QPS
1 billion per day   ->   ~10,000 QPS
```

The rounding overstates load by about 15 percent, which is fine as safety margin.

### Powers of two

Storage and memory come in powers of two. I keep this table in my head:

| Power | Exact | Roughly | Unit |
|---|---|---|---|
| 2^10 | 1,024 | a thousand | KB |
| 2^20 | 1,048,576 | a million | MB |
| 2^30 | ~1.07 billion | a billion | GB |
| 2^40 | ~1.1 trillion | a trillion | TB |
| 2^50 | | a thousand trillion | PB |

Typical sizes: a user row ~1 KB, a tweet-like text post ~300 bytes, a compressed photo ~200 KB, one minute of 720p video ~50 MB.

### The four steps

```text
 DAU x actions/user/day  -> requests per day
 / 10^5                  -> average QPS
 x peak factor (3)       -> peak QPS        -> how many servers
 writes x size x 365     -> storage per year -> which database, sharding?
 peak QPS x response size -> bandwidth       -> CDN? network limits?
```

### Worked example: reviews for a food app

Assume 20M DAU. Each user views 10 restaurant pages a day. 5 percent of users post one review a day, with 500 bytes of text and one 200 KB photo.

Reads:

```text
20M x 10        = 200M page views/day
200M / 10^5     = 2,000 QPS average
2,000 x 3       = 6,000 QPS peak
```

Writes:

```text
20M x 0.05      = 1M reviews/day
1M / 10^5       = 10 writes/s average, ~30 at peak
read:write      = 2,000 : 10 = 200 : 1
```

Storage:

```text
text:   1M x 500 B   = 500 MB/day  x 365 = ~180 GB/year
photos: 1M x 200 KB  = 200 GB/day  x 365 = ~73 TB/year
with 3 replicas, text ~550 GB/year (fits one Postgres primary for years)
```

Bandwidth at peak, if each page returns 20 KB of JSON:

```text
6,000 x 20 KB = 120 MB/s = ~1 Gbps   (photos served by a CDN, not us)
```

Servers, if one app server comfortably serves ~1,000 QPS:

```text
6,000 / 1,000 = 6 servers, plus headroom -> 8 to 10 behind a load balancer
```

What the numbers told me: **the photos are the storage problem, the reads are the traffic problem, and writes are tiny**. So: photos go to S3 behind CloudFront, page reads go through Redis, and one PostgreSQL primary with a couple of read replicas is enough. No sharding needed. That is a real design decision made in five minutes.

A tiny script I used to check my arithmetic:

```python
def estimate(dau: int, actions: int, write_frac: float, write_bytes: int,
             resp_bytes: int, peak: int = 3) -> dict[str, float]:
    per_day = dau * actions
    avg_qps = per_day / 100_000
    writes_day = dau * write_frac
    return {
        "avg_qps": avg_qps,
        "peak_qps": avg_qps * peak,
        "writes_per_s": writes_day / 100_000,
        "storage_tb_year": writes_day * write_bytes * 365 / 1e12,
        "peak_mb_per_s": avg_qps * peak * resp_bytes / 1e6,
    }


for key, value in estimate(20_000_000, 10, 0.05, 200_500, 20_000).items():
    print(f"{key:16} {value:,.1f}")
```

## When not to use it

- Do not chase precision. "About 6,000 QPS" is the answer; 5,787 is wasted time.
- Do not estimate things that do not change the design. If the user table is 10 GB, nobody cares whether it is 8 or 12.
- Real capacity planning at work uses load tests and production metrics, not napkin maths. Estimation is for choosing a direction.
- State assumptions out loud. If the interviewer says "assume 10 percent post", redo the line, do not argue.

## Where you've seen it

| Estimation idea | Web world version |
|---|---|
| Average vs peak QPS | Google Analytics "users right now" on a sale day |
| Storage per year | Picking an RDS instance size, S3 bill growth |
| Bandwidth | CloudFront data-transfer line on the AWS bill |
| Servers needed | Choosing how many PHP-FPM workers or EC2 instances |
| Read:write ratio | Why Laravel apps add read replicas before anything else |

## Try it

Estimate a WhatsApp-like chat for India: 300M DAU, 40 messages sent per user per day, 100 bytes per message, kept for one year. Work out average and peak messages per second, and storage per year. Then decide in one sentence: does this fit on one database? (Hint: check your answer against about 120,000 messages per second average and about 440 TB per year.)

## Interview angle

*"Before drawing anything I do rough numbers. I take daily active users times actions per user to get requests per day, divide by about 100,000 seconds to get average QPS, and multiply by around three for peak. Then writes times object size times 365 gives storage per year, and peak QPS times response size gives bandwidth. For example, 20 million users viewing 10 pages a day is about 2,000 QPS average and 6,000 at peak. The point isn't precision; it's finding which part of the system is under pressure, so I only scale that."*

**Follow-up:** "How do you get from QPS to number of servers?"

I assume a per-server capacity, around 1,000 simple requests per second for a typical stateless API server, divide peak QPS by it, and add 30 to 50 percent headroom so one server can fail at peak. Then I check the real limit, usually the database, not the app servers. Next: [Latency and throughput](/learn/hld/01-foundations/03-latency-and-throughput).
