---
title: Adapter: make a library fit your interface
summary: Structural. Wrap a class whose methods don't match what your code expects, so it plugs in without changing either side.
minutes: 7
level: Beginner
---

## In one line

An adapter **wraps something with the wrong shape so it fits the interface your code already uses**, without changing your code or theirs.

## A real-world picture

I travelled with a laptop charger that had a UK plug. Indian sockets did not fit it. I did not rewire the charger or the wall. I bought a small travel adapter: UK plug in one side, Indian pins on the other. The adapter does no charging itself. It only translates the shape.

Words I will use:

- **Structural pattern**: a pattern about how classes and objects are *put together*. Adapter, Decorator and Facade are the three here.
- **Wrap**: hold an object inside another object and forward calls to it.
- **Third-party SDK**: a library written by someone else, like the Stripe Python package, that you cannot edit.

## The problem

My checkout code expects every gateway to have `charge(amount_paise, order_id) -> str`. Our own Razorpay class fits. Then we add Stripe, and its client looks different: it wants `amount` in the smallest unit under a different name, a `currency` and `metadata`, and it returns a dictionary.

```python
class StripeClient:  # pretend this is the vendor SDK, we cannot edit it
    def create_payment_intent(self, amount: int, currency: str, metadata: dict) -> dict:
        return {"id": "pi_123", "status": "succeeded", "amount": amount}


def checkout(gateway, amount_paise: int, order_id: str) -> str:
    if isinstance(gateway, StripeClient):
        result = gateway.create_payment_intent(
            amount=amount_paise, currency="inr", metadata={"order_id": order_id})
        return result["id"]
    return gateway.charge(amount_paise, order_id)


print(checkout(StripeClient(), 49900, "ORD-7"))
```

Why it hurts:

- `checkout` now knows Stripe's method names, argument names and response format.
- Each new vendor adds another `isinstance` branch. That breaks [Open/Closed](/learn/lld/02-solid/02-open-closed): I keep editing old code to add new things.
- If Stripe changes their SDK, I have to hunt through business logic to fix it.

## The fix

Write a small class that has *our* interface on the outside and calls *their* SDK on the inside.

```python
from typing import Protocol


class PaymentGateway(Protocol):
    def charge(self, amount_paise: int, order_id: str) -> str: ...


class StripeClient:  # vendor SDK, unchanged
    def create_payment_intent(self, amount: int, currency: str, metadata: dict) -> dict:
        return {"id": "pi_123", "status": "succeeded", "amount": amount}


class StripeAdapter:
    def __init__(self, client: StripeClient) -> None:
        self._client = client

    def charge(self, amount_paise: int, order_id: str) -> str:
        result = self._client.create_payment_intent(
            amount=amount_paise, currency="inr", metadata={"order_id": order_id})
        if result["status"] != "succeeded":
            raise RuntimeError(f"stripe failed for {order_id}")
        return result["id"]


def checkout(gateway: PaymentGateway, amount_paise: int, order_id: str) -> str:
    return gateway.charge(amount_paise, order_id)


print(checkout(StripeAdapter(StripeClient()), 49900, "ORD-7"))
```

Step by step:

1. `PaymentGateway` is the shape my code wants. I own it.
2. `StripeAdapter` takes the real client in its constructor. This is **composition**: it *has* a client rather than *being* one. See [Composition over inheritance](/learn/lld/01-foundations/03-composition-over-inheritance).
3. `charge` translates: our argument names to theirs, their response dict to our plain string, their failure status to our exception.
4. `checkout` is back to one line and knows nothing about Stripe.

The adapter is also the natural place to translate errors. Vendor exceptions should not leak into the order service. Catch them in the adapter and raise your own `PaymentFailed`.

A function can be an adapter too. If an old analytics library wants a callback `fn(event_name, payload)` but my code emits `Event` objects, a tiny `lambda e: old_track(e.name, e.data)` is an adapter. Not everything needs a class.

## When not to use it

- If you own both sides, just change one of them to match. An adapter is for code you cannot or should not edit.
- Adapters should translate, not think. If business rules creep in (discounts, retries, fraud checks), they belong somewhere else.
- A thin adapter over every single library "just in case" adds layers for no gain. Wrap the ones that are likely to change or that have awkward interfaces.

## Where you've seen it

| Place | Adapter in disguise |
|-------|---------------------|
| Laravel | Filesystem drivers (local, S3, FTP) behind one `Storage` interface |
| Django | Database backends adapt Postgres, MySQL and SQLite to the ORM |
| Express | Middleware that wraps a callback-style library into promises |
| React | A hook like `useStripeCheckout` wrapping a vendor SDK for components |
| Spring | `HandlerAdapter` lets different controller styles plug into one dispatcher |
| SQL | ODBC and JDBC drivers adapt each database to one standard API |

## Try it

Our notification code expects `send(user_id: str, text: str) -> bool`. Write a fake `TwilioClient` with `messages_create(to: str, body: str, from_: str) -> dict` returning `{"sid": "SM1", "status": "queued"}`. Write `TwilioSmsAdapter` so the rest of the code can call `send()`. Bonus: look up the user's phone number from a small dictionary inside the adapter.

## Interview angle

*"An adapter converts one interface into another that the client expects. I use it most for third-party SDKs: my checkout depends on a PaymentGateway interface with a charge method, and a StripeAdapter wraps the Stripe client, renaming arguments, converting the response and translating vendor errors into my own exceptions. That keeps vendor details out of business logic, and swapping or adding a provider means writing one new adapter."*

**Follow-up:** "How is an adapter different from a facade?"
An adapter changes the shape of *one* thing to match an existing interface. A [Facade](/learn/lld/03-design-patterns/06-facade) offers a new, simpler interface over *several* things.
