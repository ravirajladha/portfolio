---
title: Movie ticket booking
summary: A BookMyShow-style design with shows and seats, temporary seat holds that expire, and a per-show lock so two people can never book the same seat.
minutes: 12
level: Advanced
---

## In one line

Booking is a **two-step hold then confirm**, where each seat moves FREE to HELD to BOOKED under a per-show lock, and a hold that is not paid in time quietly becomes FREE again.

## Requirements

Everyone in India has done this on BookMyShow: pick a city, a movie, a show, tap seats, and a five-minute timer starts while you pay. That timer is the heart of the problem. I clarify: one city or many? Seat categories and pricing? What happens if payment fails? Then:

Functional:

- Theatres have screens; a show is one movie on one screen at one time, with its own seat map.
- A user selects seats for a show; the system holds them for a fixed time (5 minutes).
- If the user pays within the hold, the seats become booked and a booking is created.
- If the hold expires, the seats are free for others.
- Holding several seats is all or nothing: if any one is taken, none are held.

Non-functional:

- No double booking, ever, even with thousands of users hitting one show at release time.
- Different shows should not block each other.
- Time is injectable, so expiry is testable.

Deliberately left out: search and browse (movies, cities, theatres), payment gateway internals, seat pricing tiers, cancellations and refunds. Browse is a read-heavy listing problem that I would design separately.

## Entities

| Entity | Why it exists |
|--------|---------------|
| `Show` | One screening; owns its seat map and its lock |
| `Seat` | Per-show seat state: status, who holds it, when the hold expires |
| `SeatStatus` | FREE, HELD, BOOKED |
| `Booking` | The confirmed result: user, show, seats |
| `BookingService` | Entry point: add show, hold, confirm |

In a full model, `Theatre` has `Screen`s, a `Screen` has a fixed seat layout, and a `Movie` has many `Show`s. I keep them as strings here because the interesting logic is all inside one show. A **seat** here means "seat A1 for this show", not the physical chair; the same chair has a different state in the 6 pm and 9 pm shows.

## Class design

```text
Theatre 1 --- * Screen 1 --- * Show * --- 1 Movie
Show
  - show_id, movie, screen
  - seats: dict[seat_id, Seat]
  - lock
Seat
  - seat_id
  - status: FREE | HELD | BOOKED
  - held_by, hold_expires_at

BookingService
  - shows: dict[show_id, Show]
  - clock
  + hold(show_id, user_id, seat_ids)
  + confirm(show_id, user_id, seat_ids) -> Booking

Seat states:
  FREE --hold--> HELD --confirm--> BOOKED
   ^              |
   +---expiry-----+
```

Seat status is a small state machine. With three states an enum and guards are enough; if each state grew real behaviour, I would reach for the [State pattern](/learn/lld/03-design-patterns/09-state).

## Code

```python
from dataclasses import dataclass, field
from enum import Enum
from itertools import count
from threading import Lock, Thread
from typing import Callable
import time


class SeatStatus(Enum):
    FREE = "free"
    HELD = "held"
    BOOKED = "booked"


@dataclass
class Seat:
    seat_id: str
    status: SeatStatus = SeatStatus.FREE
    held_by: str | None = None
    hold_expires_at: float = 0.0


@dataclass
class Show:
    show_id: str
    movie: str
    screen: str
    seats: dict[str, Seat]
    lock: Lock = field(default_factory=Lock, repr=False)


@dataclass
class Booking:
    booking_id: int
    show_id: str
    user_id: str
    seat_ids: list[str]


class SeatUnavailableError(Exception):
    pass


class BookingService:
    HOLD_SECONDS = 300  # five minutes to pay

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self.clock = clock
        self.shows: dict[str, Show] = {}
        self._ids = count(1)

    def add_show(self, show_id: str, movie: str, screen: str, seat_ids: list[str]) -> None:
        self.shows[show_id] = Show(show_id, movie, screen, {s: Seat(s) for s in seat_ids})

    def _release_if_expired(self, seat: Seat, now: float) -> None:
        if seat.status is SeatStatus.HELD and seat.hold_expires_at <= now:
            seat.status, seat.held_by = SeatStatus.FREE, None

    def hold(self, show_id: str, user_id: str, seat_ids: list[str]) -> None:
        show = self.shows[show_id]
        with show.lock:  # one show, one lock: check-then-set is atomic
            now = self.clock()
            seats = [show.seats[s] for s in seat_ids]
            for seat in seats:
                self._release_if_expired(seat, now)
                if seat.status is not SeatStatus.FREE:
                    raise SeatUnavailableError(seat.seat_id)
            for seat in seats:  # all or nothing
                seat.status, seat.held_by = SeatStatus.HELD, user_id
                seat.hold_expires_at = now + self.HOLD_SECONDS

    def confirm(self, show_id: str, user_id: str, seat_ids: list[str]) -> Booking:
        show = self.shows[show_id]
        with show.lock:
            now = self.clock()
            for s in seat_ids:
                seat = show.seats[s]
                self._release_if_expired(seat, now)
                if seat.status is not SeatStatus.HELD or seat.held_by != user_id:
                    raise SeatUnavailableError(f"hold lost on {s}")
            # payment would be called here, before flipping to BOOKED
            for s in seat_ids:
                show.seats[s].status = SeatStatus.BOOKED
            return Booking(next(self._ids), show_id, user_id, seat_ids)


if __name__ == "__main__":
    now = [0.0]
    service = BookingService(clock=lambda: now[0])
    service.add_show("S1", "Kantara", "Screen 2", ["A1", "A2", "A3"])

    winners: list[str] = []
    def try_hold(user: str) -> None:
        try:
            service.hold("S1", user, ["A1", "A2"])
            winners.append(user)
        except SeatUnavailableError:
            pass
    threads = [Thread(target=try_hold, args=(f"user{i}",)) for i in range(10)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    print("holders:", winners)  # exactly one

    now[0] = 400.0  # winner did not pay in time
    service.hold("S1", "asha", ["A1"])
    print(service.confirm("S1", "asha", ["A1"]))
    try:
        service.confirm("S1", winners[0], ["A1", "A2"])
    except SeatUnavailableError as err:
        print("late payer rejected:", err)
```

Output:

```text
holders: ['user0']
Booking(booking_id=1, show_id='S1', user_id='asha', seat_ids=['A1'])
late payer rejected: hold lost on A1
```

The winner's name can differ between runs (whichever thread gets the lock first), but there is always exactly one.

## Walkthrough

1. Each `Show` carries its own `Lock`. Ten users fighting over one show wait for each other; users booking a different show are not affected. That is the "shows do not block each other" requirement.
2. `hold` takes the lock, then does the check and the update as one step. This is the race that causes double booking: user A reads A1 as FREE, user B reads A1 as FREE, both write HELD. **Check-then-act must happen under the same lock**, otherwise the check is meaningless.
3. Holding is all or nothing. The first loop only checks; the second loop only writes. If A2 is taken, A1 is never touched, so there is nothing to roll back.
4. Expiry is lazy. No timer thread frees seats; whoever next looks at a seat calls `_release_if_expired`. It is simple and correct, and a background sweep can be added later only to make the seat map look fresh to browsers.
5. `confirm` re-checks under the lock that the seats are still held by this user. In the demo, `user0` held A1 and A2 at time 0, did not pay, and at time 400 Asha took A1. When `user0` finally tries to confirm, it is rejected instead of silently stealing Asha's seat.
6. Payment goes between the check and the flip to BOOKED. In production I would not hold an in-memory lock across a slow payment call; instead I confirm in two phases: start payment while the hold is valid, and on the payment callback re-check and mark BOOKED. If the hold expired during payment, refund.

## Extensions interviewers ask for

### "This runs on many servers"

An in-process `Lock` only protects one process. With a database, the seat row is the lock. Hold with a conditional update:

```sql
UPDATE show_seat
SET status = 'HELD', held_by = :user, hold_expires_at = now() + interval '5 minutes'
WHERE show_id = :show AND seat_id IN (:seats)
  AND (status = 'FREE' OR (status = 'HELD' AND hold_expires_at < now()));
```

If the number of updated rows is less than the number of seats requested, roll back the transaction. This is optimistic: no one waits, the loser just gets "seat unavailable". The pessimistic version is `SELECT ... FOR UPDATE` on those rows inside a transaction. A unique constraint on `(show_id, seat_id)` in the bookings table is the final safety net.

### "Use Redis for holds"

`SET seat:S1:A1 user0 NX EX 300` sets the key only if it does not exist, with a 300 second expiry. Redis expires the hold for you. For several seats, a Lua script makes the all-or-nothing check atomic.

### "Seat categories and pricing"

Add a `category` on the seat (Recliner, Prime, Classic) and a pricing [Strategy](/learn/lld/03-design-patterns/07-strategy) per show, so weekend or dynamic pricing is a new class.

### "Notify the user, send the ticket"

On successful confirm, publish `booking_confirmed`; email, SMS and loyalty points subscribe ([Observer](/learn/lld/03-design-patterns/08-observer)). The booking path stays short.

### "Payment gateways"

A `PaymentGateway` interface with Razorpay or PayU behind an [Adapter](/learn/lld/03-design-patterns/04-adapter) each, injected into the service.

### "Thundering herd at release"

When a big movie opens, a virtual queue in front of the seat map, and a short cache of seat availability for browsing, keep the write path from being crushed.

## Interview angle

*"I model seat state per show, not per physical seat, and treat it as a small state machine: free, held, booked. Booking is two steps. Hold marks the seats held for five minutes, all or nothing. Confirm checks the hold is still mine and marks them booked after payment. Double booking is a check-then-act race, so the check and the update happen under one lock, and I use one lock per show so shows do not block each other. Expiry is lazy: a held seat past its time is treated as free when someone next looks. Across servers, the lock becomes a conditional UPDATE on the seat rows, or Redis SET NX with a TTL, backed by a unique constraint on bookings."*

**Follow-up:** "Optimistic or pessimistic locking here?"
Optimistic, with a conditional update. Seat contention is high only for a few seconds per seat, and losers just pick another seat, so failing fast is better than making users wait on row locks.
