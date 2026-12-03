"""Численное решение системы из 14 ОДУ.

Приоритетный метод — scipy.integrate.solve_ivp (доступен в Pyodide). Для сред без
SciPy (локальная разработка/тесты) предусмотрен запасной метод Рунге—Кутты 4-го
порядка с фиксированным шагом; он используется ТОЛЬКО как страховка и явно
помечается в диагностике. Продуктовая ветка всегда предпочитает SciPy.
"""

from __future__ import annotations

import time
from typing import Any, Callable, Dict, List, Sequence, Tuple

try:  # SciPy доступен в Pyodide; локально может отсутствовать.
    from scipy.integrate import solve_ivp as _solve_ivp

    HAS_SCIPY = True
except Exception:  # pragma: no cover - ветка локальной разработки без SciPy
    _solve_ivp = None
    HAS_SCIPY = False

from .parameters import VARIABLES

CONTROL_POINT_COUNT = 5


def _linspace(start: float, stop: float, num: int) -> List[float]:
    if num <= 1:
        return [float(start)]
    step = (stop - start) / (num - 1)
    return [start + step * i for i in range(num)]


def _interpolate_row(ts: List[float], ys: List[List[float]], t: float) -> List[float]:
    """Линейная интерполяция решения в момент t (для запасного интегратора)."""
    if t <= ts[0]:
        return list(ys[0])
    if t >= ts[-1]:
        return list(ys[-1])
    for index in range(len(ts) - 1):
        if ts[index] <= t <= ts[index + 1]:
            left = (ts[index + 1] - t) / (ts[index + 1] - ts[index])
            right = (t - ts[index]) / (ts[index + 1] - ts[index])
            return [left * ys[index][j] + right * ys[index + 1][j] for j in range(len(ys[0]))]
    return list(ys[-1])  # pragma: no cover


def _rk4_fixed_step(
    rhs: Callable[[float, Sequence[float]], List[float]],
    t_start: float,
    t_end: float,
    y0: Sequence[float],
    steps: int,
) -> Tuple[List[float], List[List[float]], int]:
    """Запасной интегратор РК4 с фиксированным шагом. Возвращает (t, y, nfev)."""
    dt = (t_end - t_start) / steps
    ts = _linspace(t_start, t_end, steps + 1)
    ys: List[List[float]] = []
    y = [float(value) for value in y0]
    ys.append(list(y))
    nfev = 0
    t = t_start
    for _ in range(steps):
        k1 = rhs(t, y)
        k2 = rhs(t + dt / 2.0, [y[i] + dt / 2.0 * k1[i] for i in range(len(y))])
        k3 = rhs(t + dt / 2.0, [y[i] + dt / 2.0 * k2[i] for i in range(len(y))])
        k4 = rhs(t + dt, [y[i] + dt * k3[i] for i in range(len(y))])
        nfev += 4
        y = [y[i] + dt / 6.0 * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i]) for i in range(len(y))]
        t += dt
        ys.append(list(y))
    return ts, ys, nfev


def solve_system(
    rhs: Callable[[float, Sequence[float]], List[float]],
    initial_values: Dict[str, float],
    solver: Dict[str, Any],
) -> Tuple[Dict[str, Any], List[str]]:
    """Интегрирует систему; возвращает (payload, warnings).

    payload: time (равномерная сетка), series (строки), controlPoints, diagnostics.
    Контрольные точки tk = t0 + k/4·(t1 − t0) получаются интерполяцией решения.
    """
    method = solver["method"]
    rtol = solver["rtol"]
    atol = solver["atol"]
    max_step = solver["maxStep"]
    t_start = solver["tStart"]
    t_end = solver["tEnd"]
    output_points = int(solver["outputPoints"])

    y0 = [initial_values[var] for var in VARIABLES]
    grid = _linspace(t_start, t_end, output_points)
    control_times = [t_start + k / 4.0 * (t_end - t_start) for k in range(CONTROL_POINT_COUNT)]

    started_at = time.perf_counter()
    warnings: List[str] = []

    if HAS_SCIPY:
        kwargs: Dict[str, Any] = {
            "fun": rhs,
            "t_span": (t_start, t_end),
            "y0": y0,
            "t_eval": grid,
            "rtol": rtol,
            "atol": atol,
            "method": method,
            "dense_output": True,
        }
        if max_step and max_step > 0:
            kwargs["max_step"] = max_step
        solution = _solve_ivp(**kwargs)
        time_values = [float(t) for t in solution.t]
        series = [list(row) for row in solution.y.T]
        diagnostics = {
            "nfev": int(solution.nfev),
            "njev": int(getattr(solution, "njev", 0) or 0),
            "nlu": int(getattr(solution, "nlu", 0) or 0),
            "steps": int(getattr(solution, "nsteps", len(solution.t))),
        }
        if not solution.success:
            warnings.append(f"Интегратор сообщил: {solution.message}")

        def value_at(t: float) -> List[float]:
            dense = solution.sol(t)
            return [float(dense[i]) for i in range(len(VARIABLES))]
    else:
        # Страховка для сред без SciPy: РК4 с достаточным числом шагов.
        steps = max(2000, (output_points - 1) * 8)
        raw_ts, raw_ys, nfev = _rk4_fixed_step(rhs, t_start, t_end, y0, steps)
        time_values = [float(t) for t in grid]
        series = [_interpolate_row(raw_ts, raw_ys, t) for t in grid]
        diagnostics = {"nfev": nfev, "njev": 0, "nlu": 0, "steps": steps}
        warnings.append(
            "SciPy недоступен в текущем окружении — использован запасной метод РК4 "
            "с фиксированным шагом. В браузере (Pyodide) используется SciPy."
        )

        def value_at(t: float) -> List[float]:
            return _interpolate_row(raw_ts, raw_ys, t)

    elapsed_ms = int((time.perf_counter() - started_at) * 1000)

    # Диагностика конечности и диапазона значений.
    finite = True
    min_value = float("inf")
    max_value = float("-inf")
    for row in series:
        for value in row:
            if value != value or value in (float("inf"), float("-inf")):
                finite = False
                continue
            if value < min_value:
                min_value = value
            if value > max_value:
                max_value = value
    if not finite:
        warnings.append("В решении обнаружены NaN/Inf — результаты содержат нечисловые значения.")
    if max_value == float("-inf"):
        min_value, max_value = 0.0, 0.0

    diagnostics.update(
        {
            "method": method if HAS_SCIPY else "RK4-fallback",
            "rtol": rtol,
            "atol": atol,
            "elapsedMs": elapsed_ms,
            "finite": finite,
            "minValue": min_value,
            "maxValue": max_value,
        }
    )

    control_points = []
    for k, t in enumerate(control_times):
        values = value_at(t)
        control_points.append(
            {
                "index": k,
                "t": t,
                "values": {VARIABLES[i]: values[i] for i in range(len(VARIABLES))},
            }
        )

    return (
        {
            "time": time_values,
            "series": series,
            "controlPoints": control_points,
            "diagnostics": diagnostics,
        },
        warnings,
    )
