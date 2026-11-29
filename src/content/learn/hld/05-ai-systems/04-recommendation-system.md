---
title: Recommendation system
summary: Designing a "recommended for you" feed: a funnel of candidate generation and ranking, fresh features from user events, cold start for new users and items, and how offline metrics and A/B tests decide what ships.
minutes: 13
level: Advanced
---

## In one line

A recommender is a **funnel: cheap retrieval cuts millions of items to hundreds, an expensive model ranks those hundreds**, and A/B tests, not offline scores, decide whether a change ships.

## Requirements

The case: the "Recommended for you" home feed of an e-commerce app with a catalogue of millions of products.

A picture: a good shopkeeper on a busy street. When a regular walks in, he does not mentally walk through all 50,000 items in the godown. He first thinks of a shortlist ("she buys running gear, it is Diwali season, this new shoe is selling fast"), then orders that shortlist by what she is most likely to buy today, and makes sure the shelf is not ten identical shoes.

Functional:

- Return a personalised, ordered list of about 20 products for the home feed, with pagination.
- Reflect what the user did in this session (viewed running shoes a minute ago).
- Work for brand-new users and brand-new products.
- Business rules: hide out-of-stock items, do not show what was just bought, limit items per brand.

Non-functional:

- p99 under about 200 ms for the feed API.
- Highly available: if personalisation fails, show a popular-items feed rather than an error.
- Experiments: many A/B tests running at once.

Out of scope: search ranking, ads auctions, and the training of the models in detail (the pipeline side is in [ML training and serving pipeline](/learn/hld/05-ai-systems/03-ml-training-and-serving-pipeline)).

## Estimates

- 50M users, 20M daily active, 5M items.
- Feed requests: 20M DAU x 5 feed loads = 100M/day. 100M / 86,400 = about 1,160 QPS, and with a 3x peak, **roughly 3,500 QPS**.
- Embeddings of 128 float32 numbers = 128 x 4 = 512 bytes. Items: 5M x 512 B = roughly **2.5 GB**, small enough to keep an ANN index fully in RAM on every retrieval replica. Users: 50M x 512 B = roughly 25 GB, in a key-value store.
- Ranking load: 500 candidates per request x 3,500 QPS = **1.75M item scores per second**. If one CPU core scores about 50,000 candidates/s with a batched tree or small neural model, that is roughly 35 cores busy at peak, before headroom.
- Events: 20M DAU x about 100 events (impressions, clicks, add-to-cart) = 2B events/day, about 23,000 events/s on average. At roughly 200 bytes each, about **400 GB/day** into Kafka and the data lake.

Latency budget for 200 ms: candidate generation ~30 ms (sources in parallel), feature fetch for 500 items ~30 ms (one batched lookup), ranking ~50 ms, filters and re-ranking ~10 ms, leaving room for network and the tail.

## API

```text
GET  /v1/feed/home?user_id=...&cursor=...&limit=20
  -> { items: [{item_id, score, reason, position}], cursor, request_id, experiment_ids[] }
POST /v1/events   [{ type: impression|click|add_to_cart|purchase, user_id, item_id,
                     request_id, position, ts }]
```

`request_id` and `position` on every event are essential: they let me join what was shown, where, under which experiment, with what happened next.

## Data model

| Store | Contents |
|-------|----------|
| Item catalogue (PostgreSQL) | item_id, title, category, brand, price, stock, created_at |
| Item embeddings + ANN index (FAISS / ScaNN / a vector DB) | item_id -> vector(128) |
| User profile store (Cassandra / DynamoDB) | user_id -> long-term embedding, top categories, purchase history |
| Real-time features (Redis) | user_id -> session views, last 20 items, counters; item_id -> CTR last 1h, stock |
| Co-visitation table | item_id -> [items often viewed together] |
| Event log (Kafka -> lake) | every impression and interaction with request_id, position, experiment ids |

## High-level design

```text
 App
  | GET /v1/feed/home
  v
 [Feed service] -- experiment assignment (hash(user_id) -> buckets)
  |
  | 1. candidate generation (parallel, ~1,000 total)
  +--> [Two-tower ANN: user vector -> nearest items]
  +--> [Item-to-item: co-viewed with recent items]
  +--> [Trending / popular in city and category]
  +--> [New arrivals pool (exploration)]
  |
  | 2. filter: stock, already bought, blocked brands -> ~500
  | 3. fetch features (user, item, context) from Redis / profile store
  v
 [Ranking model service] -> p(click), p(purchase) per item
  |
  | 4. combine scores, re-rank for diversity and business rules -> 20
  v
 response + impression events -> Kafka -> stream features (Flink) -> Redis
                                       -> lake -> nightly training, offline eval
```

Walkthrough:

1. The feed service assigns the user to experiment buckets by hashing `user_id`, so the same user always sees the same variant.
2. Several candidate sources run in parallel, each returning a few hundred items. Mixing sources gives both relevance and variety.
3. Cheap filters remove items that must not appear.
4. The ranker gets about 500 items with their features and predicts probabilities.
5. Re-ranking applies diversity and business rules, and the response is logged as impressions.
6. Events flow back: a stream job updates session features within seconds, and the lake feeds nightly retraining.

## Deep dives

### Candidate generation vs ranking

Why two stages? A good ranking model with hundreds of features might cost 20 microseconds per item. Scoring all 5M items for one request would take 100 seconds. Scoring 500 takes 10 ms. So **retrieval optimises for recall** (do not lose the good items, cheaply) and ranking optimises for precision (put the best ones on top, carefully).

The main retrieval source is a two-tower model: one network turns the user (history, profile) into a vector, another turns each item into a vector, trained so that items a user engaged with land close to that user. Item vectors are precomputed and indexed for approximate nearest-neighbour search (the same HNSW idea as in [the RAG lesson](/learn/hld/05-ai-systems/01-rag-system)). At request time I compute or fetch the user vector and find the nearest items in a few milliseconds.

The ranker is usually a gradient-boosted tree model or a deeper neural network using cross features the towers cannot see, such as "this user's price range vs this item's price" or "item CTR in this city in the last hour". It often predicts several things at once, and the final score is a weighted mix, for example `p(click) + 5 x p(purchase)`, because optimising clicks alone rewards clickbait.

### Feature freshness and cold start

Long-term features (top categories over 90 days) can be computed nightly. But the biggest signal is often the session: someone who just viewed three running shoes wants running shoes now. Clicks go to Kafka, a stream job (Flink or Kafka Streams) updates "last 20 viewed items" and per-item counters in Redis within seconds, and the item-to-item source uses those recent views. Freshness also cuts the other way: an item that sold out a minute ago must disappear, so stock is checked at filter time, not baked into nightly data.

Cold start comes in two kinds:

- **New user**: no history, so the user tower has little to say. I fall back to popular items in their city, onboarding choices ("pick 3 categories"), and session signals, which start working after a few clicks.
- **New item**: no interactions, so collaborative signals are empty. An item embedding computed from content (title, category, image) places it near similar items, and a small share of feed slots (say 5 percent) is reserved for exploring new arrivals, so they can earn interaction data.

### Offline metrics, online metrics and A/B tests

Offline, I replay logged data: recall@k for retrieval (did the item the user actually bought appear in the top 500?) and AUC or NDCG for ranking (are better items placed higher?). Offline metrics are the unit tests. They catch broken models fast, but they are biased: the logs only contain items the old system chose to show, and they ignore position (items at the top get clicked more just for being at the top).

Online metrics decide: CTR, add-to-cart, purchases per session, revenue per user, and guardrails like page latency and returns. An **A/B test** splits users by hash into control and treatment. Sample size arithmetic with a 5 percent baseline CTR and a goal of detecting a 2 percent relative lift (0.1 percentage points), using the common rule of thumb n = 16 x p(1 - p) / delta squared: 16 x 0.05 x 0.95 / 0.001^2 = roughly 760,000 users per arm. With 20M DAU that is easy, so many experiments can run in parallel on separate layers. I run tests for at least one to two weeks, to cover weekly patterns and let novelty wear off.

## Bottlenecks and trade-offs

- **Ranking compute.** 1.75M scores per second dominates cost. Fewer candidates, a lighter first-pass ranker before the heavy one, and caching the feed for a few minutes per user all cut it.
- **Freshness vs complexity.** Real-time features need a stream pipeline and careful skew control; I add them only for the signals that move metrics.
- **Relevance vs diversity and exploration.** Pure relevance shows ten near-identical shoes and starves new items. Diversity rules and exploration slots cost a little short-term CTR for long-term health.
- **Feedback loops and popularity bias.** The model learns from what it showed, so popular items get more popular. Exploration and position-aware training reduce this.
- **Fallbacks.** If the ranker times out, return candidates ordered by a simple popularity score; if everything fails, serve a cached popular feed. Treat the feed like any [cache-backed read path](/learn/hld/02-building-blocks/02-caching). The overall shape is close to the [news feed](/learn/hld/04-interview-case-studies/03-news-feed) design, with ranking replacing time order.

## Interview angle

*"I design it as a funnel. Candidate generation pulls about a thousand items from several sources in parallel: a two-tower model with an ANN index over item embeddings, item-to-item co-views from recent activity, trending in the user's city, and an exploration pool of new items. Filters cut that to about 500, then a ranking model scores them on click and purchase probability using user, item and real-time features from Redis, and a re-ranking step adds diversity and business rules. At 3,500 QPS that is about 1.75M scores a second, which is why ranking only sees hundreds of items. Events flow through Kafka into stream features and nightly retraining. Offline metrics like recall@k and NDCG gate a model, but an A/B test on purchases per session decides whether it ships."*

**Follow-up:** "Offline NDCG went up but the A/B test is flat. Why?"
Offline evaluation is biased towards what the old system showed and ignores position effects, so a model can rank logged data better without changing real behaviour. It can also be skew between offline and online features, or the lift being smaller than the test can detect. I check feature parity first, then the test's sample size.
