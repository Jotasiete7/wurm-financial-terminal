"""Auto-discovery of Wurm Online installations, characters, and config.json management."""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import string

PROJECT_DIR = Path(__file__).resolve().parent.parent
CONFIG_FILE = PROJECT_DIR / "config.json"


def _find_steam_libraries() -> list[Path]:
    """Discover Steam library folders from default locations and libraryfolders.vdf."""
    candidates: list[Path] = []
    prog86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
    prog = os.environ.get("ProgramFiles", r"C:\Program Files")
    for base in (prog86, prog):
        steam_root = Path(base) / "Steam"
        if steam_root.exists():
            candidates.append(steam_root)
            vdf = steam_root / "steamapps" / "libraryfolders.vdf"
            if vdf.exists():
                try:
                    text = vdf.read_text(encoding="utf-8", errors="ignore")
                    for m in re.finditer(r'"path"\s+"([^"]+)"', text):
                        p = Path(m.group(1).replace("\\\\", "\\"))
                        if p.exists():
                            candidates.append(p)
                except Exception:
                    pass

    # Also check root SteamLibrary / Steam folders on all available drive letters (Windows)
    for letter in string.ascii_uppercase:
        drive = Path(f"{letter}:\\")
        if not drive.exists():
            continue
        for sub in ("SteamLibrary", "Steam", "Games\\Steam", "Jogos\\SteamLibrary"):
            p = drive / sub
            if p.exists():
                candidates.append(p)

    seen: set[str] = set()
    unique: list[Path] = []
    for c in candidates:
        key = str(c.resolve()).lower()
        if key not in seen:
            seen.add(key)
            unique.append(c)
    return unique


def discover_players_roots() -> list[Path]:
    """Find all Wurm Online 'players' directories on the machine."""
    roots: list[Path] = []

    # 1. Steam libraries (including backups like 'Wurm Online old')
    for lib in _find_steam_libraries():
        common = lib / "steamapps" / "common"
        if common.exists():
            for wurm_dir in sorted(common.glob("Wurm Online*")):
                players_dir = wurm_dir / "gamedata" / "players"
                if players_dir.is_dir():
                    roots.append(players_dir)

    # 2. Standalone Wurm launcher (%USERPROFILE%\wurm\players)
    home = Path.home()
    for sub in (home / "wurm" / "players", home / "Wurm" / "players"):
        if sub.is_dir():
            roots.append(sub)

    # 3. Direct drive folders like D:\Wurm Online\...
    for letter in string.ascii_uppercase:
        drive = Path(f"{letter}:\\")
        if not drive.exists():
            continue
        for wdir in drive.glob("Wurm Online*"):
            for p in (wdir / "gamedata" / "players", wdir / "players"):
                if p.is_dir():
                    roots.append(p)

    seen: set[str] = set()
    unique: list[Path] = []
    for r in roots:
        key = str(r.resolve()).lower()
        if key not in seen:
            seen.add(key)
            unique.append(r)
    return unique


def discover_characters(extra_roots: list[Path] | None = None) -> dict[str, dict]:
    """
    Scan all Wurm players directories and group log folders by character name.
    Returns: { "charname": {"name": "CharName", "log_dirs": [Path, ...], "event_files": int} }
    """
    roots = list(extra_roots or []) + discover_players_roots()
    chars: dict[str, dict] = {}

    seen_log_dirs: set[str] = set()
    for root in roots:
        if not root.exists():
            continue
        # If the user pointed directly to a character folder or logs folder
        if root.name.lower() == "logs" and list(root.glob("_Event.*.txt")):
            char_name = root.parent.name
            key = char_name.lower()
            ld_key = str(root.resolve()).lower()
            if ld_key not in seen_log_dirs:
                seen_log_dirs.add(ld_key)
                entry = chars.setdefault(key, {"name": char_name, "log_dirs": [], "event_files": 0})
                entry["log_dirs"].append(root)
                entry["event_files"] += len(list(root.glob("_Event.*.txt")))
            continue

        if (root / "logs").is_dir() and list((root / "logs").glob("_Event.*.txt")):
            char_name = root.name
            key = char_name.lower()
            ld = root / "logs"
            ld_key = str(ld.resolve()).lower()
            if ld_key not in seen_log_dirs:
                seen_log_dirs.add(ld_key)
                entry = chars.setdefault(key, {"name": char_name, "log_dirs": [], "event_files": 0})
                entry["log_dirs"].append(ld)
                entry["event_files"] += len(list(ld.glob("_Event.*.txt")))
            continue

        # Standard 'players/' parent folder containing one subfolder per character
        for char_dir in sorted(root.iterdir()):
            if not char_dir.is_dir():
                continue
            log_dir = char_dir / "logs"
            if not log_dir.is_dir():
                continue
            ev_files = list(log_dir.glob("_Event.*.txt"))
            if not ev_files:
                continue
            ld_key = str(log_dir.resolve()).lower()
            if ld_key in seen_log_dirs:
                continue
            seen_log_dirs.add(ld_key)
            char_name = char_dir.name
            key = char_name.lower()
            entry = chars.setdefault(key, {"name": char_name, "log_dirs": [], "event_files": 0})
            entry["log_dirs"].append(log_dir)
            entry["event_files"] += len(ev_files)

    return chars


def load_or_create_config() -> dict:
    """Load config.json or auto-generate one from discovered Wurm paths."""
    if CONFIG_FILE.exists():
        try:
            cfg = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(cfg, dict):
                return cfg
        except Exception:
            pass

    chars = discover_characters()
    # Pick default player with the most _Event files
    default_player = ""
    if chars:
        best = max(chars.values(), key=lambda c: c["event_files"])
        default_player = best["name"]

    cfg = {
        "default_player": default_player,
        "extra_paths": [],
        "discovered_characters": {
            c["name"]: [str(p) for p in c["log_dirs"]] for c in chars.values()
        },
    }
    try:
        CONFIG_FILE.write_text(json.dumps(cfg, indent=2, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass
    return cfg
