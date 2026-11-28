# Video plan v2: *The Court Is a Chessboard* (≈ 5:05, 1920×1080, 30 fps)

v2 changes the strategy. The video page does not redraw the charts. It imports the website's own chart modules
and drives them from one paused GSAP timeline. The video only adds layout, subtitles, chapter cards, transitions
and callout overlays. The v1 plan (charts re-implemented per shot) is archived in `video/PLAN_v1.md`.

Status: **plan only. No v2 code written yet** (CLAUDE.md: plan first, code after confirmation).

---

## 0. Sources and path mapping

| Named in the brief | Actual file |
|---|---|
| `docs/video_script_EN.md` | `videoscript_EN.md` (content source: shots, times, subtitles) |
| `docs/animation_prompts.md` | `animation_prompt.md` |
| `docs/Court_Is_a_Chessboard_conclusions.md` | `CourtIsAChessBoard_Conclusion` (no extension) |
| `Shared_Vis/palette.js`, `data.js`, `figures.js` | same paths |
| Live Server `localhost:5502` | not used. `render.mjs` serves the project root itself (CLAUDE.md preview: `python -m http.server 8000`) |

Dependencies are already present: `gsap` 3.15 (`node_modules` + `video/lib/gsap.min.js`), `playwright` 1.65, and
ffmpeg at `/opt/homebrew/bin`. No new libraries are needed.

---

## 1. How the site's charts are reused (checked in the code)

### 1.1 Import, not iframe

`video/index.html` imports each module listed in `Shared_Vis/figures.js` and calls its `render(container, ctx)`,
the same way `app.js → mountChart()` does:

```js
ctx = { d3, theme, tooltip, bus, loadJSON: p => loadJSON("../" + p), loadCSV: p => loadCSV("../" + p, d3), options }
```

- Modules fetch `Data/processed/...` through `ctx.loadJSON` relative to the page (`video/`). The `../` prefix
  fixes that without editing any site file. No module imports `data.js` directly (checked).
- Same origin, same fonts, same CSS. The video loads the site `style.css` as is, plus a scoped `video.css`
  that hides controls (§1.4).
- iframe is the **fallback only**, for a module that turns out to depend on page-level DOM. None found so far.

### 1.2 Deterministic driving: no wall clock

| Module family | Hook (exists today, read-only) | Driven by GSAP as |
|---|---|---|
| Slider figures (`createSlider`) | `window.__anim[id].setPos(p, { instant: true })` → synchronous `draw(p)` | proxy `{ pos }` → `onUpdate: setPos(pos, {instant})` |
| Prologue 0.1–0.3 (`Intro_ScoreTimeline.js`) | `.intro-slider` (range 0…385, `input` → `setK`) | proxy `{ k }` → set `value`, dispatch `input` |
| 5.1 Tilted board, 5.2 Ledger | range input, `step 0.01`, `input` → `drag(v)` → `draw(v)` (no transition) | proxy `{ v }` → set `value`, dispatch `input` |
| 5.3 Back to final | range input, integer layers | discrete steps at fixed times |
| Filters (gender, source, view) | `ctx.bus` (anim modules follow the figure's buttons via the bus) or a `click()` on the hidden filter button at build time | set once per shot, never animated |

- **Reduced motion.** Playwright context `reducedMotion: "reduce"`. The site's own `dur()`
  (`intro_util.js`) and `reduce()` (5.1, 5.2) then return 0, so no D3 transition runs. `createSlider` also
  skips its D3 timer. The `?dev` preview shows a banner when the browser does not report reduced motion.
- `video.css` sets `transition: none !important` inside the stage, to neutralise the site's 120 ms hover
  transitions.
- Each `__SEEK__(t)` runs `master.seek(t)`. Every proxy's `onUpdate` calls the hook synchronously. Then
  `__SEEK__` awaits 2 rAFs, so canvas layers (`stageLayers`) have painted before the screenshot.

### 1.3 Size: render small, display large

Site text is 11–15 px (`--fs-*`, `theme.font`). To reach the brief's 16–18 px ticks and 20–24 px labels without
touching chart code:

- Each chart renders into a container of **render width** `Wr` (≈ 900–1000 px), so the module lays out for
  that width.
- The container is then CSS-scaled by `s = Wd / Wr` to its **display width** `Wd` (≥ 1400 px, ≥ 600 px tall).
  SVGs use viewBoxes, so this is vector-sharp. At `s ≈ 1.55`, 12 px becomes 18.6 px.
- `Wr` and `Wd` are set per shot in `shots.json`.
- **Risk:** canvas layers (1.1a and 2.1 when > 2,000 points; 4.2 player lines) upscale a bitmap. At
  deviceScaleFactor 2 the backing store is 2× already, so 1.55× may be soft. I check this in Stage A on one
  canvas figure. Fallback: render that shot at full `Wd` and enlarge only the overlay labels.

### 1.4 What is hidden or kept from the site DOM (scoped to `#stage`)

Hidden: `.anim-controls`, `.anim-caption`, `.filter-row`, `.chart-controls`, `.intro-toggles`, `.intro-jumps`,
`.intro-timeline` controls, `.chart-explore`, `.chart-takeaway`, `.data-note` and the 5.x range boxes.
Takeaways become subtitles. The data note becomes the video's own one-line source tag (sample H/M/C, n, years).

Kept: SVG marks, axes, legends and the `.chart-tooltip` look (reused for callouts).

### 1.5 Overlays (video-only, never inside the site SVG)

One overlay `<svg>` per shot sits above the scaled chart:
- callout arrows and labels
- highlight rings
- number reveals
- dim/blur masks

Anchor positions come from the chart's own elements at seek time (`getBoundingClientRect` → stage coordinates),
so a callout follows a moving dot. Numbers in labels are read from the same JSON fields the chart uses, never
typed in.

Focus/defocus (opacity 0.3 or 2 px blur) is applied to site marks by class: `.mark`, `.panel-title`,
`.grid-line`, and per-module groups. The exact selectors are recorded per shot when each shot is built.

---

## 2. The 30 shots

Composition: **A** = full chart · **B** = 40:60 text+chart · **C** = full text, dark.
Transition into the shot: **TA** = same chart, state change · **TB** = new chart, old one becomes a corner
thumbnail · **TC** = chapter cut (dark card) · **X** = crossfade (cold open only).

| # | Time | Comp. | In | Source: module · mount id · hook | Data | New (video-only) |
|---|---|---|---|---|---|---|
| 1 | 0:00–0:05 | C | — | **new** · court dimensions from `Shared_Vis/court.js` | — | court lines draw (stroke-dashoffset), one bounce mark, title *Roland Garros · Men's Final · 2025* |
| 2 | 0:05–0:15 | A | X | `Intro_Vis/Intro_ScoreTimeline.js` `{panel:"scoreboard"}` · `fig-0-scoreboard` · `.intro-slider` k 0→385 | `intro/intro_winprob.json` | 193 / 192 highlight, "Alcaraz won the title." label |
| 3 | 0:15–0:30 | A | TB | same module `{panel:"curve"}` · `fig-0-curve` · k 0→263, hold, →385 | same | 99.1 % readout (from `championship_points[0].p_before.match`), "3 championship points" callout |
| 4 | 0:30–0:40 | A | TB | same module `{panel:"bubbles"}` · `fig-0-bubbles` · k = 385, "Size by importance" toggle | same (`lev_match`) | top-10 count 6–4 callout. **Note:** the size toggle is discrete in the site. The swell is a crossfade between the two DOM states, not a per-bubble tween (constraint of not editing the site) |
| 5 | 0:40–0:45 | C | TC | **new** text card | — | two sentences in sequence |
| 6 | 0:45–0:55 | A | TC | **new** schematic, top-view court (`court.js` dimensions) | — | server arm T / Wide, returner shifts weight |
| 7 | 0:55–1:03 | A | TA | **new** board-rise overlay → `Chapter5_Vis/Chap5.1_TiltedBoard.js` · `chap5-1` · range v = 0 | `ch5/conclusion_ledger.json` | title card *The Court Is a Chessboard — Is there a winning formula in tennis?* |
| 8 | 1:03–1:10 | A | TB | **new** data cards + counters | `shared/matches_he.csv`, `matches_mcp.csv` | **⏳** totals (see §3.1) |
| 9 | 1:10–1:20 | B | TC | chapter card "1" → left: **new** quote panel · right: `Chap2.1d_ServeMinimax.js` · `chap2-1d` (static 1.1) | `ch2/he_minimax_units.json`… | **⏳** quote text (§3.9). Brief's "Shot 7" special layout = script Shot 9 |
| 10 | 1:20–1:32 | A | TB | **new** penalty-kick / two-button diagram | — | "equal win rates = equilibrium" |
| 11 | 1:32–1:37 | A | TB | **new** number comparison | conclusions doc | 3,000 → 120,609 (≈ 40×) |
| 12 | 1:37–1:50 | A | TB | `Chapter2_Vis/Chap1.1a_ShrinkAnim.js` · `chap1-1a-anim` · `__anim["1.1a-shrink"]` | `ch2/minimax_shrink_states.json` | "Raw" → "Shrunk" inline title swap; diagonal callout; 6.2 → 1.0 pp readout (from `summary` fields) |
| 13 | 1:50–2:00 | A | TA | `Chap1.1b_ShuffleAnim.js` · `chap1-1b-anim` · `__anim["1.1b-shuffle"]` | `ch2/minimax_shuffle_states.json` | gap readout morph. **⏳** which panel/number (§3.2) |
| 14 | 2:00–2:05 | A | TB | `Chap2.1d_ServeMinimax.js` · `chap2-1d` (static) + one line | `ch2/he_minimax_units.json`, `mcp_minimax_units.json` | **⏳** wording (§3.3) |
| 15 | 2:05–2:20 | A | TB | `Chap1.1c_RunsAnim.js` · `chap1-1c-anim` · `__anim["1.1c-runs"]` | `ch2/runs_example_sequences.json` | switch counter and z-needle callouts. **⏳** "7 to 8 %" (§3.4) |
| 16 | 2:20–2:35 | A | TB | `Chap2.1e_RepeatSwitch.js` · `chap2-1e` (static) | `ch2/mcp_repeat_switch.json`, `he_repeat_switch.json` | ring on the dot + CI; "≤ 0.9 pp ruled out" label |
| 17 | 2:35–2:40 | C | — | **new** takeaway card | — | *Servers aren't perfectly random. It costs them nothing.* |
| 18 | 2:40–3:00 | A | TC | chapter card "2" → `Chap2.1_AngleAnim.js` · `chap2-1-anim` · `__anim["2.1-angle"]` | `ch1/angle_states.json` | width callout. **⏳** 1.7 m vs 2.3 → 4.8 m (§3.5) |
| 19 | 3:00–3:12 | A | TB | `Chapter1_Vis/Chap1.2_NetPuzzle.js` · `chap1-2` (static, three parts) | `ch1/volley_win_rate.json`, `net_rate_by_tier.json`, `net_selection.json` | staged reveal by masking its panels (69 % → tier bars → 48 % vs 15 %) |
| 20 | 3:12–3:20 | A | TB | `Chap2.3_DiversityAnim.js` · `chap2-3-anim` · `__anim["2.3-diversity"]` | `ch2/diversity_states.json` | r −0.07 → −0.00 swap; then takeaway card *Every visible edge is already priced in.* |
| 21 | 3:20–3:35 | A | TC | chapter card "3" → `Chap3.1_RallyAnim.js` · `chap3-1-anim` · `__anim["3.1-rally"]` | `ch2/rally_win_by_role.json` | 63 % → 56 % readout; "stops short of 50 %" callout |
| 22 | 3:35–3:50 | A | TB | `Chapter3_Vis/Chap3.3_TierAnim.js` · `chap3-3-anim` · `__anim["3.3-tier"]` | `ch3/skill_tactics_tier_states.json` | "skill" / "tactics" group labels; focus on the moving dots |
| 23 | 3:50–3:55 | A | TB | `Chap3.2a_UpsetDotplot.js` · `chap3-2a` (static) | `ch3/upset_dotplot.json` | band label. **⏳** one dot is outside the band (§3.6) |
| 24 | 3:55–4:03 | C | TC | chapter card "4" → **new** scoreboard close-up 30–40 | — | everything else fades to dark |
| 25 | 4:03–4:15 | A | TB | `Chapter4_Vis/Chap4.2_SimpsonAnim.js` · `chap4-2-anim` · `__anim["4.2-simpson"]` | `ch4/he_serve_speed_simpson.json` | 174 → 171 km/h, then +0.7 km/h readout |
| 26 | 4:15–4:22 | A | TB | `Chap4.1_DecompAnim.js` · `chap4-1-anim` · `__anim["4.1-decomp"]` | `ch4/mcp_bp_decomp.json` | number-comparison reveal −3.5 ~~→~~ −1.0 (strike-through + counter, "after controlling for who is serving") |
| 27 | 4:22–4:35 | A | TA | `Chap4.3_ReturnerAnim.js` · `chap4-3-anim` · `__anim["4.3-returner"]` | `ch4/he_bp_returner.json` | **role switch** SERVER → RETURNER (server marks to 0.2, returner marks grow, corner role tag recolours); +14 cm / 13 cm callouts; no causal words |
| 28 | 4:35–4:45 | A | TC | `Chapter5_Vis/Chap5.2_LedgerForest.js` · `chap5-2` · range v 0 → "Same score" | `ch5/conclusion_ledger.json` | focus on the serve and skill rows |
| 29 | 4:45–4:55 | A | TB | `Chap5.1_TiltedBoard.js` · `chap5-1` · range v 0 → 1 → 2 → 3 | same | one subtitle per tilt |
| 30 | 4:55–5:05 | A→C | TB | `Chap5.3_BackToFinal.js` · `chap5-3` (curve frozen at k = 385) → end card | `intro/intro_winprob.json`, `ch5/conclusion_ledger.json` | 193 – 192 fade; end card with credits. **⏳** project URL |

Summary:
- **Reused site modules (18 distinct, 22 shots):** 2, 3, 4, 7, 9, 12–16, 18–23, 25–30.
- **New:** 1, 5, 6, 8, 10, 11, 17, 24, plus the chapter cards (9, 18, 21, 24), the quote panel (9), the end card
  (30) and every overlay.
- **No shot needs an iframe.**

Brief vs script numbering: I follow the script.
- The brief's "Shot 7 Walker & Wooders" is script **Shot 9**.
- The brief's "SERVER → RETURNER" switch is script **26 → 27**.
- Chapter cards fall at script Shots 9, 18, 21 and 24.

---

## 3. Script vs data: open items (data wins; ⏳ on screen until you decide)

Verified against the JSON files in this session:

1. **Shot 8: "1,419 matches, about 260,000 points."** Not stated in any file. It reconstructs as H 784
   (`minimax_shuffle_states.json` meta) + M 635 = 1,419, and ≈ 141,000 + 116,000 ≈ 257,000 points. CLAUDE.md
   says H = 792, which would make 1,427. **Which H count?**
2. **Shot 13: "8.5 → 8.3 pp."** These are Hawk-Eye **men's** values: `fig_gap_mean` 0.0849 → `gap_mean_null_1000`
   0.0830, the mean of 1,000 shuffles.
   - The animation's default split view shows men *and* women (women 9.2 → 9.4).
   - The pooled figure is 8.8 → 8.8 (`summary` says 8.8 → 8.7 for the single seed-42 shuffle).
   - **Suggestion:** keep the split view, call out the men's panel, and change the subtitle to "For men, the
     average gap… 8.5 … still 8.3 on average".
3. **Shot 14: "For both men and women, T and Wide pay the same."** Contradicted for M women: randomisation
   p = 0.027 (conclusions §1.1). The body-serve check is still open in the script. **Suggestion:** "For the two
   main directions, the gap is noise, clearly so for men."
4. **Shot 15: "7 to 8 %."** The data are H men 7.0 %, H women 8.4 %, M men and M women 8.1 %. **Suggestion:**
   "7 to 8 %" → "about 8 %". "About 2 %" is fine (1.9–2.3 %).
5. **Shot 18: "+1.7 m wider"** comes from `he_angle_bins.json` (widest quintile, 2.1 → 3.8 m).
   - The 2.1 animation (`angle_states.json`) runs 2.3 → 4.8 m (+2.5 m, extreme bins). Showing the slider with
     "+1.7 m" would put two different numbers on screen.
   - The naive points-won line moves −2.3 pp, so it is not "almost flat".
   - **Choose:** quote the slider endpoints, or show the quintile number as a separate readout labelled
     "widest fifth".
6. **Shot 23: "every dot sits inside the grey negligible band."** Return points won is −2.6 pp, outside ±2 pp
   (Holm p = 0.15, not significant). **Suggestion:** "No difference survives correction for 14 tests."
7. **Shot 16** ("edge larger than 1 point in 100 ruled out") is consistent with the CI upper bound of
   +0.9 pp. Kept.
8. **Timing gap:** Shot 18 ends 2:58 and Shot 19 starts 3:00. Shot 18 is extended to 3:00.
9. **Shot 9 quote:** neither the script nor the brief gives the Walker & Wooders sentence, and I won't invent one.
   **Please paste the exact quote** (with page number). Otherwise the panel shows a clearly labelled paraphrase
   of their finding from the conclusions doc.
10. **Shot 30:** project URL is missing.
11. **Subtitle overflow** (from v1 `qa/timing_report.md`): the cues of Shots 10, 11, 13, 23, 24, 25, 27, 29 and 30
    don't fit their slots at ≥ 2.5 s per line. The film will run ≈ 5:15 unless lines are cut.

Checked and consistent:
- Cold open: 193 / 192; 99.1 % (`p_before.match` = 0.9909); three championship points saved; top 10 by leverage
  6–4.
- Chapter 1: 3,000 vs 120,609.
- Chapters 2–3: 69 %; 48 % vs 15 %; r −0.07 → −0.00; 63 % → 56 %.
- Chapter 4: 174 → 171 km/h; 410 players; +0.7 km/h; −3.5 → −1.0 pp; +14 cm; 13 cm.

---

## 4. Files

Reused from v1 and adapted:
- `render/render.mjs`: add `reducedMotion: "reduce"`, keep `--from/--to/--scale/--fps`, resume, ffmpeg
  settings.
- `render/qa.mjs`, `render/tools.mjs`, `tools/build_subtitles.mjs`: re-wrapped to ≤ 46 chars × 2 lines, `.srt`
  output kept.
- `js/dev.js`, `js/subtitles.js`.

Rewritten:
- `index.html`: stage + site `style.css` + `video.css`.
- `js/timeline.js`: chart mounting with the `ctx` above, proxy registry, `__READY__ / __DURATION__ / __SEEK__`.
- `js/kit.js`: overlays, inline word swap, counter, strike-through, thumbnails.
- `js/transitions.js`: TA / TB / TC / role switch / quote panel.
- `config/style.json`: the new type scale, 64 px safe area, 120 px subtitle zone, 28–32 px subtitles on an
  rgba(0,0,0,.65) bar.
- `scenes/shotNN.js`.

No site file is changed.

---

## 5. Stage A scope (after your go-ahead)

1. Skeleton, `style.json`, chart mounting + reduced-motion driving, dev preview.
2. Shots 1–5. Shots 2–4 run the real prologue module.
3. A canvas sharpness check on one slider figure (Shot 12) as a mount test only.
4. `render.mjs --scale 0.5 --from 0 --to 50`, contact sheet, then stop and report.

---

## 6. Status

**Stage D is done (2026-11-23).**
- **Final file:** `out/court_is_a_chessboard.mp4`.
  - H.264, yuv420p, 1920×1080, 30 fps.
  - 9,720 frames, 5:24, 20.3 MB.
  - Recorded at deviceScaleFactor 2 (3840×2160 PNGs in `out/frames/`, 3.5 GB) and downscaled with lanczos at
    CRF 18.
  - Subtitles burned in; sidecar `out/subtitles.srt`.
- **Render:** 25 min, 0.155 s/frame, no page errors.
- **QA on the final file:** 0 red items. Determinism identical at 4 probe times. The only dark frames are the
  intended black cards.
- **⏳ placeholders still in the film:** Shot 8 subtitle, Shot 14 line, Walker & Wooders quote, project URL. Once
  decided, edit `config/subtitle_overrides.json` / the scenes, delete the affected frame ranges in `out/frames/`,
  and run `node video/render/render.mjs` (it resumes and recomposes).

**Stage C (2026-11-23):** Shots 18–30. All 30 shots are built and the whole film is previewed. No voice-over,
as you asked; the render still mixes `audio/voiceover/shotNN.wav` and `audio/music.mp3` if they are added later.
Waiting for review before Stage D (full-resolution render).

### Stage C summary
- **Film length: 5:24** (script 5:05). Shots 20–30 were lengthened so every subtitle fits after its animation; the
  subtitle-timing QA shows no overflow.
- **Preview:** `out/preview_0-324_s0.5.mp4` (960×540, 9,720 frames, no page errors).
- **QA, `qa/report.md`:** 0 red items.
  - No layout faults (safe area, subtitle zone, text ≥ 15 px).
  - Determinism identical at 4 probe times.
  - Every number traced to a JSON or CSV file or the conclusions doc.
  - Shot 27 has no causal words.

| Shot | Site module (hook) | In | Video-side additions |
|---|---|---|---|
| 18 | 2.1 angle (`__anim["2.1-angle"]`, canvas) | C | chapter card 2; rail separates 2.3 → 4.8 m (extreme bins) from +1.7 m (widest vs straightest fifth) |
| 19 | 2.2 net puzzle (static) | B | clipped window: (b) first, (a) wiped in, pan down to (c); rail from volley / net-rate / net-selection JSON |
| 20 | 2.3 diversity (`__anim["2.3-diversity"]`) | B | title "raw → accounting for who played whom"; r with CI; chapter takeaway on black (`darkAt`) |
| 21 | 3.1 rally (`__anim["3.1-rally"]`) | C | chapter card 3; balanced bins 63 % → 56 %, share of points |
| 22 | 3.3 tier (`__anim["3.3-tier"]`) | B | skill / tactics brackets; skill gains of 24–71 percentile points; net rate unchanged |
| 23 | 3.4 upset dot plot (static) | B | rail: 8 of 14 inside ±2 pp; none survives Holm (smallest p 0.15) |
| 24 | new: 30–40 plate on black | C | chapter card 4; break-point share 9.5 % (13,445 serves) |
| 25 | 4.2 Simpson (`__anim["4.2-simpson"]`, canvas) | cut | pooled → thirds → each server; readout pulses; why the pooled line drops (32 % vs 28 %) |
| 26 | 4.1 decomposition (`__anim["4.1-decomp"]`, steps 0 → 1) | B | number reveal −3.5 ~~struck~~ → −1.0 with counter |
| 27 | 4.3 returner (`__anim["4.3-returner"]`, 0 → 1; score slider cropped) | B | role switch: server panel to 0.2, returner panels grow from zero, SERVER → RETURNER tag; dose-response noted as not a cause |
| 28 | 5.2 ledger (range input) | C | chapter card 5; clipped window at 1.5×, pan from choices to serve / skill / pressure; serve and skill bands |
| 29 | 5.1 board (range input) | B | one tilt per subtitle; rail values from the ledger (same match) |
| 30 | 5.3 back to the final (layer slider; table cropped) | B | layers added in turn; 193 – 192 slow fade; end card on black, ⏳ URL |

### Fixes found in Stage C
- **Thumbnail origin.** Thumbnails get a static top-left origin. As a tween value it was dropped on long forward
  jumps (QA, resumed renders), and the Shot 28 thumbnail landed mid-screen.
- **Shot 7 board.** The 3D rise now turns the inner element, so the frame keeps its origin for the thumbnail.
- **QA.**
  - Checks only the visible part of clipped elements, through any overflow-hidden ancestor.
  - Treats cards on black (`darkAt`) as expected dark frames.
  - Traces numbers to CSV totals.

### New script-vs-data findings (Stage C)
- **Shot 23 (§3.6, confirmed and wider).** Three indicators sit outside ±2 pp, not one: 2nd-serve points won
  −3.0, rallies of 10+ −2.8, return points won −2.6. Also outside: 1st-serve won −2.4, rallies 1–3 −2.3, 2nd serves to
  the body +3.2. The subtitle ("no secret weapon") holds, because no difference survives correction, and the rail
  says so.
- **Shot 27.** The 4.3 animation's last step ("same score") shows +20 cm / +24 cm. The script's +14 cm / 13 cm are the
  "same match" step, so the video stops there.
- **Shot 18 (§3.5).** Both width numbers are on screen with their definitions, so the subtitle's "1.7 metres" has a
  visible source.

### Waiting for you
- Review of the full preview.
- Wording decisions: §3.1 (Shot 8 subtitle ⏳), 3.3 (Shot 14 line ⏳), 3.4 ("7 to 8 %"), 3.9 (exact Walker & Wooders
  quote), 3.10 (project URL).
- Go-ahead for Stage D: full resolution, deviceScaleFactor 2, about 25–30 min.

### Deviations from the brief (deliberate)
- **Thumbnails.** Top-left inside the header band (≤ 230 × 82 px, opacity 0.4).
- **Callout labels.** Paper knockout behind the text; no box.
- **Overlay text.** Up to 12 text elements per frame (denser editorial style).
- **Tall figures (2.2, 5.2).** Shown through a panning window rather than shrunk below 15 px text.
- **Runtime.** 5:24 instead of 5:05, so every line is readable after its animation.

### Known issues
- After a thumbnail, the title start assumes a 230 px thumbnail, which leaves a small gap when it is narrower.
- D3 (jsDelivr) and Source Serif 4 (Google Fonts) load from CDNs, as on the site.
