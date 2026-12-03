"""Тесты вспомогательных функций и параметров."""

from __future__ import annotations

import unittest

from model.functions import AuxiliaryEvaluator
from model.parameters import (
    ParameterError,
    build_default_parameters,
    validate_parameters,
)
from model.equations import FUNCTION_ARGUMENT, UNIT_FUNCTIONS

_RECOMMENDED = {"X1": 0.9, "X2": 0.9, "X3": 0.9, "X4": 0.9, "X5": 0.9, "X6": 0.9, "X7": 0.9,
                "X8": 0.9, "X9": 0.9, "X10": 0.9, "X11": 0.9, "X12": 0.9, "X13": 0.9, "X14": 0.9}


class AuxiliaryEvaluatorTest(unittest.TestCase):
    def test_unit_mode_returns_one(self):
        evaluator = AuxiliaryEvaluator("unit", _RECOMMENDED, {}, FUNCTION_ARGUMENT, UNIT_FUNCTIONS)
        self.assertEqual(evaluator.evaluate("f1", 0.3), 1.0)
        self.assertEqual(evaluator.evaluate("f150", 0.9), 1.0)

    def test_unit_functions_are_one_in_any_mode(self):
        evaluator = AuxiliaryEvaluator(
            "normalized-linear", _RECOMMENDED, {}, FUNCTION_ARGUMENT, UNIT_FUNCTIONS
        )
        self.assertEqual(evaluator.evaluate("f1", 0.1), 1.0)
        self.assertEqual(evaluator.evaluate("f16", 0.1), 1.0)
        self.assertEqual(evaluator.evaluate("f67", 0.1), 1.0)
        self.assertEqual(evaluator.evaluate("f104", 0.1), 1.0)

    def test_normalized_linear(self):
        evaluator = AuxiliaryEvaluator(
            "normalized-linear", _RECOMMENDED, {}, FUNCTION_ARGUMENT, UNIT_FUNCTIONS
        )
        # f2 -> X2 (аргумент), recommended 0.9
        self.assertAlmostEqual(evaluator.evaluate("f2", 0.45), 0.5)

    def test_polynomial_mode(self):
        coeffs = {"f2": [0.0, 2.0, 1.0, 0.0]}  # f2(x) = 2x + x^2
        evaluator = AuxiliaryEvaluator("polynomial", _RECOMMENDED, coeffs, FUNCTION_ARGUMENT, UNIT_FUNCTIONS)
        self.assertAlmostEqual(evaluator.evaluate("f2", 3.0), 15.0)

    def test_polynomial_missing_coefficients_defaults_to_identity(self):
        evaluator = AuxiliaryEvaluator("polynomial", _RECOMMENDED, {}, FUNCTION_ARGUMENT, UNIT_FUNCTIONS)
        self.assertAlmostEqual(evaluator.evaluate("f2", 0.4), 0.4)


class ParametersValidationTest(unittest.TestCase):
    def test_defaults_validate(self):
        params = validate_parameters(build_default_parameters())
        self.assertEqual(set(params["initialValues"]), set(_RECOMMENDED))
        self.assertEqual(params["auxiliaryMode"], "unit")

    def test_tend_must_exceed_tstart(self):
        defaults = build_default_parameters()
        defaults["solver"]["tEnd"] = 0.0
        with self.assertRaises(ParameterError):
            validate_parameters(defaults)

    def test_nonpositive_norm_denominator_rejected(self):
        defaults = build_default_parameters()
        defaults["maxRecommendedValues"]["X3"] = 0.0
        with self.assertRaises(ParameterError):
            validate_parameters(defaults)

    def test_negative_rtol_rejected(self):
        defaults = build_default_parameters()
        defaults["solver"]["rtol"] = -1e-3
        with self.assertRaises(ParameterError):
            validate_parameters(defaults)

    def test_unknown_auxiliary_mode_rejected(self):
        defaults = build_default_parameters()
        defaults["auxiliaryMode"] = "magic"
        with self.assertRaises(ParameterError):
            validate_parameters(defaults)

    def test_missing_variable_rejected(self):
        defaults = build_default_parameters()
        del defaults["initialValues"]["X7"]
        with self.assertRaises(ParameterError):
            validate_parameters(defaults)


if __name__ == "__main__":
    unittest.main()
