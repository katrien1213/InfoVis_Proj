# Shared_Vis/anim — slider animations

Shared controller for the book's slider animations (animation.md §0). A figure's animation is a **sequence of
precomputed states** (one per slider step, computed in Python) and a **draw function** that interpolates between
two neighbouring states. The controller owns the slider, playback, keyboard, captions, reduced motion and the
print view; the chart owns the scales, the keys and the drawing.

| File | What it does |
|---|---|
| `sliderController.js` | `createSlider(container, options)` and `config` (durations, easing) |
| `interp.js` | `lerp`, `lerpArray`, `joinByKey` (object constancy), `fadeBetween` |
| `layers.js` | `stageLayers()` — an SVG over an optional canvas, same viewBox coordinates; `useCanvas(n)` (n > 2,000) |
| `demo.html`, `demo.js` | Controller demo on MOCK data (`Data/processed/_mock/anim_demo.json`) |

## Behaviour

- **Position.** One number `pos` ∈ [0, n − 1]. Step *i* is state *i*; between steps the chart interpolates.
- **Dragging** follows the pointer live (one draw per animation frame, no easing).
- **Release, tick click, ←/→ (and Home/End), Play** tween `pos` (`config.duration` = 600 ms, `d3.easeCubicInOut`).
  A new target during a tween starts from the current position, so interruptions never jump.
- **Stepped vs continuous.** `mode: "stepped"` labels every step; with `allowBetween: false` a release snaps to the
  nearest step. `mode: "continuous"` labels only `tickIndices`.
- **Captions** (one per step) show only when `pos` sits on a whole step; they are read out (`aria-live`), and the
  slider's `aria-valuetext` carries the step label and caption.
- **Play** advances step by step to the last one (`playMs` per step; tween + pause). Starting at the end restarts.
- **prefers-reduced-motion**: no Play button; every move jumps straight to its target.
- **Print** (`options.static`, set by app.js on `#print`): no controls; every step is drawn once as a small multiple,
  side by side (`printColumns` per row), each with its label and caption.
- **Test hook**: `window.__anim[id]` = `{ pos, steps, setPos(p, { instant }), play(), redraw(), destroy() }`.

## Adding an animation to a figure

1. **States JSON** (Python, `src/anim_states.py` or the figure's own script; file + same-name `.md` in
   `Data/processed/chN/`). Any shape works as long as every step is complete and marks carry a stable key. The
   pattern used so far:
   ```json
   { "summary": "…", "meta": { "sample": "H", "period": "…", "generated_by": "src/anim_states.py" },
     "facets": { "gender": ["all", "M", "W"] },
     "cells": [ { "gender": "all", "captions": ["…", "…", "…"], "…": "one entry per facet" } ],
     "units": [ { "id": "stable-key", "steps": [[x0, y0], [x1, y1], [x2, y2]] } ] }
   ```
   Captions and every number in them come from the data (write them in Python, or template them in JS from fields).
2. **Chart module** (`ChapterN_Vis/Chap<n>_<Name>Anim.js`) exporting `meta` and `render(container, ctx)`.
   Inside render: build filter buttons, legend and data note as usual, then:
   ```js
   import { createSlider, between } from "../Shared_Vis/anim/sliderController.js";
   import { stageLayers } from "../Shared_Vis/anim/layers.js";
   import { lerp } from "../Shared_Vis/anim/interp.js";

   window.__anim?.["fig-x"]?.destroy();            // render() can be called again (resize, filters)
   createSlider(plot, {
     d3, id: "fig-x", label: "What the slider controls", static: ctx.options.static,
     steps: [{ label: "Raw", caption: "…" }, { label: "Shrunk", caption: "…" }],
     build: (el, { small }) => {                    // small = print multiple
       const { svg } = stageLayers(d3, el, 600, 360, { label: "…" });
       const x = d3.scaleLinear([0, 1], [40, 590]), y = d3.scaleLinear([0, 1], [330, 10]);
       const dots = svg.append("g").selectAll("circle").data(units, d => d.id).join("circle").attr("r", 3);
       return pos => {                              // called for every frame
         const { a, b, t } = between(pos, 2);
         dots.attr("cx", d => x(lerp(d.steps[a][0], d.steps[b][0], t)))
             .attr("cy", d => y(lerp(d.steps[a][1], d.steps[b][1], t)));
       };
     }
   });
   ```
   Keep the slider position across re-renders by passing `initial` (see the 4.2 and 3.1 modules).
3. **Register** the module as an extra mount of the figure in `Shared_Vis/figures.js`
   (`mounts: [{ file, mountId, panel }, …]`).
4. **Check**: `node tests/snapshot-sliders.js <figure id> --print` (every step and midpoint + the print multiples, into
   `snapshots/<id>/`), then the checklist at the end of animation.md.

## Tests and exports

- `npm install && npx playwright install chromium` once (Playwright is the only Node dependency, see package.json).
- `node tests/snapshot-sliders.js demo --checks` — the seven controller checks (drag, snap, play, interrupt, arrow keys,
  reduced motion, print) on the MOCK demo; results in `snapshots/demo/checks.json`.
- `node tests/snapshot-sliders.js 4.2 --print` — screenshots of a real figure.
- `node tests/export-video.js 4.2` — MP4 at 30 fps (needs ffmpeg on PATH; not installed by the project).
- Demo in a browser: `python -m http.server 8000`, then `http://localhost:8000/Shared_Vis/anim/demo.html`
  (`?snap=1` for snapping, `#print` for the small multiples).
