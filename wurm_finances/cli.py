"""CLI entry point for Wurm Finances v3 (auto-discovery + multi-character)."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys
import webbrowser

from .build import DIST_DIR, LEGACY_SINGLE_HTML, build_artifacts
from .discovery import CONFIG_FILE


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Wurm Finances v3 — Terminal Financeiro")
    parser.add_argument(
        "--player",
        default=None,
        help="Nome do personagem principal a selecionar (padrão: auto-detectado / config.json).",
    )
    parser.add_argument(
        "--path",
        action="append",
        default=[],
        help="Caminho extra de pasta 'players' ou 'logs' do Wurm Online (pode repetir).",
    )
    parser.add_argument(
        "--year",
        default="all",
        help="Ano para filtrar (2024, 2025, 2026 ou 'all' para multi-ano). Padrão: all.",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Executa validação estrita dos dados e retorna código de saída != 0 se houver falha.",
    )
    parser.add_argument(
        "--no-single-file",
        action="store_true",
        help="Gera apenas a pasta dist/ sem atualizar o HTML único na raiz.",
    )
    parser.add_argument(
        "--open",
        action="store_true",
        help="Abre o terminal financeiro no navegador padrão após gerar.",
    )
    parser.add_argument(
        "--pack",
        action="store_true",
        default=None,
        help="Força a geração dos pacotes .zip em pacotes/ (automático se a pasta pacotes/ existir).",
    )
    parser.add_argument(
        "--no-pack",
        action="store_true",
        help="Pula a atualização dos pacotes .zip em pacotes/.",
    )

    args = parser.parse_args(argv)
    year_filter: int | None = None if str(args.year).lower() == "all" else int(args.year)
    extra_paths = [Path(p) for p in args.path if p]
    pack_mode: bool | None = False if args.no_pack else (True if args.pack else None)

    payload, ok, errors, parsed_files, cached_files, packages = build_artifacts(
        year_filter=year_filter,
        single_file=not args.no_single_file,
        player_filter=args.player,
        extra_paths=extra_paths,
        pack_releases=pack_mode,
    )

    players = payload.get("players", {})
    default_player = payload.get("player", "—")
    recs = payload["records"]
    stats = payload["stats"]

    print(f"Configuração:         {CONFIG_FILE}")
    print(f"Arquivos processados: {parsed_files} lidos | {cached_files} em cache")
    print(f"Personagens achados:  {len(players)} -> " + ", ".join(
        f"{name} ({len(ds['records'])} ops)" for name, ds in players.items()
    ))
    print(f"Personagem ativo:     {default_player}")
    print(f"Anos disponíveis:     {', '.join(map(str, stats.get('years', [])))}")
    print(f"Total de registros:   {len(recs)} ({stats.get('nonzero_events', 0)} c/ variação != 0)")
    print(
        f"Variação explicada:   {stats.get('explained_events_pct', 0)}% dos eventos | "
        f"{stats.get('explained_abs_delta_pct', 0)}% do volume financeiro"
    )
    if recs:
        print(f"Primeiro registro:    {recs[0]['ts']} -> {recs[0]['fmt']}")
        print(f"Último registro:      {recs[-1]['ts']} -> {recs[-1]['fmt']}")
    print(f"Saída dist/:          {DIST_DIR / 'index.html'}")
    if not args.no_single_file:
        print(f"Saída arquivo único:  {LEGACY_SINGLE_HTML}")
    if packages.get("share_zip"):
        print(f"ZIP p/ compartilhar:  {packages['share_zip']}")
    if packages.get("backup_zip"):
        print(f"ZIP de backup:        {packages['backup_zip']}")

    if not ok:
        print("\n[ERRO DE VALIDAÇÃO]", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        if args.check:
            return 1
    elif args.check:
        print("\n[CHECK OK] Todas as invariantes financeiras foram validadas com sucesso.")

    if args.open:
        target = LEGACY_SINGLE_HTML if LEGACY_SINGLE_HTML.exists() else (DIST_DIR / "index.html")
        webbrowser.open(target.as_uri())

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
