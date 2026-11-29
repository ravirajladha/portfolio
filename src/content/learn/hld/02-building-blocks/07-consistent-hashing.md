---
title: Consistent hashing: add a server, move only a few keys
summary: Why hash(key) % N falls apart when N changes, how the hash ring and virtual nodes fix it, and a short Python ring you can run and poke at.
minutes: 9
level: Intermediate
---

## In one line

Consistent hashing places keys and servers on the same circle so that **adding or removing a server moves only about 1/N of the keys**, instead of nearly all of them.

## A real-world picture

Picture a round dining table at a wedding with name cards for guests and a few waiters standing at fixed spots around the edge. Each guest is served by the first waiter clockwise from their seat. If a new waiter joins and stands between two others, only the guests between the new waiter and the one before them switch. Everyone else keeps their waiter. If one waiter leaves, only their guests move, to the next waiter clockwise.

Words I will use:

- Hash function: turns any key (`user:42`) into a number that looks random but is always the same for the same key.
- Ring: the range of hash values (say 0 to 2^32 - 1) bent into a circle, so the largest value wraps to 0.
- Virtual node (vnode): one server placed on the ring many times under different names, to even out the spread.

## The problem

I have a cache cluster of 3 Redis nodes and I pick a node with `hash(key) % 3`. It spreads keys evenly. Then traffic grows and I add a fourth node: now it is `hash(key) % 4`.

A key stays on the same node only when `hash % 3 == hash % 4`. That happens for 3 out of every 12 hash values, so **75% of keys move**. For a cache that means 75% of lookups suddenly miss. If the cluster was serving 100,000 reads per second at a 95% hit ratio, the database was seeing 5,000 per second. After the change it briefly sees about 75,000 per second (100,000 x 0.75), fifteen times its normal load, at exactly the moment I was adding capacity. For a sharded database the same maths means copying 75% of all data.

You can check the 75% yourself:

```python
keys = range(10_000)
moved = sum(k % 3 != k % 4 for k in keys)
print(f"modulo 3 -> 4 moves {moved / len(keys):.0%} of keys")
```

## How it works

```text
                  0 / 2^32
                      |
        node C  . - - + - - .  node A
              /      k3       \
             |                 |
             |              k1 |       k1 -> next node clockwise -> B
             |                 |       k2 -> next node clockwise -> C
              \   k2          /        k3 -> next node clockwise -> A
                ' - - + - - '
                      |
                    node B

       a key belongs to the first node clockwise from it
```

1. Hash every server name onto the ring.
2. Hash every key onto the same ring.
3. Walk clockwise from the key; the first server you meet owns it.

Now add node D on the lower left, between B and k2. Only the keys in the arc from B to D change owner: k2 now meets D before C, so it moves from C to D. k1 and k3 are untouched. With N nodes, adding one moves about 1/(N+1) of the keys, so going from 3 to 4 nodes moves about 25%, not 75%.

### Virtual nodes

With only 3 points on the ring, the gaps between them are random, so one node might own 50% of the ring and another 15%. The fix is to place each server at many points: `cache-a#0`, `cache-a#1`, ... `cache-a#99`. With 100 vnodes per server the gaps average out and each server owns close to an equal share. Vnodes also help when a node dies: its many small slices spread over all the remaining nodes instead of dumping the whole load on one neighbour. A bigger machine can simply get more vnodes.

### A runnable ring

```python
import bisect
import hashlib
from collections import Counter


def h(key: str) -> int:
    return int(hashlib.md5(key.encode()).hexdigest(), 16) % 2**32


class HashRing:
    def __init__(self, nodes: list[str], vnodes: int = 100) -> None:
        self.vnodes = vnodes
        self.points: list[int] = []        # sorted positions on the ring
        self.owner: dict[int, str] = {}    # position -> node name
        for node in nodes:
            self.add(node)

    def add(self, node: str) -> None:
        for i in range(self.vnodes):
            p = h(f"{node}#{i}")
            bisect.insort(self.points, p)
            self.owner[p] = node

    def remove(self, node: str) -> None:
        self.points = [p for p in self.points if self.owner[p] != node]
        self.owner = {p: n for p, n in self.owner.items() if n != node}

    def get(self, key: str) -> str:
        i = bisect.bisect(self.points, h(key)) % len(self.points)  # clockwise
        return self.owner[self.points[i]]


keys = [f"user:{n}" for n in range(10_000)]
ring = HashRing(["cache-a", "cache-b", "cache-c"])
before = {k: ring.get(k) for k in keys}
print(Counter(before.values()))

ring.add("cache-d")
moved = sum(before[k] != ring.get(k) for k in keys)
print(f"moved after adding cache-d: {moved / len(keys):.0%}")
```

When I run it, the three nodes get about 3,300 keys each, and adding `cache-d` moves 29% of keys, close to the ideal 25%. `bisect` does a binary search over the sorted points, so a lookup is O(log(N x vnodes)): with 300 points that is about 9 comparisons. MD5 here is just for spreading, not security.

## When not to use it

- If the number of servers never changes (a fixed set of 8 partitions), plain modulo is simpler and perfectly even.
- If you control placement with a directory or many fixed logical shards, as in [sharding](/learn/hld/02-building-blocks/06-sharding), you may not need a ring at all. Redis Cluster, for example, uses 16,384 fixed hash slots assigned to nodes instead.
- It does not fix hot keys. One celebrity key still lands on one node, ring or no ring.
- Too few vnodes gives uneven load; too many makes the ring large to store and gossip around. Somewhere between 100 and 256 per node is common.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Ring for data placement | Cassandra and ScyllaDB token ring, Amazon Dynamo paper |
| Client-side cache sharding | Memcached clients with ketama hashing |
| Load balancer hashing | Nginx `hash $key consistent;`, Envoy ring hash and Maglev |
| Fixed slots instead of a ring | Redis Cluster's 16,384 hash slots |
| Sticky routing to a node | Routing a chat user to the same WebSocket server |

## Try it

Run the ring above. Then change `vnodes` to 1, 10 and 500 and print the `Counter` each time: how uneven is it with 1? Next, call `ring.remove("cache-b")` instead of adding a node and measure what fraction of keys move, and to which nodes they go. Finally, give `cache-a` 200 vnodes and the others 100, and check it gets about half the keys.

## Interview angle

*"With hash modulo N, changing N remaps almost every key: going from 3 to 4 cache nodes moves 75% of keys, which for a cache means a sudden miss storm on the database. Consistent hashing puts both nodes and keys on a hash ring, and each key belongs to the next node clockwise, so adding a node only takes over the keys between it and its neighbour, about 1/N of them. To keep load even, each physical node gets around a hundred virtual nodes on the ring, which also spreads a failed node's load across all the others. Cassandra and Dynamo-style stores and many cache clients use this."*

**Follow-up:** "How does replication work on a ring?"

Instead of storing a key only on the first node clockwise, store it on the next R distinct physical nodes clockwise, skipping vnodes that belong to a node already chosen. With R = 3, losing one node leaves two copies, and the ring tells every client exactly which nodes those are. See [replication](/learn/hld/02-building-blocks/05-replication) for the quorum reads and writes that go with it.
