"""Вспомогательные функции f1..f150.

Документ-источник задаёт только КЛАСС функций («полиномы невысокой степени») и
их места в уравнениях, но НЕ сами выражения (docs/model_reference.md, §10, M1).
Поэтому вычисление f_k выполняется в одном из трёх явно помеченных режимов:

* "unit"              — f_k(x) = 1 (заглушка; не вносит допущений о виде функции);
* "normalized-linear" — f_k(x) = x / Xj* (экспериментальная гипотеза);
* "polynomial"        — f_k(x) = a0 + a1·x + a2·x² + a3·x³ (коэффициенты задаёт
                        пользователь; в источнике отсутствуют).

Все режимы, кроме "unit", — экспериментальные и не являются моделью из работы.
"""

from __future__ import annotations

import math
from typing import Any, Callable, Dict, List, Optional

from .parameters import ParameterError

# Идентификатор вспомогательной функции → переменная-аргумент (заполняется из equations.py
# при сборке; здесь объявлен контракт).
FUNCTION_ARGUMENT: Dict[str, str] = {}

# Коэффициенты по умолчанию для режима "polynomial": тождественная функция f(x) = x.
IDENTITY_COEFFICIENTS: List[float] = [0.0, 1.0, 0.0, 0.0]


class AuxiliaryEvaluator:
    """Вычисляет значения вспомогательных функций по единому контракту."""

    def __init__(
        self,
        mode: str,
        recommended_values: Dict[str, float],
        coefficients: Dict[str, List[float]],
        argument_of: Optional[Dict[str, str]] = None,
        unit_functions: Optional[frozenset] = None,
    ) -> None:
        self.mode = mode
        self.recommended_values = recommended_values
        self.coefficients = coefficients
        self.argument_of = argument_of or FUNCTION_ARGUMENT
        self.unit_functions = unit_functions or frozenset()

    def describe_mode(self) -> str:
        if self.mode == "unit":
            return "unit: f_k(x) = 1 (заглушка)"
        if self.mode == "normalized-linear":
            return "normalized-linear: f_k(x) = x / Xj* (экспериментальный режим)"
        return "polynomial: f_k(x) = a0 + a1·x + a2·x² + a3·x³ (экспериментальный режим)"

    def evaluate(self, function_id: str, x: float) -> float:
        """Вычисляет f_k(x). При некорректных входных данных — ParameterError."""
        if function_id in self.unit_functions:
            # Документ явно приравнивает f1(X1)=f16(X2)=f67(X6)=f104(X10)=1.
            return 1.0
        if not math.isfinite(x):
            raise ParameterError(f"Аргумент функции {function_id} не является конечным числом.")

        if self.mode == "unit":
            return 1.0

        if self.mode == "normalized-linear":
            argument = self.argument_of.get(function_id)
            if not argument:
                raise ParameterError(f"Неизвестен аргумент функции {function_id}.")
            reference = self.recommended_values.get(argument)
            if reference is None or reference <= 0:
                raise ParameterError(
                    f"Рекомендованное значение {argument}* должно быть положительным для функции {function_id}."
                )
            return x / reference

        # polynomial
        coeffs = self.coefficients.get(function_id, IDENTITY_COEFFICIENTS)
        a0, a1, a2, a3 = coeffs[0], coeffs[1], coeffs[2], coeffs[3]
        value = a0 + a1 * x + a2 * x * x + a3 * x * x * x
        if not math.isfinite(value):
            raise ParameterError(f"Функция {function_id} дала нечисловой результат.")
        return value
