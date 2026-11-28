"""Automated data integrity checks (--check) for Wurm Finances v3."""

from __future__ import annotations

from collections import Counter

from .milestones import compute_milestones
from .models import format_wurm_money


def validate_records(records: list[dict], target_year: int | None = 2026) -> tuple[bool, list[str], dict]:
    """Run invariant checks on classified records and return (ok, errors, stats)."""
    errors: list[str] = []

    if not records:
        return False, ["Nenhum registro encontrado."], {}

    # 1. Non-negative balances & monotonic timestamps
    prev_iso = ""
    for r in records:
        if r["iron"] < 0:
            errors.append(f"Saldo negativo em {r['ts']}: {r['iron']}")
        if prev_iso and r["iso"] < prev_iso:
            errors.append(f"Timestamp fora de ordem: {r['iso']} < {prev_iso}")
        prev_iso = r["iso"]

    # 2. Check month coverage for 2026 only when explicitly requested
    recs_2026 = [r for r in records if r["year"] == 2026]
    if target_year == 2026 and recs_2026:
        months_present = {r["month"] for r in recs_2026}
        expected_months = set(range(1, 12))
        missing = sorted(expected_months - months_present)
        if missing:
            errors.append(f"Meses de 2026 sem registros: {missing}")

    # 3. Compute category & explanation statistics
    cat_counts = Counter(r["category"] for r in records)
    total_abs_delta = sum(abs(r["delta_iron"]) for r in records[1:])
    explained_abs_delta = sum(abs(r["delta_iron"]) for r in records[1:] if r["explained"])
    explained_events = sum(1 for r in records[1:] if r["explained"] and r["delta_iron"] != 0)
    nonzero_events = sum(1 for r in records[1:] if r["delta_iron"] != 0)

    stats = {
        "total_records": len(records),
        "nonzero_events": nonzero_events,
        "explained_events": explained_events,
        "explained_events_pct": round((explained_events / nonzero_events * 100), 1) if nonzero_events else 100.0,
        "total_abs_delta_fmt": format_wurm_money(total_abs_delta),
        "explained_abs_delta_pct": round((explained_abs_delta / total_abs_delta * 100), 1) if total_abs_delta else 100.0,
        "categories": dict(cat_counts),
        "years": sorted({r["year"] for r in records}),
    }

    # 4. Validate career milestones invariants
    ms = compute_milestones(records)
    golds = ms.get("gold_milestones", [])
    for idx, gm in enumerate(golds):
        if gm["gold"] != idx + 1:
            errors.append(f"Marco de Gold fora de sequência: esperado {idx + 1}g, obtido {gm['gold']}g")
        if idx > 0 and gm["iso"] < golds[idx - 1]["iso"]:
            errors.append(f"Timestamp de marco de Gold regressivo: {gm['iso']} < {golds[idx - 1]['iso']}")

    ath = ms.get("ath")
    low_y1 = ms.get("low_after_year1")
    if ath and low_y1 and low_y1.get("eligible") and ath["iron"] < low_y1["iron"]:
        errors.append(f"ATH ({ath['iron']}) menor que baixa pós-1º ano ({low_y1['iron']})")

    annual = ms.get("annual_summary", [])
    totals = ms.get("career_totals", {})
    if annual and totals:
        sum_in = sum(a["gross_in"] for a in annual)
        sum_out = sum(a["gross_out"] for a in annual)
        if sum_in != totals["gross_in"] or sum_out != totals["gross_out"]:
            errors.append("Divergência contábil entre soma anual e total de carreira.")

    return len(errors) == 0, errors, stats
