"""JSON-API вычислительной модели для Web Worker (Pyodide).

Контракт (см. src/types/*.ts и src/workers/simulation.worker.ts):

    simulate(request_json: str) -> str     # SimulationRequest -> SimulationResult
    describe_model() -> str                # -> ModelInfo

Оба вызова — синхронные функции, возвращающие JSON-строку. Никакого print() в stdout:
вся диагностика попадает в поля результата.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List

from model import parameters as parameters_module
from model.disturbances import build_disturbances, evaluate_disturbances
from model.equations import (
    FUNCTION_ARGUMENT,
    UNIT_FUNCTIONS,
    build_rhs,
    describe_equations,
)
from model.functions import AuxiliaryEvaluator
from model.parameters import DISTURBANCES, VARIABLES, ParameterError
from model.solver import solve_system

MODEL_VERSION = "1.0.0"

# Реестр отсутствующих в источнике данных (docs/model_reference.md, §10).
MISSING_DATA: List[Dict[str, str]] = [
    {"id": "M1", "title": "Вспомогательные функции f1…f150", "detail": "В документе задан только класс функций («полиномы невысокой степени»), сами выражения и коэффициенты отсутствуют."},
    {"id": "M2", "title": "Рекомендованные значения Xi*", "detail": "14 чисел; в документе только обозначение."},
    {"id": "M3", "title": "Максимальные значения max Xi*", "detail": "Знаменатель нормировочного множителя 1/max Xi*; значения отсутствуют."},
    {"id": "M4", "title": "Минимальные значения Xi min", "detail": "14 чисел; в документе только обозначение."},
    {"id": "M5", "title": "Весовые коэффициенты γi", "detail": "14 чисел; в документе только обозначение."},
    {"id": "M6", "title": "Начальные значения Xi(t0)", "detail": "Отсутствуют полностью, включая данные пяти реализаций."},
    {"id": "M7", "title": "Временной интервал [t0; t1] и шаг", "detail": "Отсутствуют."},
    {"id": "M8", "title": "Функции возмущений ζi(t)", "detail": "Заданы только смысл и диапазон [0; 1]; формулы и параметры отсутствуют."},
    {"id": "M9", "title": "Целевая функция Z(p(t))", "detail": "Только обозначение; выражение отсутствует."},
    {"id": "M10", "title": "Планы мероприятий P", "detail": "Только словесное описание; перечень/параметризация отсутствуют."},
    {"id": "M11", "title": "Сила влияний (матрица связей)", "detail": "Рисунок 2.3 задаёт только направления дуг, не веса."},
    {"id": "M12", "title": "Данные пяти реализаций автора", "detail": "Отсутствуют."},
]


def _versions() -> Dict[str, str]:
    result = {
        "python": _python_version(),
        "numpy": _package_version("numpy"),
        "scipy": _package_version("scipy"),
        "modelVersion": MODEL_VERSION,
        "computedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }
    return result


def _python_version() -> str:
    import sys

    return ".".join(str(part) for part in sys.version_info[:3])


def _package_version(name: str) -> str:
    try:
        module = __import__(name)
        return getattr(module, "__version__", "—")
    except Exception:
        return "—"


def _error_response(message: str) -> str:
    empty_series = {var: [] for var in VARIABLES}
    empty_dist = {dist: [] for dist in DISTURBANCES}
    return json.dumps(
        {
            "status": "error",
            "message": message,
            "time": [],
            "series": empty_series,
            "disturbances": empty_dist,
            "controlPoints": [],
            "diagnostics": None,
            "meta": _versions(),
        },
        ensure_ascii=False,
    )


def simulate(request_json: str) -> str:
    """Выполняет численное моделирование; возвращает JSON SimulationResult."""
    try:
        request = json.loads(request_json)
    except json.JSONDecodeError as error:
        return _error_response(f"Некорректный JSON запроса: {error}.")

    if not isinstance(request, dict):
        return _error_response("Запрос моделирования должен быть объектом.")

    try:
        params = parameters_module.validate_parameters(request.get("parameters"))
    except ParameterError as error:
        return _error_response(str(error))
    except Exception as error:  # защита от неожиданных сбоев валидации
        return _error_response(f"Ошибка валидации параметров: {error}.")

    try:
        evaluator = AuxiliaryEvaluator(
            mode=params["auxiliaryMode"],
            recommended_values=params["recommendedValues"],
            coefficients=params["auxiliaryCoefficients"],
            argument_of=FUNCTION_ARGUMENT,
            unit_functions=UNIT_FUNCTIONS,
        )
        disturbances = build_disturbances(params["disturbances"], params["solver"]["tStart"])
        rhs = build_rhs(evaluator, disturbances, params["maxRecommendedValues"])

        payload, solve_warnings = solve_system(rhs, params["initialValues"], params["solver"])

        disturbance_series, disturbance_warnings = evaluate_disturbances(disturbances, payload["time"])

        range_violations = _range_violations(payload, params) if params["reportRangeViolations"] else []

        warnings = list(solve_warnings) + list(disturbance_warnings)

        diagnostics = dict(payload["diagnostics"])
        diagnostics["warnings"] = warnings
        diagnostics["rangeViolations"] = range_violations

        series_columns = {
            VARIABLES[index]: [row[index] for row in payload["series"]]
            for index in range(len(VARIABLES))
        }

        final_values = {
            VARIABLES[index]: payload["series"][-1][index]
            for index in range(len(VARIABLES))
        }

        message = (
            "Моделирование завершено. Внимание: модель восстановлена структурно; "
            "вспомогательные функции f_k и ряд параметров в источнике отсутствуют "
            "и задаются как экспериментальные значения."
        )
        if warnings:
            message += f" Предупреждений: {len(warnings)}."

        result: Dict[str, Any] = {
            "status": "ok",
            "message": message,
            "time": payload["time"],
            "series": series_columns,
            "disturbances": disturbance_series,
            "controlPoints": payload["controlPoints"],
            "diagnostics": {**diagnostics, "finalValues": final_values},
            "meta": _versions(),
        }
        return json.dumps(result, ensure_ascii=False)
    except ParameterError as error:
        return _error_response(str(error))
    except Exception as error:  # численные сбои не скрываются
        return _error_response(f"Ошибка численного моделирования: {error}.")


def _range_violations(payload: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Переменные, вышедшие за [Xi min; Xi max]. Значения НЕ обрезаются."""
    violations: List[Dict[str, Any]] = []
    time_values = payload["time"]
    series = payload["series"]
    for index, variable in enumerate(VARIABLES):
        low = params["minValues"][variable]
        high = params["maxValues"][variable]
        for t_index, t in enumerate(time_values):
            value = series[t_index][index]
            if value < low:
                violations.append({"variable": variable, "t": t, "value": value, "bound": "min"})
            elif value > high:
                violations.append({"variable": variable, "t": t, "value": value, "bound": "max"})
    return violations


def describe_model() -> str:
    """Возвращает JSON ModelInfo: структура модели и реестр отсутствующих данных."""
    info: Dict[str, Any] = {
        "modelVersion": MODEL_VERSION,
        "variables": [
            {"id": variable, "name": _variable_name(variable)} for variable in VARIABLES
        ],
        "equations": describe_equations(),
        "auxiliaryFunctionCount": parameters_module.AUXILIARY_FUNCTION_COUNT,
        "missingData": MISSING_DATA,
    }
    return json.dumps(info, ensure_ascii=False)


_VARIABLE_NAMES: Dict[str, str] = {
    "X1": "Эффективность функционирования хранилища данных",
    "X2": "Качество программного обеспечения",
    "X3": "Корректность ПО",
    "X4": "Надёжность ПО",
    "X5": "Доступность ПО",
    "X6": "Возможность интенсивного использования ПО",
    "X7": "Прослеживаемость ПО",
    "X8": "Функциональная полнота ПО",
    "X9": "Обеспечение требуемой последовательности работ при проектировании хранилища",
    "X10": "Практичность ПО",
    "X11": "Устойчивость к ошибкам данных ПО",
    "X12": "Эффективность выполнения транзакций",
    "X13": "Степень мотивации персонала, осуществляющего эксплуатацию хранилища",
    "X14": "Удобство тестирования ПО",
}


def _variable_name(variable: str) -> str:
    return _VARIABLE_NAMES.get(variable, variable)
