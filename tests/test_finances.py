"""Unit tests for Wurm Finances v3 (currency math, midnight rollover, classification, deduplication)."""

from __future__ import annotations

from pathlib import Path
import tempfile
import unittest

from wurm_finances.aux_wallets import build_aux_wallets
from wurm_finances.classify import classify_record
from wurm_finances.milestones import compute_milestones
from wurm_finances.models import RawBalanceEvent, format_wurm_money, parse_wurm_money
from wurm_finances.parser import deduplicate_and_coalesce, parse_event_file, parse_event_file_full
from wurm_finances.validate import validate_records


def test_currency_conversion_and_formatting():
    # 1g = 1,000,000i, 1s = 10,000i, 1c = 100i, 1i = 1i
    assert parse_wurm_money("3 gold, 13 silver, 43 copper and 1 iron", short=False) == 3_134_301
    assert parse_wurm_money("5g, 25s, 93c, 7i", short=True) == 5_259_307
    assert format_wurm_money(5_259_307) == "5g 25s 93c 7i"
    assert format_wurm_money(-480_700, signed=True) == "-48s 7c 0i"


def test_midnight_rollover_and_classification():
    sample_log = "\n".join(
        [
            "Logging started 2026-05-10",
            "[23:55:10] Deposited 10 silver.",
            "[23:55:10] You now have 2 gold, 10 silver, 0 copper and 0 iron in the bank.",
            "[23:55:11] Your available money in the bank is now 2 gold, 10 silver, 0 copper and 0 iron.",
            "[00:05:20] Your delivery to BuyerOne has been paid.",
            "[00:05:20] You now have 2 gold, 25 silver, 0 copper and 0 iron in the bank.",
            "[00:10:00] The trade was completed successfully.",
            "[00:10:01] Your available money in the bank is now 2 gold, 30 silver, 0 copper and 0 iron.",
            "[00:20:00] You pay 3 silver to the upkeep fund of Sample Settlement.",
        ]
    )
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "_Event.2026-05.txt"
        p.write_text(sample_log, encoding="utf-8")
        evs, ups = parse_event_file(p)
        coalesced = deduplicate_and_coalesce(evs)

    # The 23:55:10 and 23:55:11 duplicate pair must be coalesced into 1 event
    assert len(coalesced) == 3
    assert coalesced[0].ts_iso == "2026-05-10T23:55:10"
    # Midnight rollover must advance date to 2026-05-11
    assert coalesced[1].ts_iso == "2026-05-11T00:05:20"
    assert coalesced[1].counterparty == "BuyerOne"

    # Classify and verify 'The trade was completed successfully.' is NOT trusted as a trigger
    r0 = classify_record(coalesced[0], 0, None)
    r1 = classify_record(coalesced[1], 1, coalesced[0])
    r2 = classify_record(coalesced[2], 2, coalesced[1])

    assert r1["category"] == "ENTREGA_COD"
    assert r1["explained"] is True
    assert r2["category"] == "AJUSTE_NAO_EXPLICADO"
    assert r2["explained"] is False

    # Upkeep parsed accurately
    assert len(ups) == 1
    assert ups[0].deed == "Sample Settlement"
    assert ups[0].iron == 30_000


def test_validation_invariants():
    ev0 = RawBalanceEvent("2026-01-01T10:00:00", 1_000_000, "balances", "", None, "")
    ev1 = RawBalanceEvent("2026-01-02T10:00:00", 1_500_000, "now_have", "Deposited 50 silver.", 500_000, "")
    recs = [classify_record(ev0, 0, None), classify_record(ev1, 1, ev0)]
    ok, errors, stats = validate_records(recs, target_year=2025)
    assert ok is True
    assert not errors
    assert stats["explained_events_pct"] == 100.0


def test_milestones_ladder_low_after_year1_and_turnover():
    raw_evs = [
        # Start on 2024-06-01 with 5s (50,000i)
        RawBalanceEvent("2024-06-01T10:00:00", 50_000, "balances", "", None, ""),
        # Reach 1st Gold on 2024-09-01 (+95s -> 1g)
        RawBalanceEvent("2024-09-01T12:00:00", 1_000_000, "now_have", "Deposited 95 silver.", 950_000, ""),
        # Dip back to 80s in 2024
        RawBalanceEvent("2024-11-01T12:00:00", 800_000, "now_have", "", None, ""),
        # Return to 1g 20s in early 2025 (must NOT duplicate 1st Gold; still < 1 year so ignored for low_after_year1)
        RawBalanceEvent("2025-01-10T12:00:00", 1_200_000, "now_have", "Deposited 40 silver.", 400_000, ""),
        # Multi-jump straight from 1.2g to 3.5g (+2g 30s) -> crosses 2nd Gold AND 3rd Gold at once!
        RawBalanceEvent("2025-07-01T15:00:00", 3_500_000, "now_have", "Deposited 2 gold, 30 silver.", 2_300_000, ""),
        # Post-1st-year drawdown down to 1g 10s (after 2025-06-01T10:00:00) -> Low after Year 1!
        RawBalanceEvent("2025-08-15T18:00:00", 1_100_000, "now_have", "", None, ""),
        # Rebound to 2g 50s (must NOT duplicate 2nd Gold)
        RawBalanceEvent("2026-02-01T09:00:00", 2_500_000, "now_have", "Deposited 1 gold, 40 silver.", 1_400_000, ""),
    ]
    recs = [classify_record(ev, idx, raw_evs[idx - 1] if idx > 0 else None) for idx, ev in enumerate(raw_evs)]
    ms = compute_milestones(recs)

    # Gold milestones: 1G, 2G, 3G without duplicates
    golds = ms["gold_milestones"]
    assert [g["gold"] for g in golds] == [1, 2, 3]
    assert golds[0]["date"] == "2024-09-01"
    assert golds[0]["multi_jump"] is False
    assert golds[1]["date"] == "2025-07-01" and golds[1]["multi_jump"] is True
    assert golds[2]["date"] == "2025-07-01" and golds[2]["multi_jump"] is True

    # ATH = 3.5g on 2025-07-01
    assert ms["ath"]["iron"] == 3_500_000
    assert ms["ath"]["dd_from_ath_iron"] == 1_000_000

    # Low after 1st year (>= 2025-06-01T10:00:00) ignores 50,000i and 800,000i from year 1, picks 1,100,000i
    low_y1 = ms["low_after_year1"]
    assert low_y1["eligible"] is True
    assert low_y1["cutoff_iso"] == "2025-06-01T10:00:00"
    assert low_y1["iron"] == 1_100_000
    assert low_y1["date"] == "2025-08-15"

    # Max inflow (+2.3g) & Max movement (-2.4g on 2025-08-15)
    assert ms["max_inflow"]["single"]["delta_iron"] == 2_300_000
    assert ms["max_movement"]["max_abs_op"]["delta_iron"] == -2_400_000

    # Annual turnover & accounting identity
    ann = {a["year"]: a for a in ms["annual_summary"]}
    assert set(ann.keys()) == {2024, 2025, 2026}
    assert ann[2024]["turnover_iron"] == 950_000 + 200_000
    assert ann[2025]["turnover_iron"] == (400_000 + 2_300_000) + 2_400_000
    assert ms["career_totals"]["net_iron"] == 2_500_000 - 50_000

    # Short career (< 1 year) returns eligible=False
    ms_short = compute_milestones(recs[:3])
    assert ms_short["low_after_year1"]["eligible"] is False
    assert ms_short["low_after_year1"]["days_until_eligible"] > 0


def test_aux_wallets_marks_rift_and_jackal():
    sample_log = "\n".join(
        [
            "Logging started 2026-10-15",
            "[18:00:00] Bank balance: 5g, 10s",
            "[18:00:00] Marks: 9000",
            "[18:00:00] Rift Points: 963",
            "[18:10:00] You spend 500 points and recharge the artisan ring.",
            "[18:15:00] Bank balance: 5g, 10s",
            "[18:15:00] Marks: 9000",
            "[18:15:00] Rift Points: 463",
            "Logging started 2026-11-26",
            "[20:00:00] For helping to destroy the beacon of Jackal, you have earned 164 Jackal points.",
            "[20:05:00] Thank you for your order! The items have appeared in your inventory.",
            "[20:05:01] Your available money in the bank is now 5 gold, 10 silver, 0 copper and 0 iron.",
            "[20:10:00] Bank balance: 5g, 10s",
            "[20:10:00] Marks: 3000",
            "[20:10:00] Jackal Points: 4170",
            "[20:10:00] Rift Points: 463",
        ]
    )
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "_Event.2026-11.txt"
        p.write_text(sample_log, encoding="utf-8")
        evs, _, aux_snaps, aux_evs = parse_event_file_full(p)

    coalesced = deduplicate_and_coalesce(evs)
    recs = [classify_record(ev, idx, coalesced[idx - 1] if idx > 0 else None) for idx, ev in enumerate(coalesced)]
    aux = build_aux_wallets(aux_snaps, aux_evs, records=recs)

    assert aux["has_data"] is True
    assert aux["has_jackal"] is True
    assert len(aux["snapshots"]) == 3
    # First snapshot has Jackal omitted -> 0
    assert aux["snapshots"][0]["jackal"] == 0
    assert aux["latest"] == {"marks": 3000, "rift": 463, "jackal": 4170, "ts": "2026-11-26 20:10:00"}
    assert aux["peaks"] == {"marks": 9000, "rift": 963, "jackal": 4170}

    monthly = {m["ym"]: m for m in aux["monthly"]}
    assert monthly["2026-10"]["rift_delta"] == -500
    assert monthly["2026-11"]["marks_delta"] == -6000
    assert monthly["2026-11"]["jackal_delta"] == 4170
    assert any(e["currency"] == "rift" and e["delta"] == -500 for e in aux["events"])
    assert any(e["currency"] == "jackal" and e["delta"] == 164 for e in aux["events"])
    assert any(e["currency"] == "marks" and e["delta"] == -6000 for e in aux["events"])


class WurmFinancesTestSuite(unittest.TestCase):
    """Standard library unittest wrapper so any LLM/environment can run tests without pytest."""

    def test_currency(self):
        test_currency_conversion_and_formatting()

    def test_rollover_and_classification(self):
        test_midnight_rollover_and_classification()

    def test_validation(self):
        test_validation_invariants()

    def test_milestones(self):
        test_milestones_ladder_low_after_year1_and_turnover()

    def test_aux_wallets(self):
        test_aux_wallets_marks_rift_and_jackal()


if __name__ == "__main__":
    unittest.main()
