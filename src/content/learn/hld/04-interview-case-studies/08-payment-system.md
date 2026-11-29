---
title: Payment system (Razorpay, UPI)
summary: Design a payment gateway: payment intents with a strict state machine, idempotency keys so retries never charge twice, a double-entry ledger that always balances, signed webhooks to merchants, and daily reconciliation against the bank's files.
minutes: 13
level: Advanced
---

## In one line

A payment system is **a state machine around an unreliable outside world** (banks, UPI, card networks), made safe by idempotency on every call, a double-entry ledger as the source of truth, and reconciliation that assumes something went wrong until the bank's file proves otherwise.

## Requirements

I picture a busy chartered accountant's office. Every rupee that comes in or goes out is written twice in the books, once as a debit and once as a credit, so the columns always balance. Clients call to ask "did my payment go through?" and the clerk never answers from memory, only from the ledger. At month end the clerk ticks every line against the bank statement. A payment gateway is that office, running 1,000 times a second.

Functional:

- A merchant creates a payment (an order for Rs 500), the customer pays by UPI or card.
- The merchant learns the final status: by API call and by webhook.
- Refunds, full or partial.
- Settlement: merchants get their money (minus fees) on a schedule, usually T+1 (one day after).

Non-functional:

- **Never charge twice, never lose a payment.** Correctness beats latency.
- Every state change auditable for years (regulators, disputes).
- High availability at checkout; a few seconds of extra latency is acceptable, a wrong balance is not.
- Amounts stored as integers in paise, never floats.

Out of scope: card vault and PCI details, fraud and risk scoring, the NPCI and bank internals, currency conversion.

## Estimates

- 10 million payments a day: 10,000,000 / 86,400 = about 115 payments/s average.
- Festive sale peak at 10x: about 1,200 payments/s.
- Each payment touches the API 3 to 5 times (create, status checks, webhook), plus bank callbacks: about 5,000 to 6,000 requests/s at peak.
- Ledger: about 4 entry lines per payment (capture, fee, later settlement and payout): 40 million rows a day x 200 B = 8 GB/day, about 3 TB a year.

These numbers are modest. **The hard part is correctness, not scale**, so a well-indexed, sharded PostgreSQL is a sensible core ([SQL vs NoSQL](/learn/hld/02-building-blocks/04-sql-vs-nosql)).

## API

```text
POST /payments
  Idempotency-Key: 7f3c-...            (required)
  {merchant_id, order_ref, amount_paise: 50000, currency: INR, method: upi}
  -> {payment_id, status: CREATED, upi_intent_url}

GET  /payments/{id}                    -> {status, amount_paise, method, failure_reason}
POST /payments/{id}/refunds            Idempotency-Key, {amount_paise}
POST <merchant webhook url>            {event: payment.captured, payment_id, ...}
     X-Signature: HMAC-SHA256(body, merchant_secret)
```

## Data model

| Table | Key columns | Notes |
|-------|-------------|-------|
| `payments` | id, merchant_id, order_ref, amount_paise, status, version, created_at | One row per intent; status only moves forward |
| `payment_attempts` | id, payment_id, provider, provider_ref, status | A payment can have several attempts (UPI failed, card succeeded) |
| `idempotency_keys` | (merchant_id, key), request_hash, response, expires_at | Unique constraint is the whole trick |
| `ledger_entries` | id, txn_id, account, amount_paise (+/-), created_at | Append-only, never updated |
| `webhook_deliveries` | id, merchant_id, event_id, attempts, next_retry_at, status | Outbox for at-least-once delivery |

All of these are sharded by `merchant_id`, so one merchant's payments, keys and entries live together and a transaction never spans shards ([sharding](/learn/hld/02-building-blocks/06-sharding)).

## High-level design

```text
 Merchant server ──► API gateway (auth, rate limit) ──► Payment service ──► PostgreSQL
                                                          │   (payments, keys,
 Customer app ◄── UPI intent / card page ─────────────────┤    ledger, outbox)
                                                          ▼
                                                   Provider adapters
                                               (UPI PSP bank, card acquirer)
                                                          │  async callback
                                                          ▼
                                                   Callback handler ──► Payment service
                                                          │
                     outbox relay ──► Kafka ──► Webhook workers ──► Merchant webhook
                                            └──► Settlement, analytics
 Bank settlement files (daily) ──► Reconciliation job ──► mismatches queue (ops team)
```

Walkthrough:

1. The merchant's server creates a payment with an idempotency key. The service stores the row as `CREATED` and returns a UPI intent link.
2. The customer approves in their UPI app. The bank's answer arrives later as a callback, which can be slow, duplicated, or missing.
3. The callback handler moves the payment to `CAPTURED` or `FAILED` with a conditional update, writes ledger entries, and writes an outbox row, **all in one database transaction**.
4. An outbox relay publishes the event to Kafka; webhook workers deliver it to the merchant with retries.
5. Every night, the reconciliation job compares my ledger with the bank's settlement file.

## Deep dives

### 1. Idempotency: the retry that must not charge twice

The merchant's call times out. Did the payment get created? They do not know, so they retry. Without protection, that is two payments. With an **idempotency key**, the first request inserts `(merchant_id, key)` under a unique constraint; any retry with the same key finds the row and gets the stored response back instead of doing the work again. If the same key arrives with a different body (`request_hash` mismatch), I return an error, because that is a client bug. Keys expire after 24 hours or so. The full pattern is in [idempotency, retries and timeouts](/learn/hld/03-architecture-patterns/05-idempotency-retries-timeouts).

The same rule applies on the other side: every call I make to a bank carries my attempt id, and bank callbacks are deduplicated by `provider_ref`. The state machine helps too: `UPDATE payments SET status='CAPTURED' WHERE id=:id AND status='CREATED'` succeeds once; a duplicate callback updates zero rows.

### 2. The double-entry ledger

Never store "balance" as a number I keep editing. Store **movements**, where every transaction's lines sum to zero: money leaves one account and arrives in others. A balance is then the sum of that account's lines, and the whole book always sums to zero, which is a free correctness check. A small sketch:

```python
from dataclasses import dataclass, field


@dataclass
class Ledger:
    entries: list[tuple[str, str, int]] = field(default_factory=list)  # (txn, account, paise)
    seen_keys: dict[str, str] = field(default_factory=dict)  # idempotency key -> txn id

    def post(self, idem_key: str, txn_id: str, lines: list[tuple[str, int]]) -> str:
        if idem_key in self.seen_keys:
            return self.seen_keys[idem_key]  # retry: same answer, no new money
        if sum(amount for _, amount in lines) != 0:
            raise ValueError("debits and credits must cancel out")
        for account, amount in lines:
            self.entries.append((txn_id, account, amount))
        self.seen_keys[idem_key] = txn_id
        return txn_id

    def balance(self, account: str) -> int:
        return sum(amt for _, acc, amt in self.entries if acc == account)


if __name__ == "__main__":
    ledger = Ledger()
    capture = [("customer_upi", -50000), ("merchant_payable", 49000), ("fee_revenue", 1000)]
    ledger.post("order-881-capture", "txn_1", capture)
    ledger.post("order-881-capture", "txn_1", capture)  # client retried after a timeout
    print(ledger.balance("merchant_payable"))  # 49000, not 98000
    print(sum(amt for _, _, amt in ledger.entries))  # 0: the books balance
    try:
        ledger.post("order-882", "txn_2", [("customer_upi", -100), ("merchant_payable", 90)])
    except ValueError as err:
        print("rejected:", err)
```

A Rs 500 capture becomes three lines: -50,000 paise from the customer side, +49,000 owed to the merchant, +1,000 fee. Entries are append-only; a refund is new entries in the opposite direction, never an edit. For hot accounts (the gateway's own fee account gets a line on every payment) I keep cached balances that are updated in the same transaction, or split the account into sub-accounts to avoid one locked row.

### 3. Webhooks and reconciliation

Webhooks are **at-least-once**: the outbox row guarantees the event is not lost if the service crashes after committing, and the worker retries with exponential backoff (1 min, 5 min, 30 min, ... up to a day). Merchants must deduplicate by `event_id`, and they verify the HMAC signature so nobody can fake a "payment captured" call. Because webhooks can arrive late, I also tell merchants to call `GET /payments/{id}` before shipping.

The worst UPI case is the unknown: the bank neither confirmed nor failed in time. I mark the attempt `PENDING`, poll the provider's status API on a schedule, and never show the customer "failed" while their money may have left. Reconciliation is the final net: parse the bank's daily settlement file, match each line to a ledger entry by `provider_ref` and amount, and push every mismatch (money in the file but not in my books, or the reverse) to a queue for the operations team and for auto-refund rules.

## Bottlenecks and trade-offs

| Decision | Gain | Cost |
|----------|------|------|
| Strong consistency (PostgreSQL, one shard per merchant) | Simple, correct transactions | Cross-merchant reports need a separate analytics copy |
| Outbox instead of publishing directly | No lost events on crash | Extra table and relay process; a few hundred ms delay |
| Append-only ledger | Full audit trail, easy recovery | Balances need computing or caching |
| Async provider callbacks | Checkout does not block on slow banks | `PENDING` states, polling, customer confusion |
| Sagas for refunds and payouts | No distributed lock across bank and my DB | Compensating steps to design ([sagas](/learn/hld/03-architecture-patterns/04-distributed-transactions-and-sagas)) |

The real bottleneck at a sale is usually a provider, not my database: one bank's UPI success rate drops. I track success rate per bank and route new attempts away from a degraded one, with a circuit breaker (stop calling a failing dependency for a short cool-off) on each adapter.

## Interview angle

*"I treat each payment as a state machine stored in PostgreSQL, sharded by merchant. Creation requires an idempotency key with a unique constraint, so client retries return the first response instead of charging twice, and bank callbacks are deduplicated by provider reference plus a conditional status update. Money is recorded in an append-only double-entry ledger in paise, where every transaction sums to zero, so balances are derived and auditable. The status change, ledger lines and an outbox row commit in one transaction; the outbox feeds Kafka and signed, retried webhooks. Since banks can be slow or silent, I keep a pending state with status polling, and a daily reconciliation job matches my ledger against the bank's settlement file."*

**Follow-up:** "Why not just update a balance column?"
An update loses history: if a bug or a duplicate callback changes it, I cannot tell what happened or fix it. With append-only entries I can replay, audit, and find the exact bad line, and the sum-to-zero rule catches mistakes as they are written.
