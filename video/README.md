# Video: *The Court Is a Chessboard*

A 1920×1080, 30 fps page for the ≈ 5-minute data-story video. The charts are the website's own: `js/charts.js`
imports each chart module (as listed in `Shared_Vis/figures.js`) and calls its `render(container, ctx)` the same way
`app.js` does. The video only adds layout, subtitles, chapter cards, transitions and callouts, and it drives the
charts through the hooks they already expose. No site file is modified. See `PLAN.md` for the shot plan, data
sources and open questions.

## Run

From the project root (the page loads `../style.css`, the chart modules and `Data/processed/…`):

```bash
python -m http.server 8000
open "http://localhost:8000/video/index.html?dev"
```

Dev controls: scrubber, timecode, shot buttons, play/pause, 0.5×/1×/2×, "show safe areas". Keys: space = play/pause,
←/→ = ∓1 s.

## Build, render, check

```bash
node video/tools/build_subtitles.mjs                         # after editing the script or shots.json
node video/render/render.mjs --scale 0.5 --from 0 --to 50    # quick preview → video/out/preview_0-50_s0.5.mp4
node video/render/render.mjs                                 # full: DSF 2, lanczos to 1920×1080 → video/out/court_is_a_chessboard.mp4
node video/render/qa.mjs --video video/out/<file>.mp4 [--from s --to s]   # → video/qa/report.md, contact.png
```

- **Render options:** `--from`/`--to` (s), `--scale` (1 or 0.5), `--fps` (30), `--no-subs`, `--no-compose`.
- **Resuming:** frames are kept per scale in `video/out/frames*/` and skipped when present, so an interrupted run
  resumes. Delete that folder after changing a scene.
- **Server:** both scripts start their own static server on :8080, or reuse one that already serves this project.
- **Dev helpers:**
  - `render/probe.mjs <dir> t1 t2 …` screenshots chosen times.
  - `render/mount_probe.mjs <png> "<query>"` with `tools/mount_test.html` mounts a single site chart the way the
    video does.

## How the site's charts are driven

| Chart family | Hook (already in the site code) | Video side |
|---|---|---|
| Slider figures (`createSlider`) | `window.__anim[id].setPos(p, { instant: true })` | `setAnimPos` |
| Prologue 0.1–0.3 | `.intro-slider` range input → `setK` | `setIntroK` |
| 5.1 / 5.2 boards | range input (step 0.01) → `drag(v)` | `setRangeValue` |

- **Tracks.** Scenes never tween a chart directly. They register a track,
  `ctx.track(apply, [{ t, v, ease }, …])`, whose value is a pure function of `master.time()`. After every seek, each
  track calls its hook if its value changed, so seeking in any order gives the same frame (`qa.mjs` checks this).
- **Reduced motion is forced** (`charts.js` → `forceReducedMotion`). The site's own code checks
  `prefers-reduced-motion` and then redraws instantly, so GSAP is the only clock.
- **Canvas sharpness.** The page reports `devicePixelRatio = 3` to the site code, so canvas layers keep their
  resolution under the CSS scale (`boostCanvasResolution`).
- **Render width vs display width.** Each chart renders at its own layout width (`renderWidth`) and is CSS-scaled
  to `displayWidth`. This brings the site's 10–15 px text to 16–24 px on the stage.

## Rules for scenes

- Everything moves on the paused master timeline. Use the helpers in `js/kit.js`. They are all `fromTo` with
  `immediateRender: false`.
- Never use `setTimeout`, `setInterval`, rAF timing, D3 transitions, or CSS transitions/animations. The stage CSS
  also disables the site's hover transitions.
- Transitions between shots come from `shots.json` → `in` (X, A, B, C, cut) and are planned by `js/transitions.js`.
- Values come only from `config/style.json`. Data colours come from `Shared_Vis/palette.js`; paper and ink from the
  site's `style.css`.
- Content stays inside x 64–1856, y 64–960. The bottom 120 px belong to subtitles, and `qa.mjs` checks this.

## Credits and licences

- Data: Match Charting Project (Jeff Sackmann / Tennis Abstract, CC BY-NC-SA 4.0). Hawk-Eye data via
  github.com/seracio/hawkeye. Sackmann ATP/WTA results via the Aneeshers/tennis-sackmann-archive mirror.
- GSAP 3.15.1 (`video/lib/gsap.min.js`), GreenSock standard no-charge licence (https://gsap.com/standard-license).
- D3 v7.9.0 from jsDelivr (ISC). Source Serif 4 from Google Fonts (SIL OFL), as on the site.
