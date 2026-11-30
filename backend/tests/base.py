import os
import tempfile
import unittest
import uuid

from app import db, money, services as svc


class DBTestCase(unittest.TestCase):
    """Fresh file-based SQLite DB + demo worker per test."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self._tmp.name, "test.db")
        self._old = os.environ.get("DATABASE_PATH")
        os.environ["DATABASE_PATH"] = self.db_path
        db.init_db()
        self.conn = db.connect()
        self.wid = db.get_or_create_demo_worker(self.conn)["id"]

    def tearDown(self):
        self.conn.close()
        if self._old is None:
            os.environ.pop("DATABASE_PATH", None)
        else:
            os.environ["DATABASE_PATH"] = self._old
        self._tmp.cleanup()

    def work(self, wage=70000, hours=8, day=None, confirmed=True, worker_id=None, rid=None, **kw):
        return svc.create_work_record(
            self.conn, worker_id=worker_id or self.wid, hours_worked=hours, agreed_wage_paise=wage,
            work_date=day, raw_transcript="aaj 8 ghante kaam kiya", confirmed=confirmed,
            client_request_id=rid or uuid.uuid4().hex, **kw)

    def pay(self, amount=50000, day=None, confirmed=True, worker_id=None, rid=None, **kw):
        return svc.create_payment(
            self.conn, worker_id=worker_id or self.wid, amount_paise=amount, payment_date=day,
            raw_transcript="thekedar ne paise diye", confirmed=confirmed,
            client_request_id=rid or uuid.uuid4().hex, **kw)

    def count(self, table):
        return self.conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]

    def summary(self, worker_id=None):
        return svc.get_summary(self.conn, worker_id or self.wid)

    @staticmethod
    def day(offset=0):
        from datetime import timedelta
        return money.today_ist() - timedelta(days=offset)
