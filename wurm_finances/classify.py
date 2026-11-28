"""Evidence-based classifier for Wurm Online bank balance events."""

from __future__ import annotations

from collections import deque
from datetime import datetime
import re

from .models import CATEGORY_LABELS, RawBalanceEvent, format_gap, format_wurm_money, parse_wurm_money

RE_DEPOSITED = re.compile(r"^Deposited\s+(.+)\.$", re.I)
RE_CHARGED_ITEMS = re.compile(r"^The items are now available and you have been charged\s+(.+)\.$", re.I)
RE_CHARGED_SIMPLE = re.compile(r"^You have been charged\s+(.+)\.$", re.I)
RE_DELIVERY_PAID = re.compile(r"^Your delivery to\s+([A-Za-z0-9_]+)\s+has been paid\.$", re.I)
RE_STORE_ORDER = re.compile(r"^Thank you for your order! The items have appeared in your inventory\.$", re.I)
RE_RECEIVE_COINS = re.compile(r"^You receive\s+(.+?)\s+coins?\.$", re.I)


def inspect_recent_trigger(
    recent_lines: deque[tuple[datetime, str]],
    now_ts: datetime,
) -> tuple[str, int | None, str]:
    """
    Search recent log lines (within <= 5 seconds) for an indisputable financial trigger.
    Never matches ambiguous lines like 'The trade was completed successfully.' or 'X withdrew from the trade.'
    Returns: (trigger_line, extracted_iron_amount, counterparty)
    """
    for line_ts, text in reversed(recent_lines):
        dt = (now_ts - line_ts).total_seconds()
        if dt > 5 or dt < 0:
            continue

        if m := RE_DEPOSITED.match(text):
            return text, parse_wurm_money(m.group(1), short=False), ""
        if m := RE_DELIVERY_PAID.match(text):
            return text, None, m.group(1)
        if m := RE_CHARGED_ITEMS.match(text):
            return text, parse_wurm_money(m.group(1), short=False), ""
        if m := RE_CHARGED_SIMPLE.match(text):
            return text, parse_wurm_money(m.group(1), short=False), ""
        if RE_STORE_ORDER.match(text):
            return text, None, "Mercador/Loja"
        if m := RE_RECEIVE_COINS.match(text):
            return text, parse_wurm_money(m.group(1), short=False), ""

    return "", None, ""


def classify_record(
    ev: RawBalanceEvent,
    idx: int,
    prev_ev: RawBalanceEvent | None,
) -> dict:
    """Classify a single balance event and determine whether its delta is explained by log evidence."""
    delta = 0 if idx == 0 or prev_ev is None else ev.iron - prev_ev.iron
    gap_sec = 0.0 if idx == 0 or prev_ev is None else (ev.timestamp - prev_ev.timestamp).total_seconds()
    gap_label = "" if idx == 0 else format_gap(gap_sec)

    trig = ev.trigger_line
    trig_amt = ev.trigger_amount_iron
    counterparty = ev.counterparty

    category = "AJUSTE_NAO_EXPLICADO"
    explained = False
    explained_iron = 0
    note = ""

    if idx == 0:
        category = "CONSULTA_SALDO"
        explained = True
        note = "Saldo inicial registrado no log"
    elif delta == 0:
        category = "CONSULTA_SALDO"
        explained = True
        note = trig or ("Consulta /balances (sem variação)" if ev.line_type == "balances" else "Verificação de saldo no banco")
    elif trig:
        if RE_DEPOSITED.match(trig):
            category = "DEPOSITO"
            explained = True
            explained_iron = trig_amt if trig_amt is not None else max(0, delta)
            if trig_amt is not None and trig_amt != delta:
                diff = delta - trig_amt
                note = f"{trig} (Δ anterior oculto: {format_wurm_money(diff, signed=True)})"
            else:
                note = trig
        elif RE_DELIVERY_PAID.match(trig):
            category = "ENTREGA_COD"
            explained = delta > 0
            explained_iron = max(0, delta)
            note = f"Pagamento de entrega (Wagoner COD) por {counterparty}"
        elif RE_CHARGED_ITEMS.match(trig) or RE_CHARGED_SIMPLE.match(trig):
            category = "CORREIO_TAXA"
            explained = True
            explained_iron = -(trig_amt if trig_amt is not None else abs(delta))
            if trig_amt is not None and -trig_amt != delta:
                diff = delta - (-trig_amt)
                note = f"{trig} (Δ paralelo: {format_wurm_money(diff, signed=True)})"
            else:
                note = trig
        elif RE_STORE_ORDER.match(trig):
            category = "COMPRA_LOJA"
            explained = delta < 0
            explained_iron = delta if delta < 0 else 0
            note = trig
        elif RE_RECEIVE_COINS.match(trig):
            category = "MOEDAS"
            explained = True
            explained_iron = trig_amt if trig_amt is not None else delta
            note = trig
    else:
        # No direct trigger line within 5s
        if ev.line_type == "now_have" and delta < 0:
            category = "SAQUE_BANCO"
            explained = True
            explained_iron = delta
            note = "Saque em moedas / operação direta no banco"
        elif ev.line_type == "balances":
            category = "AJUSTE_NAO_EXPLICADO"
            explained = False
            if gap_sec >= 3600:
                note = f"Janela cega de {gap_label} verificada via /balances"
            else:
                note = "Diferença detectada via /balances (sem evento no log)"
        else:
            category = "AJUSTE_NAO_EXPLICADO"
            explained = False
            note = "Movimentação sem gatilho local (Trader / COD remoto / Upkeep)"

    dt = ev.timestamp
    return {
        "id": idx,
        "ts": dt.strftime("%Y-%m-%d %H:%M:%S"),
        "date": dt.strftime("%Y-%m-%d"),
        "year": dt.year,
        "month": dt.month,
        "iso": ev.ts_iso,
        "iron": ev.iron,
        "fmt": format_wurm_money(ev.iron),
        "delta_iron": delta,
        "delta_fmt": format_wurm_money(delta, signed=True) if idx > 0 else "Inicial",
        "gap_sec": int(gap_sec),
        "gap": gap_label,
        "line_type": ev.line_type,
        "category": category,
        "category_label": CATEGORY_LABELS.get(category, category),
        "explained": explained,
        "explained_iron": explained_iron,
        "counterparty": counterparty,
        "trigger": trig,
        "context": note,
    }
