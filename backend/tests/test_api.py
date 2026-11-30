"""HTTP-level tests (FastAPI TestClient). Need `pip install -r requirements-dev.txt`."""
import unittest

try:
    import fastapi, httpx, pytest  # noqa: F401
except ImportError as e:  # lets `unittest discover` skip cleanly when dev deps are absent
    raise unittest.SkipTest(f"API tests need dev dependencies: {e}")

import uuid
from datetime import timedelta

from fastapi.testclient import TestClient

from app import money


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "api.db"))
    from app.main import app
    with TestClient(app) as c:
        yield c


def work_body(wid, **over):
    b = {"worker_id": wid, "hours_worked": 8, "agreed_wage_paise": 70000, "raw_transcript": "aaj 8 ghante kaam",
         "client_request_id": uuid.uuid4().hex, "confirmed": True}
    b.update(over)
    return b


def pay_body(wid, **over):
    b = {"worker_id": wid, "amount_paise": 50000, "raw_transcript": "thekedar ne 500 diye",
         "client_request_id": uuid.uuid4().hex, "confirmed": True}
    b.update(over)
    return b


def wid_of(client):
    return client.get("/api/worker/demo").json()["id"]


def test_health_and_demo_worker(client):
    assert client.get("/api/health").json()["status"] == "ok"
    w = client.get("/api/worker/demo").json()
    assert w["preferred_language"] == "hi-IN" and client.get("/api/worker/demo").json()["id"] == w["id"]


def test_end_to_end_balance_is_200(client):
    wid = wid_of(client)
    r = client.post("/api/work-records", json=work_body(wid))
    assert r.status_code == 201 and r.json()["saved"] is True
    r = client.post("/api/payments", json=pay_body(wid))
    assert r.status_code == 201
    s = client.get(f"/api/summary/{wid}").json()
    assert s["outstanding_paise"] == 20000 and s["display"]["outstanding"] == "₹200"
    assert s["spoken_hi"] == "Aapki recorded mazdoori ₹700 hai. ₹500 mile hain. ₹200 baaki hain."
    h = client.get(f"/api/history/{wid}").json()["items"]
    assert {i["type"] for i in h} == {"work", "payment"}


def test_duplicate_confirm_returns_200_and_saves_once(client):
    wid = wid_of(client)
    body = pay_body(wid, client_request_id="dup-request-001")
    assert client.post("/api/payments", json=body).status_code == 201
    again = client.post("/api/payments", json=body)
    assert again.status_code == 200 and again.json()["duplicate"] is True
    assert client.get(f"/api/summary/{wid}").json()["payment_count"] == 1
    assert client.post("/api/payments", json={**body, "amount_paise": 99900}).status_code == 409


def test_confirmation_is_mandatory(client):
    wid = wid_of(client)
    for c in (False, None, "yes"):
        assert client.post("/api/payments", json=pay_body(wid, confirmed=c)).status_code == 422
    body = pay_body(wid)
    del body["confirmed"]
    assert client.post("/api/payments", json=body).status_code == 422
    assert client.get(f"/api/summary/{wid}").json()["balance_status"] == "no_records"


@pytest.mark.parametrize("over", [{"amount_paise": 0}, {"amount_paise": -5}, {"amount_paise": 5.5},
                                  {"amount_paise": "500"}, {"amount_paise": True},
                                  {"payment_date": "2999-01-01"}, {"payment_date": "not-a-date"},
                                  {"raw_transcript": ""}, {"client_request_id": "x"}, {"rupees": 5}])
def test_invalid_payments_rejected_with_message(client, over):
    wid = wid_of(client)
    r = client.post("/api/payments", json=pay_body(wid, **over))
    assert r.status_code == 422
    assert r.json()["errors"], r.json()
    assert r.json()["detail"]
    assert client.get(f"/api/summary/{wid}").json()["payment_count"] == 0


@pytest.mark.parametrize("over", [{"hours_worked": 0}, {"hours_worked": 25}, {"hours_worked": -1},
                                  {"hours_worked": "8"}, {"agreed_wage_paise": 0}, {"agreed_wage_paise": -1},
                                  {"daily_rate_paise": 70000}])
def test_invalid_work_records_rejected(client, over):
    wid = wid_of(client)
    assert client.post("/api/work-records", json=work_body(wid, **over)).status_code == 422
    assert client.get(f"/api/summary/{wid}").json()["work_record_count"] == 0


def test_missing_wage_must_be_explicit_null(client):
    wid = wid_of(client)
    body = work_body(wid)
    del body["agreed_wage_paise"]
    assert client.post("/api/work-records", json=body).status_code == 422       # omission != null
    r = client.post("/api/work-records", json=work_body(wid, agreed_wage_paise=None))
    assert r.status_code == 201 and r.json()["record"]["agreed_wage_paise"] is None
    s = client.get(f"/api/summary/{wid}").json()
    assert s["incomplete_wage_count"] == 1 and s["total_agreed_paise"] == 0


def test_unknown_worker_404_and_no_records_summary(client):
    assert client.get("/api/summary/9999").status_code == 404
    assert client.get("/api/history/9999").status_code == 404
    assert client.post("/api/payments", json=pay_body(9999)).status_code == 404
    s = client.get(f"/api/summary/{wid_of(client)}").json()
    assert s["balance_status"] == "no_records" and s["spoken_hi"].startswith("Abhi aapka koi kaam")


def test_history_query_validation(client):
    wid = wid_of(client)
    assert client.get(f"/api/history/{wid}?limit=0").status_code == 422
    assert client.get(f"/api/history/{wid}?order=weird").status_code == 422
    assert client.get(f"/api/history/{wid}?limit=5&order=asc").status_code == 200


def test_persistence_across_app_restart(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "persist.db"))
    from app.main import app
    with TestClient(app) as c1:
        wid = wid_of(c1)
        c1.post("/api/work-records", json=work_body(wid))
    with TestClient(app) as c2:                       # "restart": new lifespan, same DB file
        assert c2.get(f"/api/summary/{wid}").json()["total_agreed_paise"] == 70000
