"""4.2c data: do servers serve slower or faster on break points? (sample H)

Speed = Hawk-Eye `serve_speed_kph`, a string such as "152 KPH" or "152.4 KPH" (km/h; radar-style speed as
published, not derived from the trajectory). "0 KPH" and blanks = not measured. Serves below MIN_KPH or above
MAX_KPH are dropped as outliers and counted.

Regular = every serve that is not on a break point (as 4.2b's pooled level). First and second serves separately.
Main analysis: all serves with a speed, faults included (the speed is chosen before the outcome); sensitivity:
serves that landed in only (faulted serves miss a speed far more often).

  (1) per player with >= MIN_BP break-point serves with a speed: median speed on regular and on break points;
      paired mean of the per-player differences, bootstrap 95% CI resampling players (B = 1000, seed 42)
  (2) first-serve in rate, regular vs break point, per player with >= MIN_BP break-point first serves;
      paired mean difference with the same bootstrap, next to 4.2b's MCP values
  (3) distributions in 5 km/h bins by gender x serve number x context

Output: Data/processed/ch4/he_serve_speed_pressure.json (+ .md)
Run:    python src/ch4_serve_speed.py          (full)
        python src/ch4_serve_speed.py --dry 3  (3 matches, threshold 2, nothing written)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch4_serve_pressure import display_name  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "hawkeye" / "play_by_play"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT = ROOT / "Data" / "processed" / "ch4" / "he_serve_speed_pressure.json"
BP_DECOMP = ROOT / "Data" / "processed" / "ch4" / "mcp_bp_decomp.json"

MIN_KPH, MAX_KPH, MIN_BP, B, SEED, BIN = 80, 260, 10, 1000, 42, 5
GENDERS = ["all", "M", "W"]
SETS = ["all", "in"]
COLS = ["set_num", "game_num", "point_num", "serve_num", "server_id", "serve_speed_kph", "is_fault", "is_break_point", "serve_dir"]


# ---------- pure helpers (tested) ----------

def parse_speed(s: pd.Series) -> pd.Series:
    """'152 KPH' / '152.4 KPH' -> float km/h; '0 KPH', blanks and anything else -> NaN."""
    v = pd.to_numeric(s.astype("string").str.extract(r"^\s*(\d+(?:\.\d+)?)\s*KPH\s*$", expand=False), errors="coerce")
    return v.where(v > 0)


def outlier_mask(v: pd.Series) -> pd.Series:
    return v.notna() & ((v < MIN_KPH) | (v > MAX_KPH))


def player_medians(df: pd.DataFrame, min_bp: int) -> pd.DataFrame:
    """df: server, bp, speed (non-missing). Per server with >= min_bp break-point serves: medians and difference."""
    g = df.groupby(["server", "bp"])["speed"].agg(["median", "size"]).unstack("bp")
    g.columns = [f"{a}_{'bp' if b else 'reg'}" for a, b in g.columns]
    g = g.dropna(subset=["median_reg", "median_bp"])
    g = g.loc[g["size_bp"] >= min_bp]
    return g.assign(diff=g["median_bp"] - g["median_reg"]).reset_index()


def boot_mean(values: np.ndarray, rng: np.random.Generator) -> tuple[float | None, float | None]:
    if len(values) < 2:
        return None, None
    idx = rng.integers(0, len(values), size=(B, len(values)))
    lo, hi = np.percentile(values[idx].mean(axis=1), [2.5, 97.5])
    return float(lo), float(hi)


def med(x: pd.Series) -> float | None:
    return float(x.median()) if x.notna().any() else None


def bin_counts(v: np.ndarray) -> np.ndarray:
    edges = np.arange(MIN_KPH, MAX_KPH + BIN, BIN)
    return np.histogram(v, bins=edges)[0]


# ---------- loading ----------

def load(dry: int) -> tuple[pd.DataFrame, dict]:
    he = pd.read_csv(SHARED / "matches_he.csv", dtype={"player1_id": str, "player2_id": str})
    if dry:
        he = he.head(dry)
    frames = []
    for r in he.itertuples():
        p = pd.read_csv(RAW / f"{r.match_id}_pbp.csv", usecols=lambda c: c in COLS, dtype={"server_id": str, "serve_speed_kph": str})
        p["match_id"], p["gender"] = r.match_id, r.gender
        p["label"] = p["server_id"].map({r.player1_id: display_name(r.player1), r.player2_id: display_name(r.player2)})
        frames.append(p)
    d = pd.concat(frames, ignore_index=True)
    raw = d["serve_speed_kph"]
    d["speed"] = parse_speed(raw)
    out = outlier_mask(d["speed"])
    first = d["serve_num"] == 1
    bp = d["is_break_point"].astype(str) == "True"
    q = lambda x: [round(float(v), 1) for v in np.nanpercentile(x, [0.1, 5, 50, 95, 99.9])] if x.notna().any() else None  # noqa: E731
    checks = {
        "rows": int(len(d)),
        "formats": raw.astype("string").str.replace(r"\d+", "N", regex=True).fillna("<blank>").value_counts().to_dict(),
        "zero_kph": int((raw.astype("string").str.strip() == "0 KPH").sum()), "blank": int(raw.isna().sum()),
        "missing_speed_first_fault": round(float(d.loc[first & (d["is_fault"] == 1), "speed"].isna().mean()), 4),
        "missing_speed_first_in": round(float(d.loc[first & (d["is_fault"] == 0), "speed"].isna().mean()), 4),
        "outliers_dropped": {f"{g}{s}": int((out & (d["gender"] == g) & (d["serve_num"] == s)).sum()) for g in "MW" for s in (1, 2)},
        "outlier_rule": f"< {MIN_KPH} or > {MAX_KPH} km/h",
        "quantiles_0.1_5_50_95_99.9": {f"{g}{s}": q(d.loc[(d["gender"] == g) & (d["serve_num"] == s) & ~out, "speed"]) for g in "MW" for s in (1, 2)},
        "bp_first_serves": int((first & bp).sum()),
        "bp_first_serves_with_speed": int((first & bp & d["speed"].notna() & ~out).sum()),
        "bp_first_in_with_direction_4_1a": int((first & bp & (d["is_fault"] == 0) & d["serve_dir"].notna()).sum()),
        "bp_first_in_with_direction_and_speed": int((first & bp & (d["is_fault"] == 0) & d["serve_dir"].notna() & d["speed"].notna() & ~out).sum()),
    }
    d.loc[out, "speed"] = np.nan
    # Why the pooled median falls although players serve no slower: who faces break points (checked, not assumed).
    f1 = d.loc[first & d["speed"].notna()].assign(bp=bp)
    pl = f1.groupby("server_id").agg(med=("speed", "median"), bp_share=("bp", "mean"), n=("bp", "size"), gender=("gender", "first"))
    pl = pl.loc[pl["n"] >= 100]
    checks["composition"] = {
        "spearman_median_speed_vs_bp_share": {g: round(float(pl.loc[pl["gender"] == g, ["med", "bp_share"]].corr(method="spearman").iloc[0, 1]), 3)
                                               if (pl["gender"] == g).sum() > 2 else None for g in "MW"},
        "bp_share_of_first_serves": {g: round(float(f1.loc[f1["gender"] == g, "bp"].mean()), 4) if (f1["gender"] == g).any() else None for g in "MW"},
        "players_used": "players with >= 100 first serves with a speed"}
    s = pd.DataFrame({"match_id": d["match_id"], "server": d["server_id"], "label": d["label"], "gender": d["gender"],
                      "serve_no": d["serve_num"].astype(int), "bp": bp, "fault": d["is_fault"] == 1, "speed": d["speed"]})
    return s, checks


# ---------- analysis ----------

def paired_speed(s: pd.DataFrame, rng, min_bp: int) -> tuple[list[dict], list[dict]]:
    players, paired = [], []
    for serve_no in (1, 2):
        for st in SETS:
            x = s.loc[(s["serve_no"] == serve_no) & s["speed"].notna() & ((st == "all") | ~s["fault"])]
            pm = player_medians(x, min_bp)
            meta = x.drop_duplicates("server").set_index("server")[["label", "gender"]]
            pm = pm.join(meta, on="server")
            for r in pm.itertuples():
                players.append({"server": r.server, "label": r.label, "gender": r.gender, "serve_no": serve_no, "set": st,
                                "n_reg": int(r.size_reg), "n_bp": int(r.size_bp), "median_reg": float(r.median_reg),
                                "median_bp": float(r.median_bp), "diff": float(r.diff)})
            for g in GENDERS:
                v = pm.loc[(pm["gender"] == g) | (g == "all"), "diff"].to_numpy(float)
                lo, hi = boot_mean(v, rng)
                paired.append({"serve_no": serve_no, "set": st, "gender": g, "n_players": int(len(v)),
                               "mean_diff": float(v.mean()) if len(v) else None, "ci": [lo, hi],
                               "median_diff": float(np.median(v)) if len(v) else None,
                               "share_slower": float((v < 0).mean()) if len(v) else None,
                               "pooled_median_reg": med(x.loc[~x["bp"] & ((x["gender"] == g) | (g == "all")), "speed"]),
                               "pooled_median_bp": med(x.loc[x["bp"] & ((x["gender"] == g) | (g == "all")), "speed"])})
    return players, paired


def first_in(s: pd.DataFrame, rng, min_bp: int) -> list[dict]:
    f = s.loc[s["serve_no"] == 1]
    g = f.assign(inn=~f["fault"]).groupby(["server", "bp"])["inn"].agg(["mean", "size"]).unstack("bp")
    g.columns = [f"{a}_{'bp' if b else 'reg'}" for a, b in g.columns]
    g = g.dropna().loc[lambda t: t["size_bp"] >= min_bp]
    g = g.join(f.drop_duplicates("server").set_index("server")[["gender"]])
    g["diff"] = g["mean_bp"] - g["mean_reg"]
    m = json.loads(BP_DECOMP.read_text()) if BP_DECOMP.exists() else {"cells": []}
    out = []
    for gen in GENDERS:
        v = g.loc[(g["gender"] == gen) | (gen == "all"), "diff"].to_numpy(float)
        lo, hi = boot_mean(v, rng)
        mc = {lv: next((c for c in m["cells"] if c["metric"] == "first_in" and c["level"] == lv and c["gender"] == gen and c["tier"] == "all"), None)
              for lv in ("pooled", "paired", "score")}
        hd = float(v.mean()) if len(v) else None
        out.append({"gender": gen, "n_players": int(len(v)), "he_paired_diff": hd, "he_ci": [lo, hi],
                    "he_rate_reg": float(f.loc[~f["bp"] & ((f["gender"] == gen) | (gen == "all")), "fault"].rsub(1).mean()),
                    "he_rate_bp": float(f.loc[f["bp"] & ((f["gender"] == gen) | (gen == "all")), "fault"].rsub(1).mean()),
                    "mcp": {lv: ({"diff": c["diff"], "ci": c["diff_ci"]} if c else None) for lv, c in mc.items()},
                    "same_direction_as_mcp_paired": bool(mc["paired"] and hd is not None and np.sign(hd) == np.sign(mc["paired"]["diff"]))})
    return out


def grid(s: pd.DataFrame) -> dict:
    cells = []
    for g in ("M", "W"):
        for serve_no in (1, 2):
            for st in SETS:
                for ctx, bpv in (("regular", False), ("break_point", True)):
                    v = s.loc[(s["gender"] == g) & (s["serve_no"] == serve_no) & (s["bp"] == bpv) & s["speed"].notna()
                              & ((st == "all") | ~s["fault"]), "speed"].to_numpy(float)
                    c = bin_counts(v)
                    cells.append({"gender": g, "serve_no": serve_no, "set": st, "context": ctx, "n": int(len(v)),
                                  "counts": c.tolist(), "shares": (c / max(1, c.sum())).round(5).tolist()})
    return {"bin_kph": BIN, "edges": np.arange(MIN_KPH, MAX_KPH + BIN, BIN).tolist(), "cells": cells}


TIERS = ["slow", "mid", "fast"]


def speed_tiers(players: list[dict], s: pd.DataFrame) -> list[dict]:
    """Simpson's paradox, made visible (4.2): split the paired players into thirds of their regular-point median speed,
    within gender (so "slow" is not simply "women"), and per tier report the pooled serve medians, the mean paired
    difference and the tier's share of break-point vs regular serves. Its own generator, so earlier CIs do not move.
    Adds `tier` to each player row."""
    rng = np.random.default_rng(SEED)
    pl = pd.DataFrame(players)
    pl["tier"] = None
    for (serve_no, st, g), grp in pl.groupby(["serve_no", "set", "gender"]):
        pl.loc[grp.index, "tier"] = pd.qcut(grp["median_reg"].rank(method="first"), 3, labels=TIERS).astype(str)
    for row, t in zip(players, pl["tier"]):
        row["tier"] = t
    out = []
    for (serve_no, st), grp in pl.groupby(["serve_no", "set"]):
        x = s.loc[(s["serve_no"] == serve_no) & s["speed"].notna() & ((st == "all") | ~s["fault"])]
        for g in GENDERS:
            f = grp.loc[(grp["gender"] == g) | (g == "all")]
            tot_bp, tot_reg = f["n_bp"].sum(), f["n_reg"].sum()
            for t in TIERS:
                ft = f.loc[f["tier"] == t]
                v = ft["diff"].to_numpy(float)
                lo, hi = boot_mean(v, rng)
                sv = x.loc[x["server"].isin(ft["server"]) & ((x["gender"] == g) | (g == "all"))]
                out.append({"serve_no": int(serve_no), "set": st, "gender": g, "tier": t, "n_players": int(len(ft)),
                            "speed_range": [float(ft["median_reg"].min()), float(ft["median_reg"].max())] if len(ft) else None,
                            "mean_median_reg": float(ft["median_reg"].mean()) if len(ft) else None,
                            "mean_median_bp": float(ft["median_bp"].mean()) if len(ft) else None,
                            "pooled_median_reg": med(sv.loc[~sv["bp"], "speed"]), "pooled_median_bp": med(sv.loc[sv["bp"], "speed"]),
                            "mean_diff": float(v.mean()) if len(v) else None, "ci": [lo, hi],
                            "share_of_bp_serves": float(ft["n_bp"].sum() / tot_bp) if tot_bp else None,
                            "share_of_regular_serves": float(ft["n_reg"].sum() / tot_reg) if tot_reg else None})
    return out


def rnd(v):
    if isinstance(v, (float, np.floating)):
        return None if not np.isfinite(v) else float(f"{float(v):.5g}")
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, dict):
        return {a: rnd(b) for a, b in v.items()}
    if isinstance(v, (list, tuple)):
        return [rnd(x) for x in v]
    return v


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", type=int, default=0)
    args = ap.parse_args()
    min_bp = 2 if args.dry else MIN_BP
    rng = np.random.default_rng(SEED)
    s, checks = load(args.dry)
    players, paired = paired_speed(s, rng, min_bp)
    fin = first_in(s, rng, min_bp)
    gr = grid(s)
    tiers = speed_tiers(players, s)

    p1 = next(p for p in paired if p["serve_no"] == 1 and p["set"] == "all" and p["gender"] == "all")
    p2 = next(p for p in paired if p["serve_no"] == 2 and p["set"] == "all" and p["gender"] == "all")
    f0 = next(f for f in fin if f["gender"] == "all")
    kmh = lambda v: "—" if v is None else f"{v:+.1f} km/h".replace("-", "−")  # noqa: E731
    pp = lambda v: "—" if v is None else f"{v * 100:+.1f} pp".replace("-", "−")  # noqa: E731
    mp = f0["mcp"]["paired"]
    includes0 = lambda ci: ci[0] is None or ci[0] <= 0 <= ci[1]  # noqa: E731
    fi_txt = (f"no detectable change ({pp(f0['he_paired_diff'])} [{pp(f0['he_ci'][0])}, {pp(f0['he_ci'][1])}])" if includes0(f0["he_ci"])
              else f"a change of {pp(f0['he_paired_diff'])} [{pp(f0['he_ci'][0])}, {pp(f0['he_ci'][1])}]")
    mcp_txt = (f"; in charted 2024–25 matches (MCP, 4.2b) the within-player-match change was {pp(mp['diff'])} "
               f"[{pp(mp['ci'][0])}, {pp(mp['ci'][1])}]" if mp else "")
    summary = (f"In Hawk-Eye matches, each server's median first serve was {kmh(p1['mean_diff'])} [{kmh(p1['ci'][0])}, {kmh(p1['ci'][1])}] "
               f"on break points compared with their other points ({p1['n_players']} players); pooled over everyone it drops from "
               f"{p1['pooled_median_reg']:.0f} to {p1['pooled_median_bp']:.0f} km/h because slower servers, and women, face break points more often. Second "
               f"serves were {kmh(p2['mean_diff'])} [{kmh(p2['ci'][0])}, {kmh(p2['ci'][1])}]. First serves in: {fi_txt}{mcp_txt}.")
    data = rnd({
        "summary": summary,
        "meta": {"sample": "H", "description": "Hawk-Eye, Australian Open and Roland Garros singles", "period": "2019–2021",
                 "matches": int(s["match_id"].nunique()), "speed_field": "serve_speed_kph, km/h as published (radar-style speed at release; not derived from the trajectory)",
                 "regular": "every serve not on a break point (as 4.2b pooled)", "break_point": "Hawk-Eye is_break_point",
                 "main": "all serves with a speed, faults included", "sensitivity": "serves that landed in only",
                 "player_threshold": f">= {min_bp} break-point serves with a speed (first-serve-in: >= {min_bp} break-point first serves)",
                 "ci_method": f"bootstrap 95% resampling players (B = {B}, seed {SEED})",
                 "tiers": "paired players split into thirds of their regular-point median speed within gender (slow / mid / fast); "
                          "pooled medians over the tier's serves; mean_diff = mean per-player difference (bootstrap by players); "
                          "share_of_bp_serves vs share_of_regular_serves = the tier's share of the facet's serves",
                 "checks": checks, "generated_by": "src/ch4_serve_speed.py"},
        "facets": {"gender": GENDERS, "serve_no": [1, 2], "set": SETS},
        "paired": paired, "first_in": fin, "grid": gr, "players": players, "tiers": tiers,
    })

    print("=== 4.2c serve speed verification report ===")
    print(json.dumps(rnd(checks), ensure_ascii=False))
    for p in paired:
        if p["gender"] == "all" or p["set"] == "all":
            print(f"  serve {p['serve_no']} [{p['set']}/{p['gender']}] players {p['n_players']}: mean diff {kmh(p['mean_diff'])} "
                  f"[{kmh(p['ci'][0])}, {kmh(p['ci'][1])}], median {kmh(p['median_diff'])}, slower {p['share_slower']}; pooled medians "
                  f"{p['pooled_median_reg']} → {p['pooled_median_bp']}")
    for f in fin:
        print(f"  first-in [{f['gender']}] H paired {pp(f['he_paired_diff'])} [{pp(f['he_ci'][0])}, {pp(f['he_ci'][1])}] (n {f['n_players']}); "
              f"MCP {({k: (pp(v['diff']) if v else None) for k, v in f['mcp'].items()})}; same direction: {f['same_direction_as_mcp_paired']}")
    for t in tiers:
        if t["serve_no"] == 1 and t["set"] == "all" and t["n_players"]:
            print(f"  tier [{t['gender']}/{t['tier']}] players {t['n_players']} pooled {t['pooled_median_reg']} → {t['pooled_median_bp']}, "
                  f"mean diff {kmh(t['mean_diff'])} [{kmh(t['ci'][0])}, {kmh(t['ci'][1])}], share BP {t['share_of_bp_serves']:.3f} vs reg {t['share_of_regular_serves']:.3f}")
    print(f"grid cells {len(gr['cells'])}; serves binned {sum(c['n'] for c in gr['cells'] if c['set'] == 'all')}")
    print("summary:", summary)
    if args.dry:
        print("dry run: nothing written")
        return 0
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(f"size {OUT.stat().st_size / 1024:.0f} KB -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
