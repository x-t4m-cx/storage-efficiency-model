"""Параметры модели: обозначения, значения по умолчанию, валидация.

ВАЖНО (математическая достоверность): документ-источник не содержит ни одного
числового значения коэффициентов и параметров (docs/model_reference.md, §7 и §10:
M2–M7). Все значения по умолчанию здесь — ЭКСПЕРИМЕНТАЛЬНЫЕ и помечены
`source == "assumed"`. Единственное, что подтверждено документом, — состав и
смысл переменных, структура уравнений и перечень внутренних параметров.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Tuple

# Порядок переменных вычислительного вектора ЗАФИКСИРОВАН: он используется и при
# задании начальных условий, и при решении системы, и при интерпретации результата.
VARIABLES: Tuple[str, ...] = (
    "X1", "X2", "X3", "X4", "X5", "X6", "X7",
    "X8", "X9", "X10", "X11", "X12", "X13", "X14",
)

DISTURBANCES: Tuple[str, ...] = ("zeta1", "zeta2", "zeta3", "zeta4", "zeta5")

# Вспомогательные функции f1..f150: по факту уравнений используются все 150
# (проверено объединением множителей E1–E14; docs/model_reference.md, §4.1).
AUXILIARY_FUNCTION_COUNT = 150

AUXILIARY_MODES = ("unit", "normalized-linear", "polynomial")

SOLVER_METHODS = ("RK45", "RK23", "DOP853", "Radau", "BDF", "LSODA")

DISTURBANCE_SHAPES = ("constant", "linear", "quadratic", "sine", "logistic")

# --- Экспериментальные значения по умолчанию ----------------------------------

DEFAULT_INITIAL_VALUE = 0.5
DEFAULT_RECOMMENDED_VALUE = 0.9
DEFAULT_MAX_RECOMMENDED = 1.0
DEFAULT_MIN_VALUE = 0.0
DEFAULT_MAX_VALUE = 1.0
DEFAULT_WEIGHT = 1.0

DEFAULT_SOLVER = {
    "method": "RK45",
    "rtol": 1e-6,
    "atol": 1e-9,
    "maxStep": 0.0,
    "tStart": 0.0,
    "tEnd": 1.0,
    "outputPoints": 101,
}

# Параметры форм возмущений по умолчанию (совпадают с src/constants/modelMetadata.ts).
DEFAULT_DISTURBANCE_PARAMS: Dict[str, Dict[str, float]] = {
    "constant": {"c": 0.5},
    "linear": {"c0": 0.2, "k": 0.6},
    "quadratic": {"c0": 0.2, "k": 0.6},
    "sine": {"c0": 0.5, "a": 0.3, "omega": 6.283, "phi": 0.0},
    "logistic": {"c0": 0.1, "a": 0.7, "k": 12.0, "m": 0.5},
}


def _uniform(value: float) -> Dict[str, float]:
    return {var: float(value) for var in VARIABLES}


def build_default_parameters() -> Dict[str, Any]:
    """Собрать параметры по умолчанию (все значения — экспериментальные)."""
    return {
        "initialValues": _uniform(DEFAULT_INITIAL_VALUE),
        "recommendedValues": _uniform(DEFAULT_RECOMMENDED_VALUE),
        "maxRecommendedValues": _uniform(DEFAULT_MAX_RECOMMENDED),
        "minValues": _uniform(DEFAULT_MIN_VALUE),
        "maxValues": _uniform(DEFAULT_MAX_VALUE),
        "weights": _uniform(DEFAULT_WEIGHT),
        "auxiliaryMode": "unit",
        "auxiliaryCoefficients": {},
        "disturbances": [
            {
                "id": dist,
                "shape": "constant",
                "params": dict(DEFAULT_DISTURBANCE_PARAMS["constant"]),
            }
            for dist in DISTURBANCES
        ],
        "solver": dict(DEFAULT_SOLVER),
        "reportRangeViolations": True,
    }


class ParameterError(ValueError):
    """Ошибка валидации параметров, безопасно сериализуемая в ответ."""


def _require_float(value: Any, field: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ParameterError(f"Параметр «{field}» должен быть числом.")
    number = float(value)
    if not math.isfinite(number):
        raise ParameterError(f"Параметр «{field}» должен быть конечным числом.")
    return number


def _require_mapping(value: Any, field: str) -> Dict[str, Any]:
    if not isinstance(value, dict):
        raise ParameterError(f"Параметр «{field}» должен быть объектом.")
    return value


def _fill_variable_map(raw: Any, field: str, default_value: float) -> Dict[str, float]:
    if raw is None:
        return _uniform(default_value)
    mapping = _require_mapping(raw, field)
    result: Dict[str, float] = {}
    for var in VARIABLES:
        if var not in mapping:
            raise ParameterError(f"В параметре «{field}» отсутствует переменная {var}.")
        result[var] = _require_float(mapping[var], f"{field}.{var}")
    return result


def validate_parameters(params: Any) -> Dict[str, Any]:
    """Проверяет и нормализует параметры; возвращает нормализованный словарь.

    При недопустимых значениях возбуждает ParameterError с понятным русским текстом.
    """
    if not isinstance(params, dict):
        raise ParameterError("Параметры модели должны быть объектом.")

    initial = _fill_variable_map(params.get("initialValues"), "initialValues", DEFAULT_INITIAL_VALUE)
    recommended = _fill_variable_map(params.get("recommendedValues"), "recommendedValues", DEFAULT_RECOMMENDED_VALUE)
    max_recommended = _fill_variable_map(
        params.get("maxRecommendedValues"), "maxRecommendedValues", DEFAULT_MAX_RECOMMENDED
    )
    min_values = _fill_variable_map(params.get("minValues"), "minValues", DEFAULT_MIN_VALUE)
    max_values = _fill_variable_map(params.get("maxValues"), "maxValues", DEFAULT_MAX_VALUE)
    weights = _fill_variable_map(params.get("weights"), "weights", DEFAULT_WEIGHT)

    for var in VARIABLES:
        # Нормировочный множитель: деление на max Xi* — знаменатель обязан быть строго > 0.
        if max_recommended[var] <= 0.0:
            raise ParameterError(
                f"max {var}* должен быть положительным числом: это знаменатель нормировочного множителя 1/max {var}*."
            )
        if recommended[var] <= 0.0:
            raise ParameterError(f"Рекомендованное значение {var}* должно быть положительным.")
        if min_values[var] > max_values[var]:
            raise ParameterError(f"Для {var} минимальное значение больше максимального.")

    mode = params.get("auxiliaryMode", "unit")
    if mode not in AUXILIARY_MODES:
        raise ParameterError(f"Неизвестный режим вспомогательных функций: {mode}.")

    coefficients: Dict[str, List[float]] = {}
    raw_coeffs = params.get("auxiliaryCoefficients", {})
    if raw_coeffs is None:
        raw_coeffs = {}
    if not isinstance(raw_coeffs, dict):
        raise ParameterError("auxiliaryCoefficients должен быть объектом вида {fN: [a0,a1,a2,a3]}.")
    for key, value in raw_coeffs.items():
        if not isinstance(key, str) or not key.startswith("f"):
            raise ParameterError(f"Ключ коэффициента «{key}» должен быть идентификатором функции вида fN.")
        if not isinstance(value, (list, tuple)) or len(value) < 1:
            raise ParameterError(f"Коэффициенты функции {key} должны быть списком чисел [a0, a1, a2, a3].")
        parsed = [_require_float(item, f"auxiliaryCoefficients.{key}") for item in value]
        while len(parsed) < 4:
            parsed.append(0.0)
        coefficients[key] = parsed[:4]

    disturbances = params.get("disturbances")
    if disturbances is None:
        disturbances = [
            {"id": dist, "shape": "constant", "params": dict(DEFAULT_DISTURBANCE_PARAMS["constant"])}
            for dist in DISTURBANCES
        ]
    if not isinstance(disturbances, list) or len(disturbances) != len(DISTURBANCES):
        raise ParameterError("Параметр «disturbances» должен быть списком из пяти возмущений.")
    normalized_dist: List[Dict[str, Any]] = []
    for item in disturbances:
        if not isinstance(item, dict):
            raise ParameterError("Каждое возмущение должно быть объектом.")
        dist_id = item.get("id")
        if dist_id not in DISTURBANCES:
            raise ParameterError(f"Неизвестное возмущение: {dist_id}.")
        shape = item.get("shape", "constant")
        if shape not in DISTURBANCE_SHAPES:
            raise ParameterError(f"Неизвестная форма возмущения {dist_id}: {shape}.")
        item_params = item.get("params", {}) or {}
        if not isinstance(item_params, dict):
            raise ParameterError(f"Параметры возмущения {dist_id} должны быть объектом.")
        merged: Dict[str, float] = {}
        for key, default in DEFAULT_DISTURBANCE_PARAMS[shape].items():
            if key in item_params:
                merged[key] = _require_float(item_params[key], f"disturbances.{dist_id}.{key}")
            else:
                merged[key] = default
        normalized_dist.append({"id": dist_id, "shape": shape, "params": merged})

    solver_raw = params.get("solver") or {}
    if not isinstance(solver_raw, dict):
        raise ParameterError("Параметр «solver» должен быть объектом.")
    solver = {
        "method": solver_raw.get("method", DEFAULT_SOLVER["method"]),
        "rtol": _require_float(solver_raw.get("rtol", DEFAULT_SOLVER["rtol"]), "solver.rtol"),
        "atol": _require_float(solver_raw.get("atol", DEFAULT_SOLVER["atol"]), "solver.atol"),
        "maxStep": _require_float(solver_raw.get("maxStep", DEFAULT_SOLVER["maxStep"]), "solver.maxStep"),
        "tStart": _require_float(solver_raw.get("tStart", DEFAULT_SOLVER["tStart"]), "solver.tStart"),
        "tEnd": _require_float(solver_raw.get("tEnd", DEFAULT_SOLVER["tEnd"]), "solver.tEnd"),
        "outputPoints": int(_require_float(solver_raw.get("outputPoints", DEFAULT_SOLVER["outputPoints"]), "solver.outputPoints")),
    }
    if solver["method"] not in SOLVER_METHODS:
        raise ParameterError(f"Неизвестный метод интегрирования: {solver['method']}.")
    if solver["rtol"] <= 0 or solver["atol"] <= 0:
        raise ParameterError("Точности решателя rtol/atol должны быть положительными числами.")
    if solver["maxStep"] < 0:
        raise ParameterError("Максимальный шаг maxStep не может быть отрицательным.")
    if solver["tEnd"] <= solver["tStart"]:
        raise ParameterError("Конец временного интервала должен быть больше его начала.")
    if solver["outputPoints"] < 5:
        raise ParameterError("Число точек вывода должно быть не меньше 5 (нужно 5 контрольных точек).")

    return {
        "initialValues": initial,
        "recommendedValues": recommended,
        "maxRecommendedValues": max_recommended,
        "minValues": min_values,
        "maxValues": max_values,
        "weights": weights,
        "auxiliaryMode": mode,
        "auxiliaryCoefficients": coefficients,
        "disturbances": normalized_dist,
        "solver": solver,
        "reportRangeViolations": bool(params.get("reportRangeViolations", True)),
    }
