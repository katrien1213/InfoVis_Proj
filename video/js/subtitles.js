// Burned-in subtitle layer. One element per cue (no shared text node), so seeking to any time shows exactly the
// cues whose [start, end] contains it; visibility is tweened on the master timeline only.

const gsap = window.gsap;

export function buildSubtitles(master, S, root, cues) {
  const fade = S.subtitles.fade;
  for (const cue of cues) {
    const el = document.createElement("div");
    el.className = "cue";
    el.dataset.cue = cue.id;
    cue.lines.forEach((line, i) => {
      if (i) el.append(document.createElement("br"));
      el.append(document.createTextNode(line));
    });
    root.append(el);
    gsap.set(el, { autoAlpha: 0 });
    master.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: fade, ease: "none", immediateRender: false }, cue.start);
    master.fromTo(el, { autoAlpha: 1 }, { autoAlpha: 0, duration: fade, ease: "none", immediateRender: false }, cue.end - fade);
  }
}
