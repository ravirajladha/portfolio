---
title: Observability: logs, metrics and traces
summary: How I find out what a running system is doing without guessing. Logs, metrics and traces and what each is for, the RED and USE checklists, and alerts that wake someone only when users are hurting.
minutes: 8
level: Intermediate
---

## In one line

Observability is being able to **answer "what is wrong, and where?" from the outside**, using three signals: logs (what happened), metrics (how much, how fast) and traces (where the time went).

## A real-world picture

A hospital ward watches a patient three ways. The monitor shows heart rate and blood pressure as numbers over time: metrics. The nurse's chart records events in words: "10:40, given paracetamol, complained of pain": logs. And when a patient is moved from emergency to X-ray to the ward, the file that travels with them, stamped at every desk, shows where the hours went: a trace.

Words I use here:

- Log: a timestamped record of one event, ideally structured as JSON.
- Metric: a number measured over time, like requests per second or p99 latency.
- Trace: the full path of one request across services, made of spans (one span per step, with start and end time).
- Correlation ID (trace ID): one ID attached to a request and passed to every service it touches.
- Cardinality: how many distinct values a label has. `status_code` has about 10; `user_id` has millions.

## The problem

A user tweets "checkout is slow". The system has 12 services, 40 servers and Kafka in between.

- Without metrics, nobody knew until the tweet. There was no p99 graph to show it started at 14:05.
- Without structured logs, someone SSHes into servers one by one and greps text files. With 40 servers at 5 minutes each, that is over three hours.
- Without traces, nobody can tell whether the 3 seconds went to the payment service, a slow SQL query or a retry loop in the coupon service.

The volume is also real. 2,000 requests per second, each producing 10 log lines of 300 bytes across services:

```text
2,000 x 10 x 300 B = 6 MB/s
6 MB/s x 100,000 s/day = ~600 GB of logs per day
```

You cannot keep everything forever, and you cannot read it by hand.

## How it works

```text
 request (trace_id=abc123)
   |
   v
 gateway ----> orders ----> payments ----> bank API
   |             |             |
   | logs, metrics, spans (all tagged abc123)
   v             v             v
 +-----------------------------------------------------+
 | collector (OpenTelemetry agent / Fluent Bit)         |
 +-----------------------------------------------------+
    | logs -> Loki / Elasticsearch   (search events)
    | metrics -> Prometheus          (graphs, alerts)
    | traces -> Jaeger / Tempo       (waterfall per request)
    v
 Grafana dashboards + alert rules -> PagerDuty / Slack
```

### What each signal is for

| Signal | Answers | Cost | Example |
|---|---|---|---|
| Metrics | Is something wrong? How bad? Since when? | Cheap: a few numbers per interval | p99 checkout latency jumped from 300 ms to 3 s at 14:05 |
| Traces | Where in the chain is the time going? | Medium: sample 1 to 10 percent | 2.7 s of 3 s spent in `payments -> bank API` |
| Logs | What exactly happened in this case? | Expensive at volume | `{"trace_id":"abc123","error":"bank timeout","bank":"HDFC"}` |

The usual flow during an incident: an alert fires on a metric, a trace from that window shows which service is slow, and that service's logs filtered by trace ID show the actual error. **Metrics tell you that, traces tell you where, logs tell you why.**

### Two checklists for what to measure

RED, for every service that handles requests:

- Rate: requests per second.
- Errors: failed requests per second, or the error percentage.
- Duration: latency as p50, p95, p99.

USE, for every resource (CPU, memory, disk, connection pool, queue):

- Utilisation: how busy it is (CPU at 85 percent, 140 of 150 DB connections used).
- Saturation: work waiting (run-queue length, Kafka consumer lag of 2 million events).
- Errors: disk errors, dropped packets, OOM kills.

RED tells me users are hurting; USE usually tells me which machine part is the cause.

### Rules that keep it useful

1. Structured logs only, with `trace_id`, `service`, `level`, and the key business IDs (`order_id`). Never log card numbers, OTPs or passwords.
2. Keep metric labels low-cardinality. A `user_id` label on a metric creates one time series per user; with 10 million users that crashes Prometheus. Put user IDs in logs and traces instead.
3. Sample traces. Keep 1 to 10 percent of normal traffic, but keep every trace that had an error or was slower than p99.
4. Tier log retention: 7 to 15 days hot and searchable, older logs compressed in S3. That turns 600 GB a day into a manageable bill.

### Alerting

- Alert on symptoms users feel (error rate, p99 against the [SLO](/learn/hld/01-foundations/04-availability-and-reliability)), not on causes like "CPU at 80 percent", which is often harmless.
- Every alert that pages a human must be actionable and link to a runbook (a short "what to check first" doc).
- Use burn rate on the error budget: page if the service would use up a month's budget in a couple of days; send a ticket if it would take weeks.
- If people start ignoring an alert, delete it or fix it. **A noisy pager is as bad as no pager.**

## When not to use it

- A single Laravel app with 100 users does not need distributed tracing. Laravel logs, an uptime check and an error tracker like Sentry are enough.
- Do not build dashboards for every metric. Start with RED per service and USE for the database; add more only when an incident shows a gap.
- Logging every request body "just in case" costs a lot and leaks personal data.

## Where you've seen it

| Idea | Web world version |
|---|---|
| Logs | Laravel `Log::info()` with context arrays, Monolog JSON formatter |
| Request inspection | Laravel Telescope, Django Debug Toolbar |
| Errors | Sentry or Bugsnag in a React or Laravel app |
| Metrics | Prometheus with Grafana, CloudWatch graphs |
| Traces | OpenTelemetry, Jaeger, AWS X-Ray, New Relic transaction traces |
| Correlation ID | An `X-Request-Id` header added by Nginx and logged everywhere |

## Try it

For a food-delivery checkout made of gateway, orders, payments and Kafka:

1. Write the three RED metrics for the orders service, with sensible labels (and one label you must not use).
2. Write one USE metric each for PostgreSQL and the Kafka consumer.
3. Write one alert rule that should page someone, and one that should only create a ticket.

## Interview angle

*"I build observability on three signals. Metrics are cheap numbers over time, like request rate, error rate and p99 latency per service, the RED method, plus utilisation and saturation for resources, the USE method; alerts run on these. Traces follow one request across services with a shared trace ID, so I can see which hop took the time; I sample them but keep all errors and slow ones. Structured logs tagged with the same trace ID tell me exactly what went wrong. I alert on user-facing symptoms against the SLO, every page has a runbook, and I keep metric labels low-cardinality and log retention tiered to control cost."*

**Follow-up:** "How do you trace a request through Kafka?"

The producer puts the trace context (trace ID and parent span ID) in the message headers, and the consumer reads it and starts a child span, so the trace continues across the queue. OpenTelemetry instrumentation for Kafka clients does this. Related: [Event-driven architecture](/learn/hld/03-architecture-patterns/02-event-driven-architecture).
