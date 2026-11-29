---
title: LRU cache
summary: A fixed-size cache that throws out the least recently used entry, built from a hash map and a doubly linked list so get and put are both O(1), plus the OrderedDict shortcut and a thread-safe version.
minutes: 11
level: Intermediate
---

## In one line

An LRU cache pairs a **hash map for O(1) lookup with a doubly linked list for O(1) reordering**, so the least recently used entry is always at the tail, ready to be evicted.

## Requirements

LRU means "least recently used": when the cache is full, the entry nobody has touched for the longest time leaves first. Think of the recent-apps list on a phone: open an app and it jumps to the front; the one at the far end is the first to be closed when memory runs out.

Functional:

- `LRUCache(capacity)` holds at most `capacity` key-value pairs.
- `get(key)` returns the value or `None`, and marks the key as most recently used.
- `put(key, value)` inserts or updates, marks the key as most recent, and evicts the least recent one if the cache is over capacity.

Non-functional:

- Both `get` and `put` must run in O(1) time. This is the whole point of the question.
- Later: safe to use from several threads.

Deliberately left out: time-based expiry (TTL), size in bytes, persistence, distributed caching. I mention them as extensions.

## Entities

| Entity | Why it exists |
|--------|---------------|
| `Node` | One entry: key, value, and links to the previous and next node |
| `LRUCache` | Owns the map and the list; exposes `get` and `put` |
| Sentinel head and tail | Dummy nodes at both ends so insert and remove never check for `None` |

Why both structures? A dict alone finds keys in O(1) but has no cheap "oldest" pointer. A list alone knows order but finding a key is O(n). A **doubly linked list** (each node points to both neighbours) can unlink any node in O(1) if you already hold it, and the dict gives you that node directly.

## Class design

```text
LRUCache
  - capacity: int
  - map: dict[key, Node]
  - head: Node (sentinel, most recent side)
  - tail: Node (sentinel, least recent side)
  + get(key) -> value | None
  + put(key, value)
  - _unlink(node)
  - _push_front(node)

Node
  - key, value
  - prev: Node, next: Node

head <-> [user:3] <-> [user:1] <-> tail
          newest                oldest (evicted next)
```

The node stores its key as well as its value. That looks redundant until eviction: when I pop the tail node I need its key to delete it from the map.

## Code

```python
from dataclasses import dataclass
from typing import Generic, TypeVar

K = TypeVar("K")
V = TypeVar("V")


@dataclass
class Node(Generic[K, V]):
    key: K | None = None
    value: V | None = None
    prev: "Node[K, V] | None" = None
    next: "Node[K, V] | None" = None


class LRUCache(Generic[K, V]):
    def __init__(self, capacity: int) -> None:
        if capacity <= 0:
            raise ValueError("capacity must be positive")
        self.capacity = capacity
        self.map: dict[K, Node[K, V]] = {}
        self.head: Node[K, V] = Node()  # sentinel: most recent side
        self.tail: Node[K, V] = Node()  # sentinel: least recent side
        self.head.next = self.tail
        self.tail.prev = self.head

    def _unlink(self, node: Node[K, V]) -> None:
        node.prev.next = node.next
        node.next.prev = node.prev

    def _push_front(self, node: Node[K, V]) -> None:
        node.prev = self.head
        node.next = self.head.next
        self.head.next.prev = node
        self.head.next = node

    def get(self, key: K) -> V | None:
        node = self.map.get(key)
        if node is None:
            return None
        self._unlink(node)
        self._push_front(node)
        return node.value

    def put(self, key: K, value: V) -> None:
        node = self.map.get(key)
        if node is not None:
            node.value = value
            self._unlink(node)
            self._push_front(node)
            return
        if len(self.map) == self.capacity:
            oldest = self.tail.prev
            self._unlink(oldest)
            del self.map[oldest.key]
        node = Node(key, value)
        self.map[key] = node
        self._push_front(node)

    def keys_by_recency(self) -> list[K]:
        out, node = [], self.head.next
        while node is not self.tail:
            out.append(node.key)
            node = node.next
        return out


if __name__ == "__main__":
    cache: LRUCache[str, str] = LRUCache(2)
    cache.put("user:1", "Asha")
    cache.put("user:2", "Ravi")
    print(cache.get("user:1"))      # Asha, user:1 is now most recent
    cache.put("user:3", "Meera")    # evicts user:2
    print(cache.get("user:2"))      # None
    print(cache.keys_by_recency())  # ['user:3', 'user:1']
```

## Walkthrough

1. The constructor links `head` and `tail` sentinels to each other. Every real node lives between them, so `_unlink` and `_push_front` never deal with an empty list or an edge node. This removes a whole class of off-by-one bugs I used to write.
2. `get` does a dict lookup. On a hit it moves the node to the front, because reading counts as using.
3. `put` on an existing key updates the value and moves it to the front. On a new key, if the cache is full, the node just before `tail` is the oldest; unlink it and delete its key from the map. Then create the new node and push it to the front.
4. Every step is a constant number of pointer changes and one dict operation, so **both operations are O(1)** regardless of capacity.
5. In the demo, reading `user:1` saves it, so adding `user:3` evicts `user:2` instead.

### The OrderedDict shortcut

Python's `collections.OrderedDict` is itself a dict plus a doubly linked list, with `move_to_end` and `popitem(last=False)` built in. In a real codebase I would use it, or `functools.lru_cache` for caching function results. In an interview I write the manual version first, because that is what they are testing, and then mention the shortcut. Here it is with a lock added for the thread-safety extension:

```python
from collections import OrderedDict
from threading import Lock, Thread


class OrderedLRU:
    def __init__(self, capacity: int) -> None:
        self.capacity = capacity
        self.data: OrderedDict[str, str] = OrderedDict()

    def get(self, key: str) -> str | None:
        if key not in self.data:
            return None
        self.data.move_to_end(key)
        return self.data[key]

    def put(self, key: str, value: str) -> None:
        self.data[key] = value
        self.data.move_to_end(key)
        if len(self.data) > self.capacity:
            self.data.popitem(last=False)


class ThreadSafeLRU(OrderedLRU):
    def __init__(self, capacity: int) -> None:
        super().__init__(capacity)
        self.lock = Lock()

    def get(self, key: str) -> str | None:
        with self.lock:
            return super().get(key)

    def put(self, key: str, value: str) -> None:
        with self.lock:
            super().put(key, value)


if __name__ == "__main__":
    cache = ThreadSafeLRU(100)
    workers = [Thread(target=lambda i=i: [cache.put(f"k{i}-{j}", "v") for j in range(50)])
               for i in range(8)]
    for w in workers:
        w.start()
    for w in workers:
        w.join()
    print(len(cache.data))  # always 100
```

## Extensions interviewers ask for

### "Make it thread-safe"

Without a lock, two threads can both see the cache at capacity and both evict, or interleave pointer updates and corrupt the list. Note that even `get` writes (it reorders the list), so a read-write lock does not help much; a single `Lock` around `get` and `put` is the simple, correct answer. The subclass above adds that without changing the cache logic, a little like a [Decorator](/learn/lld/03-design-patterns/05-decorator) around the original. If one lock becomes a bottleneck, I shard: N independent caches, pick one by `hash(key) % N`, each with its own lock. That is how Java's older `ConcurrentHashMap` and many in-process caches scale.

### "Add a TTL"

Store `expires_at` on each node. On `get`, if the entry has expired, remove it and return `None` (lazy expiry). Optionally, a background sweep cleans up keys nobody asks for.

### "Support LFU instead"

LFU evicts the least frequently used. I would put the eviction policy behind an interface (`on_access`, `on_insert`, `victim`) so LRU and LFU are two [Strategies](/learn/lld/03-design-patterns/07-strategy) and the cache class stays the same. LFU in O(1) needs a map from frequency to a linked list of nodes.

### "Make it distributed"

At that point it is Redis or Memcached, not a class. Redis has `allkeys-lru` as an eviction policy, and it actually uses an approximate LRU by sampling a few keys, because exact LRU across millions of keys costs memory.

## Interview angle

*"I combine a hash map with a doubly linked list. The map gives me the node for a key in O(1). The list keeps usage order: most recent at the head, least recent at the tail. On get I move the node to the head. On put I either update and move, or insert at the head, and if I am over capacity I remove the node before the tail and delete its key from the map, which is why each node stores its key. Sentinel nodes at both ends remove edge cases. In Python, OrderedDict gives me the same thing with move_to_end and popitem. For thread safety I take one lock around both operations, since even get modifies the list, and I shard by key if that lock gets hot."*

**Follow-up:** "Why not a singly linked list?"
To unlink a node in O(1) I need its previous node. In a singly linked list I would have to walk from the head to find it, which is O(n).
