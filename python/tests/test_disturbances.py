"""Тесты внешних возмущений."""

from __future__ import annotations

import math
import unittest

from model.disturbances import Disturbance, build_disturbances, evaluate_disturbances
from model.parameters import build_default_parameters, validate_parameters


class DisturbanceTest(unittest.TestCase):
    def test_constant(self):
        d = Disturbance("zeta1", "constant", {"c": 0.7}, t_start=0.0)
        self.assertAlmostEqual(d(0.0), 0.7)
        self.assertAlmostEqual(d(2.0), 0.7)

    def test_linear(self):
        d = Disturbance("zeta1", "linear", {"c0": 0.2, "k": 0.5}, t_start=0.0)
        self.assertAlmostEqual(d(0.0), 0.2)
        self.assertAlmostEqual(d(1.0), 0.7)

    def test_sine(self):
        d = Disturbance("zeta1", "sine", {"c0": 0.5, "a": 0.3, "omega": 6.283, "phi": 0.0}, t_start=0.0)
        self.assertAlmostEqual(d(0.0), 0.5)

    def test_logistic(self):
        d = Disturbance("zeta1", "logistic", {"c0": 0.1, "a": 0.7, "k": 12.0, "m": 0.5}, t_start=0.0)
        self.assertAlmostEqual(d(0.0), 0.1, places=2)
        self.assertAlmostEqual(d(2.0), 0.8, places=2)

    def test_range_is_clamped_to_unit_interval(self):
        d = Disturbance("zeta1", "linear", {"c0": 0.2, "k": 2.0}, t_start=0.0)
        self.assertGreaterEqual(d(5.0), 0.0)
        self.assertLessEqual(d(5.0), 1.0)
        self.assertEqual(d(5.0), 1.0)
        self.assertTrue(d.saturated(5.0))

    def test_evaluate_disturbances_returns_five_series_and_warnings(self):
        params = validate_parameters(build_default_parameters())
        disturbances = build_disturbances(params["disturbances"], 0.0)
        series, warnings = evaluate_disturbances(disturbances, [0.0, 0.5, 1.0])
        self.assertEqual(set(series), {"zeta1", "zeta2", "zeta3", "zeta4", "zeta5"})
        self.assertEqual(len(series["zeta1"]), 3)
        # Значения по умолчанию (constant c=0.5) в пределах [0; 1], предупреждений нет.
        self.assertEqual(warnings, [])


if __name__ == "__main__":
    unittest.main()
