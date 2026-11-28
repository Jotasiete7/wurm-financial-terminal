"""Log file parser for Wurm Online _Event.YYYY-MM.txt files."""

from __future__ import annotations

from collections import deque
from datetime import date, datetime, time, timedelta
from pathlib import Path
import re

from .classify import inspect_recent_trigger
from .models import AuxPointEvent, AuxWalletSnapshot, RawBalanceEvent, UpkeepEvent, parse_wurm_money

RE_LOGGING_STARTED = re.compile(r"^Logging started (\d{4}-\d{2}-\d{2})")
RE_TIME_LINE = re.compile(r"^\[(\d{2}:\d{2}:\d{2})\]\s*(.*)$")
RE_BANK_BALANCE = re.compile(r"^Bank balance:\s*(.+)$")
RE_AVAILABLE_MONEY = re.compile(r"^Your available money in the bank is now\s+(.+?)\.$")
RE_NOW_HAVE = re.compile(r"^You now have\s+(.+?)\s+in the bank\.$")
RE_UPKEEP_PAID = re.compile(
    r"^You pay\s+(.+?)\s+(in village upkeep chips\s+)?to the upkeep fund of\s+(.+?)\.$",
    re.I,
)
RE_AUX_MARKS = re.compile(r"^Marks:\s*([\d,]+)$", re.I)
RE_AUX_RIFT = re.compile(r"^Rift Points:\s*([\d,]+)$", re.I)
RE_AUX_JACKAL = re.compile(r"^Jackal Points:\s*([\d,]+)$", re.I)
RE_RIFT_SPEND = re.compile(r"^You spend\s+(\d+)\s+points and recharge the\s+(.+?)\.$", re.I)
RE_JACKAL_EARNED = re.compile(
    r"^(?:For helping to destroy .+?,\s*y|Y)ou have earned\s+(\d+)\s+Jackal [Pp]oints.*$"
)
RE_JACKAL_SKILL = re.compile(
    r"^You feel your knowledge grow after your time spent on Jackal and gain some Jackal Points.*$",
    re.I,
)


def parse_event_file_full(
    path: Path,
) -> tuple[list[RawBalanceEvent], list[UpkeepEvent], list[AuxWalletSnapshot], list[AuxPointEvent]]:
    """Parse _Event.YYYY-MM.txt into bank events, upkeeps, /balances aux snapshots, and aux point events."""
    events: list[RawBalanceEvent] = []
    upkeeps: list[UpkeepEvent] = []
    aux_snapshots: list[AuxWalletSnapshot] = []
    aux_events: list[AuxPointEvent] = []
    current_date: date | None = None
    last_time: time | None = None
    recent_lines: deque[tuple[datetime, str]] = deque(maxlen=15)
    pending_aux: tuple[datetime, AuxWalletSnapshot] | None = None

    def flush_pending_aux() -> None:
        nonlocal pending_aux
        if pending_aux is not None:
            aux_snapshots.append(pending_aux[1])
            pending_aux = None

    with path.open("r", encoding="utf-8", errors="replace") as fh:
        for raw in fh:
            line = raw.strip()
            if not line:
                continue

            if m_start := RE_LOGGING_STARTED.match(line):
                flush_pending_aux()
                current_date = date.fromisoformat(m_start.group(1))
                last_time = None
                recent_lines.clear()
                continue

            m_time = RE_TIME_LINE.match(line)
            if not m_time or current_date is None:
                continue

            t_str, body = m_time.groups()
            t_val = time.fromisoformat(t_str)

            # Midnight rollover detection within a continuous session
            if last_time is not None and (
                (last_time.hour >= 20 and t_val.hour <= 4)
                or (
                    datetime.combine(current_date, last_time)
                    - datetime.combine(current_date, t_val)
                    > timedelta(hours=1)
                )
            ):
                current_date += timedelta(days=1)
            last_time = t_val

            ts = datetime.combine(current_date, t_val)

            # Attach Marks / Rift Points / Jackal Points lines immediately following Bank balance: (<= 1s)
            if pending_aux is not None:
                dt_aux = (ts - pending_aux[0]).total_seconds()
                if 0 <= dt_aux <= 1:
                    if m_mk := RE_AUX_MARKS.match(body):
                        pending_aux[1].marks = int(m_mk.group(1).replace(",", ""))
                        continue
                    if m_rf := RE_AUX_RIFT.match(body):
                        pending_aux[1].rift_points = int(m_rf.group(1).replace(",", ""))
                        continue
                    if m_jk := RE_AUX_JACKAL.match(body):
                        pending_aux[1].jackal_points = int(m_jk.group(1).replace(",", ""))
                        continue
                else:
                    flush_pending_aux()

            # Direct secondary currency gain/spend log lines
            if m_rs := RE_RIFT_SPEND.match(body):
                pts = int(m_rs.group(1))
                aux_events.append(
                    AuxPointEvent(
                        ts_iso=ts.isoformat(),
                        currency="rift",
                        delta=-pts,
                        detail=f"Recarga ({m_rs.group(2)}): -{pts} Rift pts",
                    )
                )
            elif m_je := RE_JACKAL_EARNED.match(body):
                pts = int(m_je.group(1))
                aux_events.append(
                    AuxPointEvent(
                        ts_iso=ts.isoformat(),
                        currency="jackal",
                        delta=pts,
                        detail=body,
                    )
                )
            elif RE_JACKAL_SKILL.match(body):
                aux_events.append(
                    AuxPointEvent(
                        ts_iso=ts.isoformat(),
                        currency="jackal",
                        delta=None,
                        detail="Bônus de aprendizado de skills em Jackal",
                    )
                )

            if m_up := RE_UPKEEP_PAID.match(body):
                amt_iron = parse_wurm_money(m_up.group(1), short=False)
                if amt_iron:
                    upkeeps.append(
                        UpkeepEvent(
                            ts_iso=ts.isoformat(),
                            iron=amt_iron,
                            deed=m_up.group(3).strip(),
                            is_chips=bool(m_up.group(2)),
                            raw_line=body,
                        )
                    )

            iron_val: int | None = None
            line_type = ""

            if m_bal := RE_BANK_BALANCE.match(body):
                flush_pending_aux()
                iron_val = parse_wurm_money(m_bal.group(1), short=True)
                line_type = "balances"
                if iron_val is not None:
                    pending_aux = (
                        ts,
                        AuxWalletSnapshot(ts_iso=ts.isoformat(), marks=0, rift_points=0, jackal_points=0),
                    )
            elif m_avail := RE_AVAILABLE_MONEY.match(body):
                iron_val = parse_wurm_money(m_avail.group(1), short=False)
                line_type = "available"
            elif m_now := RE_NOW_HAVE.match(body):
                iron_val = parse_wurm_money(m_now.group(1), short=False)
                line_type = "now_have"

            if iron_val is not None:
                trig_line, trig_iron, counterparty = (
                    ("", None, "")
                    if line_type == "balances"
                    else inspect_recent_trigger(recent_lines, ts)
                )
                events.append(
                    RawBalanceEvent(
                        ts_iso=ts.isoformat(),
                        iron=iron_val,
                        line_type=line_type,
                        trigger_line=trig_line,
                        trigger_amount_iron=trig_iron,
                        counterparty=counterparty,
                    )
                )
            else:
                recent_lines.append((ts, body))

    flush_pending_aux()
    return events, upkeeps, aux_snapshots, aux_events


def parse_event_file(path: Path) -> tuple[list[RawBalanceEvent], list[UpkeepEvent]]:
    """Parse a single _Event.YYYY-MM.txt file into RawBalanceEvents and UpkeepEvents."""
    evs, ups, _, _ = parse_event_file_full(path)
    return evs, ups


def deduplicate_and_coalesce(
    raw_events: list[RawBalanceEvent],
    year_filter: int | None = None,
) -> list[RawBalanceEvent]:
    """Deduplicate overlapping logs and coalesce <=5s identical-balance pairs."""
    dedup: dict[tuple[str, int], RawBalanceEvent] = {}
    for ev in raw_events:
        if year_filter is not None and not ev.ts_iso.startswith(f"{year_filter}-"):
            continue
        key = (ev.ts_iso, ev.iron)
        existing = dedup.get(key)
        if existing is None or (not existing.trigger_line and ev.trigger_line):
            dedup[key] = ev

    sorted_events = sorted(dedup.values(), key=lambda e: e.ts_iso)

    coalesced: list[RawBalanceEvent] = []
    for ev in sorted_events:
        if coalesced:
            prev = coalesced[-1]
            dt = (ev.timestamp - prev.timestamp).total_seconds()
            if ev.iron == prev.iron and dt <= 5:
                # Prefer the event with a concrete trigger_line or 'now_have' specificity
                if not prev.trigger_line and ev.trigger_line:
                    coalesced[-1] = ev
                continue
        coalesced.append(ev)

    return coalesced
