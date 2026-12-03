"""Проверка точности транскрипции 14 уравнений относительно документа.

Независимая эталонная таблица множителей воспроизводит docs/model_reference.md §4
(сами уравнения), чтобы тест ловил случайные опечатки в equations.py.
"""

from __future__ import annotations

import unittest

from model.equations import EQUATIONS, FUNCTION_ARGUMENT, UNIT_FUNCTIONS, describe_equations
from model.parameters import VARIABLES

# Независимый эталон: переменная -> множество пар (функция, аргумент) из документа.
EXPECTED_FACTORS = {
    "X1": {("f1", "X1"), ("f2", "X2"), ("f3", "X3"), ("f4", "X4"), ("f5", "X5"), ("f6", "X6"),
           ("f7", "X7"), ("f8", "X8"), ("f9", "X9"), ("f10", "X10"), ("f11", "X11"), ("f12", "X12"),
           ("f13", "X13"), ("f14", "X14")},
    "X2": {("f15", "X1"), ("f16", "X2"), ("f17", "X3"), ("f18", "X4"), ("f19", "X5"), ("f20", "X6"),
           ("f21", "X7"), ("f22", "X8"), ("f23", "X9"), ("f24", "X10"), ("f25", "X11"), ("f26", "X12"),
           ("f27", "X13"), ("f28", "X14")},
    "X3": {("f29", "X1"), ("f30", "X2"), ("f31", "X3"), ("f32", "X4"), ("f33", "X5"), ("f34", "X6"),
           ("f35", "X7"), ("f36", "X8"), ("f37", "X9"), ("f38", "X10"), ("f39", "X11"), ("f40", "X12"),
           ("f41", "X13"), ("f42", "X14")},
    # C2: X14 отсутствует, X1 входит дважды (f43 и f56); f47/f48 — внутри вычитаемой части.
    "X4": {("f43", "X1"), ("f44", "X2"), ("f45", "X3"), ("f46", "X4"), ("f47", "X5"), ("f48", "X6"),
           ("f49", "X7"), ("f50", "X8"), ("f51", "X9"), ("f52", "X10"), ("f53", "X11"), ("f54", "X12"),
           ("f55", "X13"), ("f56", "X1")},
    "X5": {("f57", "X4"), ("f58", "X6"), ("f59", "X9"), ("f60", "X10"), ("f61", "X13")},
    "X6": {("f62", "X1"), ("f63", "X2"), ("f64", "X3"), ("f65", "X4"), ("f66", "X5"), ("f67", "X6"),
           ("f68", "X7"), ("f69", "X8"), ("f70", "X9"), ("f71", "X10"), ("f72", "X11"), ("f73", "X12"),
           ("f74", "X13"), ("f75", "X14")},
    "X7": {("f76", "X2"), ("f77", "X4"), ("f78", "X14")},
    # C4: индексы f76–f78 использованы повторно с другими аргументами.
    "X8": {("f76", "X1"), ("f77", "X2"), ("f78", "X3"), ("f79", "X4"), ("f80", "X6"), ("f81", "X9"), ("f82", "X10")},
    "X9": {("f83", "X1"), ("f84", "X2"), ("f85", "X3"), ("f86", "X4"), ("f87", "X5"), ("f88", "X6"),
           ("f89", "X7"), ("f90", "X10"), ("f91", "X11"), ("f92", "X12"), ("f93", "X13"), ("f94", "X14")},
    "X10": {("f95", "X1"), ("f96", "X2"), ("f97", "X3"), ("f98", "X4"), ("f99", "X5"), ("f100", "X6"),
            ("f101", "X7"), ("f102", "X8"), ("f103", "X9"), ("f104", "X10"), ("f105", "X11"), ("f106", "X12"),
            ("f107", "X13"), ("f108", "X14")},
    "X11": {("f109", "X1"), ("f110", "X2"), ("f111", "X3"), ("f112", "X4"), ("f113", "X8"), ("f114", "X10"),
            ("f115", "X12"), ("f116", "X13"), ("f117", "X14"), ("f118", "X5"), ("f119", "X6")},
    "X12": {("f120", "X1"), ("f121", "X2"), ("f122", "X3"), ("f123", "X4"), ("f124", "X5"), ("f125", "X6"),
            ("f126", "X7"), ("f127", "X8"), ("f128", "X9"), ("f129", "X10"), ("f130", "X11"), ("f131", "X13"), ("f132", "X14")},
    "X13": {("f133", "X1"), ("f134", "X2"), ("f135", "X3"), ("f136", "X4"), ("f137", "X5"), ("f138", "X6"),
            ("f139", "X7"), ("f140", "X8"), ("f141", "X10"), ("f142", "X11"), ("f143", "X12"), ("f144", "X13"),
            ("f145", "X14"), ("f146", "X9")},
    "X14": {("f147", "X5"), ("f148", "X7"), ("f149", "X11"), ("f150", "X13")},
}

EXPECTED_UNIT_FUNCTIONS = {"f1", "f16", "f67", "f104"}


class EquationsFidelityTest(unittest.TestCase):
    def test_fourteen_equations_in_variable_order(self):
        self.assertEqual(len(EQUATIONS), 14)
        self.assertEqual([e["variable"] for e in EQUATIONS], list(VARIABLES))

    def test_factor_sets_match_source(self):
        for equation in EQUATIONS:
            variable = equation["variable"]
            actual = set()
            for _, factors, _ in equation["terms"]:
                for fid, arg in factors:
                    actual.add((fid, arg))
            self.assertEqual(
                actual,
                EXPECTED_FACTORS[variable],
                f"Набор множителей уравнения {variable} расходится с документом.",
            )

    def test_unit_functions_match_source(self):
        self.assertEqual(set(UNIT_FUNCTIONS), EXPECTED_UNIT_FUNCTIONS)

    def test_all_150_auxiliary_functions_are_used(self):
        used = sorted({fid for fid in FUNCTION_ARGUMENT}, key=lambda f: int(f[1:]))
        self.assertEqual(used, [f"f{i}" for i in range(1, 151)])

    def test_rhs_returns_14_derivatives(self):
        from model.disturbances import build_disturbances
        from model.equations import build_rhs
        from model.functions import AuxiliaryEvaluator
        from model.parameters import build_default_parameters, validate_parameters

        params = validate_parameters(build_default_parameters())
        evaluator = AuxiliaryEvaluator(
            params["auxiliaryMode"], params["recommendedValues"], params["auxiliaryCoefficients"],
            argument_of=FUNCTION_ARGUMENT, unit_functions=UNIT_FUNCTIONS,
        )
        disturbances = build_disturbances(params["disturbances"], params["solver"]["tStart"])
        rhs = build_rhs(evaluator, disturbances, params["maxRecommendedValues"])
        y0 = [params["initialValues"][v] for v in VARIABLES]
        derivatives = rhs(0.0, y0)
        self.assertEqual(len(derivatives), 14)
        self.assertTrue(all(abs(d) < 1e9 for d in derivatives), "производные должны быть конечными")

    def test_describe_equations_shape(self):
        described = describe_equations()
        self.assertEqual(len(described), 14)
        for item in described:
            self.assertIn(item["variable"], VARIABLES)
            self.assertIn("documentLabel", item)
            self.assertIn("source", item)
            self.assertIsInstance(item["factors"], list)


if __name__ == "__main__":
    unittest.main()
