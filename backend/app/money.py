"""Currency + validation helpers. All money is integer paise (1 INR = 100 paise).
No floats are ever used for amounts; no LLM is involved in arithmetic."""
import math
import re
from datetime import date, datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))  # India has no DST, so a fixed offset is exact
MAX_AMOUNT_PAISE = 100_000_000  # ₹10,00,000 sanity ceiling
MAX_HOURS = 24
MIN_DATE = date(2020, 1, 1)
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")

LABEL = "Recorded outstanding balance"
DISCLAIMER = "Based only on entries made by the worker. Not verified and not legal proof of wages owed."


class ValidationFailed(ValueError):
    def __init__(self, field: str, message: str):
        super().__init__(message)
        self.field = field
        self.message = message


def today_ist() -> date:
    return datetime.now(IST).date()


def _indian_group(n: int) -> str:
    s = str(n)
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts + [tail])


def format_rupees(paise: int) -> str:
    sign = "-" if paise < 0 else ""
    rupees, rem = divmod(abs(paise), 100)
    return f"{sign}₹{_indian_group(rupees)}" + (f".{rem:02d}" if rem else "")


def validate_amount_paise(value, field="amount_paise", *, allow_none=False):
    if value is None:
        if allow_none:
            return None
        raise ValidationFailed(field, "Amount is required.")
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValidationFailed(field, "Amount must be a whole number of paise (integer).")
    if value <= 0:
        raise ValidationFailed(field, "Amount must be greater than zero.")
    if value > MAX_AMOUNT_PAISE:
        raise ValidationFailed(field, f"Amount is too large. Maximum is {format_rupees(MAX_AMOUNT_PAISE)}.")
    return value


def validate_hours(value, field="hours_worked") -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValidationFailed(field, "Hours must be a number.")
    if not math.isfinite(value):
        raise ValidationFailed(field, "Hours must be a valid number.")
    if value <= 0:
        raise ValidationFailed(field, "Hours must be greater than zero.")
    if value > MAX_HOURS:
        raise ValidationFailed(field, f"Hours cannot be more than {MAX_HOURS} in one record.")
    if abs(value * 100 - round(value * 100)) > 1e-6:
        raise ValidationFailed(field, "Hours can have at most 2 decimal places.")
    return float(value)


def validate_date(value, field="date") -> date:
    """None -> today in Asia/Kolkata (the caller must read the date back for confirmation)."""
    if value is None:
        return today_ist()
    if isinstance(value, datetime) or not isinstance(value, date):
        raise ValidationFailed(field, "Date is not valid. Use YYYY-MM-DD.")
    if value > today_ist():
        raise ValidationFailed(field, "Date cannot be in the future.")
    if value < MIN_DATE:
        raise ValidationFailed(field, f"Date cannot be before {MIN_DATE.isoformat()}.")
    return value


def validate_text(value, field, *, max_len, required=False) -> str:
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValidationFailed(field, "Must be text.")
    value = value.strip()
    if required and not value:
        raise ValidationFailed(field, "This field is required.")
    if len(value) > max_len:
        raise ValidationFailed(field, f"Too long (maximum {max_len} characters).")
    return value


def validate_request_id(value, field="client_request_id") -> str:
    if not isinstance(value, str) or not _REQUEST_ID_RE.match(value):
        raise ValidationFailed(field, "client_request_id must be 8-64 letters, digits, '-' or '_'.")
    return value


def validate_worker_id(value, field="worker_id") -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValidationFailed(field, "worker_id must be a positive integer.")
    return value


def compute_balance(total_agreed_paise: int, total_paid_paise: int, *,
                    work_count: int, payment_count: int) -> dict:
    """Recorded outstanding = confirmed agreed wages - confirmed payments (never negative)."""
    diff = total_agreed_paise - total_paid_paise
    if work_count == 0 and payment_count == 0:
        status = "no_records"
    elif total_agreed_paise == 0 and total_paid_paise == 0:
        status = "no_amounts"  # work logged but no wage recorded
    elif diff > 0:
        status = "outstanding"
    elif diff == 0:
        status = "settled"
    else:
        status = "overpaid"
    return {"balance_status": status,
            "outstanding_paise": max(diff, 0),
            "overpaid_paise": max(-diff, 0)}


def spoken_hi(status, agreed, paid, outstanding, overpaid, incomplete) -> str:
    f = format_rupees
    if status == "no_records":
        return "Abhi aapka koi kaam ya payment record nahi hai. Pehle apna kaam record karein."
    if status == "no_amounts":
        return (f"Aapke {incomplete} kaam record hain, lekin mazdoori ka amount record nahi hai. "
                "Isliye baaki paise nahi ginn sakte.")
    head = f"Aapki recorded mazdoori {f(agreed)} hai. {f(paid)} mile hain. "
    if status == "outstanding":
        text = head + f"{f(outstanding)} baaki hain."
    elif status == "settled":
        text = head + "Recorded hisaab se kuch baaki nahi hai."
    else:
        text = head + (f"Recorded payments mazdoori se {f(overpaid)} zyada hain. "
                       "Kripya apne records dobara dekh lein.")
    if incomplete:
        text += f" {incomplete} kaam entry mein mazdoori ka amount record nahi hai, wo hisaab mein shaamil nahi hai."
    return text
