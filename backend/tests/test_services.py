import os
import sqlite3
import subprocess
import sys
import unittest
from pathlib import Path

from app import db, money, services as svc
from app.money import ValidationFailed as VF
from tests.base import DBTestCase


class BalanceScenarios(DBTestCase):
    def test_one_work_one_payment_is_200(self):
        self.work(70000)
        self.pay(50000)
        s = self.summary()
        self.assertEqual((s["total_agreed_paise"], s["total_paid_paise"], s["outstanding_paise"]),
                         (70000, 50000, 20000))
        self.assertEqual(s["balance_status"], "outstanding")
        self.assertEqual(s["display"]["outstanding"], "₹200")
        self.assertEqual(s["spoken_hi"], "Aapki recorded mazdoori ₹700 hai. ₹500 mile hain. ₹200 baaki hain.")
        self.assertEqual(s["label"], "Recorded outstanding balance")

    def test_two_work_entries_one_payment_is_900(self):
        self.work(70000, day=self.day(1))
        self.work(70000, day=self.day(0))
        self.pay(50000)
        s = self.summary()
        self.assertEqual(s["total_agreed_paise"], 140000)
        self.assertEqual(s["outstanding_paise"], 90000)
        self.assertEqual(s["display"]["outstanding"], "₹900")
        self.assertEqual(s["workdays"], 2)

    def test_multiple_payments(self):
        self.work(70000)
        for amt in (20000, 15050, 5000):
            self.pay(amt)
        s = self.summary()
        self.assertEqual(s["total_paid_paise"], 40050)
        self.assertEqual(s["outstanding_paise"], 29950)
        self.assertEqual(s["payment_count"], 3)
        self.assertEqual(s["display"]["outstanding"], "₹299.50")

    def test_fractional_paise_sum_exact(self):
        self.work(10)
        self.work(20)
        self.assertEqual(self.summary()["total_agreed_paise"], 30)

    def test_no_records(self):
        s = self.summary()
        self.assertEqual(s["balance_status"], "no_records")
        self.assertEqual((s["total_agreed_paise"], s["total_paid_paise"], s["outstanding_paise"]), (0, 0, 0))
        self.assertEqual(s["spoken_hi"],
                         "Abhi aapka koi kaam ya payment record nahi hai. Pehle apna kaam record karein.")
        self.assertEqual(svc.get_history(self.conn, self.wid)["items"], [])

    def test_negative_balance_is_overpaid_not_money_owed(self):
        self.work(70000)
        self.pay(90000)
        s = self.summary()
        self.assertEqual(s["balance_status"], "overpaid")
        self.assertEqual(s["outstanding_paise"], 0)      # never negative / never "owed"
        self.assertEqual(s["overpaid_paise"], 20000)
        self.assertIn("₹200 zyada", s["spoken_hi"])
        self.assertNotIn("baaki hain", s["spoken_hi"])

    def test_exactly_settled(self):
        self.work(70000)
        self.pay(70000)
        s = self.summary()
        self.assertEqual((s["balance_status"], s["outstanding_paise"], s["overpaid_paise"]), ("settled", 0, 0))

    def test_workdays_counts_distinct_dates(self):
        self.work(70000, day=self.day(1))
        self.work(30000, day=self.day(1))
        self.work(70000, day=self.day(2))
        s = self.summary()
        self.assertEqual((s["work_record_count"], s["workdays"]), (3, 2))


class UnconfirmedTests(DBTestCase):
    def test_unconfirmed_rows_never_count(self):
        self.work(70000, confirmed=False)
        self.pay(50000, confirmed=False)
        self.assertEqual((self.count("work_records"), self.count("payments")), (1, 1))  # stored...
        s = self.summary()                                                               # ...but ignored
        self.assertEqual(s["balance_status"], "no_records")
        self.assertEqual((s["total_agreed_paise"], s["total_paid_paise"], s["workdays"]), (0, 0, 0))
        self.assertEqual(svc.get_history(self.conn, self.wid)["items"], [])

    def test_mixed_confirmed_and_unconfirmed(self):
        self.work(70000)
        self.pay(50000, confirmed=False)
        self.work(99900, confirmed=False)
        s = self.summary()
        self.assertEqual((s["total_agreed_paise"], s["total_paid_paise"], s["outstanding_paise"]),
                         (70000, 0, 70000))


class ValidationTests(DBTestCase):
    def test_invalid_amounts_save_nothing(self):
        for bad in (0, -500, 12.5, True, "500", money.MAX_AMOUNT_PAISE + 1, None):
            with self.subTest(bad=bad):
                with self.assertRaises(VF):
                    self.pay(bad)
        for bad in (0, -1, 1.5, "700", money.MAX_AMOUNT_PAISE + 1):
            with self.subTest(wage=bad):
                with self.assertRaises(VF):
                    self.work(bad)
        self.assertEqual((self.count("work_records"), self.count("payments")), (0, 0))

    def test_invalid_hours_save_nothing(self):
        for bad in (0, -8, 25, 8.123, float("nan"), True, "8", None):
            with self.subTest(bad=bad):
                with self.assertRaises(VF):
                    self.work(70000, hours=bad)
        self.assertEqual(self.count("work_records"), 0)

    def test_bad_dates_transcripts_ids(self):
        with self.assertRaises(VF):
            self.work(day=self.day(-1))                      # future
        with self.assertRaises(VF):
            self.pay(day=self.day(-1))
        with self.assertRaises(VF):
            svc.create_payment(self.conn, worker_id=self.wid, amount_paise=100, raw_transcript="   ",
                               client_request_id="abcdefgh1")
        with self.assertRaises(VF):
            self.pay(rid="short")
        with self.assertRaises(VF):
            self.pay(rid="has space and !!")
        self.assertEqual(self.count("payments"), 0)

    def test_unknown_worker(self):
        with self.assertRaises(svc.NotFound):
            self.work(worker_id=9999)
        with self.assertRaises(svc.NotFound):
            svc.get_summary(self.conn, 9999)
        self.assertEqual(self.count("work_records"), 0)

    def test_default_date_is_today_ist(self):
        rec, _ = self.work(day=None)
        self.assertEqual(rec["work_date"], money.today_ist().isoformat())

    def test_db_constraints_back_up_validation(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.conn.execute("INSERT INTO payments (worker_id,payment_date,amount_paise,raw_transcript,"
                              "confirmed,client_request_id) VALUES (?,?,?,?,?,?)",
                              (self.wid, "2026-01-01", -5, "x", 1, "abcdefgh"))
        with self.assertRaises(sqlite3.IntegrityError):  # foreign key enforced
            self.conn.execute("INSERT INTO payments (worker_id,payment_date,amount_paise,raw_transcript,"
                              "confirmed,client_request_id) VALUES (?,?,?,?,?,?)",
                              (4242, "2026-01-01", 5, "x", 1, "abcdefgh"))


class MissingWageTests(DBTestCase):
    def test_missing_wage_is_not_assumed(self):
        rec, created = self.work(wage=None)
        self.assertTrue(created)
        self.assertIsNone(rec["agreed_wage_paise"])          # NULL, not a guessed daily rate
        self.assertIsNone(rec["agreed_wage_display"])
        s = self.summary()
        self.assertEqual(s["total_agreed_paise"], 0)
        self.assertEqual(s["incomplete_wage_count"], 1)
        self.assertEqual(s["workdays"], 1)                    # the day still counts as worked
        self.assertEqual(s["balance_status"], "no_amounts")
        self.assertIn("amount record nahi hai", s["spoken_hi"])

    def test_incomplete_note_added_when_other_amounts_exist(self):
        self.work(70000)
        self.work(wage=None, day=self.day(1))
        self.pay(50000)
        s = self.summary()
        self.assertEqual(s["outstanding_paise"], 20000)
        self.assertEqual(s["incomplete_wage_count"], 1)
        self.assertIn("1 kaam entry mein mazdoori ka amount record nahi hai", s["spoken_hi"])


class DuplicateTests(DBTestCase):
    def test_same_request_id_saves_once(self):
        first, c1 = self.work(70000, rid="req-abc-12345")
        again, c2 = self.work(70000, rid="req-abc-12345")
        self.assertEqual((c1, c2), (True, False))
        self.assertEqual(first["id"], again["id"])
        self.assertEqual(self.count("work_records"), 1)
        self.assertEqual(self.summary()["total_agreed_paise"], 70000)

    def test_double_confirm_payment_saves_once(self):
        for _ in range(3):
            self.pay(50000, rid="pay-req-12345")
        self.assertEqual(self.count("payments"), 1)
        self.assertEqual(self.summary()["total_paid_paise"], 50000)

    def test_same_id_different_content_conflicts(self):
        self.pay(50000, rid="pay-req-12345")
        with self.assertRaises(svc.Conflict):
            self.pay(60000, rid="pay-req-12345")
        self.assertEqual(self.count("payments"), 1)

    def test_response_status_codes(self):
        kw = dict(worker_id=self.wid, amount_paise=50000, raw_transcript="x", client_request_id="pay-req-99999",
                  confirmed=True)
        body1, s1 = svc.save_payment_response(self.conn, **kw)
        body2, s2 = svc.save_payment_response(self.conn, **kw)
        self.assertEqual((s1, s2), (201, 200))
        self.assertEqual((body1["duplicate"], body2["duplicate"]), (False, True))
        self.assertTrue(body1["saved"])
        self.assertEqual(body1["summary"]["total_paid_paise"], 50000)


class IsolationAndHistory(DBTestCase):
    def test_workers_do_not_mix(self):
        self.conn.execute("INSERT INTO workers (display_name) VALUES ('Other')")
        self.conn.commit()
        other = self.conn.execute("SELECT id FROM workers WHERE display_name='Other'").fetchone()[0]
        self.work(70000)
        self.work(11100, worker_id=other)
        self.assertEqual(self.summary()["total_agreed_paise"], 70000)
        self.assertEqual(self.summary(other)["total_agreed_paise"], 11100)
        self.assertEqual(len(svc.get_history(self.conn, other)["items"]), 1)
        # the same client_request_id may be used by different workers
        self.work(100, worker_id=other, rid="shared-req-1")
        self.work(100, rid="shared-req-1")

    def test_history_order_labels_and_limits(self):
        self.work(70000, day=self.day(2))
        self.pay(50000, day=self.day(1))
        self.work(60000, day=self.day(0))
        h = svc.get_history(self.conn, self.wid)
        self.assertEqual([i["type"] for i in h["items"]], ["work", "payment", "work"])  # newest first
        self.assertEqual(h["items"][1]["amount_display"], "₹500")
        self.assertEqual(h["items"][0]["raw_transcript"], "aaj 8 ghante kaam kiya")
        asc = svc.get_history(self.conn, self.wid, order="asc")
        self.assertEqual(asc["items"][0]["date"], self.day(2).isoformat())
        self.assertEqual(len(svc.get_history(self.conn, self.wid, limit=2)["items"]), 2)
        for bad in (0, 201, True):
            with self.assertRaises(VF):
                svc.get_history(self.conn, self.wid, limit=bad)
        with self.assertRaises(VF):
            svc.get_history(self.conn, self.wid, order="sideways")


class PersistenceTests(DBTestCase):
    def test_data_survives_reopen_and_reinit(self):
        self.work(70000)
        self.pay(50000)
        self.conn.close()
        db.init_db()                                   # simulate app restart: must not wipe anything
        self.conn = db.connect()
        demo = db.get_or_create_demo_worker(self.conn)
        self.assertEqual(demo["id"], self.wid)         # demo worker not duplicated
        self.assertEqual(self.count("workers"), 1)
        self.assertEqual(self.summary()["outstanding_paise"], 20000)

    def test_data_visible_from_separate_process(self):
        self.work(70000)
        self.pay(50000)
        backend = Path(__file__).resolve().parents[1]
        code = ("from app import db, services as s; c=db.connect(); "
                "print(s.get_summary(c, 1)['outstanding_paise'])")
        out = subprocess.run([sys.executable, "-c", code], cwd=backend, capture_output=True, text=True,
                             env={**os.environ, "DATABASE_PATH": self.db_path})
        self.assertEqual(out.stdout.strip(), "20000", out.stderr)

    def test_demo_worker_seeded_without_records(self):
        w = db.get_or_create_demo_worker(self.conn)
        self.assertEqual((w["display_name"], w["preferred_language"]), (db.DEMO_NAME, "hi-IN"))
        self.assertEqual((self.count("work_records"), self.count("payments")), (0, 0))


if __name__ == "__main__":
    unittest.main()
