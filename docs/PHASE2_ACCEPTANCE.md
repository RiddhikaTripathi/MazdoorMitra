# Phase 2 — Database, API, calculations: acceptance record

## What was built
| Area | File |
|---|---|
| Paise helpers, validation, balance + Hindi sentence | `backend/app/money.py` |
| SQLite schema, demo-worker seed (`DATABASE_PATH`) | `backend/app/db.py` |
| Business logic (stdlib only): create, summary, history, dedupe | `backend/app/services.py` |
| Strict request models | `backend/app/schemas.py` |
| Routes + friendly error handlers | `backend/app/main.py` |

Endpoints: `GET /api/health`, `GET /api/worker/demo`, `POST /api/work-records`, `POST /api/payments`,
`GET /api/summary/{worker_id}`, `GET /api/history/{worker_id}?limit=&order=`. (`/api/interpret` is Phase 4.)

## Design decisions (deviations/additions to flag)
- **Amounts are integer paise on the wire** (`agreed_wage_paise`, `amount_paise`); floats/strings/bools are rejected. 700 INR = `70000`.
- **Extra column `client_request_id`** (UNIQUE per worker) on both record tables = idempotency key. Same id again → `200` + `duplicate:true`, no second row; same id with different content → `409`. First save → `201`.
- **`confirmed` must be literally `true`** on both POST endpoints (else `422`, nothing saved). Unconfirmed rows can only be created through the service layer; they are ignored by summary and history.
- **Missing wage**: `agreed_wage_paise` is a required key that may be `null`. `null` is stored as NULL, never replaced by a guessed rate, counts 0 in totals, still counts as a workday, and is reported via `incomplete_wage_count` plus a spoken note. Omitting the key → `422`. Unknown fields (e.g. `daily_rate_paise`) → `422`.
- **Balance**: `outstanding_paise` is never negative. `balance_status` ∈ `no_records | no_amounts | outstanding | settled | overpaid`; overpayment is reported in `overpaid_paise` with "records dobara dekh lein" wording, never as money owed.
- **Dates**: omitted → today in Asia/Kolkata (fixed UTC+05:30, no tzdata dependency); future dates and dates before 2020 rejected. Hours: >0, ≤24, ≤2 decimals. Amount ceiling ₹10,00,000.
- `hours_worked` stays REAL as specified in the plan (hours are not currency).

## Acceptance criteria and status
| # | Criterion | Status |
|---|---|---|
| 1 | Currency stored as integer paise | ✅ schema + validators; tested |
| 2 | Only confirmed records count | ✅ `UnconfirmedTests` |
| 3 | Work/payment APIs validate input | ✅ service tests run; ⚠️ HTTP layer written, **not executed** |
| 4 | Summary: agreed, paid, outstanding | ✅ |
| 5 | Negative balance + empty records | ✅ `test_negative_balance...`, `test_no_records` |
| 6 | Missing wage never assumed | ✅ `MissingWageTests` |
| 7 | Duplicates prevented | ✅ `DuplicateTests` (incl. double-confirm) |
| 8 | ₹700−₹500=₹200; 2×₹700−₹500=₹900; multiple payments; no records; negative; unconfirmed; invalid amounts/hours | ✅ all in `tests/test_services.py`, `tests/test_money.py` |
| 9 | Phase 1 + Docker preserved | ✅ no Docker file changed; health route unchanged; ⚠️ Docker not run here |
| 10 | Persistence | ✅ file DB reopened in same process, re-`init_db`, and from a separate Python process |

## Test execution record (sandbox: no network, no Docker)
Run from `backend/`: `python3 -m unittest discover -s tests -t . -v`

- `py_compile` on every `app/*.py` and `tests/*.py`: **pass**
- `tests/test_money.py` + `tests/test_services.py`: **39 tests, all pass** (stdlib only)
- Manual two-process run: save work ₹700 + payment ₹500 + duplicate confirm → `201, 201, 200(duplicate)`; fresh process summary returns `20000` paise outstanding and the exact sentence `Aapki recorded mazdoori ₹700 hai. ₹500 mile hain. ₹200 baaki hain.`

**NOT executed (could not be run here):**
- `tests/test_api.py`, `tests/test_health.py` — need `fastapi`, `httpx`, `pytest` (skipped, not failed).
- `schemas.py` and `main.py` were only syntax-checked. They have never been imported, so pydantic strict-type behaviour, the error-handler output shape and the status codes (201/200/409/422/404) are **unverified**.
- `docker compose up --build` and the volume persistence path (`/data`).

**First thing to run on a networked machine:**
```
cd backend && python -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
pytest -v
```
Likeliest failure points if any: pydantic `StrictInt | StrictFloat` handling of `8` vs `8.0`, and the exact `422` message text in `test_invalid_payments_rejected_with_message`.
