"""Core data models and Wurm currency utilities (1g = 100s = 10,000c = 1,000,000i)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
import re

RE_SHORT_UNIT = re.compile(r"(\d+)\s*([gsci])\b")
RE_LONG_UNIT = re.compile(r"(\d+)\s*(gold|silver|copper|iron)\b")

UNIT_WEIGHTS = {
    "g": 1_000_000,
    "gold": 1_000_000,
    "s": 10_000,
    "silver": 10_000,
    "c": 100,
    "copper": 100,
    "i": 1,
    "iron": 1,
}

CATEGORY_LABELS = {
    "DEPOSITO": "Depósito Bancário",
    "SAQUE_BANCO": "Saque Bancário",
    "ENTREGA_COD": "Recebimento COD (Wagoner)",
    "CORREIO_TAXA": "Correio / Taxa / COD Pago",
    "COMPRA_LOJA": "Compra em Loja/Mercador",
    "MOEDAS": "Moedas Recebidas",
    "CONSULTA_SALDO": "Consulta /balances",
    "AJUSTE_NAO_EXPLICADO": "Não Explicado (Remoto/Offline)",
}


@dataclass
class RawBalanceEvent:
    ts_iso: str
    iron: int
    line_type: str  # 'balances', 'available', 'now_have'
    trigger_line: str
    trigger_amount_iron: int | None
    counterparty: str

    @property
    def timestamp(self) -> datetime:
        return datetime.fromisoformat(self.ts_iso)


@dataclass
class UpkeepEvent:
    ts_iso: str
    iron: int
    deed: str
    is_chips: bool
    raw_line: str


@dataclass
class AuxWalletSnapshot:
    ts_iso: str
    marks: int = 0
    rift_points: int = 0
    jackal_points: int = 0


@dataclass
class AuxPointEvent:
    ts_iso: str
    currency: str  # 'marks', 'rift', 'jackal'
    delta: int | None
    detail: str


def parse_wurm_money(text: str, short: bool = False) -> int | None:
    """Convert a Wurm money string into total iron (1g = 1,000,000i)."""
    pattern = RE_SHORT_UNIT if short else RE_LONG_UNIT
    matches = pattern.findall(text.lower())
    if not matches:
        return None
    return sum(int(amount) * UNIT_WEIGHTS[unit] for amount, unit in matches)


def format_wurm_money(iron: int, signed: bool = False) -> str:
    """Format an integer iron amount as 'Xg Ys Zc Wi'."""
    sign = ""
    if signed:
        if iron > 0:
            sign = "+"
        elif iron < 0:
            sign = "-"
    elif iron < 0:
        sign = "-"

    rem = abs(int(round(iron)))
    g, rem = divmod(rem, 1_000_000)
    s, rem = divmod(rem, 10_000)
    c, i = divmod(rem, 100)

    parts = []
    if g:
        parts.append(f"{g}g")
    if s or g:
        parts.append(f"{s}s")
    if c or s or g:
        parts.append(f"{c}c")
    parts.append(f"{i}i")
    return f"{sign}{' '.join(parts)}"


def format_gap(seconds: float) -> str:
    secs = int(max(0, seconds))
    days, rem = divmod(secs, 86400)
    hours, rem = divmod(rem, 3600)
    mins = rem // 60
    if days > 0:
        return f"{days}d {hours}h"
    if hours > 0:
        return f"{hours}h {mins}m"
    if mins > 0:
        return f"{mins}m"
    return f"{secs}s"
