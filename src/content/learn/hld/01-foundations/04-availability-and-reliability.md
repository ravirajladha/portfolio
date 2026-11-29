---
title: Availability and reliability: counting the nines
summary: What 99.9 vs 99.99 percent really means in minutes, SLA vs SLO vs SLI, why chained services lose nines and redundant ones gain them, single points of failure, and how failover works.
minutes: 8
level: Beginner
---

## In one line

Availability is **the fraction of time a system answers correctly**, and you raise it by removing single points of failure and recovering fast, not by hoping nothing breaks.

## A real-world picture

A railway station with one ticket counter is down whenever that clerk takes a break. Add a second counter and the station only stops selling tickets if both clerks are away at the same moment, which is rare. Add a ticket machine on a separate power line and even a power cut at one counter does not stop sales.

Words I use here:

- Availability: percent of time the service works, for example 99.9 percent.
- Reliability: how long it runs correctly between failures. A system can be available (it answers) but unreliable (it answers wrongly).
- Single point of failure (SPOF): one component whose death takes the whole system down.
- Redundancy: having more than one of something so one can fail.
- Failover: switching traffic from a failed component to a healthy one.

## The problem

"High availability" means nothing until you turn it into minutes:

| Availability | Downtime per year | Per month (30 days) |
|---|---|---|
| 99% (two nines) | ~3.65 days | ~7.2 hours |
| 99.9% (three nines) | ~8.8 hours | ~43 minutes |
| 99.99% (four nines) | ~53 minutes | ~4.3 minutes |
| 99.999% (five nines) | ~5.3 minutes | ~26 seconds |

The arithmetic: a year is 365 x 24 = 8,760 hours. 0.1 percent of that is 8.76 hours. Each extra nine divides downtime by 10.

Four nines means about 4 minutes a month. **A human cannot even get paged, log in and read the logs in 4 minutes**, so four nines needs automatic failover.

And chaining services eats nines. A request that goes through a load balancer, an app server and a database, each 99.9 percent available, succeeds only if all three are up:

```text
0.999 x 0.999 x 0.999 = 0.997  -> 99.7 percent, ~26 hours down a year
```

Every service you add in series makes the whole system less available than its weakest part.

## How it works

### Redundancy multiplies the other way

Two independent replicas, each 99 percent available. The system is down only if both are down at once:

```text
P(both down) = 0.01 x 0.01 = 0.0001
availability = 1 - 0.0001 = 99.99 percent
```

Two mediocre machines give four nines, provided their failures are independent. That word matters: two servers on the same rack, same power supply or same bad deploy fail together.

### Removing single points of failure

```text
 BEFORE                                   AFTER
                                                   +--> app 1 --+
 client --> app server --> MySQL          client --> LB pair    +--> DB primary (zone A)
             (one box)    (one box)                +--> app 2 --+        | replication
                                                   +--> app 3 --+   DB replica (zone B)
```

Walk the diagram and ask of each box, "if this dies, what happens?":

1. App servers: stateless, three of them behind a load balancer. One dies, health checks remove it in seconds.
2. Load balancer: run a pair, or use a managed one (AWS ALB) that is already redundant.
3. Database: a primary with a replica in another availability zone (a separate datacenter in the same region). If the primary dies, the replica is promoted.
4. Hidden SPOFs: one DNS provider, one region, one engineer who knows the deploy script, one expired TLS certificate.

### Failover styles

| Style | How it works | Cost |
|---|---|---|
| Active-passive | Standby waits, takes over on failure | Simple. Failover takes 30 s to minutes. Standby sits idle. |
| Active-active | All copies serve traffic all the time | No idle capacity, instant shift. Harder: data must sync both ways. |

Failover is driven by health checks (the load balancer calls `/health` every few seconds) and heartbeats (nodes ping each other; silence for N seconds means "dead"). A classic risk is split brain: both sides think the other died and both act as primary, writing conflicting data. Real systems use a quorum or a lease to make sure only one primary exists; more on that in [CAP and consistency](/learn/hld/01-foundations/05-cap-and-consistency).

### SLI, SLO, SLA

- SLI (indicator): what you measure. "Percent of checkout requests that return 2xx within 500 ms."
- SLO (objective): the internal target. "99.9 percent over 30 days."
- SLA (agreement): the promise in the contract, with penalties. Usually looser than the SLO, like 99.5 percent, so you breach your own target before you owe customers money.

The gap between 100 percent and the SLO is the **error budget**. At 99.9 percent over 30 days that is 30 x 24 x 60 x 0.001 = 43.2 minutes of allowed failure. If the team has used it up, they slow down risky releases. If plenty is left, they ship faster.

A useful formula: availability = MTBF / (MTBF + MTTR), mean time between failures over total time. If a service fails once a month and takes 4 hours to fix, that is about 99.4 percent. Cutting repair to 20 minutes gives about 99.95 percent. **Recovering faster often buys more nines than failing less.**

## When not to use it

- Every nine costs real money: duplicate servers, multi-zone databases, on-call rotations. An internal admin panel at 99.5 percent is fine.
- Multi-region active-active is very hard (data sync, conflicts, cost). Most Indian startups run in one region across multiple zones, and that is the right default.
- Your availability cannot beat your dependencies. If a payment gateway gives 99.9 percent, promising 99.99 percent on checkout is fiction.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Redundant app servers | Several EC2 instances behind an ALB, Kubernetes replicas |
| Health checks | `/health` route, Kubernetes liveness and readiness probes |
| Database failover | RDS Multi-AZ, PostgreSQL with Patroni |
| Error budget | Status page uptime, "freeze deploys" before Diwali sales |
| Hidden SPOF | Laravel sessions stored on one server's local disk |

## Try it

A checkout flow calls: load balancer (99.99%), app (99.9%), Redis (99.9%), PostgreSQL (99.95%), payment gateway (99.9%), all in series.

1. Multiply them. How many hours a year is checkout down?
2. Now make the app tier three independent instances at 99 percent each. What is the app tier's availability, and the new total?
3. Which box is now the weakest, and what would you do about it?

## Interview angle

*"I express availability as nines and translate it into downtime: 99.9 percent is about 43 minutes a month, 99.99 is about 4. Components in series multiply, so a chain of three 99.9 percent services is only 99.7. Redundancy works the other way: two independent 99 percent replicas give 99.99. So I walk the design box by box, find single points of failure, and add redundancy across availability zones with health checks and automatic failover. I set an SLO with an error budget, and I care a lot about recovery time, because cutting MTTR usually buys more nines than preventing every failure."*

**Follow-up:** "What is split brain and how do you avoid it?"

It is when a network partition makes two nodes each believe they are the primary, and both accept writes that conflict. You avoid it by requiring a majority (quorum) to elect a primary, so only one side of a partition can win, and by fencing: the old primary's access is cut off before the new one starts. Next: [CAP and consistency](/learn/hld/01-foundations/05-cap-and-consistency).
