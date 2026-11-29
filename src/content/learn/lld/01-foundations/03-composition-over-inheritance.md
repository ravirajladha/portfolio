---
title: Composition over inheritance
summary: Why I now build objects out of smaller parts (has-a) more often than I extend parent classes (is-a), and the one test I use to choose.
minutes: 7
level: Beginner
---

## In one line

Instead of making a class be a kind of something, let it **have small parts** that each do one job, and swap those parts when needs change.

## A real-world picture

My kitchen has one mixer grinder and a drawer of jars: a big jar for batter, a small one for chutney, a juicer jar. When I want juice, I do not buy a "JuicerMixerGrinder". I fit the juicer jar on the same motor.

That is composition. The motor has a jar, and the jar can be swapped.

Inheritance would be buying a new machine for every combination: MixerForBatter, MixerForChutney, MixerForBatterAndJuice. It works for two or three, and then the cupboard is full.

Two words worth pinning down:

- Inheritance: class B extends class A, so B is an A and gets its code. An "is-a" link.
- Composition: class B keeps an A object in a field and calls it. B has an A. A "has-a" link.

## The problem

An order system that sends notifications. It started with email. Then marketing wanted SMS. Then some customers wanted both. Then WhatsApp arrived.

```python
class OrderNotifier:
    def notify(self, order_id: str) -> list[str]:
        return []


class EmailOrderNotifier(OrderNotifier):
    def notify(self, order_id: str) -> list[str]:
        return [f"email: order {order_id} placed"]


class SmsOrderNotifier(OrderNotifier):
    def notify(self, order_id: str) -> list[str]:
        return [f"sms: order {order_id} placed"]


class EmailAndSmsOrderNotifier(EmailOrderNotifier):
    def notify(self, order_id: str) -> list[str]:
        # copy-paste the SMS part, because we can only extend one of them cleanly
        return super().notify(order_id) + [f"sms: order {order_id} placed"]


print(EmailAndSmsOrderNotifier().notify("A42"))
```

Why it hurts:

- Every new combination is a new class. Three channels give seven combinations. Four give fifteen. This is called a **class explosion**.
- `EmailAndSmsOrderNotifier` had to copy the SMS text, so a change to the SMS format now needs two edits.
- The choice is frozen at write time. A customer cannot switch from SMS to WhatsApp at runtime without a different class.

## The fix

Make each channel a small part, and let the notifier hold a list of them.

```python
from dataclasses import dataclass, field
from typing import Protocol


class Channel(Protocol):
    def send(self, message: str) -> str: ...


class EmailChannel:
    def send(self, message: str) -> str:
        return f"email: {message}"


class SmsChannel:
    def send(self, message: str) -> str:
        return f"sms: {message}"


class WhatsAppChannel:
    def send(self, message: str) -> str:
        return f"whatsapp: {message}"


@dataclass
class OrderNotifier:
    channels: list[Channel] = field(default_factory=list)

    def notify(self, order_id: str) -> list[str]:
        message = f"order {order_id} placed"
        return [c.send(message) for c in self.channels]


notifier = OrderNotifier([EmailChannel(), SmsChannel()])
print(notifier.notify("A42"))
notifier.channels = [WhatsAppChannel()]  # customer changed preference
print(notifier.notify("A43"))
```

Step by step:

1. `Channel` is a contract: anything with a `send(message)` method counts. (More on this in [Interfaces and contracts](/learn/lld/01-foundations/04-interfaces-and-contracts).)
2. Each channel class knows only how to send through itself. No combinations.
3. `OrderNotifier` has a list of channels. It does not care which ones.
4. Combinations are now data, not classes. Four channels need four classes, not fifteen.
5. The mix can change at runtime, per customer, from a settings page.

The test I use to choose: **if I can say "B is a kind of A" and it will stay true forever, inheritance is fine. If I am really saying "B uses A" or "B can do A", I compose.** A `SavingsAccount` is an account, forever. An order notifier is not a kind of email; it uses email.

## When not to use it

- Real is-a hierarchies with shared behaviour are fine as inheritance. Framework base classes (`Model`, `Controller`, `unittest.TestCase`) are built for it, and fighting that is silly.
- Composition adds wiring. Someone has to build `OrderNotifier([EmailChannel(), SmsChannel()])`. For a script with one fixed behaviour, a single class is simpler.
- Too many tiny parts can scatter the logic. If understanding one feature needs opening nine files, you overdid it.
- Do not pre-split things that have never changed. Compose when the second variation shows up, not on day one.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Composition in UI | React: `<Card><Avatar /><Bio /></Card>` instead of `class ProfileCard extends Card` |
| Swappable parts | Laravel `config/filesystems.php` choosing a disk driver; mail drivers |
| Has-a via constructor | Laravel or Spring constructor injection: a service receives a repository |
| Mixins gone wrong | Old React `mixins`, replaced by hooks because of name clashes and hidden coupling |
| Middleware chain | Express `app.use(a); app.use(b)`: a list of parts, not a subclass per combination |

React's move from class components and mixins to hooks is the clearest example I know. The React team chose composition exactly because inheritance-style reuse kept tangling.

## Try it

Take the fixed code and add two features without editing `EmailChannel`, `SmsChannel` or `WhatsAppChannel`:

1. A `QuietHoursChannel` that wraps another channel and returns `"queued: ..."` instead of sending when a `night: bool` flag is true. (It has a channel inside it. That is composition again.)
2. A notifier for one customer that uses email always and SMS only during the day.

You have just built a small [Decorator](/learn/lld/03-design-patterns/05-decorator), and the swappable channel is the heart of [Strategy](/learn/lld/03-design-patterns/07-strategy).

## Interview angle

*"Inheritance models an is-a relationship and shares code by extending a parent. Composition models a has-a relationship: an object holds other objects and delegates work to them. I prefer composition when the behaviour varies or combines, because inheritance leads to a class for every combination and freezes the choice at compile time. With composition, each part is small and testable, and I can swap or combine parts at runtime. I still use inheritance for true, stable is-a relationships, like framework base classes."*

**Follow-up:** "Doesn't composition just move the complexity into wiring?"

Somewhat, yes. But wiring is simple, flat code in one place (a factory or a dependency container), while an inheritance tree spreads the complexity across many classes that are hard to change. I would rather have one boring setup function than fifteen subclasses.
