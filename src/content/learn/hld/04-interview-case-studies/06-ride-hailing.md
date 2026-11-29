---
title: Ride-hailing (Uber, Ola)
summary: Design the backend of a cab app: drivers stream their location every few seconds, riders get matched to a nearby driver in seconds, prices surge with demand, and every trip moves through a strict state machine.
minutes: 13
level: Advanced
---

## In one line

A ride-hailing backend is **a fast, in-memory map of where every driver is right now**, plus a matcher that turns "who is near this pickup point" into one accepted trip, and a durable trip record that the rest of the business hangs off.

## Requirements

I picture the dispatch room of an old radio-cab company in Bengaluru: a big wall map with pins for every cab, a person who looks at the pins near the caller and radios the closest free driver. The system is that room, automated, for a million pins that move every few seconds.

Functional:

- Drivers go online and send their location every few seconds.
- A rider sees nearby cars on the map and an estimated fare.
- A rider requests a ride; the system offers it to a nearby driver, who accepts or declines.
- Both see each other live during the trip; the trip ends with a fare and payment.
- Surge pricing: fares go up where demand exceeds supply.

Non-functional:

- Matching in a few seconds (p99 under about 5 s to find a driver).
- Location writes are huge in volume but each one is disposable: losing one update is fine, the next arrives in 4 s.
- Trips and payments must never be lost or double-assigned. **One driver, one trip** at a time.
- Highly available per city; an outage in Mumbai should not take down Delhi.

Out of scope: payments internals (see [payment system](/learn/hld/04-interview-case-studies/08-payment-system)), ETA and routing maps, driver onboarding, ratings, pool rides.

## Estimates

Assume a large Indian player at evening peak.

- Online drivers: 1,000,000. Each sends a location every 4 s: 1,000,000 / 4 = 250,000 writes/s.
- One update (driver id, lat, lng, heading, speed, timestamp) is about 100 bytes: 250,000 x 100 B = 25 MB/s of ingest.
- If I kept every point all day: 25 MB/s x 86,400 s = about 2.2 TB/day. So history goes to cheap storage, not the hot path.
- Rides: 10 million a day, 10,000,000 / 86,400 = about 115 requests/s average, peak at 5x = about 600 ride requests/s.
- Riders with the app open, refreshing nearby cars every 5 s: 2,000,000 / 5 = 400,000 reads/s.

The hot set is small: 1,000,000 drivers x 100 B = 100 MB. **The whole live map fits in memory** on one machine; we shard it for throughput and availability, not size. See [back-of-envelope estimation](/learn/hld/01-foundations/02-back-of-envelope-estimation) for the method.

## API

```text
POST /drivers/me/location      {lat, lng, heading, ts}          (or one message on a WebSocket)
GET  /nearby?lat=..&lng=..     -> [{driver_id, lat, lng, eta}]
POST /rides                    {pickup, drop, idempotency_key}  -> {ride_id, status: SEARCHING}
POST /rides/{id}/accept        (driver)                         -> 200 or 409 if already taken
POST /rides/{id}/start | /end  (driver)
GET  /rides/{id}               -> status, driver, live location
```

Drivers keep a persistent WebSocket open, because the server also needs to push ride offers to them. The `idempotency_key` on ride creation stops a rider's flaky network from booking two cabs (see [idempotency](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts)).

## Data model

| Store | What | Why this store |
|-------|------|----------------|
| Redis (sharded by city/cell) | `driver:{id}` -> lat, lng, status, ts; cell -> set of driver ids | Hot, overwritten every 4 s, TTL 30 s so dead phones vanish |
| PostgreSQL (sharded by city) | `rides(id, rider_id, driver_id, status, pickup, drop, fare, created_at)` | Money and disputes need ACID and history |
| Kafka -> S3 / Cassandra | Raw location stream | Trip replay, fraud checks, ETA model training |

## High-level design

```text
 Driver app ──WebSocket──► Gateway ──► Location service ──► Redis geo index (per city)
                                            │                       ▲
                                            └──► Kafka (locations) ─┼──► S3 history, surge job
                                                                    │
 Rider app ──HTTPS──► API gateway ──► Ride service ──► Matcher ─────┘
                                          │              │  offer via push
                                          ▼              ▼
                                  PostgreSQL (rides)   Driver app
                                          │
                                          └──► Kafka (ride events) ──► pricing, payments, notifications
```

Walkthrough:

1. Each driver location lands on the gateway, then the location service. It updates the driver's cell in Redis and publishes the point to Kafka. Nothing waits on a disk write.
2. A ride request goes to the ride service, which writes a `SEARCHING` row to PostgreSQL and calls the matcher.
3. The matcher reads candidate drivers from the cells around the pickup, ranks them, and pushes an offer to the best one over its WebSocket.
4. On accept, the ride service flips the row to `ACCEPTED` with a conditional update. From then on the rider's app follows that one driver's location.
5. Ride events go to Kafka so pricing, payments and notifications react without the ride service calling each of them ([event-driven architecture](/learn/hld/03-architecture-patterns/02-event-driven-architecture)).

## Deep dives

### 1. Finding nearby drivers: geohash or quadtree

"All drivers within 2 km" with a plain SQL `WHERE` on lat and lng scans a huge range. The trick is to turn 2-D space into keys I can look up.

A **geohash** splits the world in half by longitude, then by latitude, again and again, and writes the bits as base-32 characters. Points that share a prefix are in the same box. Six characters is a box of about 1.2 km x 0.6 km.

```python
BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz"


def geohash(lat: float, lng: float, precision: int = 6) -> str:
    lat_range, lng_range = [-90.0, 90.0], [-180.0, 180.0]
    bits, out, use_lng = [], [], True
    while len(out) < precision:
        rng, value = (lng_range, lng) if use_lng else (lat_range, lat)
        mid = (rng[0] + rng[1]) / 2
        if value >= mid:
            bits.append(1)
            rng[0] = mid
        else:
            bits.append(0)
            rng[1] = mid
        use_lng = not use_lng
        if len(bits) == 5:
            out.append(BASE32[int("".join(map(str, bits)), 2)])
            bits = []
    return "".join(out)


if __name__ == "__main__":
    koramangala = geohash(12.9352, 77.6245)
    hsr_layout = geohash(12.9116, 77.6474)
    indiranagar = geohash(12.9719, 77.6412)
    print(koramangala, hsr_layout, indiranagar)  # tdr1w6 tdr1qy tdr1yc
    # All three share "tdr1": the same ~39 km x 20 km cell.
    # At 5 characters (~4.9 km x 4.9 km) they split into different cells.
    print(koramangala[:5], hsr_layout[:5], indiranagar[:5])  # tdr1w tdr1q tdr1y
```

The catch: two points 50 m apart can sit on either side of a cell edge and share no long prefix. So a search always reads **the pickup cell plus its 8 neighbours**, then filters by real distance. Redis `GEOADD` / `GEOSEARCH` does exactly this internally.

A **quadtree** instead splits a box into four only when it holds too many drivers, so central Bengaluru gets tiny cells and a highway gets huge ones. It adapts to density better but is harder to update 250,000 times a second. Uber built H3, a hexagon grid, because a hexagon's neighbours are all the same distance away. In an interview I pick geohash for simplicity and mention the other two.

### 2. Matching without double-booking

The race: two riders' requests pick the same best driver at the same moment. The fix is one atomic step at accept time:

```text
UPDATE rides SET driver_id = :d, status = 'ACCEPTED'
WHERE id = :ride AND status = 'SEARCHING';
```

plus a short Redis lock on the driver (`SET driver:42:lock ride_9 NX EX 15`) while an offer is out, so the matcher skips drivers who are already looking at an offer. If the driver declines or the 15 s offer expires, the matcher moves to the next candidate. Ranking is not just distance: ETA by road, driver acceptance rate, and heading (a driver facing away on a one-way road is effectively far).

### 3. Trip state and surge

A trip is a **state machine**, and the server enforces legal moves only:

```text
SEARCHING -> ACCEPTED -> ARRIVED -> IN_PROGRESS -> COMPLETED
     │           │          │
     └───────────┴──────────┴──► CANCELLED
```

Every transition is a conditional update on the current status, and every transition is an event on Kafka. That gives me an audit trail for disputes ("the driver never arrived") for free.

Surge is a streaming job: every minute, per geohash cell, count open requests and free drivers from the Kafka streams. If demand/supply in a cell crosses a threshold, publish a multiplier (1.2x, 1.5x) with a short TTL. The fare quote reads the multiplier and **locks it into the quote for a few minutes**, so the rider pays what they saw.

## Bottlenecks and trade-offs

| Decision | What I gain | What I pay |
|----------|-------------|-----------|
| Locations in memory only, no fsync | 250k writes/s on a few nodes | Lose a few seconds of points on a crash; drivers resend anyway |
| Shard by city | Failures and hot spots stay local | A trip crossing a city border needs a handoff |
| Update every 4 s | Low battery and bandwidth | Map dots lag a little; client-side smoothing hides it |
| Geohash cells | Simple prefix keys | Edge effects; must query neighbours |
| Strong consistency for rides only | Correctness where money is | Two consistency models to reason about ([CAP](/learn/hld/01-foundations/05-cap-and-consistency)) |

A hot spot like the Chinnaswamy stadium after a match puts thousands of riders into one cell. I split hot cells to a longer geohash, and the matcher batches requests in that cell every second instead of greedily matching one by one, which gives better overall assignments.

## Interview angle

*"I split the problem into a hot path and a durable path. Drivers push a location every four seconds, so with a million drivers that is about 250,000 writes a second, but the live state is only about 100 MB, so it lives in Redis, sharded by city, indexed by geohash, with a TTL so dead phones disappear. To find drivers I read the pickup cell plus its eight neighbours and filter by real distance. The matcher ranks by ETA and offers to one driver at a time with a short lock, and acceptance is a conditional update in PostgreSQL so a driver can never get two trips. The trip is a state machine with every transition published to Kafka, which feeds surge pricing, payments and notifications."*

**Follow-up:** "Why not store locations in PostgreSQL with a spatial index?"
At 250,000 updates a second, each one rewriting a row and its index, the database spends all its time on writes that are stale in four seconds. Locations are disposable state, so memory is the right home; only trips need durability.
