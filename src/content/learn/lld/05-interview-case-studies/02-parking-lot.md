---
title: Parking lot
summary: The most asked LLD question, solved the way I would in a 45 minute round, with spot allocation, tickets, pluggable pricing and the two-gates race.
minutes: 12
level: Intermediate
---

## In one line

A parking lot is **floors of typed spots, a ticket that links a vehicle to a spot, and a pricing rule kept behind an interface** so it can change without touching the lot.

## Requirements

I start by asking questions: one building or many? Which vehicles? How is pricing done? Is there a display board? Then I write down what we agree on.

Functional:

- The lot has several floors; each floor has spots of size small, medium or large.
- Bikes, cars and trucks enter. A bike fits any spot, a car fits medium or large, a truck only large.
- On entry the system picks a free spot and issues a ticket.
- On exit the system frees the spot and returns the fee for the time parked.
- If no spot fits, entry is rejected.

Non-functional:

- Two entry gates can run at the same time without giving the same spot to two vehicles.
- Pricing rules change often (weekend rates, per-city rates), so they must be swappable.

Deliberately left out: payment gateways, login, number-plate cameras, reservations. I say this out loud so the interviewer can pull one back in if they want.

## Entities

| Entity | Why it exists |
|--------|---------------|
| `Vehicle` | Number plate and type; decides which spots fit |
| `Spot` | Has a size and is either free or holds one vehicle |
| `Floor` | Groups spots; useful for display boards per floor |
| `Ticket` | The record of one stay: vehicle, spot, entry time |
| `PricingStrategy` | Turns a ticket plus exit time into a fee |
| `ParkingLot` | The entry point: park, unpark, find a spot |

I dropped `Gate` and `Attendant` as classes. They have no behaviour of their own in this scope; a gate is just a caller of `park`.

## Class design

```text
ParkingLot
  - floors: list[Floor]          (composition, lot owns floors)
  - pricing: PricingStrategy     (injected)
  - active: dict[id, Ticket]
  + park(vehicle, now) -> Ticket
  + unpark(ticket_id, now) -> fee

Floor 1 --- * Spot
Spot
  - spot_id, size: SpotSize
  - vehicle: Vehicle | None
Ticket
  - ticket_id, vehicle, spot, entry_time

<<interface>> PricingStrategy
  + price(ticket, exit_time) -> int
      ^
      |
  HourlyPricing   (WeekendPricing, FlatPricing ... later)
```

The fit rules (`FITS`) live in one table instead of an `if` chain spread across classes. Pricing is a [Strategy](/learn/lld/03-design-patterns/07-strategy), and the lot depends on the interface, not the concrete class ([Dependency Inversion](/learn/lld/02-solid/05-dependency-inversion)).

## Code

```python
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from enum import Enum
from itertools import count
from typing import Protocol
import math


class VehicleType(Enum):
    BIKE = 1
    CAR = 2
    TRUCK = 3


class SpotSize(Enum):
    SMALL = 1
    MEDIUM = 2
    LARGE = 3


FITS = {
    VehicleType.BIKE: [SpotSize.SMALL, SpotSize.MEDIUM, SpotSize.LARGE],
    VehicleType.CAR: [SpotSize.MEDIUM, SpotSize.LARGE],
    VehicleType.TRUCK: [SpotSize.LARGE],
}


@dataclass
class Vehicle:
    number: str
    type: VehicleType


@dataclass
class Spot:
    spot_id: str
    size: SpotSize
    vehicle: Vehicle | None = None

    def is_free(self) -> bool:
        return self.vehicle is None


@dataclass
class Floor:
    number: int
    spots: list[Spot] = field(default_factory=list)


@dataclass
class Ticket:
    ticket_id: int
    vehicle: Vehicle
    spot: Spot
    entry_time: datetime


class PricingStrategy(Protocol):
    def price(self, ticket: Ticket, exit_time: datetime) -> int: ...


class HourlyPricing:
    RATES = {VehicleType.BIKE: 20, VehicleType.CAR: 50, VehicleType.TRUCK: 100}

    def price(self, ticket: Ticket, exit_time: datetime) -> int:
        hours = math.ceil((exit_time - ticket.entry_time).total_seconds() / 3600)
        return max(1, hours) * self.RATES[ticket.vehicle.type]


class ParkingFullError(Exception):
    pass


class ParkingLot:
    def __init__(self, floors: list[Floor], pricing: PricingStrategy) -> None:
        self.floors = floors
        self.pricing = pricing
        self.active: dict[int, Ticket] = {}
        self._ids = count(1)

    def _find_spot(self, vehicle: Vehicle) -> Spot | None:
        for size in FITS[vehicle.type]:  # smallest fitting size first
            for floor in self.floors:
                for spot in floor.spots:
                    if spot.size == size and spot.is_free():
                        return spot
        return None

    def park(self, vehicle: Vehicle, now: datetime) -> Ticket:
        spot = self._find_spot(vehicle)
        if spot is None:
            raise ParkingFullError(f"No spot for {vehicle.type.name}")
        spot.vehicle = vehicle
        ticket = Ticket(next(self._ids), vehicle, spot, now)
        self.active[ticket.ticket_id] = ticket
        return ticket

    def unpark(self, ticket_id: int, now: datetime) -> int:
        ticket = self.active.pop(ticket_id)
        ticket.spot.vehicle = None
        return self.pricing.price(ticket, now)


if __name__ == "__main__":
    ground = Floor(0, [Spot("G-S1", SpotSize.SMALL), Spot("G-M1", SpotSize.MEDIUM)])
    first = Floor(1, [Spot("1-L1", SpotSize.LARGE)])
    lot = ParkingLot([ground, first], HourlyPricing())
    t0 = datetime(2026, 11, 30, 9, 0)
    car = lot.park(Vehicle("KA01AB1234", VehicleType.CAR), t0)
    bike = lot.park(Vehicle("KA05XY9999", VehicleType.BIKE), t0)
    print("Car at", car.spot.spot_id, "| Bike at", bike.spot.spot_id)
    try:
        lot.park(Vehicle("KA02CD5678", VehicleType.CAR), t0)
        lot.park(Vehicle("KA03EF0001", VehicleType.TRUCK), t0)
    except ParkingFullError as err:
        print("Rejected:", err)
    print("Car pays", lot.unpark(car.ticket_id, t0 + timedelta(hours=2, minutes=10)))
    print("Active tickets:", list(lot.active))
```

Running it prints:

```text
Car at G-M1 | Bike at G-S1
Rejected: No spot for TRUCK
Car pays 150
Active tickets: [2, 3]
```

## Walkthrough

1. `FITS` lists the spot sizes each vehicle can use, smallest first. That one ordering is the allocation policy: **always give the smallest spot that fits**, so a bike does not waste a truck bay.
2. `park` asks `_find_spot` for a spot, marks it taken, creates a `Ticket` with an id from a counter, and stores it in `active`. The ticket is the receipt the driver keeps.
3. `unpark` pops the ticket, frees the spot, and hands the ticket to the pricing strategy. The lot has no idea how fees are calculated.
4. In the demo, the first car gets the medium spot, the bike gets the small one, the second car has only the large spot left, and then the truck is rejected. The car stayed 2 hours 10 minutes, which rounds up to 3 hours at 50 per hour.
5. Time is passed in as `now` rather than read from the system clock. That keeps the code testable, the same trick as injecting a clock in Laravel tests with `Carbon::setTestNow`.

## Extensions interviewers ask for

### "Add weekend pricing"

A new class `WeekendPricing` with the same `price` method, passed into the lot at startup. Nothing in `ParkingLot` changes, which is [Open/Closed](/learn/lld/02-solid/02-open-closed) in practice.

### "Allocation should prefer the floor nearest the gate" or "EV spots only for EVs"

Move `_find_spot` into its own `SpotAllocator` strategy. The scan over every spot is O(total spots); for a big lot I would keep a free-list per size (a set or a min-heap of spot ids), making allocation O(1) or O(log n).

### "Show free spots on a display board per floor"

Make the lot publish `spot_taken` and `spot_freed` events and let boards subscribe. That is the [Observer](/learn/lld/03-design-patterns/08-observer) pattern; the lot does not know boards exist.

### "Two gates at once"

This is the concurrency question. The race is: gate A finds spot G-M1 free, gate B finds the same spot free before A marks it, both assign it. The fix is to make find-and-mark one atomic step. In one process, wrap the body of `park` in a `threading.Lock`; for finer grain, one lock per spot size. In a real system the spots live in a database, so I would use `SELECT ... FOR UPDATE SKIP LOCKED` on a free spot row, or a conditional update `UPDATE spot SET vehicle = ? WHERE id = ? AND vehicle IS NULL` and retry if zero rows changed.

### "Should ParkingLot be a Singleton?"

I say no by default. There is one lot per process in the demo, but making it a [Singleton](/learn/lld/03-design-patterns/03-singleton) makes tests harder and breaks the moment we support a chain of lots. Create one instance at startup and pass it around.

### "Different payment methods"

A `PaymentProcessor` interface (UPI, card, cash) called after `unpark` returns the fee. If a third-party SDK has an awkward API, wrap it in an [Adapter](/learn/lld/03-design-patterns/04-adapter).

## Interview angle

*"I model the lot as floors of typed spots, and a ticket that ties one vehicle to one spot with an entry time. Which vehicle fits which spot is one lookup table, and I always allocate the smallest fitting spot. Pricing is a strategy injected into the lot, so weekend or per-city pricing is a new class, not an edit. For concurrency, the risk is two gates grabbing the same spot, so finding and marking a spot must be atomic: a lock in memory, or a conditional update or row lock in the database. If the lot grows, I keep free-lists per size so allocation is constant time, and I publish events for display boards."*

**Follow-up:** "Why is Ticket a separate class, why not store the entry time on the Spot?"
Because a spot is reused many times a day while a ticket is one stay. Keeping the ticket separate gives me history, receipts and billing without the spot growing extra fields, and it is the thing the driver actually holds.
