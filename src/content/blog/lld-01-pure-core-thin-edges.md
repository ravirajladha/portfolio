---
title: LLD 1: Pure core, thin edges. Keep the framework at the door
date: 2026-11-28
tag: LLD
part: 1
minutes: 7
summary: My first real low-level design lesson, learned on a data pipeline. Business logic as plain functions, the framework in one thin file, and a rule about which layer may import which.
---

*This is Part 1 of an LLD series I'm writing as I learn. Each part is one idea I applied in a real project, written so you can use it anywhere: a Laravel app, a React frontend, a data pipeline or an ML service.*

**LLD** (low-level design) is the part of design that lives inside one service: which classes and functions exist, what each one promises, and who is allowed to call whom. System design draws boxes between services. LLD draws the lines inside one box.

## The project

For an M.Tech assignment our group built **ChurnOps**: a pipeline that downloads a telecom-churn dataset, cleans it, explores it, trains a model, and does all of that again every 2 minutes on Prefect Cloud (a workflow scheduler). It also has its own REST API. The code is public on [GitHub](https://github.com/ravirajladha/churnops-group80).

The tempting first version is one big file where every step is a `@task` and calls Prefect, pandas and the file system wherever it likes. It works on day one. It hurts on day three, when you want to test one step and have to start a scheduler to do it.

## The idea: a pure core with thin edges

Split the code into two kinds:

- **Core**: plain functions. Data in, result out. No framework import, no global state, no network.
- **Edges**: the thin layer that talks to the outside world: the scheduler, HTTP, the CLI. It calls the core and adds nothing clever.

In ChurnOps the core is `ingest`, `quality`, `preprocess`, `eda`, `charts` and `train`. The edge is `flow.py`, and it is **the only pipeline file that imports Prefect**.

```python
# preprocess.py (core): no Prefect, no files, no globals
def run_preprocess(df: pd.DataFrame, cfg: PipelineConfig) -> tuple[pd.DataFrame, pd.DataFrame, PreprocessResult]:
    ...  # duplicates -> impute -> cap outliers -> normalise; never mutates df

# flow.py (edge): wraps the core and adds retries, logging, scheduling
@task(name="preprocess")
def preprocess_task(df, cfg, run):
    clean, scaled, result = run_preprocess(df, cfg)
    get_run_logger().info("rows in %d, rows out %d", result.rows_in, result.rows_out)
    run.save_json("preprocess.json", result.to_dict())
    return clean, scaled, result
```

## Write the import rule down

A design only survives if it's written as a rule people can check. Ours is a list of layers, where a layer may import only from the layers above it:

1. `config`, `settings`, `runs`: configuration, secrets, run folders
2. the pure data functions
3. `flow.py`: Prefect tasks (the only pipeline file with `import prefect`)
4. `api/client.py`, `service.py`: HTTP in and out (never `import prefect`)
5. `cli.py`: the one entry point for humans

You can check this with a single `grep "import prefect"` in code review. That's the point: a rule you can grep for is a rule that holds.

## What it bought us

- **Fast tests.** 130 tests, and the core ones run in milliseconds on tiny made-up DataFrames. No scheduler, no cloud, no network.
- **A cheap way out.** If the course moves from Prefect to Airflow, one file changes. The cleaning, EDA and model code moves over unchanged.
- **Easier reviews.** A bug in the outlier numbers is in `preprocess.py`. A bug in the retries is in `flow.py`. You know where to look.

## Where else you've already seen this

If you come from web development you know this idea under other names:

| Here | In a web app |
| --- | --- |
| pure core functions | service / domain classes |
| `flow.py` edge | controller or route handler |
| "core never imports Prefect" | "domain never imports the HTTP framework" |
| the layer list | hexagonal / clean architecture, or ports and adapters |

A Laravel controller that only validates, calls `OrderService` and returns JSON is the same design. The framework sits at the door, and the business logic doesn't know it exists.

## Try it on your code

Pick one file where a framework call sits in the middle of business logic. Move the logic into a function that takes plain values and returns a plain result. Leave the framework call in the caller. Then write one test for the new function. If the test needs no mocks, you've done it right.

**In one interview line:** *"I keep business logic in plain, framework-free functions and put the framework in a thin outer layer, with a written import rule, so the core is fast to test and the framework is cheap to replace."*

Next: [Part 2, config is the contract](/blog/lld-02-config-is-the-contract).
