"""Тесты численного решателя и сквозного JSON-API моделирования."""

from __future__ import annotations

import json
import math
import unittest

from model.parameters import VARIABLES
from model.solver import solve_system
from services.simulation_service import MODEL_VERSION, describe_model, simulate


def _request(**solver_overrides) -> dict:
    from model.parameters import build_default_parameters

    defaults = build_default_parameters()
    defaults["solver"].update(solver_overrides)
    return {"requestId": "test-1", "implementationId": 1, "parameters": defaults}


class SolverTest(unittest.TestCase):
    def test_simple_exponential_decay(self):
        # Все 14 компонент убывают по exp(-t) — проверяем корректность интегратора.
        def rhs(t, y):
            return [-value for value in y]

        solver = {"method": "RK45", "rtol": 1e-6, "atol": 1e-9, "maxStep": 0.0,
                  "tStart": 0.0, "tEnd": 1.0, "outputPoints": 21}
        initial = {variable: 0.5 for variable in VARIABLES}
        payload, warnings = solve_system(rhs, initial, solver)
        self.assertEqual(len(payload["time"]), 21)
        self.assertEqual(len(payload["time"]), len(payload["series"]))
        expected = 0.5 * math.exp(-1.0)
        self.assertAlmostEqual(payload["series"][-1][0], expected, places=2)
        self.assertTrue(payload["diagnostics"]["finite"])

    def test_control_points_have_correct_times(self):
        # dy/dt = 1 ⇒ y(t) = t; контрольные точки должны попадать точно в tk = k/4.
        def rhs(t, y):
            return [1.0 for _ in y]

        solver = {"method": "RK45", "rtol": 1e-6, "atol": 1e-9, "maxStep": 0.0,
                  "tStart": 0.0, "tEnd": 1.0, "outputPoints": 21}
        initial = {variable: 0.0 for variable in VARIABLES}
        payload, _ = solve_system(rhs, initial, solver)
        points = payload["controlPoints"]
        self.assertEqual(len(points), 5)
        for k, point in enumerate(points):
            self.assertAlmostEqual(point["t"], k / 4.0, places=6)
            self.assertEqual(point["index"], k)
            self.assertAlmostEqual(point["values"]["X1"], k / 4.0, places=7)
            self.assertEqual(set(point["values"]), set(VARIABLES))


class SimulationServiceTest(unittest.TestCase):
    def test_describe_model_structure(self):
        info = json.loads(describe_model())
        self.assertEqual(info["modelVersion"], MODEL_VERSION)
        self.assertEqual(len(info["variables"]), 14)
        self.assertEqual(len(info["equations"]), 14)
        self.assertEqual(info["auxiliaryFunctionCount"], 150)
        self.assertGreaterEqual(len(info["missingData"]), 10)

    def test_simulate_full_model_defaults(self):
        response = json.loads(simulate(json.dumps(_request())))
        self.assertEqual(response["status"], "ok", response.get("message"))
        self.assertEqual(len(response["time"]), 101)
        for variable in VARIABLES:
            self.assertEqual(len(response["series"][variable]), 101)
        for disturbance in ("zeta1", "zeta2", "zeta3", "zeta4", "zeta5"):
            self.assertEqual(len(response["disturbances"][disturbance]), 101)
        self.assertEqual(len(response["controlPoints"]), 5)
        self.assertTrue(response["diagnostics"]["finite"])
        self.assertIn("finalValues", response["diagnostics"])
        self.assertEqual(response["meta"]["modelVersion"], MODEL_VERSION)
        self.assertTrue(response["meta"]["computedAt"].endswith("Z"), "в метаданных должна быть дата расчёта")

    def test_simulate_reports_invalid_parameters(self):
        request = _request()
        request["parameters"]["solver"]["tEnd"] = 0.0
        response = json.loads(simulate(json.dumps(request)))
        self.assertEqual(response["status"], "error")
        self.assertTrue(response["message"])

    def test_simulate_reports_bad_json(self):
        response = json.loads(simulate("{not json"))
        self.assertEqual(response["status"], "error")

    def test_independence_of_two_parameter_sets(self):
        # Изменение начальных условий одной реализации не влияет на другую.
        first = _request()
        second = _request()
        second["requestId"] = "test-2"
        second["parameters"]["initialValues"]["X1"] = 0.05

        response1 = json.loads(simulate(json.dumps(first)))
        response2 = json.loads(simulate(json.dumps(second)))

        self.assertNotEqual(
            response1["series"]["X1"][0], response2["series"]["X1"][0],
            "разные начальные условия должны давать разные траектории",
        )
        self.assertAlmostEqual(response1["series"]["X1"][0], 0.5)
        self.assertAlmostEqual(response2["series"]["X1"][0], 0.05)


if __name__ == "__main__":
    unittest.main()
