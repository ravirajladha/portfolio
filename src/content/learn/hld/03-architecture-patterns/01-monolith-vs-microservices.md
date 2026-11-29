---
title: Monolith vs microservices: when to split
summary: What a monolith and microservices really are, the costs nobody mentions at the start, the modular monolith in between, and the signals that tell me a split is actually worth it.
minutes: 8
level: Intermediate
---

## In one line

A monolith is **one deployable app holding every feature**; microservices are **many small apps, each owning one business area and its own data**, and the right choice depends on team size and scaling needs, not fashion.

## A real-world picture

A small dhaba has one kitchen where everyone does everything. Fast to start, easy to coordinate, and the owner sees the whole operation. When it grows into a chain with 200 outlets, it splits: a central bakery, a sauce unit, a logistics team, each with its own manager and budget. That split helps a big organisation move in parallel. For the original dhaba it would be madness: three managers and a delivery van to move chutney ten feet.

Words I use here:

- Monolith: one codebase, one deploy, usually one database.
- Microservice: an independently deployable service that owns one bounded business area (orders, payments) and its own database.
- Bounded context: a business area with its own words and rules, where "Order" means one clear thing.
- Modular monolith: one deploy, but code split into modules with strict boundaries, like microservices without the network.

## The problem

Both sides break, in different ways.

A monolith at scale, say 80 developers on one Laravel codebase:

- One deploy pipeline. A bug in the reviews module blocks the payments fix for the day.
- One scaling unit. Search needs 20 servers at sale time, the admin panel needs one, but you can only scale the whole app.
- One database. A heavy analytics query locks a table and checkout slows down.
- Build and test times grow: 40-minute CI runs that everyone waits on.

Microservices too early, say 6 developers and 15 services:

- A function call that took ~100 ns becomes a network call of ~0.5 to 1 ms, and it can now fail.
- A page that touches 8 services has 8 chances to fail. At 99.9 percent each: 0.999^8 = 99.2 percent.
- Joins across services are gone. "Orders with customer names" now needs two calls or a copied table.
- Every service needs its own CI, monitoring, logs, alerts and on-call. **Six people cannot operate fifteen services well.**

## How it works

```text
 MONOLITH                               MICROSERVICES
 +-----------------------------+        client
 | Laravel app                 |          |
 |  orders | payments | users  |        API gateway
 |  search | reviews  | admin  |     /     |      \       \
 +--------------+--------------+  orders  payments  users  search
                |                   |        |        |       |
            one MySQL             orders_db pay_db  users_db Elasticsearch
                                     \_______ events (Kafka) _______/
```

Rules that make microservices work:

1. Split by business capability, not by technical layer. "Payments service", not "database service" or "validation service".
2. Each service owns its data. Nobody else reads its tables directly; they call its API or listen to its events.
3. Talk asynchronously where you can. Orders publishes `OrderPlaced`; notifications and analytics react without orders waiting. See [Event-driven architecture](/learn/hld/03-architecture-patterns/02-event-driven-architecture).
4. Put a gateway at the edge for auth, routing and rate limits: [API gateway and rate limiting](/learn/hld/02-building-blocks/09-api-gateway-and-rate-limiting).
5. Cross-service workflows (place order, charge, reserve stock) use sagas, not one database transaction: [Distributed transactions and sagas](/learn/hld/03-architecture-patterns/04-distributed-transactions-and-sagas).

### The path I would actually take

```text
 monolith  -->  modular monolith  -->  extract the one module that hurts
 (day 1)       (clear module APIs,     (different scaling, different team,
               no cross-module SQL)     different release speed)
```

This is the strangler fig pattern: put a router in front, move one route at a time to the new service, and let the old code shrink until it can be deleted. No big-bang rewrite.

Good signals that a module should become a service:

| Signal | Example |
|---|---|
| Very different scaling | Search gets 10x the traffic of everything else |
| Different team, different pace | Payments team ships with stricter review and audits |
| Different technology need | Recommendations want Python and GPUs; the rest is PHP |
| Failure isolation | A crash in image processing must not take down checkout |

## When not to use it

- Do not start a new product with microservices. You do not yet know where the boundaries are, and wrong boundaries are expensive to move once they are network calls.
- Do not split when the real problem is a slow query or a missing index. Fix that first.
- A "distributed monolith" is the worst of both: services that must deploy together and share one database. If two services always change together, they are one service.
- Small teams: a common rough rule is no more services than about one per two or three engineers who can be on call for them.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Monolith | A typical Laravel or Django app with one MySQL |
| Modular monolith | Laravel modules or domain folders with their own service classes |
| Service owns its data | Separate RDS instance per service |
| Async between services | Laravel events pushed to SQS, consumed by another app |
| Strangler fig | Nginx routing `/search` to a new Node service, the rest to Laravel |
| Gateway | Kong, AWS API Gateway, or Nginx in front of services |

## Try it

Take a food-delivery app with these modules: users, restaurants and menus, cart, orders, payments, delivery tracking, reviews, notifications. You have 12 developers.

1. Draw it as a modular monolith with module boundaries.
2. Pick at most two modules to extract into services, and write the signal from the table above that justifies each.
3. For one extracted service, list which data it owns and which events it publishes.

## Interview angle

*"A monolith is one deployable app; microservices split the system by business capability into independently deployable services that each own their data. Monoliths are simpler and faster to build: in-process calls, real joins, one deploy. They hurt at scale with many teams, because everyone shares one release train and one scaling unit. Microservices give independent deploys and scaling, but every call becomes a network call that can fail, you lose cross-service transactions, and the operational cost is real. So I'd start with a modular monolith with strict boundaries, and extract a service only when there's a clear signal, like very different scaling or a separate team, using the strangler pattern."*

**Follow-up:** "How do you handle a query that needs data from two services?"

Three options. Call both APIs and join in the caller, which is fine for small result sets. Keep a read-only copy of the other service's data, updated from its events, which is the CQRS idea in [CQRS and event sourcing](/learn/hld/03-architecture-patterns/03-cqrs-and-event-sourcing). Or build a separate reporting store that both services feed. I'd never let one service read another's tables directly.
