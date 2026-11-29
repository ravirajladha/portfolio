---
title: LLD 3: Design an API by its status codes
date: 2026-11-30
tag: LLD
part: 3
minutes: 7
summary: Before writing a handler, list every way it can fail and give each one its own status code. Notes from building a FastAPI service and a typed REST client, covering 404, 409, 422, 502 and 503.
---

*Part 3 of my LLD series. [Part 1](/blog/lld-01-pure-core-thin-edges) was about layers and [Part 2](/blog/lld-02-config-is-the-contract) about config. This one is about the outer edge: the API.*

## The habit

When I started out I designed endpoints by their happy path: `POST /predict` takes customers and returns probabilities. The errors were whatever the framework threw, usually a 500.

Now I write the **status-code table first**. For each endpoint: what can go wrong, whose fault is it, and which code says so. The handler is then just the code that fills in that table.

## The table for ChurnOps

Our FastAPI service returns pipeline run history, the live pipeline status from Prefect Cloud, and churn predictions from the latest model.

| Endpoint | Purpose | Codes |
| --- | --- | --- |
| `GET /health` | Is the service up? | 200 |
| `GET /runs?limit=` | Run history, newest first | 200, 422 |
| `GET /runs/{run_id}` | One run's manifest and metrics | 200, 404 |
| `GET /pipeline/status` | Deployment and latest runs, read from Prefect Cloud | 200, 502, 503 |
| `POST /predict` | Churn probability for raw customer records | 200, 409, 422 |

Each code tells the caller what to do next:

- **404 Not Found**: that run id doesn't exist. *Fix the id.*
- **422 Unprocessable Content**: the body or query has the wrong shape, for example a missing field or `limit=-1`. *Fix your request.* FastAPI gives you this for free from pydantic models.
- **409 Conflict**: the request is fine, but the server isn't in a state to answer it: no model has been trained yet. *Run the pipeline, then retry.*
- **503 Service Unavailable**: we aren't configured to reach Prefect Cloud (no API key). *An operator has to fix the setup.*
- **502 Bad Gateway**: we called Prefect Cloud and *it* failed. *Not your fault and not ours. Retry later.*

The difference between 409 and 422 is what made it click for me. Both mean "you can't have this", but 422 means *change your request*, and 409 means *the same request will work later*.

```python
@app.post("/predict")
def predict(records: list[CustomerRecord]):      # bad shape -> 422, automatically
    bundle = latest_model()
    if bundle is None:
        raise HTTPException(409, "no trained model yet: run the pipeline first")
    return predict_records(bundle, records)
```

## The same idea on the client side

We also wrote a small **typed client** over the Prefect Cloud REST API, using `httpx` rather than the vendor SDK. Every call returns the same shape, and every failure raises one error type with the same fields:

```python
@dataclass(frozen=True)
class ApiResponse:
    status_code: int
    elapsed_ms: float
    method: str
    path: str
    data: Any

class ApiError(RuntimeError):
    def __init__(self, status_code, method, path, detail, elapsed_ms=0.0): ...
```

Three small choices made it pleasant to use:

1. **Every response has the same shape.** The report page and the Postman evidence read status and timing the same way for every call.
2. **A network failure is status 0**, not a separate exception type. Callers handle one error class.
3. **The secret never leaks.** The key goes only in the `Authorization` header. `__repr__` prints `api_key='***'`, and the key is scrubbed from error text before it's stored or logged.

## Test the failure paths on purpose

The Postman collection has 20 requests, and the negative ones matter as much as the happy ones: a wrong key must return **401**, an unknown flow id **404**, a malformed filter **422**. In the Python tests, `httpx.MockTransport` fakes each of those responses, so every branch is tested without touching the network.

## Use it anywhere

Before you write your next endpoint, write its table: the endpoint, its purpose, and every status code with one line on what the caller should do. If two failures share a code but need different reactions from the caller, split them. If a code has no clear "do this next", you probably don't need it.

**In one interview line:** *"I design an endpoint by its failure table first: 422 for a bad request, 404 for a missing resource, 409 when the server's state blocks it, 502 or 503 when a dependency fails. Callers then know whether to fix the input, wait, or escalate."*
