# anim_demo.json (MOCK)

Fake data for the slider controller demo (`Shared_Vis/anim/demo.html`). Not a result; every view shows a MOCK watermark.

- `steps[]`: `label`, `caption`, `points[]` with `id` (join key), `x`, `y` (0–1), `n` (marker size).
- 40 points, random positions (numpy seed 42); step k moves each point k/2 of the way to the diagonal.
