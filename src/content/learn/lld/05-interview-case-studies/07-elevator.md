---
title: Elevator system
summary: A multi-lift controller with hall and car requests, a direction-aware movement rule, and a pluggable dispatch strategy that picks which lift answers a call.
minutes: 12
level: Advanced
---

## In one line

Each lift keeps **a set of stops and a direction, and keeps going that way until nothing is left ahead**, while a dispatch strategy decides which lift answers each hall call.

## Requirements

In my office building there are four lifts and a single UP or DOWN button per floor. Press it and one lift lights up. That choice, and the order in which a lift visits floors, are the two real problems here. I clarify: how many lifts and floors? Do we simulate time or react to events? Is there a capacity limit? Then:

Functional:

- A building has N lifts and F floors.
- Hall call: someone outside presses UP or DOWN on a floor; the controller assigns one lift.
- Car call: someone inside presses a floor number; that lift adds the stop.
- A lift keeps moving in its current direction while it has stops that way, then turns around, then goes idle when empty.
- Doors open at each stop.

Non-functional:

- The dispatch rule should be swappable (nearest car, zoning, least busy).
- Simulation in ticks (one tick = one floor of movement), so behaviour is testable without real time.

Deliberately left out: weight limits, door timing, emergency mode, VIP or fire service, real motor control. Each is an extension.

## Entities

| Entity | Why it exists |
|--------|---------------|
| `Direction` | UP, DOWN, IDLE |
| `Elevator` | Current floor, direction, pending stops; moves one floor per step |
| `DispatchStrategy` | Interface: given lifts and a hall call, pick one |
| `NearestCarStrategy` | One concrete rule |
| `ElevatorController` | Receives hall and car calls, owns lifts, advances time |

A **hall call** is a request from a floor's landing with a direction. A car call is a request from inside a lift for a destination. They are different because a hall call needs dispatching and a car call does not.

## Class design

```text
ElevatorController
  - elevators: list[Elevator]
  - strategy: DispatchStrategy        (injected)
  + hall_call(floor, direction) -> Elevator
  + car_call(elevator_id, floor)
  + tick()

Elevator
  - elevator_id, floor
  - direction: UP | DOWN | IDLE
  - stops: set[int]
  + add_stop(floor)
  + step()

<<interface>> DispatchStrategy
  + choose(elevators, floor, direction) -> Elevator
        ^
  NearestCarStrategy  (ZoneStrategy, LeastLoadedStrategy ... later)
```

Dispatch is a [Strategy](/learn/lld/03-design-patterns/07-strategy). A hall call or car call could also be modelled as a [Command](/learn/lld/03-design-patterns/10-command) object if we needed to queue, log or replay them; I mention it but do not build it.

## Code

```python
from dataclasses import dataclass, field
from enum import Enum
from typing import Protocol


class Direction(Enum):
    UP = 1
    DOWN = -1
    IDLE = 0


@dataclass
class Elevator:
    elevator_id: int
    floor: int = 0
    direction: Direction = Direction.IDLE
    stops: set[int] = field(default_factory=set)

    def add_stop(self, floor: int) -> None:
        if floor != self.floor:
            self.stops.add(floor)
        if self.direction is Direction.IDLE and self.stops:
            self.direction = Direction.UP if floor > self.floor else Direction.DOWN

    def step(self) -> None:
        """Move one floor (one tick of the simulation). SCAN / LOOK style."""
        if not self.stops:
            self.direction = Direction.IDLE
            return
        ahead = [s for s in self.stops if (s - self.floor) * self.direction.value > 0]
        if not ahead:  # nothing left this way: turn around
            self.direction = Direction.DOWN if self.direction is Direction.UP else Direction.UP
        self.floor += self.direction.value
        if self.floor in self.stops:
            self.stops.discard(self.floor)
            print(f"  lift {self.elevator_id} opens doors at floor {self.floor}")
        if not self.stops:
            self.direction = Direction.IDLE


class DispatchStrategy(Protocol):
    def choose(self, elevators: list[Elevator], floor: int, direction: Direction) -> Elevator: ...


class NearestCarStrategy:
    def choose(self, elevators: list[Elevator], floor: int, direction: Direction) -> Elevator:
        def cost(e: Elevator) -> int:
            distance = abs(e.floor - floor)
            if e.direction is Direction.IDLE:
                return distance
            moving_towards = (floor - e.floor) * e.direction.value >= 0
            if moving_towards and e.direction is direction:
                return distance  # can pick up on the way
            return distance + 2 * len(e.stops) + 10  # busy the other way
        return min(elevators, key=cost)


class ElevatorController:
    def __init__(self, count: int, floors: int, strategy: DispatchStrategy) -> None:
        self.elevators = [Elevator(i) for i in range(count)]
        self.floors = floors
        self.strategy = strategy

    def hall_call(self, floor: int, direction: Direction) -> Elevator:
        """Someone presses UP or DOWN outside the lift."""
        if not 0 <= floor < self.floors:
            raise ValueError("no such floor")
        elevator = self.strategy.choose(self.elevators, floor, direction)
        elevator.add_stop(floor)
        return elevator

    def car_call(self, elevator_id: int, floor: int) -> None:
        """Someone inside presses a floor button."""
        self.elevators[elevator_id].add_stop(floor)

    def tick(self) -> None:
        for elevator in self.elevators:
            elevator.step()


if __name__ == "__main__":
    building = ElevatorController(count=2, floors=10, strategy=NearestCarStrategy())
    lift = building.hall_call(5, Direction.UP)
    print("hall call at 5 goes to lift", lift.elevator_id)
    building.car_call(1, 3)
    for _ in range(5):
        building.tick()
    building.car_call(lift.elevator_id, 8)
    building.car_call(lift.elevator_id, 2)
    for _ in range(9):
        building.tick()
    print([(e.elevator_id, e.floor, e.direction.name) for e in building.elevators])
```

Output:

```text
hall call at 5 goes to lift 0
  lift 1 opens doors at floor 3
  lift 0 opens doors at floor 5
  lift 0 opens doors at floor 8
  lift 0 opens doors at floor 2
[(0, 2, 'IDLE'), (1, 3, 'IDLE')]
```

## Walkthrough

1. `add_stop` puts the floor in a set (so pressing 8 twice is harmless) and, if the lift was idle, points it toward the new stop.
2. `step` is the movement rule, called LOOK in disk-scheduling terms (a cousin of SCAN, the algorithm a disk head uses to sweep across tracks). It checks whether any stop lies ahead in the current direction. If yes, keep going; if not, turn around. This avoids the zig-zag of "always go to the nearest stop", which can starve someone at the far end.
3. When the lift arrives at a stop, it removes it and opens the doors. When the set is empty it becomes IDLE.
4. `NearestCarStrategy.choose` scores each lift. An idle lift costs its distance. A lift already moving toward the caller in the same direction also costs just its distance, because it can pick them up on the way. A lift going the other way gets a penalty for its pending stops plus a constant. Lowest score wins.
5. In the demo, both lifts are idle at floor 0, so lift 0 takes the call at floor 5. Lift 1 gets a car call for floor 3. After five ticks lift 0 is at 5, its passenger presses 8 and 2; it continues up to 8 first, because that is ahead, then comes down to 2.
6. The controller only routes calls and advances time. Lifts own their own movement; strategies own the choice. **Each class has one reason to change** ([Single Responsibility](/learn/lld/02-solid/01-single-responsibility)).

### Direction as state

`Direction` decides what `step` does. With three states and one method, an enum is enough. If each state got distinct behaviour (MAINTENANCE refuses calls, DOORS_OPEN blocks movement, EMERGENCY goes to ground floor), I would move to the [State pattern](/learn/lld/03-design-patterns/09-state), with one class per state and `step` delegating to the current state object.

## Extensions interviewers ask for

### "Better dispatch for a 40-floor tower"

Zoning: lifts 0 and 1 serve floors 0 to 20, lifts 2 and 3 serve 20 to 40. That is a `ZoneStrategy` class passed into the controller, no other change ([Open/Closed](/learn/lld/02-solid/02-open-closed)). Modern towers also use destination dispatch, where you enter your floor at the lobby and the system groups people going to nearby floors.

### "Capacity and weight"

Add `load` and `max_load` to `Elevator`; the strategy skips full lifts, and a full lift ignores hall calls but still serves car calls.

### "Maintenance mode or emergency"

This is where the State pattern pays off. `MaintenanceState.add_stop` raises; `EmergencyState.step` heads to floor 0 and opens doors.

### "Show the lift position on every floor's display"

Each lift publishes `floor_changed`, and displays subscribe ([Observer](/learn/lld/03-design-patterns/08-observer)).

### "Concurrency"

Buttons are pressed from many threads while a control loop calls `tick`. `stops` is shared between them, so I guard `add_stop` and `step` with a lock per elevator, and `hall_call` with a controller lock so two simultaneous calls do not both read stale lift positions. A cleaner design is a single control thread reading button events from a `queue.Queue`: only one thread ever mutates lift state, so no locks are needed inside the lifts. That is the same idea as a Node.js event loop.

### "Requests from a floor that is not served"

Validate in `hall_call` (already done for out-of-range floors) and per strategy for zones.

## Interview angle

*"I separate three things. Each elevator owns its state: current floor, direction and a set of pending stops, and moves one floor per tick, continuing in its direction while there are stops ahead and turning when there are none, which is the LOOK algorithm and avoids starving far floors. A dispatch strategy decides which lift answers a hall call; my default scores idle lifts and lifts already coming toward the caller in the right direction by distance, and penalises busy lifts going the other way. The controller just routes calls and advances time. Swapping to zoning is a new strategy class. For concurrency, I prefer a single control loop fed by a queue of button events, so only one thread touches lift state."*

**Follow-up:** "Why not just send the nearest lift?"
The nearest lift might be moving away with five stops queued. Direction matters: a lift that is a bit farther but already heading toward you will often arrive first and does not disturb anyone's trip.
