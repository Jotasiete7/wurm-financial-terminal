"""Automated release packaging for Wurm Finances: clean shareable ZIP + personal backup ZIP + CI bundle."""

from __future__ import annotations

import json
from pathlib import Path
import zipfile

from . import APP_VERSION
from .discovery import CONFIG_FILE, PROJECT_DIR
from .models import CATEGORY_LABELS

PACOTES_DIR = PROJECT_DIR / "pacotes"
DOCS_DIR = PROJECT_DIR / "docs"
WEB_DIR = PROJECT_DIR / "web"
SHARE_README_FILE = DOCS_DIR / "LEIA-ME-COMPARTILHAR.txt"

PUBLIC_REPO_SLUG = "jotasiete7/wurm-financial-terminal"

DEFAULT_SHARE_README = (
    "WURM FINANCIAL TERMINAL\n"
    "1. Abra Wurm_Financial_Terminal.html no navegador e clique em [ABRIR PASTA WURM].\n"
    "2. Para atualizar para a versao mais nova do GitHub, clique em baixar_atualizacao.bat.\n"
    "3. Caso tenha Python 3 instalado, clique em atualizar.bat.\n"
)


def build_clean_standalone_html() -> str:
    """Build a 100% clean standalone HTML with zero personal records."""
    index_tpl = (WEB_DIR / "index.html").read_text(encoding="utf-8")
    css_text = (WEB_DIR / "styles.css").read_text(encoding="utf-8")
    js_text = (WEB_DIR / "app.js").read_text(encoding="utf-8")

    empty_payload = {
        "version": APP_VERSION,
        "player": "",
        "generated_at": "Modo Local (Offline)",
        "categories": CATEGORY_LABELS,
        "players": {},
        "stats": {},
        "milestones": {},
        "aux_wallets": {},
        "records": [],
        "upkeeps": [],
        "annotations": [],
    }
    empty_json = json.dumps(empty_payload, ensure_ascii=False, separators=(",", ":"))

    return index_tpl.replace(
        '<link rel="stylesheet" href="styles.css" />',
        f"<style>\n{css_text}\n</style>",
    ).replace(
        '<script src="data.js"></script>\n  <script src="app.js"></script>',
        f"<script>\nwindow.__WURM_DATA__ = {empty_json};\n</script>\n<script>\n{js_text}\n</script>",
    )


def _collect_source_files() -> list[Path]:
    """Automatically collect all tracked project source and documentation files."""
    files: list[Path] = []
    root_files = (
        "atualizar.bat",
        "baixar_atualizacao.bat",
        "generate_finances.py",
        "README.md",
        "CHANGELOG.md",
        "AGENTS.md",
    )
    for root_name in root_files:
        p = PROJECT_DIR / root_name
        if p.exists():
            files.append(p)

    for folder, pattern in (("web", "*"), ("wurm_finances", "*.py"), ("tests", "*.py")):
        base = PROJECT_DIR / folder
        if base.exists():
            for item in sorted(base.glob(pattern)):
                if item.is_file() and not item.name.startswith("."):
                    files.append(item)
    return files


def _collect_forbidden_tokens(payload: dict) -> set[str]:
    """Gather character names and OS username that must never appear in the public share ZIP."""
    tokens: set[str] = set()
    generic_ignore = {"player", "players", "user", "users", "admin", "default", "wurm", "nenhum", "runner"}

    for pname in (payload.get("players") or {}).keys():
        if len(pname) >= 4 and pname.lower() not in generic_ignore:
            tokens.add(pname.lower())

    if CONFIG_FILE.exists():
        try:
            cfg = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            def_p = str(cfg.get("default_player", "")).strip()
            if len(def_p) >= 4 and def_p.lower() not in generic_ignore:
                tokens.add(def_p.lower())
            for cname in (cfg.get("discovered_characters") or {}).keys():
                if len(cname) >= 4 and cname.lower() not in generic_ignore:
                    tokens.add(cname.lower())
        except Exception:
            pass

    os_user = Path.home().name.strip()
    if len(os_user) >= 4 and os_user.lower() not in generic_ignore:
        tokens.add(os_user.lower())

    return tokens


def _verify_clean_zip(zip_path: Path, forbidden: set[str]) -> None:
    if not forbidden:
        return
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.namelist():
            content_low = zf.read(member).decode("utf-8", errors="ignore").lower()
            # Allow the public GitHub repository slug while still blocking any character data
            sanitized = content_low.replace(PUBLIC_REPO_SLUG, "")
            for tok in forbidden:
                if tok in sanitized:
                    raise ValueError(
                        f"Bloqueio de privacidade: token pessoal '{tok}' encontrado em '{member}' "
                        f"dentro do pacote público!"
                    )


def write_clean_share_zip(zip_path: Path, root_folder_name: str = "wurm-financial-terminal") -> str:
    """Write a clean public ZIP and return the standalone HTML content."""
    leiame_text = (
        SHARE_README_FILE.read_text(encoding="utf-8")
        if SHARE_README_FILE.exists()
        else DEFAULT_SHARE_README
    )
    clean_html = build_clean_standalone_html()
    source_files = _collect_source_files()

    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"{root_folder_name}/Wurm_Financial_Terminal.html", clean_html.encode("utf-8"))
        zf.writestr(f"{root_folder_name}/LEIA-ME.txt", leiame_text.encode("utf-8"))
        for src in source_files:
            rel = src.relative_to(PROJECT_DIR).as_posix()
            zf.write(src, f"{root_folder_name}/{rel}")
    return clean_html


def write_github_release_bundle(out_dir: Path) -> dict[str, Path]:
    """Build clean release artifacts for GitHub Actions Releases (HTML + latest ZIP)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    zip_path = out_dir / "wurm-financial-terminal-latest.zip"
    html_path = out_dir / "Wurm_Financial_Terminal.html"
    clean_html = write_clean_share_zip(zip_path, root_folder_name="wurm-financial-terminal")
    html_path.write_text(clean_html, encoding="utf-8")
    return {"html": html_path, "zip": zip_path}


def build_release_packages(payload: dict, single_html_path: Path) -> dict[str, Path]:
    """Generate clean standalone HTML + share ZIP in root and full backup ZIP inside pacotes/."""
    PACOTES_DIR.mkdir(parents=True, exist_ok=True)

    clean_html_path = PROJECT_DIR / "Wurm_Financial_Terminal.html"
    share_zip_path = PROJECT_DIR / "wurm-finances-v3-para-compartilhar.zip"
    active_slug = (payload.get("player") or "completo").lower()
    backup_zip_path = PACOTES_DIR / f"wurm-finances-v3-backup-{active_slug}.zip"

    clean_html = write_clean_share_zip(share_zip_path, root_folder_name="wurm-financial-terminal")
    clean_html_path.write_text(clean_html, encoding="utf-8")
    forbidden = _collect_forbidden_tokens(payload)
    _verify_clean_zip(share_zip_path, forbidden)

    source_files = _collect_source_files()
    with zipfile.ZipFile(backup_zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        if single_html_path.exists():
            zf.write(single_html_path, f"wurm-finances/{single_html_path.name}")
        for extra_name in ("config.json", "annotations.json"):
            extra_p = PROJECT_DIR / extra_name
            if extra_p.exists():
                zf.write(extra_p, f"wurm-finances/{extra_name}")
        if DOCS_DIR.exists():
            for doc_p in sorted(DOCS_DIR.glob("*")):
                if doc_p.is_file():
                    rel_doc = doc_p.relative_to(PROJECT_DIR).as_posix()
                    zf.write(doc_p, f"wurm-finances/{rel_doc}")
        for src in source_files:
            rel = src.relative_to(PROJECT_DIR).as_posix()
            zf.write(src, f"wurm-finances/{rel}")

    return {"share_zip": share_zip_path, "backup_zip": backup_zip_path}
