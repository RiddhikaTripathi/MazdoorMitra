"""Request models. Strict types: no floats for money, no silent coercion, unknown fields rejected."""
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StrictFloat, field_validator

from . import money


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except money.ValidationFailed as e:
        raise ValueError(e.message) from None


class _Base(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("confirmed", check_fields=False)
    @classmethod
    def _must_confirm(cls, v):
        if v is not True:
            raise ValueError("Confirmation is required before saving. Nothing was saved.")
        return v


class WorkRecordIn(_Base):
    worker_id: StrictInt
    work_date: date | None = None  # omitted -> today (Asia/Kolkata); client reads it back for confirmation
    hours_worked: StrictInt | StrictFloat
    agreed_wage_paise: StrictInt | None  # required key; null = wage not provided (never assumed)
    description: str = Field(default="", max_length=200)
    raw_transcript: str = Field(min_length=1, max_length=1000)
    client_request_id: str
    confirmed: StrictBool

    @field_validator("hours_worked")
    @classmethod
    def _hours(cls, v):
        return _run(money.validate_hours, v)

    @field_validator("agreed_wage_paise")
    @classmethod
    def _wage(cls, v):
        return _run(money.validate_amount_paise, v, "agreed_wage_paise", allow_none=True)

    @field_validator("work_date")
    @classmethod
    def _date(cls, v):
        return None if v is None else _run(money.validate_date, v, "work_date")

    @field_validator("client_request_id")
    @classmethod
    def _rid(cls, v):
        return _run(money.validate_request_id, v)


class PaymentIn(_Base):
    worker_id: StrictInt
    payment_date: date | None = None
    amount_paise: StrictInt
    description: str = Field(default="", max_length=200)
    raw_transcript: str = Field(min_length=1, max_length=1000)
    client_request_id: str
    confirmed: StrictBool

    @field_validator("amount_paise")
    @classmethod
    def _amount(cls, v):
        return _run(money.validate_amount_paise, v, "amount_paise")

    @field_validator("payment_date")
    @classmethod
    def _date(cls, v):
        return None if v is None else _run(money.validate_date, v, "payment_date")

    @field_validator("client_request_id")
    @classmethod
    def _rid(cls, v):
        return _run(money.validate_request_id, v)
