---
title: State: let the object change behaviour as its status changes
summary: Behavioural. Model a food delivery order as states (placed, preparing, out for delivery, delivered, cancelled) where each state decides which actions are allowed, instead of if-checks on a status string everywhere.
minutes: 8
level: Intermediate
---

## In one line

State moves **"what is allowed right now" into one object per status**, so an order behaves differently when placed, preparing or delivered without `if status == ...` everywhere.

## A real-world picture

A traffic signal. On red, "go" is not allowed. On green, it is. The pole is the same; what it permits depends on which light is on, and each light knows what comes next. Nobody at the junction checks a rulebook for every car.

Words I will use:

- **State**: the current situation of an object, like "out for delivery".
- **Transition**: moving from one state to another, like "preparing" to "out for delivery".
- **State machine**: the full set of states and the allowed transitions between them. A diagram of circles and arrows.

## The problem

My food delivery order kept a status string, and every action checked it.

```python
class Order:
    def __init__(self, order_id: str) -> None:
        self.order_id = order_id
        self.status = "placed"

    def cancel(self) -> None:
        if self.status in ("placed", "preparing"):
            self.status = "cancelled"
        elif self.status == "out_for_delivery":
            raise ValueError("rider already left, cannot cancel")
        else:
            raise ValueError(f"cannot cancel when {self.status}")

    def dispatch(self) -> None:
        if self.status == "preparing":
            self.status = "out_for_delivery"
        else:
            raise ValueError(f"cannot dispatch when {self.status}")

    # accept(), deliver(), refund()... each with its own if/elif on status


order = Order("ORD-1")
order.cancel()
print(order.status)
```

Why it hurts:

- The rules for one status are spread across every method. To know "what can a preparing order do?", I read the whole class.
- Adding a new status, like "ready_for_pickup", means editing every method.
- A typo like `"prepairing"` silently creates a status nobody handles.

## The fix

Each status becomes a small class that knows which actions it allows and which state comes next.

```python
class OrderState:
    name = "base"

    def accept(self, order: "Order") -> None: self._refuse("accept")
    def dispatch(self, order: "Order") -> None: self._refuse("dispatch")
    def deliver(self, order: "Order") -> None: self._refuse("deliver")
    def cancel(self, order: "Order") -> None: self._refuse("cancel")

    def _refuse(self, action: str) -> None:
        raise ValueError(f"cannot {action} when {self.name}")


class Placed(OrderState):
    name = "placed"
    def accept(self, order: "Order") -> None: order.state = Preparing()
    def cancel(self, order: "Order") -> None: order.state = Cancelled()


class Preparing(OrderState):
    name = "preparing"
    def dispatch(self, order: "Order") -> None: order.state = OutForDelivery()
    def cancel(self, order: "Order") -> None: order.state = Cancelled()


class OutForDelivery(OrderState):
    name = "out_for_delivery"
    def deliver(self, order: "Order") -> None: order.state = Delivered()


class Delivered(OrderState): name = "delivered"
class Cancelled(OrderState): name = "cancelled"


class Order:
    def __init__(self, order_id: str) -> None:
        self.order_id = order_id
        self.state: OrderState = Placed()

    def accept(self) -> None: self.state.accept(self)
    def dispatch(self) -> None: self.state.dispatch(self)
    def deliver(self) -> None: self.state.deliver(self)
    def cancel(self) -> None: self.state.cancel(self)


order = Order("ORD-1")
order.accept(); order.dispatch()
print(order.state.name)
try:
    order.cancel()
except ValueError as error:
    print(error)
```

The one-line methods keep the snippet short; in real code I would give each its own lines.

Step by step:

1. `OrderState` says "no" to everything by default. Each subclass overrides only the actions it allows. This is safe by default: a forgotten case raises an error instead of doing something wrong.
2. Each state decides the next state. `Placed.accept` moves to `Preparing`. The transition rules sit next to the state they leave from.
3. `Order` does not contain a single `if`. Each of its methods just forwards to `self.state`, passing itself so the state can swap in the next one.
4. To answer "what can a preparing order do?", I read one small class.
5. Adding `ReadyForPickup` means one new class and changing the one state that leads to it.

## When not to use it

- **Few states, few actions.** For three states and two actions, a dictionary of allowed transitions is shorter and clearer:
  `ALLOWED = {"placed": {"preparing", "cancelled"}, "preparing": {"out_for_delivery", "cancelled"}}`.
  Many real systems use exactly that, with the status stored as a column in the database.
- **Storing it.** State objects do not save to a database on their own. You store the `name` and rebuild the object when loading.
- If states share lots of logic, a class per state can mean duplication. Keep shared bits in the base class or the `Order`.

## Where you've seen it

| Place | State in disguise |
|-------|-------------------|
| Laravel | Packages like `spatie/laravel-model-states`, order status enums with transition rules |
| React | `useReducer` where the reducer switches on current state; XState machines |
| Express | Payment webhooks moving an order from `pending` to `paid` to `refunded` |
| Django | `django-fsm` transitions on a model field |
| Spring | Spring Statemachine |
| SQL | A `status` column plus a check that only allows valid next values |

## Try it

Add a `ReadyForPickup` state between `Preparing` and `OutForDelivery`, for orders where the rider has not arrived yet. Allow `cancel` from it only with a fee: print "cancelled with Rs 50 fee". Then draw the state machine as text, with arrows like `placed -> preparing`, and check every arrow exists in your code.

## Interview angle

*"The State pattern puts the behaviour for each status in its own class, and the object delegates to its current state. For a food delivery order, Placed allows accept and cancel, Preparing allows dispatch and cancel, OutForDelivery only allows deliver, and the base state rejects everything else. There are no status if-chains, invalid transitions fail loudly, and adding a status is one new class. For small machines I'd use a transition table instead, and I'd persist only the state name."*

**Follow-up:** "How do you stop two requests changing the state at once?"
Save the transition with a condition on the old status, like `UPDATE orders SET status='cancelled' WHERE id=? AND status='placed'`, and treat zero updated rows as a conflict.
