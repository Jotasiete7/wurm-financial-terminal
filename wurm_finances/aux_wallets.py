"""Secondary Wurm Online wallets (/balances Marks, Rift Points, Jackal Points) aggregation."""

from __future__ import annotations

from .models import AuxPointEvent, AuxWalletSnapshot


def build_aux_wallets(
    aux_snapshots: list[AuxWalletSnapshot],
    aux_events: list[AuxPointEvent],
    records: list[dict] | None = None,
) -> dict:
    """Build structured snapshots, monthly evolution, and activity log for secondary currencies."""
    if not aux_snapshots and not aux_events:
        return {
            "has_data": False,
            "has_jackal": False,
            "latest": {"marks": 0, "rift": 0, "jackal": 0, "ts": ""},
            "peaks": {"marks": 0, "rift": 0, "jackal": 0},
            "snapshots": [],
            "monthly": [],
            "events": [],
        }

    # Index shop orders near timestamps so Marks drops can be labeled clearly
    shop_order_dates: set[str] = set()
    if records:
        for r in records:
            if r.get("category") == "COMPRA_LOJA":
                shop_order_dates.add(r["date"])

    snaps_out: list[dict] = []
    inferred_events: list[dict] = []

    peak_marks = 0
    peak_rift = 0
    peak_jackal = 0

    for idx, s in enumerate(aux_snapshots):
        prev = aux_snapshots[idx - 1] if idx > 0 else None
        d_marks = (s.marks - prev.marks) if prev else 0
        d_rift = (s.rift_points - prev.rift_points) if prev else 0
        d_jackal = (s.jackal_points - prev.jackal_points) if prev else 0

        if s.marks > peak_marks:
            peak_marks = s.marks
        if s.rift_points > peak_rift:
            peak_rift = s.rift_points
        if s.jackal_points > peak_jackal:
            peak_jackal = s.jackal_points

        ts_str = s.ts_iso.replace("T", " ")
        date_str = s.ts_iso[:10]
        ym_str = s.ts_iso[:7]

        snaps_out.append(
            {
                "iso": s.ts_iso,
                "ts": ts_str,
                "date": date_str,
                "ym": ym_str,
                "marks": s.marks,
                "rift": s.rift_points,
                "jackal": s.jackal_points,
                "d_marks": d_marks,
                "d_rift": d_rift,
                "d_jackal": d_jackal,
            }
        )

        # Synthesize Marks change events (Premium renewal / Shop spend) from /balances deltas
        if idx > 0 and d_marks != 0:
            if d_marks > 0:
                detail = f"Crédito de Marks detectado via /balances ({prev.marks} → {s.marks})"
            else:
                hint = " (compra na Loja Oficial)" if date_str in shop_order_dates else ""
                detail = f"Uso de Marks na loja{hint} ({prev.marks} → {s.marks})"
            inferred_events.append(
                {
                    "iso": s.ts_iso,
                    "ts": ts_str,
                    "date": date_str,
                    "currency": "marks",
                    "delta": d_marks,
                    "detail": detail,
                }
            )

    # Combine explicit log events (Rift ring recharges, Jackal beacons/contributions) + Marks deltas
    explicit_out = [
        {
            "iso": e.ts_iso,
            "ts": e.ts_iso.replace("T", " "),
            "date": e.ts_iso[:10],
            "currency": e.currency,
            "delta": e.delta,
            "detail": e.detail,
        }
        for e in aux_events
    ]
    all_events = sorted(explicit_out + inferred_events, key=lambda x: x["iso"])

    # Monthly aggregation (MM/AAAA evolution)
    months_map: dict[str, list[dict]] = {}
    for sn in snaps_out:
        months_map.setdefault(sn["ym"], []).append(sn)

    monthly_out: list[dict] = []
    prev_m_close = snaps_out[0]["marks"] if snaps_out else 0
    prev_r_close = snaps_out[0]["rift"] if snaps_out else 0
    prev_j_close = snaps_out[0]["jackal"] if snaps_out else 0

    for m_idx, ym in enumerate(sorted(months_map.keys())):
        m_snaps = months_map[ym]
        last_s = m_snaps[-1]
        first_s = m_snaps[0]

        open_m = prev_m_close if m_idx > 0 else first_s["marks"]
        open_r = prev_r_close if m_idx > 0 else first_s["rift"]
        open_j = prev_j_close if m_idx > 0 else first_s["jackal"]

        monthly_out.append(
            {
                "ym": ym,
                "count": len(m_snaps),
                "marks_close": last_s["marks"],
                "marks_delta": last_s["marks"] - open_m,
                "marks_peak": max(x["marks"] for x in m_snaps),
                "rift_close": last_s["rift"],
                "rift_delta": last_s["rift"] - open_r,
                "rift_peak": max(x["rift"] for x in m_snaps),
                "jackal_close": last_s["jackal"],
                "jackal_delta": last_s["jackal"] - open_j,
                "jackal_peak": max(x["jackal"] for x in m_snaps),
            }
        )
        prev_m_close = last_s["marks"]
        prev_r_close = last_s["rift"]
        prev_j_close = last_s["jackal"]

    latest_snap = snaps_out[-1] if snaps_out else {"marks": 0, "rift": 0, "jackal": 0, "ts": ""}
    has_jackal = peak_jackal > 0 or any(e["currency"] == "jackal" for e in explicit_out)

    return {
        "has_data": bool(snaps_out or all_events),
        "has_jackal": has_jackal,
        "latest": {
            "marks": latest_snap["marks"],
            "rift": latest_snap["rift"],
            "jackal": latest_snap["jackal"],
            "ts": latest_snap["ts"],
        },
        "peaks": {
            "marks": peak_marks,
            "rift": peak_rift,
            "jackal": peak_jackal,
        },
        "snapshots": snaps_out,
        "monthly": monthly_out,
        "events": all_events,
    }
