"""SQLite connection, schema and demo-worker seed. Path comes from DATABASE_PATH (read on every call)."""
import os
import sqlite3
from pathlib import Path

DEMO_NAME = "Ramesh (demo)"
_NOW = "strftime('%Y-%m-%dT%H:%M:%SZ','now')"

SCHEMA = f"""
CREATE TABLE IF NOT EXISTS workers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  display_name TEXT NOT NULL,
  preferred_language TEXT NOT NULL DEFAULT 'hi-IN',
  created_at TEXT NOT NULL DEFAULT ({_NOW})
);
CREATE TABLE IF NOT EXISTS work_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_id INTEGER NOT NULL REFERENCES workers(id),
  work_date TEXT NOT NULL,
  hours_worked REAL NOT NULL CHECK (hours_worked > 0 AND hours_worked <= 24),
  agreed_wage_paise INTEGER CHECK (agreed_wage_paise IS NULL OR agreed_wage_paise > 0),
  description TEXT NOT NULL DEFAULT '',
  raw_transcript TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT ({_NOW}),
  client_request_id TEXT NOT NULL,
  UNIQUE (worker_id, client_request_id)
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_id INTEGER NOT NULL REFERENCES workers(id),
  payment_date TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  description TEXT NOT NULL DEFAULT '',
  raw_transcript TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT ({_NOW}),
  client_request_id TEXT NOT NULL,
  UNIQUE (worker_id, client_request_id)
);
CREATE INDEX IF NOT EXISTS idx_work_worker ON work_records(worker_id, confirmed);
CREATE INDEX IF NOT EXISTS idx_pay_worker ON payments(worker_id, confirmed);
"""


def db_path() -> str:
    return os.environ.get("DATABASE_PATH", "data/mazdoormitra.db")


def connect() -> sqlite3.Connection:
    path = db_path()
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10, check_same_thread=False)  # FastAPI may hop threads
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    conn = connect()
    try:
        conn.executescript(SCHEMA)
        conn.commit()
    finally:
        conn.close()


def get_or_create_demo_worker(conn: sqlite3.Connection) -> dict:
    row = conn.execute("SELECT * FROM workers WHERE display_name = ? ORDER BY id LIMIT 1", (DEMO_NAME,)).fetchone()
    if row is None:
        conn.execute("INSERT INTO workers (display_name, preferred_language) VALUES (?, 'hi-IN')", (DEMO_NAME,))
        conn.commit()
        row = conn.execute("SELECT * FROM workers WHERE display_name = ? ORDER BY id LIMIT 1", (DEMO_NAME,)).fetchone()
    return dict(row)
