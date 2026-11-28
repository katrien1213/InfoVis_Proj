# The Court Is a Chessboard

*Is there a winning formula in tennis?*

A data story about tennis tactics, told as a scrollytelling website and a five-minute video.
It is built from point-by-point charting data and Hawk-Eye ball tracking, and was prepared for submission to IEEE PacificVis.

- **Website:** https://katrien1213.github.io/InfoVis_Proj/
- **Video:** [`video/out/court_is_a_chessboard.mp4`](video/out/court_is_a_chessboard.mp4) (1920×1080, 30 fps, 5:24, English subtitles burned in; also as [`subtitles.srt`](video/out/subtitles.srt))

---

## The short answer

No tactic, on its own, makes a player win more points. Top professionals already mix their play well enough that
each visible choice (serve direction, wide angles, going to the net, shot variety) is answered by the opponent, as
game theory's minimax equilibrium predicts. What does separate winners from losers is:

1. **Structure from the rules:** the serve.
2. **Execution:** better players do the same things, better.
3. **Adjustment when the score changes:** on break points it is the *returner*, not the server, who plays differently.

Several "obvious" tactical patterns turn out to be selection effects or noise once like is compared with like.

## Storyline

| Part | Title | Question | What the data show |
|---|---|---|---|
| Prologue | **The final** | Does the score tell us *why* someone won? | In the 2025 Roland Garros final, Sinner won 193 points and Alcaraz 192, yet Alcaraz took the title (4-6 6-7(4) 6-4 7-6(3) 7-6(2)). Sinner reached a 99.1% win probability on championship point in the fourth set. |
| Chapter 1 | **An old question from Wimbledon** | Do servers mix their serves the way game theory predicts? (Walker & Wooders, 2001) | Win rates by serve direction are as close as chance allows: the average T-vs-wide gap is 8.5 pp, and 8.3 pp after shuffling the outcomes at random. Servers switch direction too often, but this predictability costs them nothing (gains larger than 0.9 pp are ruled out). |
| Chapter 2 | **Every visible edge is priced in** | Do wide angles, net approaches or a varied shot mix win more points? | Wide angles pull the opponent about 1.7 m further, but the points-won edge disappears after controls, and the hitter's own errors rise by 3.3 pp. Net points are won 69% of the time, but the net rate does not change with rank, which points to players choosing *when* to come in. Shot variety is unrelated to points won once both players' ranks are accounted for. |
| Chapter 3 | **So who wins?** | If tactics cancel out, where does the edge come from? | The serve: about +13 pp above 50%, still about +6 pp in rallies of 11 shots or more. Rank tracks all-round ability, not a particular tactic, and upset winners win the same way all winners do. |
| Chapter 4 | **The one moment the board tilts** | What really changes on break points? | The naive drop in the server's points won (−3.5 pp) shrinks to −1.0 pp when each server is compared with themselves in the same match. Serves only *look* slower on break points (174 → 171 km/h overall); each server is actually 0.7 km/h faster, a Simpson's paradox. The returner stands 14 cm further back and returns land 13 cm shorter. This is an association only: the dose-response is flat, so no causal claim is made. |
| Chapter 5 | **The board, revisited** | What do the four chapters add up to? | A ledger puts every test on one ruler, from naive to like-with-like comparisons: the choice rows sit on zero, while the serve and skill rows stay far from it. The story ends back at the final. |

Findings based on the Match Charting Project hold **in charted matches**. Charting is done by volunteers, and the
sample leans towards popular players and important matches.

## Data sources

| Code | Source | Coverage used | Size |
|---|---|---|---|
| **M** | [Match Charting Project](https://github.com/JeffSackmann/tennis_MatchChartingProject): volunteer shot-by-shot charting, by Jeff Sackmann / Tennis Abstract | 2024–2025 Australian Open, Roland Garros, Wimbledon, US Open and Tour Finals | 635 matches (350 men's, 285 women's), about 116,000 points |
| **H** | [Hawk-Eye tracking data, seracio/hawkeye](https://github.com/seracio/hawkeye): point-by-point and ball-trajectory files scraped from CourtVision | 2019–2021 Australian Open and Roland Garros singles | 792 matches, about 192,700 points |
| — | Sackmann ATP / WTA match results and rankings, via the [Aneeshers/tennis-sackmann-archive](https://github.com/Aneeshers/tennis-sackmann-archive) mirror (the original repositories are offline) | snapshot up to June 2026 | used to link winners, losers and ranks |
| **C** | Ten case matches drawn from M ([`case_matches.csv`](Data/processed/shared/case_matches.csv)) | finals and notable upsets, 2024–2025 | 10 matches |

M and H do not overlap in years or events, so they are compared for direction of effect only and never pooled.

The exact commits used are recorded in [`Data/processed/shared/DATA_MANIFEST.md`](Data/processed/shared/DATA_MANIFEST.md):
MCP `1813a13`, Sackmann mirror `8373358`, Hawk-Eye `981c812`. Raw data are not included in this repository.

**Licence and credit.** The Match Charting Project and the ATP/WTA data are by **Jeff Sackmann / Tennis Abstract**
and are licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The derived files in
`Data/processed/` inherit that licence: non-commercial use, with attribution, under the same terms. Hawk-Eye data
are credited to the [seracio/hawkeye](https://github.com/seracio/hawkeye) repository.

## How it was built

```
Data/raw (MCP, Hawk-Eye, Sackmann)            read-only, not in git
  └─ src/s0–s4      manifest, match linking, shot parser, Hawk-Eye geometry, case list
       └─ Data/interim/*.parquet               not in git
            └─ src/intro_*.py, src/ch1–ch5_*.py  analysis; Wilson / cluster-bootstrap 95% CIs, seed 42
                 └─ Data/processed/            small JSON / CSV files, each with a same-name .md
                      ├─ website   index.html, app.js, Shared_Vis/, Intro_Vis/, Chapter1–5_Vis/
                      └─ video/    reuses the website's chart modules → GSAP timeline → Playwright → ffmpeg
```

- **Analysis** (`src/`, tested in `tests/`): Python 3.11 with pandas, numpy, scipy and pyarrow. Each script prints a
  validation report and has a pytest file. Cells with n < 30 are kept and marked *masked*, not dropped.
  Winners always come from Sackmann's results. MCP's and Hawk-Eye's last points are only used as checks, and no code
  assumes Player 1 won.
- **Website**: native ES modules with [D3 v7.9.0](https://d3js.org/) and d3-sankey, no build step. Every chart module
  exports `meta` and `render(container, ctx)`. The front end only renders, filters and reshapes the processed files;
  it does no statistical inference.
- **Video** (`video/`): every chart in the film is the website's own module, mounted and driven frame by frame. See
  [`video/README.md`](video/README.md) and [`video/PLAN.md`](video/PLAN.md).

## Running it locally

```bash
# website (fetch() needs a server; opening index.html directly will not load the data)
python -m http.server 8000          # then open http://localhost:8000/

# analysis (needs the raw data in Data/raw/)
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python src/s1_matches.py            # then the other src/ scripts
pytest

# video (needs Node, Playwright and ffmpeg)
npm install
node video/render/render.mjs
```

## References

- Walker, M., & Wooders, J. (2001). Minimax play at Wimbledon. *American Economic Review*, 91(5), 1521–1538.
- Hsu, S.-H., Huang, C.-Y., & Tang, C.-T. (2007). Minimax play at Wimbledon: Comment. *American Economic Review*, 97(1), 517–523.
- Gauriot, R., Page, L., & Wooders, J. (2023). Expertise, gender, and equilibrium play. *Quantitative Economics*, 14, 981–1020.
- Sackmann, J. *The Match Charting Project*; ATP and WTA match data. Tennis Abstract. CC BY-NC-SA 4.0.
- seracio. *hawkeye*: tennis tracking data. https://github.com/seracio/hawkeye
