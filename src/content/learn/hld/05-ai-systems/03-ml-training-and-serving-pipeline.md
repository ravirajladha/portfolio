---
title: ML training and serving pipeline
summary: The plumbing around a model: data pipeline, feature store, training/serving skew, model registry, batch vs online inference, shadow and canary deploys, and drift monitoring, using a churn model as the running example.
minutes: 13
level: Intermediate
---

## In one line

An ML platform is a **build-and-deploy pipeline where the build input is data**: features computed one way for both training and serving, models versioned in a registry, rolled out behind shadow and canary checks, and watched for drift after release.

## Requirements

The case: predict which telecom customers are likely to cancel (churn) in the next 30 days, so the retention team can call them with an offer. In my M.Tech group project ChurnOps, a Prefect flow re-ran ingest, clean and train on a schedule and a FastAPI service sat in front of it (the design lesson from that is [pure core, thin edges](/learn/lld/04-from-my-projects/01-pure-core-thin-edges)). This is what that small pipeline grows into at company scale.

A picture: a restaurant chain's central kitchen. Recipes (feature definitions) are written once and used by every branch, so a dosa tastes the same in Pune and Bengaluru. New recipes are tasted by a few customers before going on every menu (canary), and someone checks every week whether customers' tastes have shifted (drift).

Functional:

- Daily churn scores for all customers, for the retention team's call list.
- Real-time score when an agent opens a customer's profile, using today's activity.
- Retrain weekly, or when monitoring says the data has shifted.
- Roll back to the previous model in one step.

Non-functional:

- Batch scores ready by 7 a.m. every day.
- Online scoring p99 under about 100 ms, around 50 RPS at peak.
- Every prediction traceable to a model version and feature values (audits, debugging).

Out of scope: the CRM that shows the list, the choice of algorithm, and labelling (cancellation events are the labels and already exist).

## Estimates

- 5M customers x 200 features x 4 bytes = **4 GB** per daily feature snapshot.
- Training set: 24 monthly snapshots x 5M customers = 120M rows; 120M x 200 x 4 bytes = roughly **96 GB** raw, much less as compressed Parquet. Fine for a Spark job or a sampled single-machine training run.
- Batch scoring: a gradient-boosted tree model scores very roughly 100,000 rows/s per core, so 5M rows is about 50 s on one core, a few minutes with I/O. Batch is cheap.
- Online feature store: 5M keys x 200 features x 4 bytes = 4 GB of values; with Redis key and structure overhead, plan for roughly **8 to 10 GB** of RAM.
- Online traffic: about 50 RPS peak. Latency budget: feature fetch ~1 to 2 ms (same-datacenter round trip plus Redis lookup), model ~5 ms, network and service overhead the rest. 100 ms is comfortable.

## API

```text
POST /v1/predict/churn   { customer_id }            -> { score, model_version, top_reasons[] }
GET  /v1/scores/daily?date=2026-11-30&min_score=0.7  -> paginated call list
POST /v1/models/{name}/promote   { version, stage: shadow|canary|production }   (admin)
POST /v1/models/{name}/rollback                                                (admin)
```

The online endpoint takes only an id. It fetches features itself, so callers cannot send stale or differently computed values.

## Data model

| Store | Contents |
|-------|----------|
| Data lake (S3 + Parquet) | raw events, daily feature snapshots partitioned by date |
| Offline feature store | feature tables keyed by (customer_id, as_of_date) for point-in-time training joins |
| Online feature store (Redis) | latest feature vector per customer_id |
| Model registry (MLflow) | model name, version, artifact URI, training data snapshot, metrics, stage |
| Prediction log (Kafka -> lake) | request id, customer_id, model_version, features, score, timestamp |

## High-level design

```text
 Billing / usage / support DBs
        | CDC + nightly exports
        v
 [Data lake: raw]
        v
 [Feature pipeline] (Spark / pandas, orchestrated by Prefect or Airflow)
        | same feature code writes both
        +--------------------------+
        v                          v
 [Offline feature store]     [Online feature store: Redis]
        |                          |
        v                          |
 [Training job] -> metrics          |
        v                          |
 [Model registry] --- promote ---> [Model server: FastAPI + model]
        |                          ^      |
        v                          |      v
 [Batch scoring] -> daily scores   |   prediction log -> Kafka -> lake
                                   |                          |
                         CRM / agent app             [Monitoring: drift, accuracy]
                                                              |
                                                   alert / trigger retrain
```

Walkthrough:

1. Change data capture and nightly exports land raw billing, usage and support data in the lake.
2. The feature pipeline computes features such as `tenure_months`, `calls_to_support_30d` and `bill_change_pct`, writing history to the offline store and the latest values to Redis.
3. Weekly, the training job builds a dataset by joining labels with features **as of the label date**, trains, evaluates on a held-out later month, and registers the model with its metrics and data snapshot.
4. Promotion moves a version through shadow, canary and production. Batch scoring and the online server both load "the production version" from the registry.
5. Every prediction is logged. When cancellations arrive 30 days later, they are joined back to compute real accuracy.

## Deep dives

### Training/serving skew and the feature store

**Training/serving skew** is when the model sees features computed one way during training and another way in production. It is the most common reason a model with great offline metrics does badly live. Typical causes: the data team computes `avg_bill_3m` in SQL with calendar months while the backend computes it in Java over the last 90 days; nulls filled with 0 in one place and the median in the other; or training accidentally using data from after the prediction date (leakage).

The fixes are structural. Feature logic is defined once and the same code writes to both stores. Training joins are point-in-time: for a label on 1 March, use feature values as they were on 1 March, never later. Logging the exact features used at serving time gives me a third check: retrain on logged features and compare. Feast is a common open-source feature store; at smaller scale, one shared Python module plus a Redis table does the job.

### Batch vs online inference, and safe rollouts

Batch inference scores everyone on a schedule and writes a table. It is simple, cheap, easy to retry, and right for the daily call list. Online inference scores on request and is needed when the answer depends on what happened in the last few minutes, such as a customer who just called support twice. Many systems do both from the same registry version. I default to batch and add online only where freshness changes the decision.

Rollouts reuse ideas from web deploys:

- **Shadow**: the new model scores live requests in parallel, but only the old model's answer is returned. Zero user risk; it checks latency, errors and score distribution on real traffic.
- **Canary**: 5 percent of requests get the new model; watch error rate, latency and business metrics, then ramp up.
- **Rollback**: point "production" back to the previous registry version. Because models are immutable artifacts, this is a config change, not a rebuild.

For churn, real accuracy is known only 30 days later, so canary checks rely on proxies (score distribution, the share of customers flagged) and the final judgement comes from the delayed labels.

### Drift monitoring

Data drift means the inputs change: a signup campaign brings thousands of new, short-tenure customers. Concept drift means the relationship changes: a competitor's cheaper plan makes even loyal customers leave. Data drift can be measured daily without labels using the Population Stability Index (PSI), which compares how a feature's values are spread across buckets in training vs live data.

```python
import math


def psi(expected: list[float], actual: list[float], edges: list[float]) -> float:
    """Population Stability Index between training data and live data."""
    def shares(values: list[float]) -> list[float]:
        counts = [0] * (len(edges) + 1)
        for v in values:
            counts[sum(v > e for e in edges)] += 1
        return [max(c / len(values), 1e-4) for c in counts]  # avoid log(0)

    return sum((a - e) * math.log(a / e) for e, a in zip(shares(expected), shares(actual)))


if __name__ == "__main__":
    edges = [12, 24, 48]  # tenure buckets in months
    train_tenure = [3, 8, 15, 20, 30, 36, 50, 60, 70, 10, 25, 40]
    same_mix = [4, 9, 14, 22, 31, 35, 55, 65, 72, 11, 26, 41]
    new_users = [1, 2, 3, 2, 5, 4, 6, 30, 8, 1, 3, 2]  # a signup campaign
    print(round(psi(train_tenure, same_mix, edges), 3))   # 0.0
    print(round(psi(train_tenure, new_users, edges), 3))  # 4.404
```

A common rule of thumb: below 0.1 is stable, 0.1 to 0.25 is worth a look, above 0.25 is a real shift. The tiny sample here exaggerates the number; on real data I compute it per feature per day and alert on the trend. Concept drift needs labels, so I also track precision of the top-scored customers once the 30-day outcomes arrive.

## Bottlenecks and trade-offs

- **Online feature freshness vs cost.** Streaming features (Kafka plus Flink) give seconds-old values but add a whole system to run. Daily batch features plus two or three streaming ones for the online path is often the right mix.
- **Retrain on a schedule or on a trigger.** Weekly is predictable; drift-triggered retraining reacts faster but can chase noise. I do scheduled retraining with drift alerts that a human reviews.
- **Reproducibility costs storage.** Keeping the data snapshot for each model version (roughly 4 GB per daily snapshot) is what makes "why did the model say this in June?" answerable.
- **Feedback loops.** If the retention team calls everyone the model flags and some stay, future labels say those customers "did not churn". A small random holdout that gets no call keeps labels honest.
- Prediction logging is an [event-driven](/learn/hld/03-architecture-patterns/02-event-driven-architecture) stream; monitoring builds on normal [observability](/learn/hld/03-architecture-patterns/06-observability).

## Interview angle

*"I treat it like CI/CD where the input is data. Raw data lands in a lake; one feature pipeline writes both an offline store for point-in-time training joins and an online store in Redis, so training and serving share the same feature code and skew is designed out. Training registers each model in a registry with its metrics and data snapshot. Batch scoring produces the daily list; an online FastAPI service fetches features by id and scores in a few milliseconds. New versions go through shadow, then canary, with rollback as a registry pointer change. After release I monitor data drift daily with PSI and real accuracy once the delayed labels arrive."*

**Follow-up:** "Offline AUC is great but live results are poor. What do you check first?"
Training/serving skew and leakage. I compare logged serving features with the training features for the same customers and dates, and check that no training feature used information from after the prediction date.
