"""Build pipeline for Wurm Finances v3: multi-character auto-discovery, dist/, and single-file bundle."""

from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import shutil

from . import APP_VERSION
from .aux_wallets import build_aux_wallets
from .cache import PROJECT_DIR, collect_character_events, load_cache, save_cache
from .classify import classify_record
from .discovery import discover_characters, load_or_create_config
from .milestones import compute_milestones
from .models import (
    CATEGORY_LABELS,
    AuxPointEvent,
    AuxWalletSnapshot,
    RawBalanceEvent,
    UpkeepEvent,
    format_wurm_money,
)
from .packaging import PACOTES_DIR, build_release_packages
from .validate import validate_records

WEB_DIR = PROJECT_DIR / "web"
DIST_DIR = PROJECT_DIR / "dist"
ANNOTATIONS_FILE = PROJECT_DIR / "annotations.json"
LEGACY_SINGLE_HTML = PROJECT_DIR / "wurm_finances_2026.html"


def build_character_dataset(
    player_name: str,
    raw_events: list[RawBalanceEvent],
    upkeeps: list[UpkeepEvent],
    aux_snapshots: list[AuxWalletSnapshot] | None = None,
    aux_events: list[AuxPointEvent] | None = None,
) -> tuple[dict, bool, list[str]]:
    """Build classified records and stats for a single character."""
    records = []
    for idx, ev in enumerate(raw_events):
        prev_ev = raw_events[idx - 1] if idx > 0 else None
        records.append(classify_record(ev, idx, prev_ev))

    upkeep_list = [
        {
            "ts": u.ts_iso.replace("T", " "),
            "date": u.ts_iso[:10],
            "year": int(u.ts_iso[:4]),
            "month": int(u.ts_iso[5:7]),
            "iron": u.iron,
            "fmt": format_wurm_money(u.iron),
            "deed": u.deed,
            "is_chips": u.is_chips,
            "raw": u.raw_line,
        }
        for u in upkeeps
    ]

    ok, errors, stats = validate_records(records, target_year=None)
    milestones = compute_milestones(records)
    aux_wallets = build_aux_wallets(aux_snapshots or [], aux_events or [], records=records)
    for snap in aux_wallets.get("snapshots", []):
        if snap["marks"] < 0 or snap["rift"] < 0 or snap["jackal"] < 0:
            errors.append(f"Saldo auxiliar negativo em {snap['ts']}")
            ok = False

    dataset = {
        "player": player_name,
        "stats": stats,
        "milestones": milestones,
        "aux_wallets": aux_wallets,
        "records": records,
        "upkeeps": upkeep_list,
    }
    return dataset, ok, errors


def build_artifacts(
    year_filter: int | None = None,
    single_file: bool = True,
    player_filter: str | None = None,
    extra_paths: list[Path] | None = None,
    pack_releases: bool | None = None,
) -> tuple[dict, bool, list[str], int, int, dict[str, Path]]:
    """Discover all characters on the PC, build multi-character payload, and write HTML/JS artifacts."""
    cfg = load_or_create_config()
    cfg_extra = [Path(p) for p in cfg.get("extra_paths", []) if p]
    all_extra = (extra_paths or []) + cfg_extra

    discovered = discover_characters(extra_roots=all_extra)
    cache = load_cache()
    total_parsed = 0
    total_cached = 0

    players_payload: dict[str, dict] = {}
    all_errors: list[str] = []

    for key, char_info in sorted(discovered.items()):
        cname = char_info["name"]
        if player_filter and cname.lower() != player_filter.lower():
            continue
        raw_evs, ups, aux_snaps, aux_evs, p_cnt, c_cnt = collect_character_events(
            char_info["log_dirs"],
            year_filter=year_filter,
            cache=cache,
        )
        total_parsed += p_cnt
        total_cached += c_cnt
        if not raw_evs and not ups:
            continue
        ds, ok, errs = build_character_dataset(cname, raw_evs, ups, aux_snaps, aux_evs)
        players_payload[cname] = ds
        if not ok:
            all_errors.extend(f"[{cname}] {e}" for e in errs)

    save_cache(cache)

    # Determine default active character:
    # 1. CLI --player if provided and found
    # 2. config.json default_player if it has balance records
    # 3. Character with the highest number of balance records
    default_player = ""
    if player_filter:
        for k in players_payload:
            if k.lower() == player_filter.lower():
                default_player = k
                break
    if not default_player:
        cfg_def = cfg.get("default_player", "")
        for k, ds in players_payload.items():
            if k.lower() == cfg_def.lower() and ds["records"]:
                default_player = k
                break
    if not default_player and players_payload:
        default_player = max(
            players_payload.keys(),
            key=lambda k: (len(players_payload[k]["records"]), len(players_payload[k]["upkeeps"])),
        )

    annotations = []
    if ANNOTATIONS_FILE.exists():
        try:
            annotations = json.loads(ANNOTATIONS_FILE.read_text(encoding="utf-8"))
        except Exception:
            annotations = []

    active_ds = players_payload.get(
        default_player,
        {"player": "Nenhum", "stats": {}, "milestones": {}, "aux_wallets": {}, "records": [], "upkeeps": []},
    )

    payload = {
        "version": APP_VERSION,
        "player": default_player,
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "categories": CATEGORY_LABELS,
        "players": players_payload,
        # Top-level aliases for default player backwards-compatibility
        "stats": active_ds["stats"],
        "milestones": active_ds.get("milestones", {}),
        "aux_wallets": active_ds.get("aux_wallets", {}),
        "records": active_ds["records"],
        "upkeeps": active_ds["upkeeps"],
        "annotations": annotations,
    }

    DIST_DIR.mkdir(parents=True, exist_ok=True)
    json_text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    (DIST_DIR / "data.json").write_text(json_text, encoding="utf-8")
    (DIST_DIR / "data.js").write_text(f"window.__WURM_DATA__ = {json_text};\n", encoding="utf-8")

    for asset_name in ("index.html", "styles.css", "app.js"):
        src = WEB_DIR / asset_name
        if src.exists():
            shutil.copy2(src, DIST_DIR / asset_name)

    if single_file and (WEB_DIR / "index.html").exists():
        index_tpl = (WEB_DIR / "index.html").read_text(encoding="utf-8")
        css_text = (WEB_DIR / "styles.css").read_text(encoding="utf-8")
        js_text = (WEB_DIR / "app.js").read_text(encoding="utf-8")

        bundled = index_tpl.replace(
            '<link rel="stylesheet" href="styles.css" />',
            f"<style>\n{css_text}\n</style>",
        ).replace(
            '<script src="data.js"></script>\n  <script src="app.js"></script>',
            f"<script>\nwindow.__WURM_DATA__ = {json_text};\n</script>\n<script>\n{js_text}\n</script>",
        )
        LEGACY_SINGLE_HTML.write_text(bundled, encoding="utf-8")

    overall_ok = len(all_errors) == 0 and bool(active_ds["records"])

    # Auto-update release ZIPs whenever pacotes/ exists (official repo) or --pack is passed
    should_pack = pack_releases if pack_releases is not None else PACOTES_DIR.exists()
    packages: dict[str, Path] = {}
    if should_pack:
        try:
            packages = build_release_packages(payload, LEGACY_SINGLE_HTML)
        except Exception as exc:
            all_errors.append(f"[PACKAGING] {exc}")
            overall_ok = False

    return payload, overall_ok, all_errors, total_parsed, total_cached, packages
