---
title: LLD 2: Config is the contract. Make the next change a one-file edit
date: 2026-11-29
tag: LLD
part: 2
minutes: 6
summary: How one validated YAML file made our pipeline dataset-agnostic, why config should fail loudly at startup, and how to decide what belongs in config versus code.
---

*Part 2 of my LLD series. [Part 1](/blog/lld-01-pure-core-thin-edges) split the code into a pure core and thin edges. This part is about the values that core runs on.*

## The problem: names scattered everywhere

A data pipeline is full of names: the id column, the target column, which columns are numbers and which are categories, the bin edges for "tenure", the outlier factor. In a first draft these end up as string literals in five files. Then the group says "let's use a different dataset", and you go hunting for every `"TotalCharges"`.

## The idea: one file holds every name and number

In ChurnOps, `configs/pipeline.yaml` is **the only place column names live**. The code asks for roles, not names: "the target", "the numeric columns".

```yaml
dataset:
  id_column: customerID
  target: Churn
  positive_label: "Yes"
  numeric: [tenure, MonthlyCharges, TotalCharges]
  categorical: [gender, Contract, PaymentMethod]   # trimmed
preprocess:
  impute: median      # median | mean
  outliers: iqr_clip  # iqr_clip | none
  iqr_factor: 1.5
model:
  algorithm: logistic_regression   # logistic_regression | random_forest
```

```python
# core code asks for roles, never for names
for col in cfg.dataset.numeric:
    df[col] = df[col].fillna(fill[col])
```

Swapping the dataset is now a config edit plus a new business write-up. No code changes.

## Validate it like an API request

Config is input, and input gets validated. We load the YAML into **pydantic** models (typed classes that check their values when they're created), so a typo fails at startup and names the bad key, instead of breaking twenty minutes into a run:

```python
class PreprocessConfig(BaseModel):
    impute: Literal["median", "mean"]
    normalise: Literal["minmax", "zscore"]
    outliers: Literal["iqr_clip", "none"] = "iqr_clip"
    iqr_factor: float = 1.5
```

`Literal[...]` is the useful part. It turns a free-text setting into a short menu, so `impute: medain` is rejected before anything runs.

## Config versus code: a simple test

Not everything belongs in YAML. I use this rule:

- **Config**: a *value*, or a *choice from a fixed menu*, that changes between environments or datasets. Column names, thresholds, the schedule interval, which of two algorithms to use.
- **Code**: *behaviour*. How to cap outliers, how to encode a category. If a new setting would need an `if` with new logic behind it, that's code.
- **Secrets**: neither. They go in `.env` (git-ignored), read by `pydantic-settings`. Our `doctor` command prints only whether a key is *set*, never the key itself.

## Every decision gets a "revisit if"

The spec has a decision table. Each row says what we chose, why, and **what would make us change it**. For example: *model = logistic regression; revisit if the grader wants a different algorithm, then set `model.algorithm: random_forest`.* When a decision comes with a "revisit if", you've already planned the next change, and you've made it a one-line edit.

## Where else this shows up

| Here | Elsewhere |
| --- | --- |
| `pipeline.yaml` | `.env` + `config/*.php` in Laravel, `appsettings.json` in .NET |
| pydantic config models | Zod schemas for env vars, Spring `@ConfigurationProperties` |
| `Literal` menus | enums instead of magic strings |
| "revisit if" column | ADRs (architecture decision records) |

**In one interview line:** *"I put every dataset- or environment-specific value in one validated config file that fails fast at startup, keep behaviour in code and secrets in the environment, so the likely next change is a one-file edit."*

Next: [Part 3, design an API by its status codes](/blog/lld-03-api-by-status-codes).
