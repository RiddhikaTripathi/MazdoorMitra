"""Business logic. Framework-free (stdlib only) so it is fully testable. Money math is integer paise."""
import sqlite3

from . import money
from .money import ValidationFailed, format_rupees


class NotFound(Exception):
    pass


class Conflict(Exception):
    pass


class StorageError(Exception):
    pass


def get_worker(conn, worker_id) -> dict:
    money.validate_worker_id(worker_id)
    row = conn.execute("SELECT * FROM workers WHERE id = ?", (worker_id,)).fetchone()
    if row is None:
        raise NotFound(f"Worker {worker_id} not found.")
    return dict(row)


def _work_dict(r) -> dict:
    w = r["agreed_wage_paise"]
    return {"id": r["id"], "worker_id": r["worker_id"], "work_date": r["work_date"],
            "hours_worked": r["hours_worked"], "agreed_wage_paise": w,
            "agreed_wage_display": format_rupees(w) if w is not None else None,
            "description": r["description"], "raw_transcript": r["raw_transcript"],
            "confirmed": bool(r["confirmed"]), "created_at": r["created_at"],
            "client_request_id": r["client_request_id"]}


def _pay_dict(r) -> dict:
    return {"id": r["id"], "worker_id": r["worker_id"], "payment_date": r["payment_date"],
            "amount_paise": r["amount_paise"], "amount_display": format_rupees(r["amount_paise"]),
            "description": r["description"], "raw_transcript": r["raw_transcript"],
            "confirmed": bool(r["confirmed"]), "created_at": r["created_at"],
            "client_request_id": r["client_request_id"]}


def _save(conn, table, worker_id, request_id, sql, params, same, to_dict):
    """Insert once. Same request id again -> return the existing row (duplicate), never a 2nd row.
    Returns (record, created). Raises StorageError unless the commit really succeeded."""
    lookup = f"SELECT * FROM {table} WHERE worker_id = ? AND client_request_id = ?"

    def existing_result(row):
        if same(row):
            return to_dict(row), False
        raise Conflict("This client_request_id was already used for a different entry. Nothing new was saved.")

    row = conn.execute(lookup, (worker_id, request_id)).fetchone()
    if row is not None:
        return existing_result(row)
    try:
        cur = conn.execute(sql, params)
        conn.commit()
        new_id = cur.lastrowid
    except sqlite3.IntegrityError:
        conn.rollback()
        row = conn.execute(lookup, (worker_id, request_id)).fetchone()  # lost a race to a twin request
        if row is not None:
            return existing_result(row)
        raise StorageError("Could not save. Nothing was saved.")
    except sqlite3.Error:
        conn.rollback()
        raise StorageError("Could not save. Nothing was saved.")
    return to_dict(conn.execute(f"SELECT * FROM {table} WHERE id = ?", (new_id,)).fetchone()), True


def create_work_record(conn, *, worker_id, hours_worked, agreed_wage_paise, raw_transcript,
                       client_request_id, work_date=None, description="", confirmed=True):
    """agreed_wage_paise is the TOTAL agreed for this record (never a daily rate).
    None = wage not provided: stored as NULL, excluded from totals, reported as incomplete."""
    money.validate_worker_id(worker_id)
    hours = money.validate_hours(hours_worked)
    wage = money.validate_amount_paise(agreed_wage_paise, "agreed_wage_paise", allow_none=True)
    day = money.validate_date(work_date, "work_date")
    desc = money.validate_text(description, "description", max_len=200)
    raw = money.validate_text(raw_transcript, "raw_transcript", max_len=1000, required=True)
    rid = money.validate_request_id(client_request_id)
    if not isinstance(confirmed, bool):
        raise ValidationFailed("confirmed", "confirmed must be true or false.")
    get_worker(conn, worker_id)
    return _save(
        conn, "work_records", worker_id, rid,
        "INSERT INTO work_records (worker_id, work_date, hours_worked, agreed_wage_paise, description,"
        " raw_transcript, confirmed, client_request_id) VALUES (?,?,?,?,?,?,?,?)",
        (worker_id, day.isoformat(), hours, wage, desc, raw, int(confirmed), rid),
        lambda r: r["work_date"] == day.isoformat() and r["hours_worked"] == hours and r["agreed_wage_paise"] == wage,
        _work_dict)


def create_payment(conn, *, worker_id, amount_paise, raw_transcript, client_request_id,
                   payment_date=None, description="", confirmed=True):
    money.validate_worker_id(worker_id)
    amount = money.validate_amount_paise(amount_paise, "amount_paise")
    day = money.validate_date(payment_date, "payment_date")
    desc = money.validate_text(description, "description", max_len=200)
    raw = money.validate_text(raw_transcript, "raw_transcript", max_len=1000, required=True)
    rid = money.validate_request_id(client_request_id)
    if not isinstance(confirmed, bool):
        raise ValidationFailed("confirmed", "confirmed must be true or false.")
    get_worker(conn, worker_id)
    return _save(
        conn, "payments", worker_id, rid,
        "INSERT INTO payments (worker_id, payment_date, amount_paise, description, raw_transcript,"
        " confirmed, client_request_id) VALUES (?,?,?,?,?,?,?)",
        (worker_id, day.isoformat(), amount, desc, raw, int(confirmed), rid),
        lambda r: r["payment_date"] == day.isoformat() and r["amount_paise"] == amount,
        _pay_dict)


def get_summary(conn, worker_id) -> dict:
    get_worker(conn, worker_id)
    w = conn.execute(
        "SELECT COUNT(*) AS n, COALESCE(SUM(agreed_wage_paise), 0) AS total,"
        " COUNT(DISTINCT work_date) AS days,"
        " COALESCE(SUM(CASE WHEN agreed_wage_paise IS NULL THEN 1 ELSE 0 END), 0) AS incomplete"
        " FROM work_records WHERE worker_id = ? AND confirmed = 1", (worker_id,)).fetchone()
    p = conn.execute(
        "SELECT COUNT(*) AS n, COALESCE(SUM(amount_paise), 0) AS total"
        " FROM payments WHERE worker_id = ? AND confirmed = 1", (worker_id,)).fetchone()
    agreed, paid = int(w["total"]), int(p["total"])
    bal = money.compute_balance(agreed, paid, work_count=w["n"], payment_count=p["n"])
    f = format_rupees
    return {
        "worker_id": worker_id, "currency": "INR",
        "label": money.LABEL, "disclaimer": money.DISCLAIMER,
        "total_agreed_paise": agreed, "total_paid_paise": paid,
        "outstanding_paise": bal["outstanding_paise"], "overpaid_paise": bal["overpaid_paise"],
        "balance_status": bal["balance_status"],
        "workdays": w["days"], "work_record_count": w["n"], "payment_count": p["n"],
        "incomplete_wage_count": w["incomplete"],
        "display": {"total_agreed": f(agreed), "total_paid": f(paid),
                    "outstanding": f(bal["outstanding_paise"]), "overpaid": f(bal["overpaid_paise"])},
        "spoken_hi": money.spoken_hi(bal["balance_status"], agreed, paid, bal["outstanding_paise"],
                                     bal["overpaid_paise"], w["incomplete"]),
    }


def get_history(conn, worker_id, limit=50, order="desc") -> dict:
    get_worker(conn, worker_id)
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 200:
        raise ValidationFailed("limit", "limit must be between 1 and 200.")
    if order not in ("asc", "desc"):
        raise ValidationFailed("order", "order must be 'asc' or 'desc'.")
    rows = conn.execute(
        "SELECT 'work' AS type, id, work_date AS date, hours_worked, agreed_wage_paise AS amount_paise,"
        " description, raw_transcript, created_at FROM work_records WHERE worker_id = ? AND confirmed = 1"
        " UNION ALL "
        "SELECT 'payment', id, payment_date, NULL, amount_paise, description, raw_transcript, created_at"
        " FROM payments WHERE worker_id = ? AND confirmed = 1"
        f" ORDER BY date {order.upper()}, created_at {order.upper()}, id {order.upper()} LIMIT ?",
        (worker_id, worker_id, limit)).fetchall()
    items = []
    for r in rows:
        d = dict(r)
        d["amount_display"] = format_rupees(d["amount_paise"]) if d["amount_paise"] is not None else None
        items.append(d)
    return {"worker_id": worker_id, "order": order, "items": items}


def save_work_response(conn, **fields):
    record, created = create_work_record(conn, **fields)
    return ({"saved": True, "duplicate": not created, "record": record,
             "summary": get_summary(conn, record["worker_id"])}, 201 if created else 200)


def save_payment_response(conn, **fields):
    record, created = create_payment(conn, **fields)
    return ({"saved": True, "duplicate": not created, "record": record,
             "summary": get_summary(conn, record["worker_id"])}, 201 if created else 200)
