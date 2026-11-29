---
title: What HLD is, and how to use this track
summary: High-level design is about the big boxes of a system and the arrows between them. How it differs from LLD, what interviewers actually check in a system design round, and the order I study it in.
minutes: 6
level: Beginner
---

## In one line

High-level design (HLD) is deciding **which big pieces a system needs, how they connect, and how the whole thing survives real load and real failures**.

## A real-world picture

Think of Swiggy on a Friday night.

One restaurant's kitchen is low-level design: who cooks, who packs, what the order ticket looks like. High-level design is the whole city: how many cloud kitchens, how orders get routed to the nearest one, what happens when one kitchen loses power, how a lakh of orders an hour reach delivery partners without anyone waiting ten minutes for the app to load.

A few words I will use all through this track:

- Service: a program running on its own servers, with one job (orders, payments, search).
- Load balancer: the receptionist that spreads incoming requests across many identical servers.
- Cache: a small fast store (often Redis) that keeps answers you asked for recently.
- Queue: a waiting line for work (Kafka, RabbitMQ, SQS), so a slow step does not block a fast one.
- Scale: handling more users or data by adding machines, not by rewriting code.

## HLD vs LLD

| | High-level design (system design) | Low-level design |
|---|---|---|
| Zoom level | Many services, databases, queues | One service, its classes |
| Typical question | "Design WhatsApp for 500M users" | "Design a parking lot" |
| Output | Box-and-arrow diagram plus numbers | Class diagram plus working code |
| Talks about | Throughput, latency, availability, cost | Responsibilities, interfaces, patterns |
| Measured by | Does it survive load and failure? | Is it easy to change and test? |

The LLD side is covered in [What LLD is](/learn/lld/01-foundations/01-what-is-lld). The two meet in the middle: a good HLD says "the order service owns orders", and LLD then decides what classes live inside it.

As a Laravel developer I had done small HLD without the name. Putting Redis in front of MySQL, moving emails to a queue worker, adding a second app server behind Nginx: each of those was a high-level decision. What I lacked was the habit of **backing each decision with a number**.

## What interviewers check

A system design round is usually 45 to 60 minutes. You get one vague line ("design a URL shortener") and a whiteboard. Interviewers at product companies (Flipkart, Swiggy, Razorpay, PhonePe, Zomato) are mostly checking these:

1. Requirements first. Do you ask who the users are, what is in scope, and which non-functional needs matter (latency, availability, consistency)?
2. Rough numbers. Can you turn "100M daily users" into requests per second and terabytes per year?
3. A simple first design. Client, load balancer, app servers, database. Then evolve it.
4. Finding the bottleneck. Where does it break first at 10x load, and what do you add?
5. Trade-offs, out loud. "I picked Cassandra here because writes dominate, and I accept eventual consistency for likes."

Notice what is missing: **nobody expects the "correct" architecture**. There isn't one. They want to watch you reason.

A rough shape I follow in the room:

```text
 minutes   0-5      5-10      10-25            25-40          40-45
          +-------+ +-------+ +--------------+ +------------+ +-------+
          | scope | | numbers| | basic design | | deep dives | | wrap  |
          +-------+ +-------+ +--------------+ +------------+ +-------+
```

The full routine is in [How to approach an HLD interview](/learn/hld/04-interview-case-studies/01-how-to-approach-an-hld-interview).

## How I use this track

The track has five parts, and I read them in order:

| Part | What it gives me |
|---|---|
| 01 Foundations | Estimation, latency, availability, CAP: the vocabulary |
| 02 Building blocks | Load balancers, caches, queues, sharding: the Lego pieces |
| 03 Architecture patterns | Microservices, events, sagas, retries: how pieces talk |
| 04 Interview case studies | Full designs: URL shortener, feed, chat, payments |
| 05 AI systems | RAG, LLM serving, ML pipelines, recommendations |

Each concept lesson is short. I read one, do its "Try it" on paper, and say the interview answer out loud. Case studies come only after the building blocks, because a case study is just building blocks plus numbers.

## When not to use it

HLD thinking can turn into its own over-engineering.

- A college project or an internal tool with 50 users needs one server and one Postgres. Drawing Kafka and five microservices for it is a red flag, not a strength.
- In interviews, do not jump to the fancy part. Starting with "we shard by user_id across 64 Cassandra nodes" before stating the load sounds memorised.
- Numbers are rough on purpose. Spending ten minutes getting QPS exactly right wastes the round.

## Where you've seen it

| HLD idea | Web world version |
|---|---|
| Load balancer | Nginx upstream block, AWS ALB in front of EC2 |
| Cache | Laravel `Cache::remember` backed by Redis |
| Queue | Laravel queues with Redis or SQS, Celery in Django |
| CDN | CloudFront or Cloudflare serving your React build |
| Read replica | Laravel `read`/`write` database connections |
| Blob storage | Uploading user files to S3 instead of the app server disk |

## Try it

Pick an app you use daily (Zomato, Instagram, Google Pay). On paper, in 15 minutes:

1. Write three functional requirements and two non-functional ones.
2. Draw the simplest design that works: client, load balancer, app servers, one database.
3. Circle the one box you think breaks first when users grow 10x, and write one sentence on why.

## Interview angle

*"High-level design is about the big pieces of a system: services, databases, caches, queues, and how requests flow between them. Low-level design zooms into one service and its classes. In a system design round I start by clarifying requirements and doing rough numbers, because the numbers decide the design. Then I draw the simplest version that works, find the first bottleneck, and evolve it, saying the trade-off each time. I don't think there is one correct answer; the interviewer wants to see how I reason."*

**Follow-up:** "How is this different from what you do as a full-stack developer?"

In my day job the architecture is mostly given. I work inside one or two services. HLD asks me to choose that architecture and justify it with numbers: why a cache here, why a queue there, what fails if one box dies. Next lesson: [Back-of-envelope estimation](/learn/hld/01-foundations/02-back-of-envelope-estimation).
