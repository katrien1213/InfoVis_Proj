"""4.2 data: who plays safe and who takes risks on high-pressure points? (sample M)

Unit: player, pooled over all their M matches. High-pressure (HP) points = break point, set point,
match point, or tiebreak from 5-5 (8-8 in a 10-point tiebreak); flags from `score_situation` (4.1b).
Players need >= MIN_HP HP points.

  variation  mean of two normalised Shannon entropies on HP points: serve direction (wide/body/T) / log 3
             and rally shot category (9 categories) / log 9
  risk       main: (winners + unforced errors) / shots hit on HP points (winners = ace, unreturnable,
             rally winner; double faults are not unforced errors, as in 4.1b)
             alt:  share of rally groundstrokes/slices (3rd shot on, incoming ball to corner 1 or 3) hit
             down the line (1->3, 3->1) or as inside-out forehands (3->3 right-handers, 1->1 left-handers)
  outcome    HP win rate, and its difference from a role-adjusted baseline:
             expected = regular serve win x HP share on serve + regular return win x HP share on return
             (HP points mix the player's own break points faced and break points held, in proportions that
             differ by player; the plain regular rate would mix that in)

Grid: quintiles of variation x quintiles of risk, within each gender facet and risk definition. Cell
means with a bootstrap 95% CI resampling players (B = 1000, seed 42); masked if the cell has < 30 HP points.

Output: Data/processed/ch4/clutch_heatmap.json (+ .md)
Run:    python src/ch4_clutch_heatmap.py           (full)
        python src/ch4_clutch_heatmap.py --dry 3   (3 case matches, MIN_HP 5, nothing written)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch4_winner_error import load_matches, player_tiers, score_situation, tier_of  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "mcp"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch4" / "clutch_heatmap.json"

MIN_HP, MASK_N, B, SEED, Q = 20, 30, 1000, 42, 5
SERVE_DIRS = ["wide", "body", "T"]
RALLY_CATS = ["groundstroke", "slice", "volley", "drop", "lob", "overhead", "half_volley", "swinging_volley", "trick"]
GENDERS = ["all", "M", "W"]
RISKS = ["main", "alt"]


# ---------- pure helpers (tested) ----------

def norm_entropy(counts, k: int) -> float:
    """Shannon entropy of the counts divided by log(k): 0 = one category only, 1 = all k equally used."""
    c = np.asarray([x for x in counts if x > 0], dtype=float)
    if c.sum() == 0:
        return float("nan")
    p = c / c.sum()
    return float(-(p * np.log(p)).sum() / np.log(k))


def alt_risk_kind(prev_dir: str, own_dir: str, side: str, hand: str) -> str | None:
    """Classify a rally shot by where the incoming ball went (the hitter's corner) and where it was sent.

    MCP directions are geometric (1 = a right-hander's forehand side, 3 = backhand side), so the corner
    does not depend on handedness; only "inside-out" does. Returns None when the shot is not eligible."""
    if prev_dir not in ("1", "3") or own_dir not in ("1", "2", "3"):
        return None
    if {prev_dir, own_dir} == {"1", "3"}:
        return "down_the_line"
    inside_corner = "3" if hand == "R" else "1"
    if side == "fh" and prev_dir == own_dir == inside_corner:
        return "inside_out"
    return "other"


def role_adjusted_expected(reg_serve_win: float, reg_return_win: float, hp_serve_share: float) -> float:
    return reg_serve_win * hp_serve_share + reg_return_win * (1 - hp_serve_share)


def quintile(values: pd.Series, q: int = Q) -> pd.Series:
    """1..q by rank, so ties split evenly and every bin gets ~len/q players."""
    r = values.rank(method="first")
    return np.ceil(r * q / len(values)).astype(int)


def boot_ci(values: np.ndarray, rng: np.random.Generator) -> tuple[float | None, float | None]:
    if len(values) == 0:
        return None, None
    if len(values) == 1:
        return float(values[0]), float(values[0])
    idx = rng.integers(0, len(values), size=(B, len(values)))
    lo, hi = np.percentile(values[idx].mean(axis=1), [2.5, 97.5])
    return float(lo), float(hi)


def risk_contrast(a: pd.DataFrame, rng: np.random.Generator) -> dict:
    """Riskiest − safest risk quintile (main definition, all players): HP win rate and HP − own baseline.

    Added for Chapter 5.2, which needs a CI for the contrast in the summary. Own generator, so the cell CIs keep
    their draws. CI: bootstrap resampling players within each quintile independently (B draws), difference of means.
    """
    safe, risky = a.loc[a["rq_main"] == 1], a.loc[a["rq_main"] == Q]
    out = {"n_safe": int(len(safe)), "n_risky": int(len(risky))}
    for key in ("hp_win", "diff"):
        s, r = safe[key].to_numpy(float), risky[key].to_numpy(float)
        boot = r[rng.integers(0, len(r), size=(B, len(r)))].mean(axis=1) - s[rng.integers(0, len(s), size=(B, len(s)))].mean(axis=1)
        lo, hi = np.percentile(boot, [2.5, 97.5])
        out[key] = {"risky": round(float(r.mean()), 4), "safe": round(float(s.mean()), 4),
                    "diff": round(float(r.mean() - s.mean()), 4), "ci": [round(float(lo), 4), round(float(hi), 4)]}
    return out


# ---------- loading ----------

def load_points(m: pd.DataFrame) -> pd.DataFrame:
    """Parsed points of sample M with server/returner names and the HP flag."""
    mp = pd.read_parquet(INTERIM / "mcp_points_M.parquet",
                         columns=["match_id", "Pt", "Set1", "Set2", "Gm1", "Gm2", "Pts", "Svr", "PtWinner"])
    pp = pd.read_parquet(INTERIM / "points_parsed.parquet", columns=["match_id", "Pt", "parse_ok"])
    d = mp.loc[mp["match_id"].isin(set(m["match_id"]))].merge(pp, on=["match_id", "Pt"], how="left")
    d = d.loc[d["parse_ok"].fillna(False).astype(bool)].merge(m, on="match_id").reset_index(drop=True)
    s1 = (d["Svr"] == 1).to_numpy()
    final_tb = np.where(d["tournament"].str.contains("Finals"), 7, 10)
    flags = pd.DataFrame([score_situation(int(a if v else b), int(b if v else a), int(g1 if v else g2), int(g2 if v else g1), p, int(bo), int(tb))
                          for v, a, b, g1, g2, p, bo, tb in zip(s1, d["Set1"], d["Set2"], d["Gm1"], d["Gm2"], d["Pts"], d["best_of_mcp"], final_tb)])
    d["hp"] = (flags["break_point"] | flags["set_point"] | flags["match_point"] | flags["tiebreak_key"]).to_numpy()
    d["server"] = np.where(s1, d["player1"], d["player2"])
    d["returner"] = np.where(s1, d["player2"], d["player1"])
    d["server_won"] = (d["PtWinner"] == d["Svr"]).to_numpy()
    return d


def outcome_table(d: pd.DataFrame) -> pd.DataFrame:
    """Per player: HP points and wins, HP share on serve, regular serve/return win rates, baseline."""
    srv = d.assign(player=d["server"], serving=True, won=d["server_won"])
    ret = d.assign(player=d["returner"], serving=False, won=~d["server_won"])
    p = pd.concat([srv, ret])[["player", "gender", "hp", "serving", "won"]]
    g = p.groupby(["player", "gender"])
    out = pd.DataFrame({
        "hp_points": g["hp"].sum(),
        "hp_won": g.apply(lambda x: x.loc[x["hp"], "won"].sum()),
        "hp_serve": g.apply(lambda x: x.loc[x["hp"], "serving"].sum()),
        "reg_serve_win": g.apply(lambda x: x.loc[~x["hp"] & x["serving"], "won"].mean()),
        "reg_return_win": g.apply(lambda x: x.loc[~x["hp"] & ~x["serving"], "won"].mean()),
        "reg_points": g.apply(lambda x: int((~x["hp"]).sum())),
    }).reset_index()
    out["hp_win"] = out["hp_won"] / out["hp_points"]
    out["hp_serve_share"] = out["hp_serve"] / out["hp_points"]
    out["expected"] = role_adjusted_expected(out["reg_serve_win"], out["reg_return_win"], out["hp_serve_share"])
    out["diff"] = out["hp_win"] - out["expected"]
    out["reg_win_plain"] = (g.apply(lambda x: x.loc[~x["hp"], "won"].mean())).to_numpy()
    return out


def hands(m: pd.DataFrame) -> pd.DataFrame:
    raw = pd.concat([pd.read_csv(RAW / f"charting-{g}-matches.csv", usecols=["match_id", "Pl 1 hand", "Pl 2 hand"]) for g in "mw"])
    raw = raw.loc[raw["match_id"].isin(set(m["match_id"]))]
    return pd.concat([raw[["match_id", "Pl 1 hand"]].rename(columns={"Pl 1 hand": "hand"}).assign(hitter=1),
                      raw[["match_id", "Pl 2 hand"]].rename(columns={"Pl 2 hand": "hand"}).assign(hitter=2)])


def style_table(d: pd.DataFrame, m: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Per player on HP points: entropies, main risk, alt risk."""
    s = pd.read_parquet(INTERIM / "shots.parquet",
                        columns=["match_id", "Pt", "shot_idx", "category", "side", "direction", "outcome", "hitter", "hitter_name"])
    s = s.merge(d.loc[d["hp"], ["match_id", "Pt"]], on=["match_id", "Pt"])  # HP points of parsed matches only
    s = s.merge(hands(m), on=["match_id", "hitter"], how="left")
    by = "hitter_name"

    serves = s.loc[(s["category"] == "serve") & s["direction"].isin(SERVE_DIRS)]
    rally = s.loc[(s["shot_idx"] >= 1) & s["category"].isin(RALLY_CATS)]
    serve_h = serves.groupby(by)["direction"].apply(lambda x: norm_entropy(x.value_counts().reindex(SERVE_DIRS, fill_value=0), 3))
    cat_h = rally.groupby(by)["category"].apply(lambda x: norm_entropy(x.value_counts().reindex(RALLY_CATS, fill_value=0), len(RALLY_CATS)))

    hit = s.loc[s["shot_idx"] >= 0]
    win = hit["outcome"].isin(["ace", "unreturnable", "winner"])
    ufe = hit["outcome"] == "unforced"
    main = pd.DataFrame({"shots": hit.groupby(by).size(), "winners": win.groupby(hit[by]).sum(), "unforced": ufe.groupby(hit[by]).sum()})

    hit = hit.sort_values(["match_id", "Pt", "shot_idx"])
    hit = hit.assign(prev=hit.groupby(["match_id", "Pt"])["direction"].shift(1))
    gs = hit.loc[(hit["shot_idx"] >= 2) & hit["category"].isin(["groundstroke", "slice"])]
    kind = pd.Series([alt_risk_kind(p, o, sd, h) for p, o, sd, h in zip(gs["prev"], gs["direction"], gs["side"], gs["hand"])], index=gs.index)
    gs = gs.assign(kind=kind).dropna(subset=["kind"])
    alt = gs.groupby(by)["kind"].agg(alt_shots="size", alt_risky=lambda k: int(k.isin(["down_the_line", "inside_out"]).sum()))

    st = pd.concat([serve_h.rename("serve_entropy"), cat_h.rename("shot_entropy"), main, alt], axis=1)
    st["variation"] = st[["serve_entropy", "shot_entropy"]].mean(axis=1)
    st["risk_main"] = (st["winners"] + st["unforced"]) / st["shots"]
    st["risk_alt"] = st["alt_risky"] / st["alt_shots"]
    checks = {"hp_shots": int(len(hit)), "alt_eligible_share": round(float(len(gs) / max(1, (hit["shot_idx"] >= 2).sum())), 4),
              "hand_missing": int(s["hand"].isna().sum())}
    return st.rename_axis("player").reset_index(), checks


# ---------- cells ----------

def build_cells(pl: pd.DataFrame, rng: np.random.Generator) -> tuple[list[dict], list[dict], pd.DataFrame]:
    cells, edges, assign = [], [], []
    for g in GENDERS:
        f = pl.loc[(pl["gender"] == g) | (g == "all")]
        for r in RISKS:
            col = f"risk_{r}"
            x = f.dropna(subset=["variation", col]).copy()
            x["vq"], x["rq"] = quintile(x["variation"]), quintile(x[col])
            edges.append({"gender": g, "risk": r,
                          "variation": [round(float(v), 4) for v in x.groupby("vq")["variation"].agg(["min", "max"]).to_numpy().ravel()],
                          "risk_values": [round(float(v), 4) for v in x.groupby("rq")[col].agg(["min", "max"]).to_numpy().ravel()]})
            assign.append(x[["player", "vq", "rq"]].assign(gender_facet=g, risk=r))
            for vq in range(1, Q + 1):
                for rq in range(1, Q + 1):
                    c = x.loc[(x["vq"] == vq) & (x["rq"] == rq)]
                    hp = int(c["hp_points"].sum())
                    wlo, whi = boot_ci(c["hp_win"].to_numpy(), rng)
                    dlo, dhi = boot_ci(c["diff"].to_numpy(), rng)
                    rnd = lambda v: None if v is None or pd.isna(v) else round(float(v), 4)  # noqa: E731
                    cells.append({"gender": g, "risk": r, "vq": vq, "rq": rq, "n_players": int(len(c)), "n_hp_points": hp,
                                  "hp_win": rnd(c["hp_win"].mean()) if len(c) else None, "hp_win_ci": [rnd(wlo), rnd(whi)],
                                  "diff": rnd(c["diff"].mean()) if len(c) else None, "diff_ci": [rnd(dlo), rnd(dhi)],
                                  "masked": hp < MASK_N})
    return cells, edges, pd.concat(assign)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", type=int, default=0, help="run on N case matches with MIN_HP 5, write nothing")
    args = ap.parse_args()
    min_hp = 5 if args.dry else MIN_HP
    rng = np.random.default_rng(SEED)

    m = load_matches()
    if args.dry:
        m = m.loc[m["match_id"].isin(set(pd.read_csv(SHARED / "case_matches.csv")["match_id"].head(args.dry)))]
    d = load_points(m)
    out = outcome_table(d)
    st, checks = style_table(d, m)
    pl = out.merge(st, on="player", how="left")

    ranks = player_tiers(m).groupby("player")["rank"].median()
    pl["rank_median"] = pl["player"].map(ranks)
    pl["tier"] = pl["rank_median"].map(tier_of)
    eligible = pl.loc[pl["hp_points"] >= min_hp].copy()

    cells, edges, assign = build_cells(eligible, rng)
    # Each player's cell in the all-player grid and in their own gender's grid (quintiles differ).
    for facet, suffix in ((assign["gender_facet"] == "all", ""), (assign["gender_facet"] != "all", "_g")):
        q = assign.loc[facet].pivot_table(index="player", columns="risk", values=["vq", "rq"])
        q.columns = [f"{a}_{b}{suffix}" for a, b in q.columns]
        eligible = eligible.merge(q, left_on="player", right_index=True, how="left")

    # Summary from the marginal risk quintiles (main definition, all players).
    a = eligible.dropna(subset=["rq_main"])
    safe, risky = a.loc[a["rq_main"] == 1], a.loc[a["rq_main"] == Q]
    summary = (f"In charted matches, the riskiest fifth of players (most winners + unforced errors per shot) won "
               f"{risky['hp_win'].mean():.0%} of high-pressure points and the safest fifth {safe['hp_win'].mean():.0%}; "
               f"against their own role-adjusted baseline that is {risky['diff'].mean() * 100:+.1f} vs "
               f"{safe['diff'].mean() * 100:+.1f} percentage points.")
    contrast = risk_contrast(a, np.random.default_rng(SEED))

    keep = ["player", "gender", "tier", "rank_median", "hp_points", "hp_win", "expected", "diff", "hp_serve_share",
            "serve_entropy", "shot_entropy", "variation", "risk_main", "risk_alt", "alt_shots", "vq_main", "rq_main", "vq_alt", "rq_alt", "vq_main_g", "rq_main_g", "vq_alt_g", "rq_alt_g"]
    players = [{k: (None if pd.isna(v) else (round(float(v), 4) if isinstance(v, (float, np.floating)) else (int(v) if isinstance(v, (np.integer,)) else v)))
                for k, v in row.items()} for row in eligible[keep].to_dict("records")]

    data = {
        "summary": summary,
        "meta": {
            "sample": "M", "description": "MCP-charted Grand Slams and Tour Finals", "period": "2024–2025",
            "matches": int(d["match_id"].nunique()), "points": int(len(d)), "hp_points": int(d["hp"].sum()),
            "players": int(len(eligible)), "players_below_min": int((pl["hp_points"] < min_hp).sum()), "min_hp": min_hp,
            "high_pressure": "break point, set point, match point, or tiebreak from 5-5 (8-8 in 10-point tiebreaks)",
            "variation": "mean of normalised entropies of serve direction (wide/body/T) and rally shot category (9 types)",
            "risk_main": "(winners + unforced errors) / shots hit on HP points; double faults excluded",
            "risk_alt": "share of rally groundstrokes/slices hit down the line or as inside-out forehands",
            "baseline": "role-adjusted: regular serve win x HP share on serve + regular return win x HP share on return",
            "grid": f"{Q} x {Q} quintiles within each gender facet and risk definition",
            "ci_method": f"bootstrap 95% resampling players in the cell (B = {B}, seed {SEED})",
            "masked_rule": f"n_hp_points < {MASK_N}",
            "checks": checks, "generated_by": "src/ch4_clutch_heatmap.py",
        },
        "facets": {"gender": GENDERS, "risk": RISKS, "quintiles": Q},
        "edges": edges,
        "cells": cells,
        "players": players,
        "risk_contrast": contrast,
    }

    print("=== 4.2 clutch heatmap verification report ===")
    print(f"matches {data['meta']['matches']}, parsed points {len(d):,}, HP points {int(d['hp'].sum()):,} ({d['hp'].mean():.1%})")
    print(f"players {len(pl)}, with >= {min_hp} HP points: {len(eligible)} "
          f"({eligible['gender'].value_counts().to_dict()})")
    print(f"checks: {checks}")
    print("entropy ranges:", {c: [round(float(eligible[c].min()), 3), round(float(eligible[c].max()), 3)]
                              for c in ["serve_entropy", "shot_entropy", "variation"]})
    print("risk ranges:", {c: [round(float(eligible[c].min()), 3), round(float(eligible[c].max()), 3)] for c in ["risk_main", "risk_alt"]},
          f"min alt shots {int(eligible['alt_shots'].min())}")
    print(f"missing metric (player excluded from that grid): variation {int(eligible['variation'].isna().sum())}, "
          f"risk_alt {int(eligible['risk_alt'].isna().sum())}")
    print(f"diff: mean {eligible['diff'].mean():+.4f}, sd {eligible['diff'].std():.4f}; plain regular rate vs role-adjusted "
          f"expected, mean gap {(eligible['reg_win_plain'] - eligible['expected']).mean():+.4f}")
    print(f"corr(variation, risk_main) = {eligible['variation'].corr(eligible['risk_main']):.3f}, "
          f"corr(risk_main, risk_alt) = {eligible['risk_main'].corr(eligible['risk_alt']):.3f}")
    df = pd.DataFrame(cells)
    for (g, r), x in df.groupby(["gender", "risk"]):
        n_expect = int(((eligible["gender"] == g) | (g == "all")).sum() - eligible.loc[(eligible["gender"] == g) | (g == "all"), ["variation", f"risk_{r}"]].isna().any(axis=1).sum())
        print(f"[{g}/{r}] players in cells {int(x['n_players'].sum())} (expected {n_expect}); "
              f"masked {int(x['masked'].sum())}; n_players per cell {int(x['n_players'].min())}–{int(x['n_players'].max())}; "
              f"HP points per cell {int(x['n_hp_points'].min())}–{int(x['n_hp_points'].max())}")
    x = df.loc[(df["gender"] == "all") & (df["risk"] == "main")]
    print("diff (pp), all players, main risk; rows = risk quintile 5..1, cols = variation 1..5:")
    print((x.pivot(index="rq", columns="vq", values="diff") * 100).round(1).sort_index(ascending=False).to_string())
    print("summary:", summary)
    print(f"risk contrast (riskiest − safest fifth, main): {contrast}")
    if args.dry:
        print("dry run: nothing written")
        return 0
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
