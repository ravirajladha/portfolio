---
title: Command: turn an action into an object you can undo
summary: Behavioural. Wrap each action (type text, delete, refund) in an object with execute and undo, so you can queue it, log it, retry it or reverse it. The classic example is a text editor's undo.
minutes: 8
level: Intermediate
---

## In one line

Command **turns a request into an object** with `execute()` (and often `undo()`), so actions can be stored, queued, replayed or reversed.

## A real-world picture

A waiter at a restaurant writes your order on a slip and pins it on the kitchen rail. The slip is the command. The kitchen can cook slips in order, a manager can see the full list of what was ordered, and if you change your mind the waiter can pull the slip back. Writing it down is what makes all of that possible.

Words I will use:

- **Receiver**: the object that does the real work, like the document in an editor.
- **Invoker**: the thing that runs commands and keeps history, like the editor's toolbar and undo stack.
- **Stack**: a list where the last thing in is the first thing out. Undo history is a stack.

## The problem

My little text editor applied changes directly.

```python
class Document:
    def __init__(self) -> None:
        self.text = ""


def on_type(doc: Document, chars: str) -> None:
    doc.text += chars


def on_delete(doc: Document, count: int) -> None:
    doc.text = doc.text[:-count]


doc = Document()
on_type(doc, "Hello world")
on_delete(doc, 6)
print(repr(doc.text))
# Undo? The deleted " world" is gone. Nothing remembers it.
```

Why it hurts:

- **There is no record** of what happened, so there is nothing to undo.
- Each button handler changes the document its own way, so adding "redo" or "replay" means touching every handler.
- I could not log edits or send them to another user's screen, because an edit is just a function call that vanishes.

## The fix

Make each edit a small object that knows how to do itself and how to reverse itself. Keep a history of them.

```python
from dataclasses import dataclass, field
from typing import Protocol


class Document:
    def __init__(self) -> None:
        self.text = ""


class Command(Protocol):
    def execute(self) -> None: ...
    def undo(self) -> None: ...


@dataclass
class TypeText:
    doc: Document
    chars: str

    def execute(self) -> None: self.doc.text += self.chars
    def undo(self) -> None: self.doc.text = self.doc.text[: -len(self.chars)]


@dataclass
class DeleteLast:
    doc: Document
    count: int
    removed: str = ""

    def execute(self) -> None:
        self.removed = self.doc.text[-self.count:]
        self.doc.text = self.doc.text[: -self.count]

    def undo(self) -> None: self.doc.text += self.removed


@dataclass
class Editor:
    history: list[Command] = field(default_factory=list)

    def run(self, command: Command) -> None:
        command.execute()
        self.history.append(command)

    def undo(self) -> None:
        if self.history:
            self.history.pop().undo()


doc, editor = Document(), Editor()
editor.run(TypeText(doc, "Hello world"))
editor.run(DeleteLast(doc, 6))
print(repr(doc.text))     # 'Hello'
editor.undo()
print(repr(doc.text))     # 'Hello world'
```

Step by step:

1. Each command stores everything it needs: the document and its own data. `DeleteLast` also saves what it removed, because **undo needs the information that execute destroyed**.
2. `Editor.run` executes the command and pushes it onto `history`.
3. `undo` pops the last command and reverses it. Redo is one more stack: push undone commands onto it, and clear it whenever a new command runs.
4. The toolbar, keyboard shortcuts and a macro recorder can all create the same command objects. None of them touch `doc.text` directly.

The same idea works outside editors. In a payments system, a `RefundCommand(order_id, amount)` can be saved to a database, put on a job queue, retried if Razorpay times out, and shown in an audit log of who refunded what. That is Command without any undo at all.

## When not to use it

- If you never need history, queueing, undo or logging, a plain method call is simpler. A class per button is a lot of boilerplate.
- Undo is harder than it looks. Commands that touch the outside world (sending an SMS, charging a card) cannot truly be undone. You need a separate "compensating" action, like a refund.
- For simple editors, saving a full copy of the text before each change (a **snapshot**) can be easier than writing an `undo` for every command. It uses more memory but has fewer bugs.

## Where you've seen it

| Place | Command in disguise |
|-------|---------------------|
| Laravel | Queued jobs (`dispatch(new SendInvoice($order))`), Artisan commands |
| React | Redux actions: plain objects describing a change, replayed by DevTools |
| Express | Job queues like BullMQ storing tasks to run later |
| Django | Management commands, Celery tasks |
| Spring | `Runnable` tasks given to an executor, Spring Batch steps |
| SQL | Transactions and migrations: `up()` to apply, `down()` to undo |

Database migrations are my favourite example: every migration is a command with an execute (`up`) and an undo (`down`).

## Try it

First add `redo()` to the `Editor` with a second stack. Then add a `ReplaceAll(doc, old, new)` command. Think about undo carefully: is replacing `new` back with `old` always correct? (Try it when the text already contained `new` before you ran the command.) Fix it by saving the full previous text inside the command.

## Interview angle

*"Command wraps a request in an object, so it can be stored, queued, logged, retried or undone. In a text editor, each edit like TypeText or DeleteLast has execute and undo, and the editor keeps a history stack; undo pops and reverses, redo replays. The key detail is that a command must save whatever execute destroys, like the deleted characters. The same idea shows up as queued jobs, Redux actions and migrations with up and down."*

**Follow-up:** "How would you undo a command that charged a payment?"
You cannot un-send money, so undo becomes a compensating command: issue a refund through the gateway and record both in the audit log.
