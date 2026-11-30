"""MazdoorMitra API. Serves the built React app when STATIC_DIR exists."""
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, Query, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import db, services as svc
from .money import ValidationFailed
from .schemas import PaymentIn, WorkRecordIn

STATIC_DIR = Path(os.environ.get("STATIC_DIR", Path(__file__).resolve().parents[2] / "frontend" / "dist"))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    conn = db.connect()
    try:
        db.get_or_create_demo_worker(conn)
    finally:
        conn.close()
    yield


app = FastAPI(title="MazdoorMitra", version="0.2.0", lifespan=lifespan)


def get_conn():
    conn = db.connect()
    try:
        yield conn
    finally:
        conn.close()


def _err(status: int, detail: str, errors=None) -> JSONResponse:
    return JSONResponse(status_code=status, content={"detail": detail, "errors": errors or []})


@app.exception_handler(ValidationFailed)
async def _validation_failed(_req, exc: ValidationFailed):
    return _err(422, f"{exc.field}: {exc.message}", [{"field": exc.field, "message": exc.message}])


@app.exception_handler(RequestValidationError)
async def _request_invalid(_req, exc: RequestValidationError):
    errors = []
    for e in exc.errors():
        field = ".".join(str(p) for p in e["loc"] if p not in ("body", "query", "path")) or "request"
        msg = "This field is required." if e["type"] == "missing" else e["msg"].removeprefix("Value error, ")
        errors.append({"field": field, "message": msg})
    detail = f"{errors[0]['field']}: {errors[0]['message']}" if errors else "Invalid request."
    return _err(422, detail + " Nothing was saved.", errors)


@app.exception_handler(svc.NotFound)
async def _not_found(_req, exc):
    return _err(404, str(exc))


@app.exception_handler(svc.Conflict)
async def _conflict(_req, exc):
    return _err(409, str(exc))


@app.exception_handler(svc.StorageError)
async def _storage(_req, exc):
    return _err(500, str(exc))


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "service": "mazdoormitra"}


@app.get("/api/worker/demo")
def demo_worker(conn=Depends(get_conn)) -> dict:
    return db.get_or_create_demo_worker(conn)


@app.post("/api/work-records")
def create_work(body: WorkRecordIn, response: Response, conn=Depends(get_conn)) -> dict:
    result, status = svc.save_work_response(conn, **body.model_dump())
    response.status_code = status
    return result


@app.post("/api/payments")
def create_payment(body: PaymentIn, response: Response, conn=Depends(get_conn)) -> dict:
    result, status = svc.save_payment_response(conn, **body.model_dump())
    response.status_code = status
    return result


@app.get("/api/summary/{worker_id}")
def summary(worker_id: int, conn=Depends(get_conn)) -> dict:
    return svc.get_summary(conn, worker_id)


@app.get("/api/history/{worker_id}")
def history(worker_id: int, limit: int = Query(50, ge=1, le=200),
            order: Literal["asc", "desc"] = "desc", conn=Depends(get_conn)) -> dict:
    return svc.get_history(conn, worker_id, limit, order)


# --- static frontend (registered last so it never shadows /api) ---
if (STATIC_DIR / "index.html").exists():
    if (STATIC_DIR / "assets").exists():
        app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = (STATIC_DIR / path).resolve()
        if path and candidate.is_file() and STATIC_DIR.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")
