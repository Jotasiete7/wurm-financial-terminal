"""Career milestones, Gold progression ladder, and annual turnover calculations."""

from __future__ import annotations

import calendar
from datetime import date

from .models import format_wurm_money


def _days_between_dates(ymd_a: str, ymd_b: str) -> int:
    da = date.fromisoformat(ymd_a[:10])
    db = date.fromisoformat(ymd_b[:10])
    return (db - da).days


def _add_one_calendar_year(iso_str: str) -> str:
    yr = int(iso_str[:4]) + 1
    mo = int(iso_str[5:7])
    dy = int(iso_str[8:10])
    max_day = calendar.monthrange(yr, mo)[1]
    dy = min(dy, max_day)
    return f"{yr:04d}-{mo:02d}-{dy:02d}{iso_str[10:]}"


def _op_summary(r: dict | None) -> dict | None:
    if r is None:
        return None
    return {
        "iron": r["iron"],
        "fmt": r["fmt"],
        "delta_iron": r["delta_iron"],
        "delta_fmt": r["delta_fmt"],
        "abs_delta_iron": abs(r["delta_iron"]),
        "abs_delta_fmt": format_wurm_money(abs(r["delta_iron"])),
        "iso": r["iso"],
        "ts": r["ts"],
        "date": r["date"],
        "line_type": r["line_type"],
        "category": r["category"],
        "category_label": r["category_label"],
        "explained": r["explained"],
        "context": r["context"],
    }


def compute_milestones(records: list[dict]) -> dict:
    """Compute all-time career milestones, Gold thresholds (1g..Ng), and annual turnover."""
    if not records:
        return {}

    first_rec = records[0]
    last_rec = records[-1]
    start_date = first_rec["date"]

    # 1. Gold Progression Ladder (1g, 2g, 3g... first-time crossings)
    gold_milestones: list[dict] = []
    highest_gold = 0
    prev_gold_date = start_date

    for r in records:
        g_floor = r["iron"] // 1_000_000
        if g_floor > highest_gold:
            multi_jump = (g_floor - highest_gold) > 1
            for k in range(highest_gold + 1, g_floor + 1):
                d_start = max(0, _days_between_dates(start_date, r["date"]))
                d_prev = max(0, _days_between_dates(prev_gold_date, r["date"]))
                gold_milestones.append(
                    {
                        "gold": k,
                        "target_iron": k * 1_000_000,
                        "iron": r["iron"],
                        "fmt": r["fmt"],
                        "iso": r["iso"],
                        "ts": r["ts"],
                        "date": r["date"],
                        "delta_iron": r["delta_iron"],
                        "delta_fmt": r["delta_fmt"],
                        "category": r["category"],
                        "category_label": r["category_label"],
                        "context": r["context"],
                        "days_from_start": d_start,
                        "days_from_prev": d_prev,
                        "multi_jump": multi_jump,
                    }
                )
                prev_gold_date = r["date"]
            highest_gold = g_floor

    # 2. All-Time High (ATH)
    ath_rec = first_rec
    for r in records:
        if r["iron"] > ath_rec["iron"]:
            ath_rec = r

    dd_iron = max(0, ath_rec["iron"] - last_rec["iron"])
    dd_pct = round((dd_iron / ath_rec["iron"]) * 100, 2) if ath_rec["iron"] > 0 else 0.0
    ath = {
        "iron": ath_rec["iron"],
        "fmt": ath_rec["fmt"],
        "iso": ath_rec["iso"],
        "ts": ath_rec["ts"],
        "date": ath_rec["date"],
        "category_label": ath_rec["category_label"],
        "context": ath_rec["context"],
        "dd_from_ath_iron": dd_iron,
        "dd_from_ath_fmt": format_wurm_money(dd_iron),
        "dd_from_ath_pct": dd_pct,
        "is_at_ath": dd_iron == 0,
    }

    # 3. Historical Low After 1st Year of Gameplay (iso >= first_iso + 1 calendar year)
    cutoff_iso = _add_one_calendar_year(first_rec["iso"])
    cutoff_date = cutoff_iso[:10]
    eligible_post_y1 = [r for r in records if r["iso"] >= cutoff_iso]
    if eligible_post_y1:
        low_rec = eligible_post_y1[0]
        for r in eligible_post_y1:
            if r["iron"] < low_rec["iron"]:
                low_rec = r
        low_after_year1 = {
            "eligible": True,
            "cutoff_iso": cutoff_iso,
            "cutoff_date": cutoff_date,
            "iron": low_rec["iron"],
            "fmt": low_rec["fmt"],
            "iso": low_rec["iso"],
            "ts": low_rec["ts"],
            "date": low_rec["date"],
            "category_label": low_rec["category_label"],
            "context": low_rec["context"],
            "days_until_eligible": 0,
        }
    else:
        days_rem = max(1, _days_between_dates(last_rec["date"], cutoff_date))
        low_after_year1 = {
            "eligible": False,
            "cutoff_iso": cutoff_iso,
            "cutoff_date": cutoff_date,
            "iron": None,
            "fmt": None,
            "iso": None,
            "ts": None,
            "date": None,
            "category_label": None,
            "context": None,
            "days_until_eligible": days_rem,
        }

    # 4. Largest Inflow & 5. Maximum Movement
    ops = records[1:]
    inflows = [r for r in ops if r["delta_iron"] > 0]
    direct_inflows = [r for r in inflows if r["line_type"] != "balances"]

    single_in = max(inflows, key=lambda r: r["delta_iron"]) if inflows else None
    direct_in = max(direct_inflows, key=lambda r: r["delta_iron"]) if direct_inflows else None

    nonzero_ops = [r for r in ops if r["delta_iron"] != 0]
    direct_nonzero = [r for r in nonzero_ops if r["line_type"] != "balances"]

    max_abs_op = max(nonzero_ops, key=lambda r: abs(r["delta_iron"])) if nonzero_ops else None
    max_direct_abs_op = max(direct_nonzero, key=lambda r: abs(r["delta_iron"])) if direct_nonzero else None

    daily_map: dict[str, dict] = {}
    for r in nonzero_ops:
        d = r["date"]
        if d not in daily_map:
            daily_map[d] = {"date": d, "in_iron": 0, "out_iron": 0, "ops": 0, "in_ops": 0}
        bucket = daily_map[d]
        bucket["ops"] += 1
        if r["delta_iron"] > 0:
            bucket["in_iron"] += r["delta_iron"]
            bucket["in_ops"] += 1
        else:
            bucket["out_iron"] += abs(r["delta_iron"])

    best_in_day = None
    peak_turnover_day = None
    for d in sorted(daily_map.keys()):
        b = daily_map[d]
        turnover = b["in_iron"] + b["out_iron"]
        if b["in_iron"] > 0 and (best_in_day is None or b["in_iron"] > best_in_day["in_iron"]):
            best_in_day = {
                "date": d,
                "in_iron": b["in_iron"],
                "in_fmt": format_wurm_money(b["in_iron"], signed=True),
                "ops": b["in_ops"],
            }
        if peak_turnover_day is None or turnover > peak_turnover_day["turnover_iron"]:
            peak_turnover_day = {
                "date": d,
                "turnover_iron": turnover,
                "turnover_fmt": format_wurm_money(turnover),
                "in_iron": b["in_iron"],
                "out_iron": b["out_iron"],
                "net_iron": b["in_iron"] - b["out_iron"],
                "ops": b["ops"],
            }

    max_inflow = {
        "single": _op_summary(single_in),
        "direct": _op_summary(direct_in),
        "best_day": best_in_day,
    }

    max_movement = {
        "max_abs_op": _op_summary(max_abs_op),
        "max_direct_abs_op": _op_summary(max_direct_abs_op),
        "peak_turnover_day": peak_turnover_day,
    }

    # 6. Annual Summary & Career Totals
    years = sorted({r["year"] for r in records})
    annual_summary: list[dict] = []
    prev_year_closing_rec: dict | None = None

    total_in = 0
    total_out = 0
    total_ops = 0

    for yr in years:
        sub = [r for r in records if r["year"] == yr]
        opening_iron = prev_year_closing_rec["iron"] if prev_year_closing_rec is not None else sub[0]["iron"]
        closing_iron = sub[-1]["iron"]

        gross_in = 0
        gross_out = 0
        yr_ops = 0
        peak_rec = sub[0]

        for idx_yr, r in enumerate(sub):
            # Skip very first career record's delta (which is 0 anyway)
            if r["delta_iron"] > 0:
                gross_in += r["delta_iron"]
                yr_ops += 1
            elif r["delta_iron"] < 0:
                gross_out += abs(r["delta_iron"])
                yr_ops += 1
            if r["iron"] > peak_rec["iron"]:
                peak_rec = r

        turnover_iron = gross_in + gross_out
        net_iron = closing_iron - opening_iron

        total_in += gross_in
        total_out += gross_out
        total_ops += yr_ops

        annual_summary.append(
            {
                "year": yr,
                "ops": yr_ops,
                "records_count": len(sub),
                "opening_iron": opening_iron,
                "opening_fmt": format_wurm_money(opening_iron),
                "closing_iron": closing_iron,
                "closing_fmt": format_wurm_money(closing_iron),
                "gross_in": gross_in,
                "gross_in_fmt": format_wurm_money(gross_in, signed=True),
                "gross_out": gross_out,
                "gross_out_fmt": format_wurm_money(-gross_out, signed=True),
                "turnover_iron": turnover_iron,
                "turnover_fmt": format_wurm_money(turnover_iron),
                "net_iron": net_iron,
                "net_fmt": format_wurm_money(net_iron, signed=True),
                "peak_iron": peak_rec["iron"],
                "peak_fmt": format_wurm_money(peak_rec["iron"]),
                "peak_date": peak_rec["date"],
            }
        )
        prev_year_closing_rec = sub[-1]

    career_days = max(1, _days_between_dates(first_rec["date"], last_rec["date"]) + 1)
    career_totals = {
        "first_date": first_rec["date"],
        "last_date": last_rec["date"],
        "career_days": career_days,
        "ops": total_ops,
        "records_count": len(records),
        "opening_iron": first_rec["iron"],
        "closing_iron": last_rec["iron"],
        "gross_in": total_in,
        "gross_out": total_out,
        "turnover_iron": total_in + total_out,
        "turnover_fmt": format_wurm_money(total_in + total_out),
        "net_iron": last_rec["iron"] - first_rec["iron"],
        "peak_iron": ath_rec["iron"],
        "peak_date": ath_rec["date"],
    }

    return {
        "gold_milestones": gold_milestones,
        "ath": ath,
        "low_after_year1": low_after_year1,
        "max_inflow": max_inflow,
        "max_movement": max_movement,
        "annual_summary": annual_summary,
        "career_totals": career_totals,
    }
