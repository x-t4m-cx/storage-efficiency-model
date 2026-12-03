"""Система из 14 дифференциальных уравнений (транскрипция документа).

Структура каждой правой части воспроизведена ДОСЛОВНО по docs/model_reference.md, §4,
включая аномалии источника (§8, C1–C5): повторное использование индексов f76–f78 в E7/E8,
двойное вхождение X1 и отсутствие X14 в E4, буквальное Φ5 = ζ1+ζ2+ζ4+ζ5−ζ5 и т.д.

Каноническая форма (эквивалентна записи документа):

    dXi/dt = (1 / max Xi*) · Σ_term ( sign · Π_{f_k(X_j) ∈ term} f_k(X_j) · Π_{ζ_m ∈ term} ζ_m )

Каждый член суммы — знак × произведение функций × произведение возмущений.
"""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Sequence, Tuple

from .disturbances import Disturbance
from .functions import AuxiliaryEvaluator
from .parameters import DISTURBANCES, VARIABLES

# --- Вспомогательные обозначения ---------------------------------------------

# Член суммы: (sign, factors, zetas); factors = ((f_id, variable), ...), zetas = (zeta_id, ...)
Term = Tuple[int, Tuple[Tuple[str, str], ...], Tuple[str, ...]]


def _f(fid: str, variable: str) -> Tuple[str, str]:
    return (fid, variable)


def _prod(*pairs: Tuple[str, str]) -> Tuple[Tuple[str, str], ...]:
    return tuple(pairs)


def _t(sign: int, factors: Sequence[Tuple[str, str]] = (), zetas: Sequence[str] = ()) -> Term:
    return (sign, tuple(factors), tuple(zetas))


def _distribute(product: Sequence[Tuple[str, str]], zeta_terms: Sequence[Tuple[int, str]]) -> Tuple[Term, ...]:
    """Произведение × комбинацию возмущений → сумма членов (знак × произведение × одно ζ)."""
    return tuple(_t(sign, product, (zeta,)) for sign, zeta in zeta_terms)


_Z1 = [("zeta1",), ("zeta2",), ("zeta3",), ("zeta4",), ("zeta5",)]


# --- Уравнения (в порядке X1..X14) -------------------------------------------

EQUATIONS: List[Dict[str, Any]] = [
    # E1 — X1, документ (2.9), image2.wmf / oleObject1.bin
    {
        "variable": "X1",
        "document_label": "(2.9)",
        "source": "image2.wmf / oleObject1.bin",
        "unit_functions": ("f1",),
        "terms": _distribute(
            _prod(
                _f("f1", "X1"), _f("f2", "X2"), _f("f3", "X3"), _f("f4", "X4"), _f("f5", "X5"),
                _f("f6", "X6"), _f("f7", "X7"), _f("f8", "X8"), _f("f9", "X9"), _f("f10", "X10"),
                _f("f11", "X11"), _f("f12", "X12"), _f("f13", "X13"), _f("f14", "X14"),
            ),
            [(+1, "zeta1"), (+1, "zeta2"), (+1, "zeta3"), (-1, "zeta4"), (-1, "zeta5")],
        ),
    },
    # E2 — X2, документ (2.10), image3.wmf / oleObject2.bin
    {
        "variable": "X2",
        "document_label": "(2.10)",
        "source": "image3.wmf / oleObject2.bin",
        "unit_functions": ("f16",),
        "terms": _distribute(
            _prod(
                _f("f15", "X1"), _f("f16", "X2"), _f("f17", "X3"), _f("f18", "X4"), _f("f19", "X5"),
                _f("f20", "X6"), _f("f21", "X7"), _f("f22", "X8"), _f("f23", "X9"), _f("f24", "X10"),
                _f("f25", "X11"), _f("f26", "X12"), _f("f27", "X13"), _f("f28", "X14"),
            ),
            [(+1, "zeta1"), (+1, "zeta2"), (+1, "zeta3"), (+1, "zeta4"), (-1, "zeta5")],
        ),
    },
    # E3 — X3, документ (2.11), image4.wmf / oleObject3.bin
    {
        "variable": "X3",
        "document_label": "(2.11)",
        "source": "image4.wmf / oleObject3.bin",
        "unit_functions": (),
        "terms": _distribute(
            _prod(
                _f("f29", "X1"), _f("f30", "X2"), _f("f31", "X3"), _f("f32", "X4"), _f("f33", "X5"),
                _f("f34", "X6"), _f("f35", "X7"), _f("f36", "X8"), _f("f37", "X9"), _f("f38", "X10"),
                _f("f39", "X11"), _f("f40", "X12"), _f("f41", "X13"), _f("f42", "X14"),
            ),
            [(+1, "zeta1"), (+1, "zeta2"), (+1, "zeta3"), (+1, "zeta4"), (-1, "zeta5")],
        ),
    },
    # E4 — X4, документ (2.12), image7.wmf / oleObject6.bin
    # Аномалии C2: X14 отсутствует, X1 входит дважды (f43 и f56).
    {
        "variable": "X4",
        "document_label": "(2.12)",
        "source": "image7.wmf / oleObject6.bin",
        "unit_functions": (),
        "terms": (
            _t(
                +1,
                _prod(
                    _f("f43", "X1"), _f("f44", "X2"), _f("f45", "X3"), _f("f46", "X4"), _f("f49", "X7"),
                    _f("f50", "X8"), _f("f51", "X9"), _f("f52", "X10"), _f("f53", "X11"), _f("f54", "X12"),
                    _f("f55", "X13"), _f("f56", "X1"),
                ),
                ("zeta5",),
            ),
            _t(-1, zetas=("zeta1",)),
            _t(-1, zetas=("zeta2",)),
            _t(-1, zetas=("zeta3",)),
            _t(-1, zetas=("zeta4",)),
            _t(-1, _prod(_f("f47", "X5"), _f("f48", "X6"))),
        ),
    },
    # E5 — X5, документ (2.13), image8.wmf / oleObject7.bin
    # Аномалия C5: ζ5 входит с разными знаками (ζ1+ζ2+ζ4+ζ5−ζ5), буквально.
    {
        "variable": "X5",
        "document_label": "(2.13)",
        "source": "image8.wmf / oleObject7.bin",
        "unit_functions": (),
        "terms": _distribute(
            _prod(
                _f("f57", "X4"), _f("f58", "X6"), _f("f59", "X9"), _f("f60", "X10"), _f("f61", "X13"),
            ),
            [(+1, "zeta1"), (+1, "zeta2"), (+1, "zeta4"), (+1, "zeta5"), (-1, "zeta5")],
        ),
    },
    # E6 — X6, документ (2.14), image9.wmf / oleObject8.bin
    {
        "variable": "X6",
        "document_label": "(2.14)",
        "source": "image9.wmf / oleObject8.bin",
        "unit_functions": ("f67",),
        "terms": _distribute(
            _prod(
                _f("f62", "X1"), _f("f63", "X2"), _f("f64", "X3"), _f("f65", "X4"), _f("f66", "X5"),
                _f("f67", "X6"), _f("f68", "X7"), _f("f69", "X8"), _f("f70", "X9"), _f("f71", "X10"),
                _f("f72", "X11"), _f("f73", "X12"), _f("f74", "X13"), _f("f75", "X14"),
            ),
            [(+1, "zeta1"), (+1, "zeta2"), (-1, "zeta5")],
        ),
    },
    # E7 — X7, документ (2.14) — номер повторён, image10.wmf / oleObject9.bin
    {
        "variable": "X7",
        "document_label": "(2.14)",
        "source": "image10.wmf / oleObject9.bin",
        "unit_functions": (),
        "terms": (
            _t(+1, _prod(_f("f76", "X2"), _f("f77", "X4"), _f("f78", "X14"))),
            _t(-1, zetas=("zeta5",)),
        ),
    },
    # E8 — X8, документ (2.15), image11.wmf / oleObject10.bin
    # Аномалия C4: индексы f76–f78 использованы повторно (здесь аргументы X1, X2, X3).
    {
        "variable": "X8",
        "document_label": "(2.15)",
        "source": "image11.wmf / oleObject10.bin",
        "unit_functions": (),
        "terms": _distribute(
            _prod(
                _f("f76", "X1"), _f("f77", "X2"), _f("f78", "X3"), _f("f79", "X4"), _f("f80", "X6"),
                _f("f81", "X9"), _f("f82", "X10"),
            ),
            [(+1, "zeta1"), (+1, "zeta2"), (+1, "zeta3"), (-1, "zeta1"), (-1, "zeta2")],
        ),
    },
    # E9 — X9, документ (2.17), image12.wmf / oleObject11.bin
    {
        "variable": "X9",
        "document_label": "(2.17)",
        "source": "image12.wmf / oleObject11.bin",
        "unit_functions": (),
        "terms": _distribute(
            _prod(
                _f("f83", "X1"), _f("f84", "X2"), _f("f85", "X3"), _f("f86", "X4"), _f("f87", "X5"),
                _f("f88", "X6"), _f("f89", "X7"), _f("f90", "X10"), _f("f91", "X11"), _f("f92", "X12"),
                _f("f93", "X13"), _f("f94", "X14"),
            ),
            [(+1, "zeta4"), (+1, "zeta5"), (-1, "zeta1"), (-1, "zeta2"), (-1, "zeta3")],
        ),
    },
    # E10 — X10, документ (2.17) — номер повторён, image13.wmf / oleObject12.bin
    {
        "variable": "X10",
        "document_label": "(2.17)",
        "source": "image13.wmf / oleObject12.bin",
        "unit_functions": ("f104",),
        "terms": (
            _t(
                +1,
                _prod(
                    _f("f95", "X1"), _f("f96", "X2"), _f("f97", "X3"), _f("f98", "X4"), _f("f99", "X5"),
                    _f("f100", "X6"), _f("f101", "X7"), _f("f102", "X8"), _f("f103", "X9"), _f("f104", "X10"),
                    _f("f105", "X11"), _f("f106", "X12"),
                ),
                ("zeta1",),
            ),
            _t(
                +1,
                _prod(
                    _f("f95", "X1"), _f("f96", "X2"), _f("f97", "X3"), _f("f98", "X4"), _f("f99", "X5"),
                    _f("f100", "X6"), _f("f101", "X7"), _f("f102", "X8"), _f("f103", "X9"), _f("f104", "X10"),
                    _f("f105", "X11"), _f("f106", "X12"),
                ),
                ("zeta2",),
            ),
            _t(
                -1,
                _prod(
                    _f("f95", "X1"), _f("f96", "X2"), _f("f97", "X3"), _f("f98", "X4"), _f("f99", "X5"),
                    _f("f100", "X6"), _f("f101", "X7"), _f("f102", "X8"), _f("f103", "X9"), _f("f104", "X10"),
                    _f("f105", "X11"), _f("f106", "X12"), _f("f107", "X13"), _f("f108", "X14"),
                ),
                ("zeta3",),
            ),
        ),
    },
    # E11 — X11, документ (2.19), image14.wmf / oleObject13.bin
    {
        "variable": "X11",
        "document_label": "(2.19)",
        "source": "image14.wmf / oleObject13.bin",
        "unit_functions": (),
        "terms": (
            _t(
                +1,
                _prod(
                    _f("f109", "X1"), _f("f110", "X2"), _f("f111", "X3"), _f("f112", "X4"), _f("f113", "X8"),
                    _f("f114", "X10"), _f("f115", "X12"), _f("f116", "X13"), _f("f117", "X14"),
                ),
            ),
            _t(-1, _prod(_f("f118", "X5"), _f("f119", "X6")), ("zeta1", "zeta2", "zeta3", "zeta4", "zeta5")),
        ),
    },
    # E12 — X12, документ (2.20), image15.wmf / oleObject14.bin
    {
        "variable": "X12",
        "document_label": "(2.20)",
        "source": "image15.wmf / oleObject14.bin",
        "unit_functions": (),
        "terms": _distribute(
            _prod(
                _f("f120", "X1"), _f("f121", "X2"), _f("f122", "X3"), _f("f123", "X4"), _f("f124", "X5"),
                _f("f125", "X6"), _f("f126", "X7"), _f("f127", "X8"), _f("f128", "X9"), _f("f129", "X10"),
                _f("f130", "X11"), _f("f131", "X13"), _f("f132", "X14"),
            ),
            [(+1, "zeta1"), (+1, "zeta4"), (+1, "zeta5"), (-1, "zeta3")],
        ),
    },
    # E13 — X13, документ (2.21), image16.wmf / oleObject15.bin
    {
        "variable": "X13",
        "document_label": "(2.21)",
        "source": "image16.wmf / oleObject15.bin",
        "unit_functions": (),
        "terms": (
            _t(
                +1,
                _prod(
                    _f("f133", "X1"), _f("f134", "X2"), _f("f135", "X3"), _f("f136", "X4"), _f("f137", "X5"),
                    _f("f138", "X6"), _f("f139", "X7"), _f("f140", "X8"), _f("f141", "X10"), _f("f142", "X11"),
                    _f("f143", "X12"), _f("f144", "X13"), _f("f145", "X14"),
                ),
            ),
            _t(-1, _prod(_f("f146", "X9")), ("zeta1", "zeta2", "zeta3", "zeta4", "zeta5")),
        ),
    },
    # E14 — X14, документ (2.21) — номер повторён, image17.wmf / oleObject16.bin
    {
        "variable": "X14",
        "document_label": "(2.21)",
        "source": "image17.wmf / oleObject16.bin",
        "unit_functions": (),
        "terms": (
            _t(+1, _prod(_f("f147", "X5"), _f("f148", "X7"), _f("f149", "X11"), _f("f150", "X13"))),
            _t(-1, zetas=("zeta1",)),
            _t(-1, zetas=("zeta2",)),
            _t(-1, zetas=("zeta3",)),
            _t(-1, zetas=("zeta4",)),
            _t(-1, zetas=("zeta5",)),
        ),
    },
]

# Проверка согласованности: порядок переменных в таблице совпадает с VARIABLES.
assert [equation["variable"] for equation in EQUATIONS] == list(VARIABLES), (
    "Порядок уравнений не соответствует зафиксированному порядку переменных."
)


def build_function_arguments() -> Dict[str, str]:
    """f_id → переменная-аргумент (первое вхождение; дубли f76–f78 документируются)."""
    arguments: Dict[str, str] = {}
    duplicates: Dict[str, List[str]] = {}
    for equation in EQUATIONS:
        for _, factors, _ in equation["terms"]:
            for fid, variable in factors:
                if fid in arguments and arguments[fid] != variable:
                    duplicates.setdefault(fid, []).append(f"{arguments[fid]}->{variable}")
                arguments.setdefault(fid, variable)
    # NOTE(источник): f76/f77/f78 встречаются в E7 и E8 с разными аргументами (см. §8, C4).
    return arguments


FUNCTION_ARGUMENT: Dict[str, str] = build_function_arguments()

# Множество функций, значение которых документ приравнивает к 1.
UNIT_FUNCTIONS: frozenset = frozenset(
    function_id
    for equation in EQUATIONS
    for function_id in equation["unit_functions"]
)


def build_rhs(
    evaluator: AuxiliaryEvaluator,
    disturbances: Dict[str, Disturbance],
    max_recommended: Dict[str, float],
) -> Callable[[float, Sequence[float]], List[float]]:
    """Возвращает f(t, y) → список из 14 производных (y в порядке VARIABLES)."""
    variable_index = {variable: index for index, variable in enumerate(VARIABLES)}

    def rhs(t: float, y: Sequence[float]) -> List[float]:
        values = {variable: float(y[variable_index[variable]]) for variable in VARIABLES}
        zeta = {dist_id: disturbances[dist_id](t) for dist_id in DISTURBANCES}

        derivatives: List[float] = []
        for equation in EQUATIONS:
            total = 0.0
            for sign, factors, zetas in equation["terms"]:
                term = float(sign)
                for fid, variable in factors:
                    term *= evaluator.evaluate(fid, values[variable])
                for dist_id in zetas:
                    term *= zeta[dist_id]
                total += term
            denominator = max_recommended[equation["variable"]]
            derivatives.append(total / denominator)
        return derivatives

    return rhs


def describe_equations() -> List[Dict[str, Any]]:
    """Структурированное описание уравнений для интерфейса (ModelEquationInfo)."""
    result: List[Dict[str, Any]] = []
    for equation in EQUATIONS:
        factors: List[Dict[str, str]] = []
        seen = set()
        for _, term_factors, _ in equation["terms"]:
            for fid, variable in term_factors:
                key = f"{fid}:{variable}"
                if key in seen:
                    continue
                seen.add(key)
                factors.append({"function": fid, "argument": variable, "role": "product"})
        result.append(
            {
                "variable": equation["variable"],
                "documentLabel": equation["document_label"],
                "source": equation["source"],
                "factors": factors,
                "unitFunctions": list(equation["unit_functions"]),
                "disturbanceExpression": _disturbance_expression(equation["terms"]),
                "latex": _latex_expression(equation),
            }
        )
    return result


def _disturbance_expression(terms: Sequence[Term]) -> str:
    parts: List[str] = []
    for sign, factors, zetas in terms:
        token = []
        if factors:
            token.append("·".join(f"{fid}({var})" for fid, var in factors))
        if zetas:
            token.append("·".join(zetas))
        body = "·".join(token) if token else "1"
        parts.append(f"{'+' if sign > 0 else '−'}{body}")
    return " ".join(parts) if parts else "0"


def _latex_expression(equation: Dict[str, Any]) -> str:
    variable = equation["variable"]
    norm = f"\\frac{{1}}{{\\max {variable}^*}}"
    body = " ".join(
        (("+" if sign > 0 else "-")
         + (" ".join(f"f_{{{fid}}}({var})" for fid, var in factors) if factors else "")
         + (" " + " ".join(f"\\zeta_{{{z.replace('zeta', '')}}}" for z in zetas) if zetas else ""))
        or "1"
        for sign, factors, zetas in equation["terms"]
    )
    return f"\\frac{{d{variable}}}{{dt}} = {norm} \\left( {body} \\right)"
