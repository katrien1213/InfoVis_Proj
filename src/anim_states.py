"""Precomputed slider states for the animation layers (animation.md, round 1).

Every animation reads one small JSON with one entry per slider step, so the browser only interpolates and draws.
Inputs are the already-published processed files; no raw data is read and no test is re-run:
  4.2  he_serve_speed_pressure.json  -> ch4/he_serve_speed_simpson.json   (pooled -> speed thirds -> each server)
  1.1  he_/mcp_minimax_units.json    -> ch2/minimax_shrink_states.json    (raw -> shrunk win rates, five kappa steps)
  3.1  rally_win_by_role.json is used as is (its `balanced` bins already are the six slider steps).

Run: python src/anim_states.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ch2_minimax_extras import shrink  # noqa: E402  (same formula as win_eb, so the last step matches 1.1 exactly)

ROOT = Path(__file__).resolve().parent.parent
PROC = ROOT / "Data" / "processed"
SPEED_IN = PROC / "ch4" / "he_serve_speed_pressure.json"
SPEED_OUT = PROC / "ch4" / "he_serve_speed_simpson.json"
UNITS_IN = {"he": PROC / "ch2" / "he_minimax_units.json", "mcp": PROC / "ch2" / "mcp_minimax_units.json"}
SHRINK_OUT = PROC / "ch2" / "minimax_shrink_states.json"
KAPPA_STEPS = [0.0, 25.0, 50.0, 100.0]   # the last step is the fitted kappa of each source x serve number
SCRIPT = "src/anim_states.py"


def r(v, d=4):
    return None if v is None else round(float(v), d)


def kmh(v: float) -> str:
    return f"{'+' if v >= 0 else '−'}{abs(v):.1f} km/h"


# ---------- 4.2 Simpson's paradox ----------

def speed_captions(pooled: dict, tiers: list[dict], paired: dict) -> list[str]:
    """Step captions; wording follows the numbers, so a facet where the paradox does not hold is not mislabelled."""
    reg, bp = pooled["reg"], pooled["bp"]
    trend = "slower" if bp < reg else "faster" if bp > reg else "no slower"
    c1 = f"Pooled, servers look {trend} on break points ({reg:.0f} → {bp:.0f} km/h)."
    ups = [t["mean_diff"] > 0 for t in tiers]
    slow = next((t for t in tiers if t["tier"] == "slow"), None)
    more_bp = slow is not None and slow["share_bp"] > slow["share_reg"]
    if all(ups):
        c2 = "But within every speed group, they're slightly faster."
    elif any(ups):
        c2 = "Within speed groups the change is mixed: " + ", ".join(
            f"{t['tier']} {kmh(t['mean_diff'])}" for t in tiers) + "."
    else:
        c2 = "Within every speed group they are slower too."
    if more_bp:
        c2 += " Slower servers simply face more break points."
    c3 = f"Each server, compared with themselves: {kmh(paired['mean_diff'])}."
    return [c1, c2, c3]


def build_speed(src: dict) -> dict:
    cells, players = [], []
    for p in src["paired"]:
        key = {k: p[k] for k in ("gender", "serve_no", "set")}
        match = lambda d: all(d[k] == v for k, v in key.items())  # noqa: E731
        tiers = [{"tier": t["tier"], "n_players": t["n_players"], "speed_range": t["speed_range"],
                  # Tier lines use the mean of the players' own medians: the same quantity as mean_diff, so
                  # each line's slope is the within-tier change (pooled tier medians mix composition again).
                  "reg": r(t["mean_median_reg"], 2), "bp": r(t["mean_median_bp"], 2),
                  "pooled_reg": r(t["pooled_median_reg"], 2), "pooled_bp": r(t["pooled_median_bp"], 2),
                  "mean_diff": r(t["mean_diff"]), "ci": [r(c) for c in t["ci"]],
                  "share_bp": r(t["share_of_bp_serves"]), "share_reg": r(t["share_of_regular_serves"])}
                 for t in src["tiers"] if match(t)]
        order = {"slow": 0, "mid": 1, "fast": 2}
        tiers.sort(key=lambda t: order[t["tier"]])
        pooled = {"reg": r(p["pooled_median_reg"], 2), "bp": r(p["pooled_median_bp"], 2)}
        paired = {"n_players": p["n_players"], "mean_diff": r(p["mean_diff"]), "ci": [r(c) for c in p["ci"]],
                  "median_diff": r(p["median_diff"]), "share_slower": r(p["share_slower"])}
        # Player rows carry M or W only; the "all" facet draws both.
        ps = [x for x in src["players"] if x["serve_no"] == key["serve_no"] and x["set"] == key["set"]
              and key["gender"] in ("all", x["gender"])]
        cells.append({**key, "pooled": pooled, "tiers": tiers, "paired": paired, "n_players_drawn": len(ps),
                      "captions": speed_captions(pooled, tiers, paired)})
        if key["gender"] != "all":   # stored once per gender; the front end takes M + W for "all"
            players += [{"id": x["server"], "label": x["label"], **key, "tier": x["tier"],
                         "reg": r(x["median_reg"], 2), "bp": r(x["median_bp"], 2), "diff": r(x["diff"], 2),
                         "n_reg": x["n_reg"], "n_bp": x["n_bp"]} for x in ps]
    m = src["meta"]
    first = next(c for c in cells if c["gender"] == "all" and c["serve_no"] == 1 and c["set"] == "all")
    return {
        "summary": " ".join(first["captions"]),
        "meta": {"sample": m["sample"], "description": m["description"], "period": m["period"], "matches": m["matches"],
                 "source": "Data/processed/ch4/he_serve_speed_pressure.json (src/ch4_serve_speed.py)",
                 "steps": ["All serves pooled", "Split by server speed", "Each server vs. themselves"],
                 "step_definitions": [
                     "pooled median serve speed, regular points vs break points (paired[].pooled_median_*)",
                     "speed thirds (within gender, by regular-point median): mean of the players' medians; "
                     "stroke width = the third's share of break-point serves",
                     "each paired player's median, regular -> break point; mean per-player difference with bootstrap CI"],
                 "player_threshold": m["player_threshold"], "ci_method": m["ci_method"], "tiers": m["tiers"],
                 "generated_by": SCRIPT},
        "facets": src["facets"],
        "cells": cells,
        "players": players,
    }


# ---------- 1.1 shrinkage ----------

def unit_id(u: dict) -> str:
    return f"{u['server']}|{u['side']}|{u['serve_no']}|{u['subset']}"


def diag_distance(t: np.ndarray, w: np.ndarray) -> float:
    """Mean perpendicular distance to the diagonal T = Wide, in percentage points."""
    return float(np.mean(np.abs(t - w)) / np.sqrt(2) * 100)


def build_shrink(docs: dict) -> dict:
    sources, units, readouts = {}, [], []
    for src, doc in docs.items():
        kap = {int(k): float(v) for k, v in doc["meta"]["eb"]["kappa"].items()}
        sources[src] = {"sample": doc["meta"]["sample"], "description": doc["meta"]["description"],
                        "period": doc["meta"]["period"], "matches": doc["meta"]["matches"],
                        "kappa_steps": {str(s): KAPPA_STEPS + [k] for s, k in kap.items()}}
        for u in doc["units"]:
            ks = KAPPA_STEPS + [kap[u["serve_no"]]]
            t, w = u["dirs"]["T"], u["dirs"]["Wide"]
            units.append({
                "id": unit_id(u), "source": src, "label": u["server_label"], "side": u["side"],
                "gender": u["gender"], "serve_no": u["serve_no"], "subset": u["subset"],
                "n": u["n"], "n_T": t["n"], "n_Wide": w["n"], "won_T": t["won"], "won_Wide": w["won"],
                "prior": r(u["prior_win"]), "sig": bool(u["p"] < 0.05), "p": r(u["p"]),
                # One [T, Wide] pair per step; step 0 = raw (kappa 0), last = 1.1's win_eb.
                "steps": [[r(shrink(t["won"], t["n"], u["prior_win"], k)), r(shrink(w["won"], w["n"], u["prior_win"], k))]
                          for k in ks]})
    # Readout: mean distance to the diagonal per facet and step (computed from unrounded values).
    for src, doc in docs.items():
        kap = {int(k): float(v) for k, v in doc["meta"]["eb"]["kappa"].items()}
        for serve in (1, 2):
            for subset in ("all", "break_point"):
                sel = [u for u in doc["units"] if u["serve_no"] == serve and u["subset"] == subset]
                for g in ("all", "M", "W"):
                    gs = [u for u in sel if g == "all" or u["gender"] == g]
                    if not gs:
                        continue
                    dist = []
                    for k in KAPPA_STEPS + [kap[serve]]:
                        tt = np.array([shrink(u["dirs"]["T"]["won"], u["dirs"]["T"]["n"], u["prior_win"], k) for u in gs])
                        ww = np.array([shrink(u["dirs"]["Wide"]["won"], u["dirs"]["Wide"]["n"], u["prior_win"], k) for u in gs])
                        dist.append(round(diag_distance(tt, ww), 2))
                    readouts.append({"source": src, "serve_no": serve, "subset": subset, "gender": g,
                                     "n_units": len(gs), "mean_dist_pp": dist})
    first = next(x for x in readouts if x["source"] == "he" and x["serve_no"] == 1 and x["subset"] == "all" and x["gender"] == "all")
    return {
        "summary": (f"Hawk-Eye first serves: the units' mean distance from the diagonal falls from {first['mean_dist_pp'][0]:.1f} pp "
                    f"(raw) to {first['mean_dist_pp'][-1]:.1f} pp once each win rate is shrunk toward the server's average."),
        "meta": {"unit": "server × court side × serve number (as 1.1)",
                 "shrinkage": "win_k = (won + κ·prior)/(n + κ), prior = the server's overall win rate on that serve number "
                              "(all points), as 1.1's win_eb; κ steps 0, 25, 50, 100 and the fitted κ (meta.eb.kappa of the source file)",
                 "sig": "p < 0.05 from 1.1's original test (does not change with κ)",
                 "readout": "mean perpendicular distance of the units to the diagonal T = Wide, pp",
                 "captions": {"first": "Raw win rates look scattered, especially for servers with few serves.",
                              "last": "Once small samples are pulled toward each server's average, the cloud sits on the diagonal: equal win rates."},
                 "sources": sources,
                 "inputs": {k: str(v.relative_to(ROOT)) for k, v in UNITS_IN.items()},
                 "generated_by": SCRIPT},
        "facets": {"source": list(docs), "serve_no": [1, 2], "subset": ["all", "break_point"], "gender": ["all", "M", "W"]},
        "readouts": readouts,
        "units": units,
    }


# ---------- docs ----------

SPEED_MD = """# he_serve_speed_simpson.json

Slider states for the 4.2 animation layer (Simpson's paradox in serve speed). Sample **H** (Hawk-Eye, Australian Open
and Roland Garros singles, 2019–2021). Generated by `src/anim_states.py` from `he_serve_speed_pressure.json`
(`src/ch4_serve_speed.py`); no new statistics, only a reshaped copy.

- `facets`: gender (all / M / W) × serve_no (1 / 2) × set (all serves incl. faults / landed in only).
- `cells[]`, one per facet:
  - `pooled.reg`, `pooled.bp`: pooled median speed (km/h) of all regular / break-point serves (step 1).
  - `tiers[]` (slow / mid / fast thirds of the regular-point median within gender): `reg`, `bp` = mean of the players'
    own medians (step 2 line ends; same quantity as `mean_diff`); `pooled_reg`, `pooled_bp` = pooled tier medians
    (for reference); `mean_diff` + `ci` (bootstrap by players); `share_bp`, `share_reg` = the tier's share of the
    facet's break-point / regular serves (stroke width, side bars); `n_players`, `speed_range`.
  - `paired`: `n_players`, `mean_diff` + `ci` (km/h, bootstrap by players, B = 1000, seed 42), `median_diff`, `share_slower`.
  - `captions`: three step captions, numbers filled from the fields above; step 2 wording depends on whether every tier is faster.
- `players[]`: `id` (Hawk-Eye player id, the join key), `label`, facet fields, `tier`, `reg`, `bp`, `diff` (km/h), `n_reg`, `n_bp`.
  Stored once per gender (M / W); the "all" facet = M + W rows of the same serve_no and set.
  Players need ≥ 10 break-point serves with a speed.
"""

SHRINK_MD = """# minimax_shrink_states.json

Slider states for the 1.1(a) animation layer: how shrinkage moves each unit's T and Wide win rates toward the diagonal.
Samples **H** (Hawk-Eye 2019–21) and **M** (MCP charted 2024–25); in charted matches only for M. Generated by
`src/anim_states.py` from `he_minimax_units.json` and `mcp_minimax_units.json` (`src/ch2_serve_minimax.py`,
`src/ch2_minimax_extras.py`).

- `units[]`: `id` = server|side|serve_no|subset (the join key), `source` (he / mcp), `label`, `side`, `gender`,
  `serve_no`, `subset`, `n` (serves), `n_T`, `n_Wide`, `won_T`, `won_Wide`, `prior` (server's overall win rate on that
  serve number), `sig` (p < 0.05 in 1.1's test; fixed across steps), `p`.
  `steps[i] = [T win rate, Wide win rate]` at κ = `meta.sources[source].kappa_steps[serve_no][i]`:
  0 (raw, = 1.1 `win`), 25, 50, 100 and the fitted κ (= 1.1 `win_eb`). Fitted κ: H 214.1 / 1000, M 685.1 / 1000 (1st / 2nd serve).
- `readouts[]`: per source × serve_no × subset × gender, `mean_dist_pp[i]` = mean perpendicular distance to the
  diagonal (pp) at step i, and `n_units`.
- `meta.captions`: first-step and last-step caption.
"""


def main() -> None:
    speed = build_speed(json.loads(SPEED_IN.read_text()))
    SPEED_OUT.write_text(json.dumps(speed, ensure_ascii=False, separators=(",", ":")))
    SPEED_OUT.with_suffix(".md").write_text(SPEED_MD)

    docs = {k: json.loads(v.read_text()) for k, v in UNITS_IN.items()}
    sh = build_shrink(docs)
    SHRINK_OUT.write_text(json.dumps(sh, ensure_ascii=False, separators=(",", ":")))
    SHRINK_OUT.with_suffix(".md").write_text(SHRINK_MD)

    # ---------- validation report ----------
    print("=== Validation report: src/anim_states.py ===")
    first = next(c for c in speed["cells"] if c["gender"] == "all" and c["serve_no"] == 1 and c["set"] == "all")
    print(f"4.2 cells {len(speed['cells'])}, players rows {len(speed['players'])}; "
          f"1st/all/all: pooled {first['pooled']['reg']} -> {first['pooled']['bp']} (expected 174 -> 171), "
          f"paired n {first['paired']['n_players']} (expected 410), drawn {first['n_players_drawn']}, "
          f"mean diff {first['paired']['mean_diff']} (expected +0.7)")
    bad = [c for c in speed["cells"] if c["n_players_drawn"] != c["paired"]["n_players"]]
    print(f"    facets where players drawn != paired n: {len(bad)}")
    for c in speed["cells"][:1]:
        for cap in c["captions"]:
            print("    caption:", cap)
    n_src = {k: len(d["units"]) for k, d in docs.items()}
    n_out = {k: sum(u["source"] == k for u in sh["units"]) for k in docs}
    print(f"1.1 units in {n_src}, out {n_out}; ids unique: {len({u['id'] + u['source'] for u in sh['units']}) == len(sh['units'])}")
    maxdev = 0.0
    for k, d in docs.items():
        src_by = {unit_id(u): u for u in d["units"]}
        for u in (x for x in sh["units"] if x["source"] == k):
            s = src_by[u["id"]]
            for j, dk in enumerate(("T", "Wide")):
                maxdev = max(maxdev, abs(u["steps"][-1][j] - s["dirs"][dk]["win_eb"]), abs(u["steps"][0][j] - s["dirs"][dk]["win"]))
    print(f"    max |step - source| (last vs win_eb, first vs win): {maxdev:.5f} (rounding only, expected < 1e-4)")
    for x in sh["readouts"]:
        if x["serve_no"] == 1 and x["subset"] == "all":
            print(f"    readout {x['source']} serve1 all {x['gender']}: n {x['n_units']}, dist pp {x['mean_dist_pp']}")
    sizes = {p.name: f"{p.stat().st_size / 1e6:.2f} MB" for p in (SPEED_OUT, SHRINK_OUT)}
    print(f"file sizes {sizes} (limit 5 MB)")


if __name__ == "__main__":
    main()
