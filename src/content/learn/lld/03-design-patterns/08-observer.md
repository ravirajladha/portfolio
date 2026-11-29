---
title: Observer: tell everyone who cares, without knowing who they are
summary: Behavioural. Let one object announce "this happened" and let any number of listeners react, so placing an order doesn't need to know about emails, SMS, analytics or loyalty points.
minutes: 7
level: Beginner
---

## In one line

Observer lets **one object publish an event and many listeners react to it**, without the publisher knowing who is listening.

## A real-world picture

A YouTube channel. The creator uploads a video once. Everyone who pressed the bell gets notified. The creator does not keep a list of phone numbers or call each person. Viewers subscribe and unsubscribe themselves.

Words I will use:

- **Subject (or publisher)**: the thing that something happens to, like an order.
- **Observer (or subscriber, listener)**: code that wants to react when that happens.
- **Event**: a small record of what happened, like "order ORD-1 was placed for 499".
- **Decoupled**: two pieces of code that work together without referring to each other directly.

## The problem

Placing an order kept collecting side jobs.

```python
def send_email(user: str, order_id: str) -> None:
    print(f"email {user}: order {order_id} placed")


def send_sms(user: str, order_id: str) -> None:
    print(f"sms {user}: order {order_id} placed")


def add_loyalty_points(user: str, amount: int) -> None:
    print(f"{user} earns {amount // 100} points")


def place_order(user: str, order_id: str, amount: int) -> None:
    print(f"saved {order_id}")
    send_email(user, order_id)
    send_sms(user, order_id)
    add_loyalty_points(user, amount)
    # analytics next sprint, push notifications after that...


place_order("ravi", "ORD-1", 49900)
```

Why it hurts:

- `place_order` knows about every team's feature. The order code should save orders.
- Adding analytics means editing core checkout code, again breaking [Open/Closed](/learn/lld/02-solid/02-open-closed).
- If the SMS call throws, the loyalty points never get added, even though the order was saved.

## The fix

Give the order flow a small event bus. Features subscribe to it.

```python
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class OrderPlaced:
    user: str
    order_id: str
    amount: int


Handler = Callable[[OrderPlaced], None]


class EventBus:
    def __init__(self) -> None:
        self._handlers: dict[type, list[Handler]] = defaultdict(list)

    def subscribe(self, event_type: type, handler: Handler) -> None:
        self._handlers[event_type].append(handler)

    def publish(self, event: OrderPlaced) -> None:
        for handler in self._handlers[type(event)]:
            try:
                handler(event)
            except Exception as error:      # one bad listener should not stop the rest
                print(f"handler failed: {error}")


bus = EventBus()
bus.subscribe(OrderPlaced, lambda e: print(f"email {e.user}: {e.order_id} placed"))
bus.subscribe(OrderPlaced, lambda e: print(f"push {e.user}: on its way soon"))
bus.subscribe(OrderPlaced, lambda e: print(f"{e.user} earns {e.amount // 100} points"))


def place_order(user: str, order_id: str, amount: int) -> None:
    print(f"saved {order_id}")
    bus.publish(OrderPlaced(user, order_id, amount))


place_order("ravi", "ORD-1", 49900)
```

Step by step:

1. `OrderPlaced` is the event: a frozen dataclass, so listeners cannot change it under each other.
2. `EventBus` keeps a list of handlers per event type. `subscribe` adds one, `publish` calls them all.
3. Each listener is wrapped in `try/except`, so a failing SMS provider does not block loyalty points.
4. `place_order` now does its own job and announces it. **It does not know who is listening.** Analytics can subscribe next sprint without touching this function.

This in-process version runs listeners one after another in the same request. In production the same idea often moves to a queue (Redis, RabbitMQ, SQS, Kafka), so slow listeners like email run in the background. The design stays the same: publish an event, let subscribers react.

## When not to use it

- **Hidden flow.** Reading `place_order`, you cannot see what happens next. Debugging "why did this user get two emails?" means finding every subscriber. Keep a clear list of who subscribes, in one setup file.
- **Order is not guaranteed** in many systems. If step B must happen after step A, call them directly instead.
- **Memory leaks.** In long-running apps (and React components), forgetting to unsubscribe keeps old listeners alive.
- For two side effects that will never change, a direct call is simpler and easier to read.

## Where you've seen it

| Place | Observer in disguise |
|-------|----------------------|
| Laravel | Events and listeners, model observers (`created`, `updated`) |
| JavaScript | `addEventListener("click", ...)`, Node's `EventEmitter` |
| React | State stores like Redux `subscribe`, `useEffect` reacting to changes |
| Django | Signals: `post_save.connect(handler)` |
| Spring | `ApplicationEventPublisher` and `@EventListener` |
| SQL | Triggers and `LISTEN / NOTIFY` in Postgres |

## Try it

Add an `OrderCancelled` event to the bus. Subscribe a refund handler and an SMS handler. Make the SMS handler raise an exception on purpose and confirm the refund still runs. Then add an `unsubscribe(event_type, handler)` method and use it to remove the SMS handler.

## Interview angle

*"Observer lets a subject notify many observers when something happens, without knowing who they are. In an order system, place_order saves the order and publishes an OrderPlaced event. Email, SMS, loyalty points and analytics each subscribe on their own, so adding a new reaction doesn't touch checkout code, and one failing listener doesn't block the others. At scale I'd move the same idea onto a queue so slow listeners run asynchronously. The cost is that the flow is less visible, so I keep subscriptions in one place."*

**Follow-up:** "What if a listener must succeed for the order to count, like charging payment?"
Then it is not a side effect. Call it directly inside the main flow, inside the same transaction, and use events only for things that may happen after.
