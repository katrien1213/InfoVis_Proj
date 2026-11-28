"""S3: Hawk-Eye geometry — one row per tracked strike, normalised so every hitter hits toward +x.

Steps
  1. `check`: plot raw hit / bounce positions of a few matches over standard court
     lines and print coordinate ranges, to confirm units (m), net at x = 0, baselines
     at x = ±11.885 and singles sidelines at y = ±4.115 (Data/interim/figures/he_coords_check.png).
  2. Join ball_trajectory to play_by_play on (match_id, point_ID). point_ID is only unique
     within a match; it encodes set_game_point_serve, so a point with a second serve has
     two point_IDs. The live rally belongs to the last serve of each point.
  3. Hitter per strike: strike 1 is the server, then players alternate.
  4. Normalise: if a strike is hit from x > 0, rotate the strike 180° (x, y -> -x, -y) so the
     hitter is at x < 0 hitting toward +x. A 180° rotation keeps the hitter's left/right:
     after normalisation +y is the hitter's left.
  5. Zones on the receiving half (bounce): depth short (< 6.40 m, inside the service line),
     mid (6.40–9.14 m), deep (> 9.14 m, nearer the baseline); lateral thirds of the singles
     width (|y| <= 1.372 m centre; y > 1.372 hitter's left; y < -1.372 hitter's right).
     Bounces at x <= 0 get depth 'own_half' (ball into the net).

Output: Data/interim/shots_he.parquet
Run:    python src/he_geometry.py check | run [--limit N]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "Data" / "raw" / "hawkeye"
INTERIM = ROOT / "Data" / "interim"
SHARED = ROOT / "Data" / "processed" / "shared"

HALF_LEN, SERVICE, SINGLES, DOUBLES = 11.885, 6.40, 4.115, 5.485
MID_DEPTH = (SERVICE + HALF_LEN) / 2          # 9.14 m
THIRD = 2 * SINGLES / 3 / 2                   # 1.372 m: half-width of the centre third
POSITIONS = ["hit", "peak", "net", "bounce", "last"]
PBP_COLS = ["point_ID", "serve_num", "server_id", "returner_id", "point_winner_id", "court_side", "is_fault",
            "is_doublefault", "rally_length", "point_end_type", "is_track_avail", "is_break_point", "is_tiebreak",
            "serve_dir"]


def court_lines(ax) -> None:
    L, S, W, D = HALF_LEN, SERVICE, SINGLES, DOUBLES
    for x0, y0, x1, y1 in [(-L, -D, L, -D), (-L, D, L, D), (-L, -W, L, -W), (-L, W, L, W), (-L, -D, -L, D),
                           (L, -D, L, D), (-S, -W, -S, W), (S, -W, S, W), (-S, 0, S, 0)]:
        ax.plot([x0, x1], [y0, y1], color="0.3", lw=0.8)
    ax.plot([0, 0], [-D - 0.9, D + 0.9], color="k", lw=2)


def load_match(mid: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    traj = pd.read_csv(RAW / "ball_trajectory" / f"{mid}_ball_trajectory.csv",
                       dtype={"point_ID": str})
    pbp = pd.read_csv(RAW / "play_by_play" / f"{mid}_pbp.csv", usecols=lambda c: c in PBP_COLS,
                      dtype={"point_ID": str, "server_id": str, "returner_id": str, "point_winner_id": str})
    return traj, pbp


def check(ids: list[str]) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(len(ids), 2, figsize=(13, 4.2 * len(ids)))
    for row, mid in zip(axes, ids):
        traj, _ = load_match(mid)
        print(f"--- {mid}: {len(traj):,} rows, positions {traj['position'].value_counts().to_dict()}")
        for pos in POSITIONS:
            t = traj.loc[traj["position"] == pos]
            if len(t):
                print(f"  {pos:>6}: x [{t.x.min():7.2f}, {t.x.max():7.2f}]  y [{t.y.min():6.2f}, {t.y.max():6.2f}]  "
                      f"z [{t.z.min():5.2f}, {t.z.max():5.2f}]  |x| median {t.x.abs().median():5.2f}")
        for ax, pos in zip(row, ["hit", "bounce"]):
            court_lines(ax)
            t = traj.loc[traj["position"] == pos]
            ax.scatter(t.x, t.y, s=4, alpha=0.4, color="#2a78d6" if pos == "hit" else "#eb6834")
            ax.set_title(f"{mid} — raw {pos} positions (n={len(t):,})", fontsize=9)
            ax.set_aspect("equal")
            ax.set_xlabel("x (m) — along court length, net at 0")
            ax.set_ylabel("y (m)")
    fig.tight_layout()
    out = INTERIM / "figures" / "he_coords_check.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=110)
    print(f"wrote {out}")


def strikes_for_match(mid: str) -> pd.DataFrame:
    traj, pbp = load_match(mid)
    # The live rally is on the last serve of each point.
    pbp["point_key"] = pbp["point_ID"].str.rsplit("_", n=1).str[0]
    last = pbp.sort_values("serve_num").groupby("point_key").tail(1)

    wide = traj.pivot_table(index=["point_ID", "strike_index"], columns="position", values=["x", "y", "z"],
                            aggfunc="first")
    wide.columns = [f"{pos}_{axis}" for axis, pos in wide.columns]
    wide = wide.reset_index()
    for pos in POSITIONS:
        for axis in "xyz":
            if f"{pos}_{axis}" not in wide:
                wide[f"{pos}_{axis}"] = np.nan

    s = wide.merge(last, on="point_ID", how="inner")
    s["match_id"] = mid
    s["is_serve"] = s["strike_index"] == 1
    server_hits = (s["strike_index"] % 2) == 1
    s["hitter_id"] = np.where(server_hits, s["server_id"], s["returner_id"])
    s["hitter_won_point"] = s["hitter_id"] == s["point_winner_id"]

    # Which end the hitter is at: from the hit if tracked, else from the bounce (which lands on the far side).
    side = np.sign(s["hit_x"]).where(s["hit_x"].notna(), -np.sign(s["bounce_x"]))
    s["flip_basis"] = np.where(s["hit_x"].notna(), "hit", np.where(s["bounce_x"].notna(), "bounce", "none"))
    flip = side > 0
    s["flipped"] = flip
    for pos in POSITIONS:
        for axis in "xy":
            s[f"n_{pos}_{axis}"] = np.where(flip, -s[f"{pos}_{axis}"], s[f"{pos}_{axis}"])
        s[f"n_{pos}_z"] = s[f"{pos}_z"]

    bx, by = s["n_bounce_x"], s["n_bounce_y"]
    # Bounces at x <= 0 are on the hitter's own half (balls that hit the net and dropped back).
    s["depth_zone"] = pd.cut(bx, [-np.inf, 0, SERVICE, MID_DEPTH, np.inf], labels=["own_half", "short", "mid", "deep"],
                             right=True).astype("string")
    lateral = np.select([by > THIRD, by < -THIRD, by.abs() <= THIRD], ["left", "right", "centre"], "")
    s["lateral_zone"] = pd.Series(lateral, index=s.index, dtype="string").replace("", pd.NA)
    s.loc[bx.isna(), "lateral_zone"] = pd.NA
    s["bounce_in"] = ((bx > 0) & (bx <= HALF_LEN) & (by.abs() <= SINGLES)).astype("boolean")
    s.loc[bx.isna(), "bounce_in"] = pd.NA
    return s


def run(limit: int | None) -> None:
    matches = pd.read_csv(SHARED / "matches_he.csv", usecols=["match_id"])
    ids = matches["match_id"].tolist()[:limit] if limit else matches["match_id"].tolist()
    frames, failed = [], []
    for i, mid in enumerate(ids, 1):
        try:
            frames.append(strikes_for_match(mid))
        except Exception as e:  # report and continue; one bad file must not stop 792 matches
            failed.append((mid, repr(e)))
        if i % 100 == 0:
            print(f"  {i}/{len(ids)} matches", flush=True)
    s = pd.concat(frames, ignore_index=True)
    keep = ["match_id", "point_ID", "point_key", "strike_index", "is_serve", "serve_num", "server_id", "returner_id",
            "hitter_id", "point_winner_id", "hitter_won_point", "court_side", "serve_dir", "rally_length",
            "point_end_type", "is_break_point", "is_tiebreak", "flipped", "flip_basis",
            *[f"{p}_{a}" for p in POSITIONS for a in "xyz"], *[f"n_{p}_{a}" for p in POSITIONS for a in "xyz"],
            "depth_zone", "lateral_zone", "bounce_in"]
    s = s[[c for c in keep if c in s]]
    suffix = f"_limit{limit}" if limit else ""
    out = INTERIM / f"shots_he{suffix}.parquet"
    s.to_parquet(out, index=False)

    print("=== S3 verification report ===")
    print(f"matches {len(ids) - len(failed)}/{len(ids)} processed; failed {len(failed)} {failed[:5]}")
    print(f"strikes {len(s):,}; points {s.groupby(['match_id', 'point_key']).ngroups:,}; serves {int(s['is_serve'].sum()):,}")
    for c in ["hit_x", "bounce_x", "net_x", "peak_x", "last_x"]:
        print(f"  missing {c}: {s[c].isna().mean():.1%}")
    nb = s["n_bounce_x"].dropna()
    print(f"normalised bounces on the opponent half (x > 0): {(nb > 0).mean():.2%} of {len(nb):,}")
    sv = s.loc[s["is_serve"]].dropna(subset=["n_bounce_x"])
    print(f"serve bounces inside service-line depth (0 < x <= 6.40 + 0.5): {((sv.n_bounce_x > 0) & (sv.n_bounce_x <= SERVICE + 0.5)).mean():.2%}")
    nh = s["n_hit_x"].dropna()
    print(f"normalised hits at x < 0: {(nh < 0).mean():.2%}; serve hit |x| median {s.loc[s.is_serve, 'hit_x'].abs().median():.2f} m")
    print(f"flip basis: {s['flip_basis'].value_counts().to_dict()}")
    print(f"zones: {s.groupby(['depth_zone', 'lateral_zone'], dropna=False).size().to_dict()}")
    print(f"wrote {out}")
    plot_bounces(s)


def plot_bounces(s: pd.DataFrame) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    sample = s.dropna(subset=["n_bounce_x"]).sample(min(20000, s["n_bounce_x"].notna().sum()), random_state=42)
    fig, ax = plt.subplots(figsize=(9, 5))
    court_lines(ax)
    for serve, color, label in [(True, "#eb6834", "serve"), (False, "#2a78d6", "rally shot")]:
        t = sample.loc[sample["is_serve"] == serve]
        ax.scatter(t.n_bounce_x, t.n_bounce_y, s=2, alpha=0.15, color=color, label=f"{label} (n={len(t):,})")
    ax.set_aspect("equal")
    ax.set_title("Normalised bounces (hitter at x<0 hitting toward +x); random sample, seed 42", fontsize=10)
    ax.set_xlabel("x (m)")
    ax.set_ylabel("y (m), + = hitter's left")
    ax.legend(markerscale=6, fontsize=8, loc="lower left")
    fig.tight_layout()
    out = INTERIM / "figures" / "he_bounces_normalised.png"
    fig.savefig(out, dpi=110)
    print(f"wrote {out}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["check", "run"])
    ap.add_argument("--limit", type=int, default=None)
    args = ap.parse_args()
    if args.cmd == "check":
        check(["atp_australian_open_2020MS101", "wta_roland_garros_2021SD001", "atp_roland_garros_2019SM001"])
    else:
        run(args.limit)
    return 0


if __name__ == "__main__":
    sys.exit(main())
