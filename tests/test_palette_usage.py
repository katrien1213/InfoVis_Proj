"""fix.md ②: every figure reads its colours from Shared_Vis/palette.js.

Fails if a chart file (Intro_Vis, Chapter*_Vis) still holds a hex colour, the removed theme constants
(`categorical`, `facetColor`), or a built-in d3 colour scheme. Legacy_Vis is the archived old app and is skipped.
"""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHART_DIRS = ["Intro_Vis", "Chapter1_Vis", "Chapter2_Vis", "Chapter3_Vis", "Chapter4_Vis", "Chapter5_Vis"]
BANNED = {
    "hex colour": re.compile(r"#[0-9a-fA-F]{6}\b|['\"]#[0-9a-fA-F]{3}['\"]"),
    "old theme constant": re.compile(r"\b(categorical|facetColor)\b"),
    "d3 colour scheme": re.compile(r"d3\.(scheme[A-Z]\w*|interpolate(Blues|Reds|Greens|Oranges|Purples|Greys|Viridis|RdBu|PuOr|BrBG|Spectral)\b)"),
}


def chart_files():
    for d in CHART_DIRS:
        yield from sorted((ROOT / d).glob("*.js"))


def test_chart_files_exist():
    assert len(list(chart_files())) > 20


def test_no_old_colour_constants():
    hits = []
    for f in chart_files():
        for i, line in enumerate(f.read_text().splitlines(), 1):
            for what, rx in BANNED.items():
                if rx.search(line):
                    hits.append(f"{f.relative_to(ROOT)}:{i} {what}: {line.strip()[:100]}")
    assert not hits, "Charts must take colours from Shared_Vis/palette.js:\n" + "\n".join(hits)


def test_theme_no_longer_exports_old_constants():
    theme = (ROOT / "Shared_Vis" / "theme.js").read_text()
    assert not re.search(r"export const (categorical|facetColor)\b", theme)
    assert 'from "./palette.js"' in theme


def test_player_colours_not_reused_as_role_colours():
    pal = (ROOT / "Shared_Vis" / "palette.js").read_text()
    role = dict(re.findall(r"(\w+): \"(#[0-9a-f]{6})\"", pal.split("export const role")[1].split("};")[0]))
    player = re.findall(r"\"(#[0-9a-f]{6})\"", pal.split("export const player")[1].split("};")[0])
    assert len(player) == 2 and not set(player) & set(role.values())
