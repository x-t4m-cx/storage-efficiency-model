"""Внешние возмущения ζ1..ζ5.

Документ-источник задаёт состав и смысл пяти возмущений и их диапазон ζi(t) ∈ [0; 1],
но НЕ задаёт сами функции ζi(t) (docs/model_reference.md, §10, M8). Поэтому форма
функции выбирается пользователем из библиотеки форм (см. src/constants/modelMetadata.ts):

* constant   ζ(t) = c
* linear     ζ(t) = c0 + k·(t − t0)
* quadratic  ζ(t) = c0 + k·(t − t0)²
* sine       ζ(t) = c0 + a·sin(ω·(t − t0) + φ)
* logistic   ζ(t) = c0 + a / (1 + exp(−k·(t − t0 − m)))

Все формы — экспериментальные. Значения ограничиваются диапазоном [0; 1], заданным
документом; при насыщении формируется предупреждение (не молчаливое обрезание).
"""

from __future__ import annotations

import math
from typing import Any, Callable, Dict, List, Tuple

from .parameters import ParameterError

ZETA_RANGE = (0.0, 1.0)


class Disturbance:
    """Одно возмущение с выбранной формой и параметрами."""

    def __init__(self, identifier: str, shape: str, params: Dict[str, float], t_start: float) -> None:
        self.id = identifier
        self.shape = shape
        self.params = params
        self.t_start = t_start

    def _base_value(self, t: float) -> float:
        """Значение до ограничения диапазоном."""
        p = self.params
        dt = t - self.t_start
        if self.shape == "constant":
            return p.get("c", 0.5)
        if self.shape == "linear":
            return p.get("c0", 0.2) + p.get("k", 0.6) * dt
        if self.shape == "quadratic":
            return p.get("c0", 0.2) + p.get("k", 0.6) * dt * dt
        if self.shape == "sine":
            return p.get("c0", 0.5) + p.get("a", 0.3) * math.sin(p.get("omega", 6.283) * dt + p.get("phi", 0.0))
        if self.shape == "logistic":
            try:
                logistic = 1.0 / (1.0 + math.exp(-p.get("k", 12.0) * (dt - p.get("m", 0.5))))
            except OverflowError:
                logistic = 1.0 if p.get("k", 12.0) * (dt - p.get("m", 0.5)) > 0 else 0.0
            return p.get("c0", 0.1) + p.get("a", 0.7) * logistic
        raise ParameterError(f"Неизвестная форма возмущения: {self.shape}")

    def __call__(self, t: float) -> float:
        value = self._base_value(t)
        if not math.isfinite(value):
            raise ParameterError(f"Возмущение {self.id} дало нечисловое значение при t = {t}.")
        # Диапазон ζi ∈ [0; 1] задан документом.
        return min(ZETA_RANGE[1], max(ZETA_RANGE[0], value))

    def saturated(self, t: float) -> bool:
        """Вышло ли значение за допустимый диапазон (до ограничения)."""
        raw = self._base_value(t)
        return raw < ZETA_RANGE[0] - 1e-12 or raw > ZETA_RANGE[1] + 1e-12


def build_disturbances(disturbance_configs: List[Dict[str, Any]], t_start: float) -> Dict[str, Disturbance]:
    """Собирает словарь возмущений по конфигурации."""
    result: Dict[str, Disturbance] = {}
    for config in disturbance_configs:
        identifier = config["id"]
        result[identifier] = Disturbance(identifier, config["shape"], config["params"], t_start)
    return result


def evaluate_disturbances(
    disturbances: Dict[str, Disturbance],
    times: List[float],
) -> Tuple[Dict[str, List[float]], List[str]]:
    """Вычисляет все возмущения на сетке времени; возвращает (значения, предупреждения)."""
    series: Dict[str, List[float]] = {dist_id: [] for dist_id in disturbances}
    warnings: List[str] = []
    saturated: Dict[str, bool] = {}

    for t in times:
        for dist_id, disturbance in disturbances.items():
            value = disturbance(t)
            series[dist_id].append(value)
            if disturbance.saturated(t) and not saturated.get(dist_id):
                saturated[dist_id] = True
                warnings.append(
                    f"Возмущение {dist_id} достигает границы диапазона [0; 1] — значение ограничено."
                )
    return series, warnings
