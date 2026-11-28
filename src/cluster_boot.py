"""Cluster (match-level) bootstrap CI for a pooled proportion: fix.md ④.

Points, shots and shot pairs from the same match are not independent, so a Wilson interval on the pooled
count is too narrow. Here whole matches are resampled with replacement (B = 1000, seed 42) and the pooled
ratio sum(k) / sum(n) is recomputed each time; the 95% CI is the 2.5th–97.5th percentile.

Each call starts its own generator from the seed, so a cell's interval does not depend on which cells were
computed before it (re-running one figure, or adding a facet, leaves the other intervals unchanged).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

B = 1000
SEED = 42
METHOD = (f"cluster bootstrap 95% (whole matches resampled with replacement, B = {B}, seed {SEED}; "
          "percentile interval of the pooled rate)")


def ratio_ci(k, n, clusters, b: int = B, seed: int = SEED) -> tuple[float | None, float | None]:
    """95% CI of sum(k) / sum(n), resampling clusters.

    k, n: per-observation successes and trials (for 0/1 flags pass k = flags, n = 1).
    clusters: per-observation cluster id (match_id).
    """
    k = np.asarray(k, dtype=float)
    n = np.broadcast_to(np.asarray(n, dtype=float), k.shape)
    codes, uniq = pd.factorize(np.asarray(clusters))
    if len(uniq) == 0 or n.sum() == 0:
        return None, None
    ks = np.bincount(codes, weights=k, minlength=len(uniq))
    ns = np.bincount(codes, weights=n, minlength=len(uniq))
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(uniq), size=(b, len(uniq)))
    num, den = ks[idx].sum(axis=1), ns[idx].sum(axis=1)
    ok = den > 0
    if not ok.any():
        return None, None
    lo, hi = np.percentile(num[ok] / den[ok], [2.5, 97.5])
    return float(lo), float(hi)


def flag_ci(flags: pd.Series, clusters: pd.Series) -> tuple[float | None, float | None]:
    """CI of the share of True in `flags`, resampling clusters."""
    return ratio_ci(flags.to_numpy(dtype=float), 1.0, clusters.to_numpy())


def ratio_ci_matrix(k: np.ndarray, n: np.ndarray, b: int = B, seed: int = SEED) -> tuple[np.ndarray, np.ndarray]:
    """Vectorised ratio_ci for many cells that share the same clusters.

    k, n: (clusters × cells) successes and trials. Every cell uses the same resampled sets of matches
    (one draw, seed 42), the same draw ratio_ci would make for these clusters. Cells with no trials in a
    replicate are skipped for that replicate; cells with no trials at all get NaN.
    """
    k, n = np.asarray(k, float), np.asarray(n, float)
    m = k.shape[0]
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, m, size=(b, m))
    w = np.zeros((b, m))
    np.add.at(w, (np.repeat(np.arange(b), m), idx.ravel()), 1.0)   # how often each match is drawn per replicate
    num, den = w @ k, w @ n
    with np.errstate(invalid="ignore", divide="ignore"):
        r = np.where(den > 0, num / den, np.nan)
    lo, hi = np.nanpercentile(r, [2.5, 97.5], axis=0) if np.isfinite(r).any() else (np.full(k.shape[1], np.nan),) * 2
    return lo, hi


def replicate_ratios(k: np.ndarray, n: np.ndarray, b: int = B, seed: int = SEED) -> np.ndarray:
    """(b × cells) bootstrap replicates of sum(k)/sum(n), all cells from the same resampled sets of matches.

    k, n: (clusters × cells). Keeping the replicates (not just their percentiles) lets callers form CIs for
    differences and weighted averages of cells with the same draws, e.g. a position-standardised rate.
    Cells with no trials in a replicate are NaN.
    """
    k, n = np.asarray(k, float), np.asarray(n, float)
    m = k.shape[0]
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, m, size=(b, m))
    w = np.zeros((b, m))
    np.add.at(w, (np.repeat(np.arange(b), m), idx.ravel()), 1.0)
    num, den = w @ k, w @ n
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(den > 0, num / den, np.nan)


def percentile_ci(reps: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """2.5th / 97.5th percentiles over the replicate axis (0), ignoring NaN replicates."""
    with np.errstate(invalid="ignore"):
        lo, hi = np.nanpercentile(reps, [2.5, 97.5], axis=0)
    return lo, hi
