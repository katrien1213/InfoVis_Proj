# Video plan — *The Court Is a Chessboard* (≈ 5:05, 1920×1080, 30 fps)

The video is its own page (`video/index.html`), not a screen recording of the site. It reuses the site's data files
and drawing rules read-only, re-laid out for 1080p, and is driven by one paused GSAP timeline, recorded frame by frame
with Playwright and composed with ffmpeg.

## 0. Sources read and path mapping

The prompt names `docs/…`; there is no `docs/` folder. The files actually used:

| Prompt path | Actual file |
|---|---|
| `docs/video_script_EN.md` | `videoscript_EN.md` (the only content source: shots, times, subtitles) |
| `docs/animation_prompts.md` | `animation_prompt.md` |
| `docs/Court_Is_a_Chessboard_conclusions.md` | `CourtIsAChessBoard_Conclusion` (no extension) |
| `js/anim/sliderController.js` | `Shared_Vis/anim/sliderController.js` |
| `Shared_Vis/palette.js`, `data.js`, `figures.js` | same paths |

`sliderController.js` cannot drive the video as it is: it builds DOM controls and tweens with D3 transitions on the wall
clock. The video keeps its contract (precomputed states + `draw(pos)` with `between()` / `lerp()` from
`Shared_Vis/anim/`) and moves `pos` with a GSAP proxy instead. The site's Intro panels (`Intro_Vis/intro_panels.js`)
likewise use D3 transitions and hover UI, so Shots 2–4 re-implement their drawing from the same JSON fields and the
same rules (cumulative points, `prob.match`, area ∝ `lev_match`, top 10 by leverage), and import the pure helpers
(`surname`) from `Intro_Vis/intro_util.js`.

## 1. Architecture

```
video/
  index.html            stage 1920×1080 + subtitle layer + dev UI mount
  css/video.css         layout only (values come from style.json as CSS variables; no CSS transitions/animations)
  css/fonts.css         local @font-face rules (pending font files, see §5)
  config/style.json     every colour (neutrals), font, size, safe area and motion value; data colours merged from Shared_Vis/palette.js
  config/shots.json     30 shots: start/end, type, data files, reused logic, subtitle anchors, status, on-screen numbers
  config/subtitles.json generated: cues (shot, text, wrapped lines, start/end) + on-screen lines
  js/timeline.js        loads config + data, builds every scene onto `master`, exposes __READY__/__DURATION__/__SEEK__
  js/kit.js             DOM/SVG atoms, fromTo-only tweens, drawStroke, counters via proxy, highlight pulse
  js/subtitles.js       one element per cue, shown/hidden by the master timeline
  js/dev.js             ?dev preview: scrubber, timecode, shot buttons, play/pause, 0.5×/1×/2×, safe-area toggle, keys
  scenes/shotNN.js      one module per shot: optional load(ctx) + build(master, stage, ctx)
  scenes/placeholder.js stand-in for shots not built yet
  tools/build_subtitles.mjs  script → subtitles.json, out/subtitles.srt, qa/timing_report.md
  render/render.mjs     Playwright frame recorder + ffmpeg compose (+ voice-over/music mix when files exist)
  render/qa.mjs         contact sheet, empty frames, layout, determinism, subtitle timing, number provenance, Shot 27 wording, ⏳ list
  render/tools.mjs      finds ffmpeg/ffprobe (not on the VS Code PATH; /opt/homebrew/bin)
```

Determinism rules (all enforced in `kit.js`): every tween is `fromTo(..., { immediateRender: false })`; charts never
tween DOM from data, GSAP tweens a plain proxy and each scene's `draw()` rebuilds marks from it after every master
render (`ctx.draw`), only while its shot is on screen. No `setTimeout`, `setInterval`, own rAF timing, D3 transitions
or CSS animation. `qa.mjs` checks that a time reached from the start and from the end gives identical pixels.

Transitions: each shot fades in over 0.4 s at its start and out over 0.4 s ending 0.15 s before the next shot, so
the dark stage (#0A0A0A) shows for 0.15 s between shots.

## 2. Shot by shot

Times are the script's. Status after Stage A: Shots 1–5 built, 6–30 placeholders.

| Shot | Time | Reuses data | Reuses drawing logic | New schematic / video-only design |
|---|---|---|---|---|
| 1 | 0:00–0:05 | — | court dimensions `Shared_Vis/court.js` `COURT` | court draws itself (stroke-dashoffset), one bounce mark with halo, title line |
| 2 | 0:05–0:15 | `intro/intro_winprob.json` `points[].won_so_far`, `sets` | Prologue 0.1 scoreboard rule (`makeScoreboard`) | two 180 px counters, progress rail with set ticks, "Alcaraz won the title.", loser's total greys out |
| 3 | 0:15–0:30 | `intro_winprob.json` `prob.match`, `summary.championship_points` | Prologue 0.2 curve (`makeCurve`) | curve draws to k = 263 (99.1 %), holds, collapses to 0; live readout; one "3 championship points" label |
| 4 | 0:30–0:40 | `intro_winprob.json` `points[].lev_match`, `winner` | Prologue 0.3 bubbles (`makeBubbles`: area ∝ leverage, d3-force swarm, top 10) | equal bubbles rise left→right, swell to leverage, top 10 take the winner's colour, readout 6 – 4 |
| 5 | 0:40–0:45 | — | — | dark text card, two sentences in sequence |
| 6 | 0:45–0:55 | — | `court.js` dimensions | top-view court: server arm T / Wide, returner shifts weight (schematic) |
| 7 | 0:55–1:03 | — | `Chapter5_Vis/Chap5.1_TiltedBoard.js` flat-board geometry, `palette.board` | board rises from court lines; title card |
| 8 | 1:03–1:10 | `shared/matches_he.csv`, `matches_mcp.csv` (counts) | — | two data cards + counters (1,419 matches, ~260,000 points ⏳ see §3) |
| 9 | 1:10–1:20 | — | — | chapter card "1" (style §0c) → Walker & Wooders quote card (style §0a) shrinking to a corner tag |
| 10 | 1:20–1:32 | — | — | two buttons T / Wide reaching equal size (penalty-kick analogy), label "equal win rates = equilibrium" |
| 11 | 1:32–1:37 | conclusions doc (3,000; 120,609) | — | two counters with compare reveal |
| 12 | 1:37–1:50 | `ch2/minimax_shrink_states.json` | `Chapter2_Vis/Chap1.1a_ShrinkAnim.js` | Raw → Shrunk (κ steps) with GSAP proxy; diagonal; mean-distance readout |
| 13 | 1:50–2:00 | `ch2/minimax_shuffle_states.json` | `Chapter2_Vis/Chap1.1b_ShuffleAnim.js` | Real ↔ Shuffled; readout morph (numbers ⏳ see §3) |
| 14 | 2:00–2:05 | `ch2/he_minimax_units.json`, `mcp_minimax_units.json` | — | one line on screen (⏳ see §3) |
| 15 | 2:05–2:20 | `ch2/runs_example_sequences.json`, `*_minimax_runs.json` | `Chapter2_Vis/Chap1.1c_RunsAnim.js` | tiles build, switch counter, z needle |
| 16 | 2:20–2:35 | `ch2/mcp_repeat_switch.json`, `he_repeat_switch.json` | `Chapter2_Vis/Chap2.1e_RepeatSwitch.js` | one dot + CI landing inside the luck band |
| 17 | 2:35–2:40 | — | — | takeaway card |
| 18 | 2:40–3:00 | `ch1/angle_states.json`, `he_angle_bins.json` | `Chapter1_Vis/Chap2.1_AngleAnim.js` | chapter card "2" then angle slider; contact cloud on canvas if > 2,000 points |
| 19 | 3:00–3:12 | `ch1/volley_win_rate.json`, `net_rate_by_tier.json`, `net_selection.json` | `Chapter1_Vis/Chap1.2_NetPuzzle.js` | 69 % bar → equal tier bars → 48 % vs 15 % dumbbell |
| 20 | 3:12–3:20 | `ch2/diversity_states.json` | `Chapter2_Vis/Chap2.3_DiversityAnim.js` | raw → controlled, fit line flattens; chapter card text |
| 21 | 3:20–3:35 | `ch2/rally_win_by_role.json` | `Chapter2_Vis/Chap3.1_RallyAnim.js` | chapter card "3", server/returner bar 63 → 56 |
| 22 | 3:35–3:50 | `ch3/skill_tactics_tier_states.json` | `Chapter3_Vis/Chap3.3_TierAnim.js` | skill dots march, tactics dots stay |
| 23 | 3:50–3:55 | `ch3/upset_dotplot.json` | `Chapter3_Vis/Chap3.2a_UpsetDotplot.js` | dots vs ±2 pp band (⏳ see §3) |
| 24 | 3:55–4:03 | — | — | chapter card "4", scoreboard close-up 30–40 |
| 25 | 4:03–4:15 | `ch4/he_serve_speed_simpson.json` | `Chapter4_Vis/Chap4.2_SimpsonAnim.js` | one line → 3 groups → 410 lines (canvas), +0.7 km/h readout |
| 26 | 4:15–4:22 | `ch4/mcp_bp_decomp.json` | `Chapter4_Vis/Chap4.1_DecompAnim.js` | −3.5 → −1.0 compare reveal with ghost |
| 27 | 4:22–4:35 | `ch4/he_bp_returner.json` | `Chapter4_Vis/Chap4.3_ReturnerAnim.js` | server→returner role switch (desaturate-then-grow); returner steps back +14 cm, return arrow −13 cm at true cm scale |
| 28 | 4:35–4:45 | `ch5/conclusion_ledger.json` | `Chapter5_Vis/Chap5.2_LedgerForest.js` | Naive → Same score ruler with ghosts |
| 29 | 4:45–4:55 | `ch5/conclusion_ledger.json` | `Chapter5_Vis/Chap5.1_TiltedBoard.js` | board tilts serve → skill → returner at break point |
| 30 | 4:55–5:05 | `intro/intro_winprob.json` | Shot 3 curve + `Chapter5_Vis/Chap5.3_BackToFinal.js` | curve frozen on last point, 193 – 192 fade, end card (⏳ project URL) |

## 3. Script vs data — inconsistencies found

Rule applied: where the script and the data disagree, the data wins; numbers without a source get a ⏳ on screen
until confirmed.

1. **Shot 8 — "1,419 matches, about 260,000 points"** appears in neither the conclusions doc nor a JSON. It can be
   reconstructed: H = 784 matches (`minimax_shuffle_states.json` meta) + M = 635 = 1,419; points ≈ 141,000 (H) +
   116,000 (M) = 257,000 ≈ 260,000. But the conclusions doc gives H as "784–792", CLAUDE.md gives 792 singles, so the
   total is 1,419 or 1,427 depending on the definition. ⏳ until you confirm which count to use.
2. **Shot 13 — "8.5 → 8.3"** are the Hawk-Eye **men's** first-serve values (`fig_gap_mean` 0.0849, 1000-shuffle mean
   0.0830). The JSON that the 1.1(b) animation reads summarises **all** H first serves: 8.8 → 8.7 (8.82 / 8.81).
   The script does not say "men". Options: say "men's first serves", or use 8.8 / 8.7. Also, the script's "still
   8.3" is the mean of 1000 shuffles, while the animation shows the single seed-42 shuffle. ⏳
3. **Shot 14 — "For both men and women, T and Wide pay the same."** Besides the ⏳ body-serve check in the script, the
   conclusions doc reports M women p = 0.027 in the T-vs-Wide randomisation test ("women deviate in M"). The line as
   written is contradicted for M women. ⏳
4. **Shot 15 — "7 to 8%"** — the values are 7.0 % (H men), 8.4 % (H women), 8.1 % (M men and women); 8.4 is outside
   "7 to 8". "About 2%" matches (1.9–2.3 %). Suggest "7 to 8%" → "about 8%" or "7–8%" restricted to M. ⏳ wording.
5. **Shot 16 — "any edge larger than 1 point in 100 is ruled out"**: doc says the upper CI is +0.9 pp, so "> 0.9 pp
   ruled out". Consistent (rounded); keep.
6. **Shot 18 — "+1.7 m wider"** comes from `he_angle_bins.json` (widest quintile vs narrowest, 2.1 → 3.8 m). The
   animation the script asks for is the 2.1 angle slider, whose `angle_states.json` reads 2.3 m → 4.8 m (+2.5 m,
   2°-bins, extremes). Showing the slider with "+1.7 m" would put two different numbers on screen. Need a choice
   (slider endpoints vs quintile readout). Also "the points-won line stays almost flat": naive −2.3 pp, controlled
   +2.8 pp — the line is not flat in the naive view. ⏳
7. **Shot 23 — "every dot sits inside the grey negligible band"**: return points won is −2.6 pp, outside ±2 pp (not
   significant after Holm, p = 0.15). The picture will show one dot outside the band; the line should say "no
   difference survives correction" or the band label should change. ⏳
8. **Script timing gap**: Shot 18 ends 2:58 and Shot 19 starts 3:00. Shot 18 is extended to 3:00. Total = 5:05.
9. **Subtitle overflow** (cues at ≥ 2.5 s do not fit before the shot fades): shots 10, 11, 13, 23, 24, 25 (+2.8 s),
   27, 29, 30 — see `qa/timing_report.md`. Stage B/C will lengthen these shots or move anchors; the film then grows
   to ≈ 5:15.
10. **Prompt vs script shot numbers**: the prompt's "Shot 7 Walker & Wooders" is script **Shot 9**; "Shot 6 Chapter
    1" is script Shot 9 (Shot 6 is *The Question*); the server→returner role switch "Shot 18→19" is not a role switch
    in the script (angles → net play); 26→27 is. I follow the script's numbering: chapter cards at 9, 18, 21, 24;
    role switch at 26→27.
11. **Shot 9 quote text**: the script wants the paper's title page; the prompt wants a quote card. Neither gives the
    quote. I will not invent a quotation: either you supply the exact sentence from Walker & Wooders (2001), or the
    card shows a paraphrase labelled as such. ⏳
12. **Server blue**: the prompt says #2D7DD2; `Shared_Vis/palette.js` says #2a78d6. The video takes palette.js
    (site consistency).
13. **Shot 30 end card** contains "project URL" — placeholder. ⏳
14. Checked and consistent: 193 / 192, 99.1 % (P before point 264 = 0.9909), three championship points saved, Alcaraz
    took sets 4 and 5, top 10 by leverage 6 – 4, 3,000 vs 120,609 (≈ 40×), 69 %, 48 % vs 15 %, r −0.07 → −0.00, 63 % →
    56 %, 174 → 171 km/h, 410 players, +0.7 km/h, −3.5 → −1.0 pp, +14 cm, 13 cm.

## 4. Design decisions taken in Stage A

- Shot 3 readout shows the plotted value to one decimal (99.1 %); the subtitle says "99%" as written.
- Shot 4 bubbles: area ∝ leverage means most bubbles are < 8 px radius once sized; the 8 px minimum is kept for the
  equal-size state only. Max radius 22 px keeps the swarm between the header and the axis.
- Player colours (Sinner green, Alcaraz purple) are the only colours in the cold open; everything else is ink/greys.
- Subtitles: weight 300, 46 px, bar rgba(10,10,10,0.82); two-line cues are balanced (no orphan words).

## 5. Status

### Completed (Stage A)
- PLAN, skeleton, `style.json`, `shots.json` (30 shots), subtitle builder (60 cues, `.srt`), dev preview, render script,
  QA script.
- Shots 1–5 built; 6–30 are labelled placeholders so the full 5:05 timeline already plays.
- Preview `video/out/preview_0-45_s0.5.mp4` (960×540, 45.0 s, 1350 frames, ≈ 0.07 s/frame), contact sheet
  `video/qa/contact.png`, report `video/qa/report.md`.

### To confirm
- Visual style of Shots 1–5 (go/no-go for Stage B).
- Fonts: Source Serif 4, Inter and JetBrains Mono are not on this machine; using Iowan Old Style + SF Pro (system-ui)
  meanwhile. May I download the three OFL fonts into `video/assets/fonts/`?
- §3 items 1–4, 6, 7, 11, 13.

### Known issues
- Render report after a resumed run shows no timings for skipped frames (timings live in `out/render_preview.log` of
  the first run).
- D3 is loaded from jsDelivr (project convention); rendering needs network access once per page load.
- No audio yet: the mix code (voice-over at shot starts, music −12 dB under voice) is written but untested.
