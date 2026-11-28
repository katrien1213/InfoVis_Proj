"""2.1 data (formerly 1.1b): what does a wide angle cost and what does it buy? (sample H)

fix.md 2.1. The earlier version kept only rally shots that bounced on the opponent half. Balls hit out (long or wide)
were already in, but balls into the net (bounce on the hitter's own half) and balls with no recorded bounce were
not, so the hitter's own errors at wide angles were under-counted. The sample is now every rally shot with a
tracked hit:

  direction   hit -> bounce when the ball bounced on the opponent half; otherwise hit -> net crossing (balls into
              the net, balls volleyed before they bounced); shots with neither are dropped and counted.
  angle_deg   that direction relative to the court's long axis (+ = toward the hitter's left), hitter-normalised
              frame of S3 (hitter at x < 0 hitting toward +x)
  outcomes    won       hitter won the point (later or at once)
              opp_error the opponent's next shot was the last of the point and ended in a forced/unforced error
              own_error this shot was the last of the point, the hitter lost it, and it ended in an error
                        (out or net): "the hitter's own error rate"
              winner    no further shot and the hitter won (outright winner)
  opp_from_centre_m  where the opponent met the ball (next strike's hit point, same rotation), |lateral|;
              defined only when that next strike was tracked
  hit band    |hit y| of the shot: centre <= 1.372 m (the centre zone of S3), side <= 4.115 m (inside the singles
              line), wide > 4.115 m (outside it)

Per angle quintile (edges over the new sample) and facet (gender x surface), for all shots, for each hit band,
and position-standardised (each band weighted by its share of the facet's shots, the same weights in every
quintile): rates with match-level cluster bootstrap CIs (B = 1000, seed 42), widest - straightest differences
with CIs from the same replicates. The parallel-coordinates sample keeps its old definition (bounce on the
opponent half, next shot tracked), so he_pcp_sample.csv is unchanged. `rows_old_sample` = the earlier sample's
quintile counts and error rates, for the old/new comparison only. `repeat_diff` = Figure A1's repeat - other
win rates (zone definition) by zone, rebuilt from the same pairs, with match-bootstrap CIs.

Outputs: Data/processed/ch1/he_angle_bins.json, he_pcp_sample.csv (+ .md each)
Run:     python src/ch1_wide_angles.py            (full sample)
         python src/ch1_wide_angles.py --trial    (3 matches, output to Data/interim/trial/)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch1_repeat_placement import DEPTHS, LATERALS, build_pairs  # noqa: E402
from cluster_boot import METHOD as BOOT_METHOD, percentile_ci, replicate_ratios  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"
OUT_DIR = ROOT / "Data" / "processed" / "ch1"
A1_JSON = OUT_DIR / "he_repeat_placement.json"
TRIAL = "--trial" in sys.argv
if TRIAL:   # dry run on 3 matches before the full run (CLAUDE.md)
    OUT_DIR = INTERIM / "trial"

SINGLES_HALF, CENTRE_HALF = 4.115, 1.372
PER_CLASS, SEED, MASK_N, Z = 1000, 42, 30, 1.959964
CLASSES = ["won", "opp_error", "lost"]
AXES = ["abs_angle_deg", "bounce_depth_m", "bounce_lateral_m", "opp_depth_m", "opp_from_centre_m", "opp_from_sideline_m"]
BANDS = ["centre", "side", "wide"]
BAND_LABEL = {"centre": "hit within 1.37 m of the centre line", "side": "hit 1.37–4.12 m from the centre line",
              "wide": "hit outside the singles sideline"}
RATES = ["won", "opp_error", "own_error", "winner"]
ERRORS = ["Forced Error", "Unforced Error"]
FACETS = [(g, s) for g in ("all", "M", "W") for s in ("all", "Hard", "Clay")]


def wilson(wins: int, n: int) -> tuple[float, float]:
    if n == 0:
        return (np.nan, np.nan)
    p = wins / n
    d = 1 + Z**2 / n
    c = (p + Z**2 / (2 * n)) / d
    h = Z * np.sqrt(p * (1 - p) / n + Z**2 / (4 * n**2)) / d
    return (max(0.0, c - h), min(1.0, c + h))


# ---------- shot tables ----------

def with_neighbours(s: pd.DataFrame) -> pd.DataFrame:
    s = s.sort_values(["match_id", "point_key", "strike_index"])
    g = s.groupby(["match_id", "point_key"], sort=False)
    return s.assign(last_strike=g["strike_index"].transform("max"), next_strike=g["strike_index"].shift(-1),
                    next_hit_x=g["hit_x"].shift(-1), next_hit_y=g["hit_y"].shift(-1))


def shot_features(s: pd.DataFrame) -> pd.DataFrame:
    """Earlier definition: rally shots with a bounce on the opponent half. Kept for the PCP sample and the comparison."""
    s = with_neighbours(s)
    s = s.loc[(s["strike_index"] >= 2) & (s["n_bounce_x"] > 0) & s["n_hit_x"].notna()]
    return features(s, s["n_bounce_x"], s["n_bounce_y"], pd.Series("bounce", index=s.index))


def shot_features_all(s: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """New definition (fix.md 2.1 ①): every rally shot with a tracked hit; direction from the bounce or the net crossing."""
    s = with_neighbours(s)
    s = s.loc[(s["strike_index"] >= 2) & s["n_hit_x"].notna()]
    bounce_ok = s["n_bounce_x"] > 0
    net_ok = ~bounce_ok & s["n_net_x"].notna() & s["n_net_y"].notna()
    counts = {"rally_shots_tracked_hit": int(len(s)), "direction_from_bounce": int(bounce_ok.sum()),
              "direction_from_net_crossing": int(net_ok.sum()), "dropped_no_direction": int((~bounce_ok & ~net_ok).sum())}
    s = s.loc[bounce_ok | net_ok]
    b = bounce_ok.loc[s.index]
    tx, ty = s["n_bounce_x"].where(b, s["n_net_x"]), s["n_bounce_y"].where(b, s["n_net_y"])
    return features(s, tx, ty, pd.Series(np.where(b, "bounce", "net"), index=s.index)), counts


def features(s: pd.DataFrame, tx: pd.Series, ty: pd.Series, source: pd.Series) -> pd.DataFrame:
    angle = np.degrees(np.arctan2(ty - s["n_hit_y"], tx - s["n_hit_x"]))
    # The next strike is consecutive only if its index is strike + 1 (tracking can skip strikes).
    next_tracked = (s["next_strike"] == s["strike_index"] + 1) & s["next_hit_x"].notna()
    sign = np.where(s["flipped"], -1.0, 1.0)          # same rotation as the current shot
    opp_x, opp_y = sign * s["next_hit_x"], sign * s["next_hit_y"]
    is_last = s["strike_index"] == s["last_strike"]
    next_is_last = next_tracked & ((s["strike_index"] + 1) == s["last_strike"])
    won = s["hitter_won_point"].astype(bool)
    err_end = s["point_end_type"].isin(ERRORS)
    ahy = s["n_hit_y"].abs()
    out = pd.DataFrame({
        "shot_uid": s["match_id"] + "|" + s["point_key"] + "|" + s["strike_index"].astype(int).astype(str),
        "match_id": s["match_id"], "direction_source": source,
        "angle_deg": angle, "abs_angle_deg": angle.abs(),
        "bounce_depth_m": s["n_bounce_x"].where(source == "bounce"), "bounce_lateral_m": s["n_bounce_y"].where(source == "bounce"),
        "next_tracked": next_tracked,
        "opp_depth_m": opp_x.where(next_tracked), "opp_lateral_m": opp_y.where(next_tracked),
        "hitter_won": won, "opp_error": (next_is_last & err_end & won).astype(bool),
        "own_error": (is_last & err_end & ~won).astype(bool),
        "is_winner": (~next_tracked) & s["next_strike"].isna() & won,
        "band": np.select([ahy <= CENTRE_HALF, ahy <= SINGLES_HALF], ["centre", "side"], "wide"),
    })
    out["opp_from_centre_m"] = out["opp_lateral_m"].abs()
    out["opp_from_sideline_m"] = SINGLES_HALF - out["opp_lateral_m"].abs()
    out["class"] = np.select([out["opp_error"], out["hitter_won"]], ["opp_error", "won"], "lost")
    return out


def stratified_sample(f: pd.DataFrame) -> pd.DataFrame:
    pool = f.loc[f["next_tracked"]].dropna(subset=AXES)
    return (pool.groupby("class", group_keys=False)
            .sample(n=PER_CLASS, random_state=SEED)
            # Shuffled (seeded) so no class is always drawn on top in the parallel-coordinates plot.
            .sample(frac=1, random_state=SEED).reset_index(drop=True))


def quintiles(abs_angle: pd.Series) -> tuple[np.ndarray, list[float], list[str]]:
    # Cut on exact quantiles (rounded edges would drop the maximum); round only for labels.
    exact = np.quantile(abs_angle, [0, 0.2, 0.4, 0.6, 0.8, 1.0])
    edges = [round(float(e), 1) for e in exact]
    labels = [f"{edges[i]:.1f}–{edges[i + 1]:.1f}°" for i in range(4)] + [f"≥ {edges[4]:.1f}°"]
    return exact, edges, labels


# ---------- bootstrapped cells ----------

def facet_frame(f: pd.DataFrame, g: str, srf: str) -> pd.DataFrame:
    return f.loc[((f["gender"] == g) | (g == "all")) & ((f["surface"] == srf) | (srf == "all"))]


def facet_cells(sub: pd.DataFrame, labels: list[str], weights: dict[str, float]) -> tuple[list[dict], list[dict], dict]:
    """Rows for one facet: pooled (`rows`), per hit band and position-standardised (`by_position`), and the
    widest − straightest differences. Every CI comes from one set of match resamples, so differences and the
    standardised rates are bootstrapped consistently."""
    agg = sub.assign(dist=sub["opp_from_centre_m"].fillna(0.0), tracked=sub["next_tracked"].astype(float)).groupby(
        ["match_id", "bin", "band"], observed=True).agg(n=("hitter_won", "size"), won=("hitter_won", "sum"),
                                                        opp_error=("opp_error", "sum"), own_error=("own_error", "sum"),
                                                        winner=("is_winner", "sum"), dist=("dist", "sum"), tracked=("tracked", "sum"))
    cells = [(b, band) for b in labels for band in ["all"] + BANDS]

    def mat(col: str) -> np.ndarray:
        per = agg[col].unstack(["bin", "band"], fill_value=0)
        out = np.zeros((len(per), len(cells)))
        for j, (b, band) in enumerate(cells):
            if band == "all":
                cols = [c for c in per.columns if c[0] == b]
                out[:, j] = per[cols].sum(axis=1) if cols else 0
            elif (b, band) in per.columns:
                out[:, j] = per[(b, band)]
        return out

    n, tracked = mat("n"), mat("tracked")
    reps = {m: replicate_ratios(mat(m), n) for m in RATES}
    reps["dist"] = replicate_ratios(mat("dist"), tracked)
    point = {m: mat(m).sum(axis=0) / np.where(n.sum(axis=0) > 0, n.sum(axis=0), np.nan) for m in RATES}
    point["dist"] = mat("dist").sum(axis=0) / np.where(tracked.sum(axis=0) > 0, tracked.sum(axis=0), np.nan)
    idx = {c: j for j, c in enumerate(cells)}

    def std(arr: np.ndarray, b: str) -> np.ndarray:
        """Position-standardised: Σ_band w_band · rate_band (replicates or point estimates)."""
        return sum(weights[band] * arr[..., idx[(b, band)]] for band in BANDS)

    def block(name: str, est, rep) -> dict:
        lo, hi = percentile_ci(rep)
        r = lambda v: None if v is None or not np.isfinite(v) else round(float(v), 4)  # noqa: E731
        if name == "dist":
            return {"mean_opp_from_centre_m": r(est), "dist_ci_low": r(lo), "dist_ci_high": r(hi)}
        return {f"{name}_rate": r(est), f"{name}_ci_low": r(lo), f"{name}_ci_high": r(hi)}

    rows, by_pos = [], []
    for i, b in enumerate(labels):
        for band in ["all"] + BANDS + ["standardised"]:
            if band == "standardised":
                cnt = int(sum(n[:, idx[(b, x)]].sum() for x in BANDS))
                n_tr = int(sum(tracked[:, idx[(b, x)]].sum() for x in BANDS))
                vals = {m: (std(point[m], b), std(reps[m], b)) for m in RATES + ["dist"]}
            else:
                j = idx[(b, band)]
                cnt, n_tr = int(n[:, j].sum()), int(tracked[:, j].sum())
                vals = {m: (point[m][j], reps[m][:, j]) for m in RATES + ["dist"]}
            row = {"bin": b, "bin_index": i, "band": band, "n": cnt, "n_next_tracked": n_tr, "masked": cnt < MASK_N}
            for m, (est, rep) in vals.items():
                row |= block(m, est, rep)
                if m != "dist" and band != "standardised":
                    k = int(round(est * cnt)) if cnt and np.isfinite(est) else 0
                    row[f"{m}_k"] = k
                    # Wilson on pooled shots kept beside the bootstrap CI, for the new-vs-old interval comparison (fix.md ④).
                    if cnt:
                        wlo, whi = wilson(k, cnt)
                        row[f"{m}_ci_low_wilson"], row[f"{m}_ci_high_wilson"] = round(wlo, 4), round(whi, 4)
            (rows if band == "all" else by_pos).append(row)

    diffs = {}
    # Per-band differences too: the title sentence needs the side band (most shots), and readers of the
    # "By hit position" view should see each band's own widest − straightest gap with its CI.
    for band in ["all", "standardised"] + BANDS:
        for m in RATES + ["dist"]:
            if band != "standardised":
                lo_r, hi_r = reps[m][:, idx[(labels[0], band)]], reps[m][:, idx[(labels[-1], band)]]
                d = point[m][idx[(labels[-1], band)]] - point[m][idx[(labels[0], band)]]
            else:
                lo_r, hi_r = std(reps[m], labels[0]), std(reps[m], labels[-1])
                d = std(point[m], labels[-1]) - std(point[m], labels[0])
            clo, chi = percentile_ci(hi_r - lo_r)
            diffs[f"{band}:{m}"] = {"diff": round(float(d), 4), "ci_low": round(float(clo), 4), "ci_high": round(float(chi), 4)}
    return rows, by_pos, diffs


# ---------- A1 small panel: repeat − other by zone ----------

def repeat_diff(pairs: pd.DataFrame) -> list[dict]:
    """Repeat − other win rate (zone definition) by second-bounce zone and overall, per facet, match bootstrap."""
    zones = [f"{d}-{lat}" for d in DEPTHS for lat in LATERALS]
    cols = [(z, k) for z in zones + ["overall"] for k in (True, False)]
    col_idx = {c: j for j, c in enumerate(cols)}
    out = []
    for g, srf in FACETS:
        sub = facet_frame(pairs, g, srf)
        grp = sub.groupby(["match_id", "zone2", "repeat_zone"]).agg(n=("won", "size"), w=("won", "sum")).reset_index()
        mids = grp["match_id"].unique()
        pos = {m: i for i, m in enumerate(mids)}
        N, K = np.zeros((len(mids), len(cols))), np.zeros((len(mids), len(cols)))
        for r in grp.itertuples():
            for zone in ([r.zone2] if r.zone2 in zones else []) + ["overall"]:
                j = col_idx[(zone, bool(r.repeat_zone))]
                N[pos[r.match_id], j] += r.n
                K[pos[r.match_id], j] += r.w
        reps = replicate_ratios(K, N)
        tot = N.sum(axis=0)
        rate = K.sum(axis=0) / np.where(tot > 0, tot, np.nan)
        for zone in zones + ["overall"]:
            jr, jo = col_idx[(zone, True)], col_idx[(zone, False)]
            nr, no = int(N[:, jr].sum()), int(N[:, jo].sum())
            both = nr > 0 and no > 0
            lo, hi = percentile_ci(reps[:, jr] - reps[:, jo]) if both else (None, None)
            out.append({"gender": g, "surface": srf, "zone": zone, "n_repeat": nr, "n_other": no,
                        "rate_repeat": round(float(rate[jr]), 4) if nr else None, "rate_other": round(float(rate[jo]), 4) if no else None,
                        "diff": round(float(rate[jr] - rate[jo]), 4) if both else None,
                        "ci_low": round(float(lo), 4) if both else None, "ci_high": round(float(hi), 4) if both else None,
                        "masked": min(nr, no) < MASK_N})
    return out


# ---------- main ----------

def main() -> int:
    cols = ["match_id", "point_key", "strike_index", "hitter_id", "hitter_won_point", "flipped", "hit_x", "hit_y", "n_hit_x",
            "n_hit_y", "n_bounce_x", "n_bounce_y", "n_net_x", "n_net_y", "point_end_type", "depth_zone", "lateral_zone"]
    s = pd.read_parquet(INTERIM / "shots_he.parquet", columns=cols)
    he = pd.read_csv(SHARED / "matches_he.csv", usecols=["match_id", "gender", "tournament"])
    he["surface"] = he["tournament"].map({"australian_open": "Hard", "roland_garros": "Clay"})
    if TRIAL:
        s = s.loc[s["match_id"].isin(s["match_id"].drop_duplicates().head(3))]
    facets = he[["match_id", "gender", "surface"]]
    old = shot_features(s).merge(facets, on="match_id", how="left")
    f, counts = shot_features_all(s)
    f = f.merge(facets, on="match_id", how="left")

    # ---- PCP sample: unchanged definition (bounce on the opponent half, next shot tracked)
    sample = stratified_sample(old) if not TRIAL else old.loc[old["next_tracked"]].head(30)
    pcp_cols = ["shot_uid", "gender", "surface", "class", "hitter_won", "opp_error", "abs_angle_deg", "angle_deg",
                "bounce_depth_m", "bounce_lateral_m", "opp_depth_m", "opp_lateral_m", "opp_from_centre_m",
                "opp_from_sideline_m"]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sample[pcp_cols].round(3).to_csv(OUT_DIR / "he_pcp_sample.csv", index=False)

    # ---- quintiles of |angle| over the new sample; the old sample keeps its own edges for the comparison
    exact, edges, labels = quintiles(f["abs_angle_deg"])
    f["bin"] = pd.cut(f["abs_angle_deg"], exact, labels=labels, include_lowest=True).astype(str)
    oexact, oedges, olabels = quintiles(old["abs_angle_deg"])
    old["bin"] = pd.cut(old["abs_angle_deg"], oexact, labels=olabels, include_lowest=True).astype(str)
    old_rows = [{"bin": b, "bin_index": i, "n": int((old["bin"] == b).sum()),
                 "own_error_rate": round(float(old.loc[old["bin"] == b, "own_error"].mean()), 4),
                 "won_rate": round(float(old.loc[old["bin"] == b, "hitter_won"].mean()), 4)} for i, b in enumerate(olabels)]

    rows, by_position, diffs, weights_out = [], [], {}, {}
    for g, srf in FACETS:
        sub = facet_frame(f, g, srf)
        if sub.empty:
            continue
        w = sub["band"].value_counts(normalize=True).reindex(BANDS, fill_value=0.0).to_dict()
        r, bp, d = facet_cells(sub, labels, w)
        base = {"gender": g, "surface": srf}
        rows += [base | {"lo_deg": edges[x["bin_index"]], "hi_deg": edges[x["bin_index"] + 1]} | x for x in r]
        by_position += [base | x for x in bp]
        diffs[f"{g}|{srf}"] = d
        weights_out[f"{g}|{srf}"] = {k: round(float(v), 4) for k, v in w.items()}

    # ---- A1 panel: the same pairs as src/ch1_repeat_placement.py
    pairs = build_pairs(s, 1.5).merge(facets, on="match_id", how="left")
    rdiff = repeat_diff(pairs)

    top = {x["bin_index"]: x for x in rows if x["gender"] == "all" and x["surface"] == "all"}
    d_all = diffs["all|all"]
    wd, sd = top[4], top[0]
    pp = lambda v: f"{v * 100:+.1f} pp"  # noqa: E731
    ci = lambda d: f"[{pp(d['ci_low'])}, {pp(d['ci_high'])}]"  # noqa: E731
    raw, std, side = d_all["all:won"], d_all["standardised:won"], d_all["side:won"]
    side_share = weights_out["all|all"]["side"]
    # Headline (agreed with the authors after the re-run): wide angles move the opponent, but buy at most a few
    # points. Pooled and same-position estimates point in opposite directions, so both are stated, plus the side
    # band, where most shots are hit and the comparison is free of the out-wide geometry cell.
    summary = (f"The widest fifth of rally shots (|angle| ≥ {edges[4]:.1f}°) met the opponent {wd['mean_opp_from_centre_m']:.1f} m "
               f"from the centre line on average, against {sd['mean_opp_from_centre_m']:.1f} m for the straightest fifth, "
               f"but bought at most a few points: pooled over all shots they won {pp(raw['diff'])} {ci(raw)}, hit from the "
               f"same position {pp(std['diff'])} {ci(std)}, and from the side of the court, where {side_share:.0%} of shots "
               f"are hit, {pp(side['diff'])} {ci(side)}. The hitter's own errors rose from {sd['own_error_rate']:.1%} to "
               f"{wd['own_error_rate']:.1%}.")
    data = {
        "summary": summary,
        "meta": {"sample": "H", "description": "Hawk-Eye, Australian Open and Roland Garros", "period": "2019–2021",
                 "matches": int(f["match_id"].nunique()), "shots": int(len(f)),
                 "shots_next_tracked": int(f["next_tracked"].sum()), "sample_counts": counts,
                 "old_sample_shots": int(len(old)),
                 "shot_rule": "every rally shot (serves excluded) with a tracked hit; direction from the bounce on the opponent "
                              "half, otherwise from the net crossing (balls into the net, balls volleyed before the bounce)",
                 "angle": "direction from the hit point to the bounce (or net crossing) relative to the court's long axis, absolute value",
                 "own_error": "this shot was the last of the point, the hitter lost it and it ended in a forced or unforced error (out or net)",
                 "bands": BAND_LABEL, "band_weights": weights_out,
                 "geometry_note": "shots hit from outside the singles line at the straightest angles run parallel to the line, "
                                  "so many land out wide: own-error rates above 40% in that cell are real, not a tracking fault",
                 "standardised": "each quintile's rate re-weighted to the facet's overall shares of the three hit bands (direct standardisation)",
                 "bins": "quintiles of |angle| over all rally shots in the new sample",
                 "ci_method": BOOT_METHOD, "ci_method_wilson": "*_ci_*_wilson: Wilson 95% on pooled shots (ignores clustering; for comparison only)", "diff_ci": "widest − straightest from the same bootstrap replicates; keys all / standardised / centre / side / wide",
                 "pcp_sample": f"{PER_CLASS} per class (won / opp_error / lost), seed {SEED}, shots with a bounce on the "
                               "opponent half and a tracked next shot (the earlier definition; unchanged)",
                 "repeat_diff": "Figure A1 pairs (zone definition): repeat − other win rate by second-bounce zone, match bootstrap",
                 "generated_by": "src/ch1_wide_angles.py"},
        "edges_deg": edges, "bins": labels,
        "rows": rows, "rows_by_position": by_position, "diffs": diffs,
        "rows_old_sample": {"edges_deg": oedges, "rows": old_rows},
        "repeat_diff": rdiff,
    }
    (OUT_DIR / "he_angle_bins.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    report(f, old, counts, rows, by_position, d_all, rdiff, sample, edges, summary)
    return 0


def report(f, old, counts, rows, by_position, d_all, rdiff, sample, edges, summary) -> None:
    print("=== 2.1 wide angles verification report ===")
    c = counts
    total = c["direction_from_bounce"] + c["direction_from_net_crossing"] + c["dropped_no_direction"]
    print(f"tracked rally shots {c['rally_shots_tracked_hit']:,} = bounce {c['direction_from_bounce']:,} + net crossing "
          f"{c['direction_from_net_crossing']:,} + dropped {c['dropped_no_direction']:,}: {total == c['rally_shots_tracked_hit']}")
    print(f"new sample {len(f):,} shots vs old sample {len(old):,} (+{len(f) - len(old):,}); facet missing {int(f['gender'].isna().sum())}")
    print(f"angle quintile edges (new): {edges}")
    top = [x for x in rows if x["gender"] == "all" and x["surface"] == "all"]
    ok = all(0 <= x["own_error_rate"] <= 0.4 for x in rows if not x["masked"])
    old_rates = old.groupby("bin")["own_error"].mean()
    old_order = sorted(old_rates.index, key=lambda b: float(b.lstrip("≥ ").split("–")[0].rstrip("°")))
    print(f"own-error rate by quintile, old sample -> new sample (all within 0–40%: {ok}):")
    for ob, n in zip(old_order, top):
        print(f"  old {ob:>12} {old_rates[ob]:.1%}   new {n['bin']:>12} {n['own_error_rate']:.1%} [{n['own_error_ci_low']:.1%}, "
              f"{n['own_error_ci_high']:.1%}]  won {n['won_rate']:.1%}, opp err {n['opp_error_rate']:.1%}, opp {n['mean_opp_from_centre_m']:.2f} m")
    print("widest − straightest (all / standardised):")
    for k, v in d_all.items():
        print(f"  {k:24s} {v['diff']:+.4f} [{v['ci_low']:+.4f}, {v['ci_high']:+.4f}]")
    sb = [x for x in by_position if x["gender"] == "all" and x["surface"] == "all" and x["band"] == "standardised"]
    print("standardised won rate by quintile:", [x["won_rate"] for x in sb])
    print(f"bin n sum {sum(x['n'] for x in top):,} == shots {len(f):,}: {sum(x['n'] for x in top) == len(f)}")
    if A1_JSON.exists() and not TRIAL:   # A1 consistency: the rates must equal he_repeat_placement.json (zone definition)
        a1 = json.loads(A1_JSON.read_text())
        ref = {(z["gender"], z["surface"], z["zone"], z["kind"]): z["rate"] for z in a1["zones"] if z["definition"] == "zone"}
        ref |= {(o["gender"], o["surface"], "overall", o["kind"]): o["rate"] for o in a1["overall"] if o["definition"] == "zone"}
        bad = [r for r in rdiff if r["diff"] is not None and (abs(r["rate_repeat"] - ref[(r["gender"], r["surface"], r["zone"], "repeat")]) > 1e-4
                                                          or abs(r["rate_other"] - ref[(r["gender"], r["surface"], r["zone"], "other")]) > 1e-4)]
        print(f"repeat_diff rates equal A1 json: {not bad} ({len(rdiff)} rows, {len(bad)} mismatches)")
    ov = next(r for r in rdiff if r["gender"] == "all" and r["surface"] == "all" and r["zone"] == "overall")
    print(f"repeat − other overall: {ov['diff']:+.4f} [{ov['ci_low']:+.4f}, {ov['ci_high']:+.4f}]")
    print(f"PCP sample: {len(sample)} rows, per class {sample['class'].value_counts().to_dict()}")
    print("summary:", summary)
    print(f"he_angle_bins.json {(OUT_DIR / 'he_angle_bins.json').stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    sys.exit(main())
