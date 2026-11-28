"""S1: match master tables for sample M (MCP) and sample H (Hawk-Eye).

Outputs (each with a same-name .md):
  Data/processed/shared/matches_mcp.csv   one row per MCP match in sample M (expected 635)
  Data/processed/shared/matches_he.csv    one row per Hawk-Eye singles match, sample H (expected 792)
  Data/interim/mcp_points_M.parquet       MCP points for sample M (reused by S2+)
  Data/interim/s1_*.csv                   unlinked / mismatch / ambiguous lists for review

Winner rule (CLAUDE.md): Sackmann winner/loser is the primary source. MCP and
Hawk-Eye last points are only checks; disagreements are listed, never applied.
Nothing here assumes Player 1 (or the first name in match_id) won.

Run:  python src/s1_matches.py [--upset-gap 30] [--limit-ids N]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from names import he_surname, mcp_key, normalize_name, side_of, surname_side  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"

M_TOURNAMENTS = {"Australian Open", "Roland Garros", "Wimbledon", "US Open", "Tour Finals", "Riyadh Finals"}
FINALS = {"Tour Finals", "Riyadh Finals"}
M_START, M_END = 20240101, 20251231
EXPECTED = {"mcp_rows": 635, "mcp_linked": 607, "he_rows": 792, "he_linked": 778}
SACKMANN_COLS = ["tourney_id", "tourney_name", "tourney_date", "round", "surface", "best_of", "score", "minutes",
                 "winner_name", "loser_name", "winner_rank", "loser_rank", "winner_rank_points", "loser_rank_points"]


# ---------- loading ----------

def load_sackmann(years: list[int]) -> pd.DataFrame:
    """Main-tour ATP + WTA match files only (qualifying intentionally not linked; see .md)."""
    frames = []
    for league in ("atp", "wta"):
        for year in years:
            path = RAW / "sackmann" / league / f"{league}_matches_{year}.csv"
            df = pd.read_csv(path, usecols=SACKMANN_COLS)
            frames.append(df.assign(league=league))
    s = pd.concat(frames, ignore_index=True)
    s = s.assign(year=(s["tourney_date"] // 10000).astype(int),
                 tourney_lc=s["tourney_name"].str.strip().str.lower(),
                 round=s["round"].str.strip(),
                 w_norm=s["winner_name"].map(normalize_name),
                 l_norm=s["loser_name"].map(normalize_name))
    return s


def load_mcp_matches(limit: int | None, ids: list[str] | None = None) -> pd.DataFrame:
    frames = [pd.read_csv(RAW / "mcp" / f"charting-{g.lower()}-matches.csv").assign(gender=g) for g in ("M", "W")]
    m = pd.concat(frames, ignore_index=True)
    m = m.assign(Tournament=m["Tournament"].str.strip(), Round=m["Round"].str.strip(),
                 Date=pd.to_numeric(m["Date"], errors="coerce"))
    m = m.loc[m["Date"].between(M_START, M_END) & m["Tournament"].isin(M_TOURNAMENTS)].copy()
    m = m.sort_values("match_id").reset_index(drop=True)
    m["Date"] = m["Date"].astype("Int64")
    if ids:
        return m.loc[m["match_id"].isin(ids)].reset_index(drop=True)
    return m.head(limit) if limit else m


def load_mcp_points(match_ids: set[str]) -> pd.DataFrame:
    """Filter the large points files to sample M while reading (chunked), keep all columns as text."""
    keep = []
    for g in ("m", "w"):
        path = RAW / "mcp" / f"charting-{g}-points-2020s.csv"
        for chunk in pd.read_csv(path, dtype=str, chunksize=200_000, encoding_errors="replace"):
            keep.append(chunk.loc[chunk["match_id"].isin(match_ids)])
    pts = pd.concat(keep, ignore_index=True)
    for col in ("Pt", "Set1", "Set2", "Gm1", "Gm2", "Svr", "PtWinner"):
        pts[col] = pd.to_numeric(pts[col], errors="coerce").astype("Int64")
    return pts


# ---------- MCP ----------

def mcp_last_point(pts: pd.DataFrame, matches: pd.DataFrame) -> pd.DataFrame:
    """Per match: who won the last charted point, and whether that point could end the match.

    Set1/Set2 are the set score *before* the point, so the point can end the match
    only if its winner already had (sets needed - 1) sets.
    """
    last = pts.sort_values(["match_id", "Pt"]).groupby("match_id").tail(1).set_index("match_id")
    n_points = pts.groupby("match_id").size().rename("n_points")
    out = matches[["match_id", "Player 1", "Player 2", "Best of"]].set_index("match_id").join(last).join(n_points)
    side = out["PtWinner"]
    out["mcp_last_point_winner"] = np.where(side == 1, out["Player 1"], np.where(side == 2, out["Player 2"], None))
    sets_before = np.where(side == 1, out["Set1"], np.where(side == 2, out["Set2"], np.nan)).astype(float)
    needed = pd.to_numeric(out["Best of"], errors="coerce") // 2 + 1
    out["mcp_last_point_ends_match"] = (sets_before == needed - 1)
    return out[["n_points", "mcp_last_point_winner", "mcp_last_point_ends_match"]].reset_index()


def build_mcp(matches: pd.DataFrame, sack: pd.DataFrame, pts: pd.DataFrame, upset_gap: int):
    # Only events in sample M matter; e.g. Davis Cup rubbers legitimately repeat keys.
    sack = sack.loc[sack["tourney_lc"].isin({t.lower() for t in M_TOURNAMENTS})]
    sk = sack.assign(key=[(y, t, r, "|".join(sorted([w, l])))
                          for y, t, r, w, l in zip(sack["year"], sack["tourney_lc"], sack["round"],
                                                   sack["w_norm"], sack["l_norm"])])
    dupes = sk.loc[sk["key"].duplicated(keep=False)]
    if len(dupes):
        raise ValueError(f"Sackmann keys not unique ({len(dupes)} rows); refusing to pick one:\n{dupes.head()}")
    sk = sk.set_index("key")

    m = matches.assign(year=matches["Date"] // 10000)
    m["key"] = [mcp_key(y, t, r, a, b) for y, t, r, a, b in
                zip(m["year"], m["Tournament"], m["Round"], m["Player 1"], m["Player 2"])]
    joined = m.join(sk[["tourney_id", "surface", "best_of", "score", "minutes", "winner_name", "loser_name",
                        "w_norm", "winner_rank", "loser_rank", "winner_rank_points", "loser_rank_points"]]
                    .rename(columns={"surface": "sk_surface"}), on="key")
    joined["linked"] = joined["tourney_id"].notna()

    # Map Sackmann's winner onto the charted names by name, never by position.
    p1n, p2n = joined["Player 1"].map(normalize_name), joined["Player 2"].map(normalize_name)
    side = [side_of(w, a, b) if isinstance(w, str) else None for w, a, b in zip(joined["w_norm"], p1n, p2n)]
    joined["winner"] = [r["Player 1"] if s == 1 else r["Player 2"] if s == 2 else None
                        for s, (_, r) in zip(side, joined.iterrows())]
    joined["loser"] = [r["Player 2"] if s == 1 else r["Player 1"] if s == 2 else None
                       for s, (_, r) in zip(side, joined.iterrows())]
    joined["winner_source"] = np.where(joined["winner"].notna(), "sackmann", "")

    joined = joined.merge(mcp_last_point(pts, matches), on="match_id", how="left")
    checkable = joined["winner"].notna() & joined["mcp_last_point_winner"].notna()
    agree = joined["winner"] == joined["mcp_last_point_winner"]
    joined["winner_check_mcp"] = np.select([~checkable, agree], ["not_checkable", "agree"], "disagree")

    joined["rank_gap"] = joined["winner_rank"] - joined["loser_rank"]
    joined["is_upset"] = (joined["rank_gap"] >= upset_gap).astype("boolean")
    joined.loc[joined["rank_gap"].isna(), "is_upset"] = pd.NA
    joined["tier"] = np.where(joined["Tournament"].isin(FINALS), "finals", "grand_slam")
    joined["surface"] = joined["Surface"].fillna(joined["sk_surface"])

    out = joined.rename(columns={"Date": "date", "Tournament": "tournament", "Round": "round",
                                 "Player 1": "player1", "Player 2": "player2", "Best of": "best_of_mcp",
                                 "tourney_id": "sackmann_tourney_id"})
    cols = ["match_id", "gender", "date", "year", "tournament", "tier", "round", "surface", "best_of_mcp",
            "player1", "player2", "linked", "sackmann_tourney_id", "winner", "loser", "winner_source",
            "winner_rank", "loser_rank", "winner_rank_points", "loser_rank_points", "rank_gap", "is_upset",
            "score", "minutes", "n_points", "mcp_last_point_winner", "mcp_last_point_ends_match", "winner_check_mcp"]
    return out[cols]


# ---------- Hawk-Eye ----------

def he_last_points(match_ids: list[str]) -> pd.DataFrame:
    rows = []
    cols = ["point_winner_id", "p1_cum_sets", "p2_cum_sets", "player1", "player2"]
    for mid in match_ids:
        path = RAW / "hawkeye" / "play_by_play" / f"{mid}_pbp.csv"
        if not path.exists():
            rows.append({"match_id": mid, "he_pbp_points": 0})
            continue
        # ~34 pbp files have no player1/player2/p*_cum_sets columns; read what exists.
        p = pd.read_csv(path, usecols=lambda c: c in cols, dtype=str)
        last = p.iloc[-1].to_dict() if len(p) else {}
        rows.append({"match_id": mid, "he_pbp_points": len(p),
                     "he_last_point_winner_id": last.get("point_winner_id"),
                     "he_p1_cum_sets": last.get("p1_cum_sets"), "he_p2_cum_sets": last.get("p2_cum_sets")})
    return pd.DataFrame(rows)


def build_he(sack: pd.DataFrame, limit: int | None, upset_gap: int):
    cat = pd.read_csv(RAW / "hawkeye" / "misc" / "catalogue_all_matches_available.csv", dtype={"player1_id": str, "player2_id": str})
    he = cat.loc[cat["match_type"].isin(["Men's Singles", "Women's Singles"])].sort_values("match_id").reset_index(drop=True)
    if limit:
        he = he.head(limit)
    he = he.assign(s1=he["player1"].map(he_surname), s2=he["player2"].map(he_surname),
                   tourney_lc=he["tournament"].str.replace("_", " ").str.lower())

    links, ambiguous = [], []
    groups = {k: g for k, g in sack.groupby(["year", "league", "tourney_lc"])}
    for r in he.itertuples():
        cand = groups.get((r.year, r.league, r.tourney_lc))
        hits = []
        if cand is not None:
            for c in cand.itertuples():
                w, l = surname_side(c.w_norm, r.s1, r.s2), surname_side(c.l_norm, r.s1, r.s2)
                if w is not None and l is not None and w != l:
                    hits.append((c.Index, w))
        if len(hits) == 1:
            links.append({"match_id": r.match_id, "sk_index": hits[0][0], "winner_side": hits[0][1]})
        elif len(hits) > 1:
            ambiguous.append({"match_id": r.match_id, "player1": r.player1, "player2": r.player2, "n_candidates": len(hits)})
    link = pd.DataFrame(links, columns=["match_id", "sk_index", "winner_side"])
    sk_cols = ["tourney_id", "round", "surface", "best_of", "score", "minutes", "winner_name", "loser_name",
               "winner_rank", "loser_rank", "winner_rank_points", "loser_rank_points"]
    link = link.join(sack[sk_cols], on="sk_index")
    out = he.merge(link, on="match_id", how="left")
    out["linked"] = out["tourney_id"].notna()

    side = out["winner_side"]
    out["winner"] = np.where(side == 1, out["player1"], np.where(side == 2, out["player2"], None))
    out["loser"] = np.where(side == 1, out["player2"], np.where(side == 2, out["player1"], None))
    out["winner_id"] = np.where(side == 1, out["player1_id"], np.where(side == 2, out["player2_id"], None))
    out["winner_source"] = np.where(out["winner"].notna(), "sackmann", "")

    out = out.merge(he_last_points(out["match_id"].tolist()), on="match_id", how="left")
    lp = out["he_last_point_winner_id"]
    out["he_last_point_winner"] = np.where(lp == out["player1_id"], out["player1"],
                                           np.where(lp == out["player2_id"], out["player2"], None))
    checkable = out["winner"].notna() & out["he_last_point_winner"].notna()
    out["winner_check_he"] = np.select([~checkable, out["winner"] == out["he_last_point_winner"]],
                                       ["not_checkable", "agree"], "disagree")

    out["rank_gap"] = out["winner_rank"] - out["loser_rank"]
    out["is_upset"] = (out["rank_gap"] >= upset_gap).astype("boolean")
    out.loc[out["rank_gap"].isna(), "is_upset"] = pd.NA
    out["gender"] = np.where(out["league"] == "atp", "M", "W")
    out["tier"] = "grand_slam"
    out = out.rename(columns={"tourney_id": "sackmann_tourney_id"})
    cols = ["match_id", "gender", "league", "year", "tournament", "tier", "round", "surface", "match_status",
            "num_sets_completed", "player1", "player1_id", "player2", "player2_id", "linked", "sackmann_tourney_id",
            "winner", "loser", "winner_id", "winner_source", "winner_rank", "loser_rank", "winner_rank_points",
            "loser_rank_points", "rank_gap", "is_upset", "score", "minutes", "best_of", "he_pbp_points",
            "he_last_point_winner", "he_p1_cum_sets", "he_p2_cum_sets", "winner_check_he"]
    return out[cols], pd.DataFrame(ambiguous)


# ---------- docs and report ----------

MD_COMMON = """
## Sample and caveats
- Generated by `src/s1_matches.py` (S1). Licence CC BY-NC-SA 4.0 — Jeff Sackmann / Tennis Abstract (MCP, ATP/WTA
  matches via the Aneeshers/tennis-sackmann-archive mirror){he_credit}.
- Ranks, score, minutes, winner/loser come from Sackmann **main-tour** files only; qualifying matches stay unlinked
  (columns empty) by design. Unlinked rows are kept, never dropped; see `Data/interim/s1_unlinked_*.csv`.
- `winner`/`loser` are filled only from Sackmann (`winner_source = sackmann`). Last-point checks are reported in
  `winner_check_*` and never overwrite the winner. Player 1/Player 2 order carries no meaning.
- `rank_gap` = winner_rank − loser_rank (positive: the lower-ranked player won); `is_upset` = rank_gap ≥ {gap}
  (threshold set by `--upset-gap`); empty when either rank is missing.
"""


def write_md(path: Path, title: str, sample: str, fields: dict[str, str], gap: int, he: bool) -> None:
    lines = [f"# {path.name}", "", title, "", f"**Sample:** {sample}", "", "## Fields", "", "| field | meaning |", "|---|---|"]
    lines += [f"| {k} | {v} |" for k, v in fields.items()]
    lines.append(MD_COMMON.format(gap=gap, he_credit="; Hawk-Eye data via seracio/hawkeye" if he else ""))
    path.with_suffix(".md").write_text("\n".join(lines))


MCP_FIELDS = {
    "match_id": "MCP match id", "gender": "facet: M / W", "date": "match date (yyyymmdd, MCP)", "year": "from date",
    "tournament": "MCP tournament (stripped)", "tier": "facet: grand_slam / finals", "round": "R128 … F, RR, Q1–Q3",
    "surface": "MCP surface (Sackmann if missing)", "best_of_mcp": "best of 3/5 (MCP)",
    "player1, player2": "names as charted (order has no meaning)", "linked": "matched to a Sackmann row",
    "sackmann_tourney_id": "Sackmann tourney_id", "winner, loser": "from Sackmann, mapped onto MCP spelling",
    "winner_source": "`sackmann` or empty", "winner_rank, loser_rank": "ATP/WTA rank at the event (Sackmann)",
    "winner_rank_points, loser_rank_points": "ranking points", "rank_gap": "winner_rank − loser_rank",
    "is_upset": "rank_gap ≥ threshold", "score, minutes": "Sackmann", "n_points": "charted points in MCP points-2020s",
    "mcp_last_point_winner": "winner of the last charted point (PtWinner)",
    "mcp_last_point_ends_match": "that point could end the match given Set1/Set2 before it and best-of",
    "winner_check_mcp": "agree / disagree / not_checkable (Sackmann winner vs last charted point)",
}
HE_FIELDS = {
    "match_id": "Hawk-Eye match id", "gender": "facet from league", "league": "atp / wta", "year": "catalogue year",
    "tournament": "catalogue tournament", "tier": "facet: grand_slam", "round": "from Sackmann (catalogue has none)",
    "surface": "Sackmann", "match_status": "catalogue C / I / R (meaning not yet confirmed; nothing excluded)",
    "num_sets_completed": "catalogue", "player1, player2, *_id": "catalogue names and ids (order has no meaning)",
    "linked": "matched to a Sackmann row by (year, league, tournament, sorted surnames)",
    "winner, loser, winner_id": "from Sackmann, mapped onto catalogue names by surname",
    "winner_source": "`sackmann` or empty", "winner_rank … is_upset, score, minutes, best_of": "as in matches_mcp",
    "he_pbp_points": "points in the pbp file", "he_last_point_winner": "point_winner_id of the last pbp row",
    "he_p1_cum_sets, he_p2_cum_sets": "cumulative sets on the last pbp row (as recorded)",
    "winner_check_he": "agree / disagree / not_checkable",
}


def missing_report(df: pd.DataFrame) -> str:
    rates = df.isna().mean().loc[lambda s: s > 0].sort_values(ascending=False)
    return ", ".join(f"{k} {v:.1%}" for k, v in rates.items()) or "none"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--upset-gap", type=int, default=30)
    ap.add_argument("--limit-ids", type=int, default=None, help="only the first N matches of each sample (smoke test)")
    ap.add_argument("--ids", default=None, help="comma-separated MCP match_ids (smoke test; implies --limit-ids 3 for H)")
    args = ap.parse_args()
    ids = args.ids.split(",") if args.ids else None
    if ids and not args.limit_ids:
        args.limit_ids = len(ids)
    INTERIM.mkdir(parents=True, exist_ok=True)
    SHARED.mkdir(parents=True, exist_ok=True)
    suffix = f"_limit{args.limit_ids}" if args.limit_ids else ""

    sack_m = load_sackmann([2024, 2025])
    matches = load_mcp_matches(args.limit_ids, ids)
    pts = load_mcp_points(set(matches["match_id"]))
    if not args.limit_ids:
        pts.to_parquet(INTERIM / "mcp_points_M.parquet", index=False)
    mcp = build_mcp(matches, sack_m, pts, args.upset_gap)

    sack_h = load_sackmann([2019, 2020, 2021])
    he, ambiguous = build_he(sack_h, args.limit_ids, args.upset_gap)

    out_mcp, out_he = SHARED / f"matches_mcp{suffix}.csv", SHARED / f"matches_he{suffix}.csv"
    if args.limit_ids:  # smoke-test output stays out of processed/
        out_mcp, out_he = INTERIM / out_mcp.name, INTERIM / out_he.name
    mcp.to_csv(out_mcp, index=False)
    he.to_csv(out_he, index=False)
    if not args.limit_ids:
        write_md(out_mcp, "MCP match master table (one row per match).",
                 "M — MCP charted matches 2024-01-01…2025-12-31 at AO, RG, Wimbledon, USO, Tour Finals (men), "
                 "Riyadh Finals (women); in charted matches only (volunteer-annotated, skewed to popular players).",
                 MCP_FIELDS, args.upset_gap, he=False)
        write_md(out_he, "Hawk-Eye match master table (one row per singles match).",
                 "H — Hawk-Eye catalogue singles (men's and women's main draw; doubles and qualifying excluded): "
                 "RG 2019, AO 2020–21, RG 2020–21. All match_status values kept.",
                 HE_FIELDS, args.upset_gap, he=True)

    unl_mcp = mcp.loc[~mcp["linked"], ["match_id", "gender", "tournament", "round", "player1", "player2"]]
    unl_he = he.loc[~he["linked"], ["match_id", "league", "year", "tournament", "match_status", "player1", "player2"]]
    mism_mcp = mcp.loc[mcp["winner_check_mcp"] == "disagree"]
    mism_he = he.loc[he["winner_check_he"] == "disagree"]
    for df, name in [(unl_mcp, "s1_unlinked_mcp"), (unl_he, "s1_unlinked_he"), (mism_mcp, "s1_winner_mismatch_mcp"),
                     (mism_he, "s1_winner_mismatch_he"), (ambiguous, "s1_ambiguous_he")]:
        df.to_csv(INTERIM / f"{name}{suffix}.csv", index=False)

    lim = bool(args.limit_ids)
    print("=== S1 verification report ===")
    print(f"MCP rows {len(mcp)} (expected {EXPECTED['mcp_rows'] if not lim else args.limit_ids}); "
          f"by gender {mcp['gender'].value_counts().to_dict()}; match_id unique: {mcp['match_id'].is_unique}")
    print(f"MCP linked {int(mcp['linked'].sum())} (expected ~{EXPECTED['mcp_linked']}); unlinked {len(unl_mcp)}, "
          f"of which qualifying {int(unl_mcp['round'].str.startswith('Q').sum())}")
    print(f"MCP points rows {len(pts):,} (expected ~116,577 for full M); matches without points "
          f"{int(mcp['n_points'].isna().sum())}")
    print(f"MCP winner check: {mcp['winner_check_mcp'].value_counts().to_dict()}")
    print(f"MCP disagreements where last point could not end the match: "
          f"{int((~mism_mcp['mcp_last_point_ends_match'].astype(bool)).sum())}/{len(mism_mcp)}")
    print(f"MCP upsets (gap ≥ {args.upset_gap}): {int(mcp['is_upset'].sum())}; rank missing {int(mcp['rank_gap'].isna().sum())}")
    print(f"MCP missing rates: {missing_report(mcp)}")
    print(f"HE rows {len(he)} (expected {EXPECTED['he_rows'] if not lim else args.limit_ids}); "
          f"by league {he['league'].value_counts().to_dict()}; unique: {he['match_id'].is_unique}")
    print(f"HE linked {int(he['linked'].sum())} (expected ~{EXPECTED['he_linked']}); unlinked {len(unl_he)}; ambiguous {len(ambiguous)}")
    print(f"HE winner check by match_status:\n{pd.crosstab(he['match_status'], he['winner_check_he'])}")
    print(f"HE missing rates: {missing_report(he)}")
    if len(unl_mcp):
        print("\nUnlinked MCP matches:\n" + unl_mcp.to_string(index=False))
    if len(unl_he):
        print("\nUnlinked Hawk-Eye matches:\n" + unl_he.to_string(index=False))
    if len(mism_mcp):
        print("\nMCP winner mismatches:\n" + mism_mcp[["match_id", "winner", "mcp_last_point_winner",
                                                         "mcp_last_point_ends_match", "n_points"]].to_string(index=False))
    if len(mism_he):
        print("\nHE winner mismatches:\n" + mism_he[["match_id", "match_status", "winner", "he_last_point_winner",
                                                      "he_p1_cum_sets", "he_p2_cum_sets"]].to_string(index=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
