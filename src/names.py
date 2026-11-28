"""Name normalisation and match keys shared by the S-scripts.

Sources spell names differently ("Auger-Aliassime" vs "Auger Aliassime",
"Suárez" vs "Suarez", Hawk-Eye "D.THIEM"), so every join goes through these.
"""
from __future__ import annotations

import re
import unicodedata


def normalize_name(name: str | None) -> str:
    """Accents stripped, lower case, letters only: 'Félix Auger-Aliassime' -> 'felixaugeraliassime'."""
    if name is None or name != name:  # None or NaN
        return ""
    decomposed = unicodedata.normalize("NFKD", str(name))
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return re.sub(r"[^a-z]", "", ascii_only.lower())


def he_surname(name: str | None) -> str:
    """Hawk-Eye 'D.THIEM' / 'K. KHACHANOV' / 'A. Davidovich Fokina' -> normalised surname.

    '.' becomes a space, then leading initials are dropped: Hawk-Eye uses one or
    two letters ('D', 'JW', 'Ka', 'J-L'). Everything after them is the surname,
    so multi-word surnames survive. Dropping a 2-letter particle such as 'DE'
    in 'A. DE MINAUR' is harmless because matching is by suffix of the full name.
    """
    if name is None or name != name:
        return ""
    tokens = str(name).replace(".", " ").split()
    while len(tokens) > 1 and len(normalize_name(tokens[0])) <= 2:
        tokens = tokens[1:]
    return normalize_name(" ".join(tokens))


def pair_key(a: str, b: str) -> str:
    """Order-free key for two already-normalised names (never implies who won)."""
    return "|".join(sorted([a, b]))


def mcp_key(year: int, tournament: str, round_: str, p1: str, p2: str) -> tuple:
    """(year, tournament lower, round, sorted names). Round is required: the same
    pair can meet twice in one event (Sinner–Fritz, 2024 Tour Finals RR and F)."""
    return (int(year), str(tournament).strip().lower(), str(round_).strip(),
            pair_key(normalize_name(p1), normalize_name(p2)))


def side_of(name_norm: str, p1_norm: str, p2_norm: str) -> int | None:
    """Which of two players (1 or 2) a normalised full name refers to; None if neither/both."""
    hits = [i for i, p in ((1, p1_norm), (2, p2_norm)) if p and p == name_norm]
    return hits[0] if len(hits) == 1 else None


def surname_side(full_norm: str, s1: str, s2: str) -> int | None:
    """Which Hawk-Eye surname (1 or 2) a Sackmann full name ends with; None if ambiguous."""
    hits = [i for i, s in ((1, s1), (2, s2)) if s and full_norm.endswith(s)]
    return hits[0] if len(hits) == 1 else None
