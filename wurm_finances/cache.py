"""Incremental file cache v3 for Wurm Finances (relative paths & multi-character)."""

from __future__ import annotations

from dataclasses import asdict
import json
from pathlib import Path

from .discovery import PROJECT_DIR
from .models import AuxPointEvent, AuxWalletSnapshot, RawBalanceEvent, UpkeepEvent
from .parser import deduplicate_and_coalesce, parse_event_file_full

CACHE_FILE = PROJECT_DIR / "dist" / ".cache_v3.json"
CACHE_VERSION = 4


def load_cache(cache_path: Path = CACHE_FILE) -> dict:
    if not cache_path.exists():
        return {"version": CACHE_VERSION, "files": {}}
    try:
        data = json.loads(cache_path.read_text(encoding="utf-8"))
        if data.get("version") != CACHE_VERSION:
            return {"version": CACHE_VERSION, "files": {}}
        return data
    except Exception:
        return {"version": CACHE_VERSION, "files": {}}


def save_cache(cache: dict, cache_path: Path = CACHE_FILE) -> None:
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")


def collect_character_events(
    log_dirs: list[Path],
    year_filter: int | None = None,
    cache: dict | None = None,
) -> tuple[list[RawBalanceEvent], list[UpkeepEvent], list[AuxWalletSnapshot], list[AuxPointEvent], int, int]:
    """Load all _Event.*.txt files for a character's log_dirs using shared cache dict."""
    own_cache = cache is None
    if own_cache:
        cache = load_cache()
    files_cache: dict = cache["files"]
    parsed_count = 0
    cached_count = 0

    raw_events: list[RawBalanceEvent] = []
    raw_upkeeps: list[UpkeepEvent] = []
    raw_aux_snaps: list[AuxWalletSnapshot] = []
    raw_aux_evs: list[AuxPointEvent] = []

    for log_dir in log_dirs:
        if not log_dir.exists():
            continue
        for file_path in sorted(log_dir.glob("_Event.*.txt")):
            stat = file_path.stat()
            key = str(file_path.resolve())
            entry = files_cache.get(key)
            if entry and entry.get("size") == stat.st_size and entry.get("mtime") == stat.st_mtime:
                cached_count += 1
                raw_events.extend(RawBalanceEvent(**e) for e in entry["events"])
                raw_upkeeps.extend(UpkeepEvent(**u) for u in entry.get("upkeeps", []))
                raw_aux_snaps.extend(AuxWalletSnapshot(**s) for s in entry.get("aux_snapshots", []))
                raw_aux_evs.extend(AuxPointEvent(**a) for a in entry.get("aux_events", []))
            else:
                parsed_count += 1
                evs, ups, a_snaps, a_evs = parse_event_file_full(file_path)
                files_cache[key] = {
                    "size": stat.st_size,
                    "mtime": stat.st_mtime,
                    "events": [asdict(e) for e in evs],
                    "upkeeps": [asdict(u) for u in ups],
                    "aux_snapshots": [asdict(s) for s in a_snaps],
                    "aux_events": [asdict(a) for a in a_evs],
                }
                raw_events.extend(evs)
                raw_upkeeps.extend(ups)
                raw_aux_snaps.extend(a_snaps)
                raw_aux_evs.extend(a_evs)

    if own_cache:
        save_cache(cache)

    coalesced = deduplicate_and_coalesce(raw_events, year_filter=year_filter)

    dedup_upkeeps: dict[tuple[str, int, str], UpkeepEvent] = {}
    for u in raw_upkeeps:
        if year_filter is not None and not u.ts_iso.startswith(f"{year_filter}-"):
            continue
        dedup_upkeeps[(u.ts_iso, u.iron, u.deed)] = u
    sorted_upkeeps = sorted(dedup_upkeeps.values(), key=lambda u: u.ts_iso)

    dedup_snaps: dict[str, AuxWalletSnapshot] = {}
    for s in raw_aux_snaps:
        if year_filter is not None and not s.ts_iso.startswith(f"{year_filter}-"):
            continue
        existing = dedup_snaps.get(s.ts_iso)
        if existing is None or (s.marks, s.rift_points, s.jackal_points) > (
            existing.marks,
            existing.rift_points,
            existing.jackal_points,
        ):
            dedup_snaps[s.ts_iso] = s
    sorted_aux_snaps = sorted(dedup_snaps.values(), key=lambda s: s.ts_iso)

    dedup_aux_evs: dict[tuple[str, str, str], AuxPointEvent] = {}
    for a in raw_aux_evs:
        if year_filter is not None and not a.ts_iso.startswith(f"{year_filter}-"):
            continue
        dedup_aux_evs[(a.ts_iso, a.currency, a.detail)] = a
    sorted_aux_evs = sorted(dedup_aux_evs.values(), key=lambda a: a.ts_iso)

    return coalesced, sorted_upkeeps, sorted_aux_snaps, sorted_aux_evs, parsed_count, cached_count
