---
title: Singleton: one instance, and why I usually avoid it
summary: Creational. Guarantee a class has only one instance. Useful to know, often an anti-pattern, and in Python a module-level object or dependency injection is usually the better answer.
minutes: 8
level: Beginner
---

## In one line

A singleton makes sure **a class has exactly one instance with a global access point**, and in practice that global access is usually the part that hurts.

## A real-world picture

An office has one reception desk. Everyone who needs a visitor badge goes to the same desk. That is fine until two teams want different badge rules, or someone wants to test a new desk without shutting down the real one. Because the desk is "the one and only", nobody can swap it.

Words I will use:

- **Instance**: one object made from a class.
- **Global state**: data any part of the program can read and change. Hard to track who changed what.
- **Anti-pattern**: a pattern that looks helpful but tends to cause more problems than it solves.
- **Dependency injection**: passing an object a thing it needs (through `__init__` or a function argument) instead of letting it grab that thing itself.

## The problem

Here is the classic singleton for an app logger, the way it is usually taught.

```python
class AppLogger:
    _instance: "AppLogger | None" = None

    def __new__(cls) -> "AppLogger":
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance.lines = []
        return cls._instance

    def log(self, message: str) -> None:
        self.lines.append(message)


class OrderService:
    def place(self, order_id: str) -> None:
        AppLogger().log(f"placed {order_id}")   # reaches out to the global


OrderService().place("ORD-1")
OrderService().place("ORD-2")
print(AppLogger() is AppLogger(), AppLogger().lines)
```

It works: every `AppLogger()` call returns the same object. Here is why I stopped writing it:

- **Hidden dependency.** Reading `OrderService`'s signature, you cannot see that it needs a logger. It reaches out and grabs one.
- **Tests leak into each other.** Lines logged in test one are still there in test two, because the instance never resets.
- **Hard to swap.** I cannot hand one service a file logger and another a silent logger. There is only one.
- **Thread safety.** The `if cls._instance is None` check can race if two threads hit it at the same time. Adding a lock fixes it but adds more code to a thing that should be simple.

Many teams call this an anti-pattern for these reasons. The "only one" rule is rarely the real requirement. Usually the real requirement is "**share one object across the app**", and there are cleaner ways to do that.

## The fix

**Option 1: create one instance in a module, and import it.** Python imports a module once and caches it, so a module-level object is already shared. No special class needed.

```python
# imagine this block is logging_setup.py
from dataclasses import dataclass, field


@dataclass
class AppLogger:
    lines: list[str] = field(default_factory=list)

    def log(self, message: str) -> None:
        self.lines.append(message)


app_logger = AppLogger()   # the one shared instance, made at import time

# elsewhere: from logging_setup import app_logger
app_logger.log("server started")
print(app_logger.lines)
```

The class stays a normal class. Tests can still create their own `AppLogger()` freely.

**Option 2: dependency injection.** Create the shared object once at startup and pass it in.

```python
from dataclasses import dataclass, field


@dataclass
class AppLogger:
    lines: list[str] = field(default_factory=list)

    def log(self, message: str) -> None:
        self.lines.append(message)


class OrderService:
    def __init__(self, logger: AppLogger) -> None:
        self.logger = logger            # the need is visible in the signature

    def place(self, order_id: str) -> None:
        self.logger.log(f"placed {order_id}")


shared = AppLogger()                    # made once, in main / app startup
OrderService(shared).place("ORD-1")
OrderService(shared).place("ORD-2")
print(shared.lines)

test_logger = AppLogger()               # a test gets its own clean one
OrderService(test_logger).place("ORD-T")
print(test_logger.lines)
```

Step by step:

1. `OrderService` says what it needs in `__init__`. Anyone reading it knows a logger is involved.
2. The app creates one logger at startup and passes the same one everywhere. You still get "one shared instance", without the class enforcing it.
3. A test passes a fresh logger, so nothing leaks between tests. This is the [Dependency Inversion](/learn/lld/02-solid/05-dependency-inversion) principle at work.

Python itself follows this approach. The standard `logging` module gives you `logging.getLogger("orders")`, which returns the same logger for the same name, managed by the module, not by a `__new__` trick. `functools.cache` on a zero-argument function is another lightweight way to build something once on first use.

## When not to use it

When is a real singleton fine? When the thing truly is one-per-process and has no state that matters for tests: a read-only config loaded at startup, a connection pool, a hardware device handle. Even then I create it at the module level or at startup and inject it. I would avoid the `__new__` version in new code.

Signs you are misusing it: you call `Something.instance()` deep inside business logic, you need a `reset()` method only for tests, or two features start fighting over its settings.

## Where you've seen it

| Place | Shared single instance |
|-------|------------------------|
| Laravel | `app()->singleton(...)` in the service container, injected into controllers |
| React | A context provider created once at the root, read with `useContext` |
| Express | `const app = express()` exported from one module |
| Django | `django.conf.settings`, one settings object per process |
| Spring | Beans are singleton-scoped by default, but always injected |
| SQL | One connection pool per app, shared by all requests |

Notice that the good versions all **create once, then inject**. None of them makes you call a static `getInstance()` from deep inside your code.

## Try it

Take the first snippet above and write two small tests in plain Python with `assert`: one that logs "a", one that checks the logger has exactly one line. Run both in order and watch the second fail. Now rewrite with dependency injection and make both pass. That one failure explains the whole lesson.

## Interview angle

*"A singleton ensures one instance of a class with a global access point. I know how to write it, for example by overriding __new__ in Python, but I treat it with care because it hides dependencies, leaks state between tests and makes swapping implementations hard. Usually the real need is to share one object, so I create it once at startup or at module level and pass it in through the constructor. Frameworks like Spring and Laravel do exactly that: singleton scope, but injected."*

**Follow-up:** "How would you make a singleton thread-safe?"
Use a lock around the creation check, or better, create the instance eagerly at import or startup, before any threads start. Eager creation removes the race entirely.
