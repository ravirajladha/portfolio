---
title: Load balancers: one front door, many servers
summary: How a load balancer spreads traffic across servers, the difference between L4 and L7, the common algorithms, health checks, and why sticky sessions are usually a smell.
minutes: 8
level: Beginner
---

## In one line

A load balancer is **one address that spreads incoming requests across many identical servers**, and quietly stops sending traffic to the ones that are sick.

## A real-world picture

Think of a big railway reservation office with ten counters. A guard at the entrance looks at the queues and sends each person to a counter: "you go to 3, you go to 7". If counter 5's clerk goes on a break, the guard stops sending people there. Customers only ever see the guard and the entrance; they do not care which clerk serves them.

The guard is the load balancer. A few words I will use:

- Backend (or upstream): one of the servers behind the load balancer that does the real work.
- Health check: a small request the load balancer sends every few seconds to ask "are you alive?".
- L4 and L7: layers in the network model. L4 is transport (TCP/UDP connections), L7 is application (HTTP requests, URLs, headers).

## The problem

My Laravel app on one server handles about 300 requests per second (RPS) before latency climbs. A sale is coming and marketing expects 2,000 RPS at peak.

The arithmetic: 2,000 / 300 is about 6.7, so I need at least 7 servers, and with headroom for one dying and uneven traffic, say 10. But the browser only knows one domain, `shop.example.in`. DNS can return several IPs, but browsers and resolvers cache answers for minutes, so when a server dies, users keep hitting it. I need something that sits in front, knows which servers are healthy right now, and reacts in seconds.

There is also deployment: I want to take one server out, upgrade it, and put it back with zero failed requests. Without a balancer, every deploy is a small outage.

## How it works

```text
                 clients
                    |
             shop.example.in
                    |
           +-----------------+
           |  load balancer  |   health check: GET /health every 5 s
           +-----------------+
            /       |        \
     +-------+  +-------+  +-------+
     | app-1 |  | app-2 |  | app-3 |   (app-2 failed 3 checks: removed)
     +-------+  +-------+  +-------+
            \       |        /
              shared database / Redis
```

### L4 vs L7

An L4 balancer (AWS NLB, HAProxy in TCP mode) sees only IPs and ports. It picks a backend per TCP connection and forwards bytes without reading them. It is very fast (millions of connections, sub-millisecond overhead) but cannot route by URL. An L7 balancer (Nginx, HAProxy in HTTP mode, AWS ALB, Envoy) terminates TLS, reads the HTTP request, and can route `/api/*` to one pool and `/images/*` to another, add headers, or retry a failed request. It costs a little more CPU per request but gives you far more control. Most web apps use L7.

### Algorithms

| Algorithm | How it picks | Good for |
|---|---|---|
| Round robin | 1, 2, 3, 1, 2, 3... | Identical servers, similar request cost |
| Weighted round robin | Bigger server gets more turns | Mixed machine sizes |
| Least connections | Backend with fewest open requests | Requests with very different durations (uploads, reports) |
| Hashing (IP or key) | `hash(client_ip) % N` | Sending the same user to the same server, e.g. a local cache |

Round robin is fine until one request takes 20 ms and another takes 5 seconds. Then one server piles up slow requests while round robin keeps feeding it. Least connections notices the pile and sends new work elsewhere. Hashing by key has the same "what happens when N changes" problem I cover in [consistent hashing](/learn/hld/02-building-blocks/07-consistent-hashing).

### Health checks

The balancer calls `GET /health` every 5 seconds. After 3 failures in a row (15 seconds) the backend is marked down; after 2 passes it comes back. A good health endpoint checks the app can actually serve (can it reach the database?) but stays cheap, because 10 balancer nodes checking 10 backends every 5 seconds is already 20 checks per second.

### Sticky sessions

If the PHP session lives in a file on `app-1`, the user must keep landing on `app-1`, so the balancer pins them with a cookie. This works, but it means uneven load, and when `app-1` dies all its users are logged out. The better fix is to make servers **stateless**: keep sessions in Redis or a signed cookie, so any server can serve any request.

Finally, the balancer itself must not be a single point of failure. Usually you run two or more behind a floating IP or a managed service, which ties back to [availability](/learn/hld/01-foundations/04-availability-and-reliability).

## When not to use it

- One small server with low traffic does not need a balancer. A single VPS behind Nginx as a reverse proxy is fine; add a balancer when you add the second app server.
- Sticky sessions are a crutch. If you need them, ask what state is stuck on the server and move it out.
- An L7 balancer adds a hop (around 0.5 ms in the same datacenter) and terminates TLS. For raw TCP protocols or extreme throughput, L4 may be the honest choice.
- Health checks that are too deep (calling every downstream service) can mark all servers down when one dependency blips, turning a small problem into a full outage.

## Where you've seen it

| Idea | Web world version |
|---|---|
| L7 balancer | Nginx `upstream` block, AWS ALB, Kubernetes Ingress |
| L4 balancer | AWS NLB, HAProxy `mode tcp`, Kubernetes Service (kube-proxy) |
| Health check | Laravel `/up` route, Spring Boot Actuator `/health`, k8s readiness probe |
| Stateless servers | Laravel `SESSION_DRIVER=redis`, JWT in a cookie |
| Draining on deploy | Rolling updates in Kubernetes, ECS deployment circuit breaker |

## Try it

Write an Nginx config on paper (or in a local Docker setup) with an `upstream` of three app containers. First use the default round robin, then switch to `least_conn`. Make one container `sleep 5` on every request and compare how many requests pile onto it under each algorithm with a tool like `ab` or `hey`. Then write down: what would break if sessions were stored in files?

## Interview angle

*"A load balancer gives clients one address and spreads requests across a pool of identical servers. I'd use an L7 balancer like Nginx or an ALB for a web app, because it can route by path and terminate TLS; L4 is for raw TCP or very high throughput. For the algorithm I start with round robin and switch to least connections when request durations vary a lot. Health checks every few seconds take dead servers out automatically. I keep the app servers stateless, with sessions in Redis, so I don't need sticky sessions, and I run at least two balancers so the balancer itself isn't a single point of failure."*

**Follow-up:** "How do you deploy without dropping requests?"

Connection draining. I mark one server as draining, the balancer stops sending it new requests but lets in-flight ones finish (say up to 30 seconds), then I upgrade it, wait for health checks to pass, and move to the next. With 10 servers, I lose at most 10% capacity at a time, which my headroom covers.
