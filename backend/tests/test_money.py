import math
import unittest
from datetime import datetime, timedelta

from app import money
from app.money import ValidationFailed as VF


class FormatTests(unittest.TestCase):
    def test_format_rupees(self):
        self.assertEqual(money.format_rupees(70000), "₹700")
        self.assertEqual(money.format_rupees(20000), "₹200")
        self.assertEqual(money.format_rupees(30), "₹0.30")
        self.assertEqual(money.format_rupees(0), "₹0")
        self.assertEqual(money.format_rupees(123456789), "₹12,34,567.89")
        self.assertEqual(money.format_rupees(120000), "₹1,200")


class AmountTests(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(money.validate_amount_paise(70000), 70000)
        self.assertIsNone(money.validate_amount_paise(None, allow_none=True))

    def test_invalid_amounts(self):
        for bad in (0, -1, -70000, 1.5, 700.0, True, "700", [], money.MAX_AMOUNT_PAISE + 1):
            with self.subTest(bad=bad):
                with self.assertRaises(VF):
                    money.validate_amount_paise(bad)
        with self.assertRaises(VF):
            money.validate_amount_paise(None)  # required unless allow_none


class HoursTests(unittest.TestCase):
    def test_valid(self):
        for ok in (8, 0.5, 7.25, 24):
            self.assertEqual(money.validate_hours(ok), float(ok))

    def test_invalid_hours(self):
        for bad in (0, -2, 24.01, 25, 100, math.nan, math.inf, 7.123, True, "8", None):
            with self.subTest(bad=bad):
                with self.assertRaises(VF):
                    money.validate_hours(bad)


class DateTests(unittest.TestCase):
    def test_default_is_today_ist(self):
        self.assertEqual(money.validate_date(None), money.today_ist())

    def test_future_and_ancient_rejected(self):
        with self.assertRaises(VF):
            money.validate_date(money.today_ist() + timedelta(days=1))
        with self.assertRaises(VF):
            money.validate_date(money.MIN_DATE - timedelta(days=1))
        with self.assertRaises(VF):
            money.validate_date(datetime.now())
        with self.assertRaises(VF):
            money.validate_date("2026-01-01")


class BalanceTests(unittest.TestCase):
    def bal(self, a, p, w=1, n=1):
        return money.compute_balance(a, p, work_count=w, payment_count=n)

    def test_statuses(self):
        self.assertEqual(self.bal(70000, 50000)["outstanding_paise"], 20000)
        self.assertEqual(self.bal(70000, 70000)["balance_status"], "settled")
        over = self.bal(70000, 90000)
        self.assertEqual((over["balance_status"], over["outstanding_paise"], over["overpaid_paise"]),
                         ("overpaid", 0, 20000))
        self.assertEqual(self.bal(0, 0, 0, 0)["balance_status"], "no_records")
        self.assertEqual(self.bal(0, 0, 1, 0)["balance_status"], "no_amounts")

    def test_integer_math_has_no_float_drift(self):
        self.assertEqual(10 + 20, 30)  # paise: 0.10 + 0.20 rupees is exactly 30 paise
        self.assertEqual(self.bal(30, 0)["outstanding_paise"], 30)

    def test_spoken_text(self):
        t = money.spoken_hi("outstanding", 70000, 50000, 20000, 0, 0)
        self.assertEqual(t, "Aapki recorded mazdoori ₹700 hai. ₹500 mile hain. ₹200 baaki hain.")
        self.assertEqual(money.spoken_hi("no_records", 0, 0, 0, 0, 0),
                         "Abhi aapka koi kaam ya payment record nahi hai. Pehle apna kaam record karein.")


if __name__ == "__main__":
    unittest.main()
