// Router and registries for "The Court Is a Chessboard".
// Pages: #home (contents) -> #chapter-N / #appendix (list of figures) -> #fig-<id> (one figure).
// Old figure numbers (#fig-2.1d) redirect to the new ones (Shared_Vis/figures.js).
// Charts are ES modules listed in Shared_Vis/figures.js and loaded on demand; a failing chart
// only affects its own container. The pre-rebuild app is archived in Legacy_Vis/.
import * as theme from "./Shared_Vis/theme.js";
import * as tooltip from "./Shared_Vis/tooltip.js";
import * as bus from "./Shared_Vis/bus.js";
import { loadJSON, loadCSV } from "./Shared_Vis/data.js";
import { CHAPTERS, FIGURES, figureById, resolveRoute, chapterOf, figureLabel } from "./Shared_Vis/figures.js";

/* ---------- Content ---------- */
// The outline (chapters, numbers, titles, modules) lives in Shared_Vis/figures.js so the team edits it in one place.

/* ---------- Helpers ---------- */

const app = document.querySelector("#app");
const D3_URL = "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
let d3Promise = null;
let observers = [];
// Bumped on every route change so a slow import cannot draw into a page we have left.
let routeVersion = 0;

const loadD3 = () => (d3Promise ??= import(D3_URL).catch(error => {
  d3Promise = null;
  throw new Error(`Could not load D3 from ${D3_URL} (offline?). ${error.message}`);
}));
const esc = text => String(text).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const figuresOf = chapterId => FIGURES.filter(f => f.chapter === chapterId);
const figHref = fig => `#fig-${fig.id}`;
const chapterHref = ch => ch.id === "A" ? "#appendix" : `#chapter-${ch.id}`;
// The figure number sits in its own span: the kicker is uppercased, but "A1" / "2.1" must keep their case.
const figKicker = fig => {
  const [word, num] = figureLabel(fig).split(" ");
  return `${esc(word)} <span class="kicker-id">${esc(num)}</span>`;
};
const status = fig => fig.mounts?.length ? "" : `<span class="pending">In preparation</span>`;

// Small print under the title: the old number (for the team) and, in the appendix, the figure it supports.
function figureMeta(fig) {
  const parts = [];
  if (fig.supports) {
    const main = figureById(fig.supports);
    parts.push(`<p class="figure-supports">Supporting figure for <a href="${figHref(main)}">${esc(figureLabel(main))}</a> · ${esc(main.title)}</p>`);
  }
  if (fig.formerly && fig.formerly !== fig.id) parts.push(`<p class="figure-formerly">formerly ${esc(fig.formerly)}</p>`);
  return parts.join("");
}

// A linking sentence under the subtitle (e.g. 1.2 picks up the question 1.1 leaves open).
const bridgeHTML = fig => fig.bridge ? `<p class="figure-bridge">${esc(fig.bridge)}</p>` : "";

// One container per module; a figure merged from two old figures gets a panel heading per module.
const mountsHTML = (fig, loading = "Loading…") => fig.mounts.map(m => `
  <div class="figure-panel">
    ${m.panel ? `<h3 class="figure-panel-title">${esc(m.panel)}</h3>` : ""}
    <div class="chart" id="${m.mountId}"><div class="chart-status">${loading}</div></div>
  </div>`).join("");

/* ---------- Pages ---------- */

function renderHome() {
  app.innerHTML = `
    <section class="page">
      <p class="kicker">An interactive study</p>
      <h1>The Court Is a Chessboard</h1>
      <p class="subtitle">Decoding the tactics of professional tennis</p>
      <p class="lede">Every shot is a decision. Drawing on volunteer-charted Grand Slam and Tour Finals matches (2024–2025)
        and Hawk-Eye ball tracking (2019–2021), this study asks whether any tactical choice gives a player an edge,
        and if not, what does.</p>
      <h2 class="section-label" id="chapters">Contents</h2>
      <ol class="toc">
        ${CHAPTERS.map(ch => {
          const figs = figuresOf(ch.id);
          return `<li><a href="${chapterHref(ch)}">
            <span class="toc-num">${esc(ch.label)}</span>
            <span><span class="toc-title">${esc(ch.title)}</span><span class="toc-desc">${esc(ch.description)}</span>
              <span class="toc-figs">${figs.map(f => `${esc(f.id)} ${esc(f.title)}`).join(" · ")}</span></span>
            <span class="toc-meta">${figs.length} figure${figs.length === 1 ? "" : "s"}</span></a></li>`;
        }).join("")}
      </ol>
      <p class="export-link"><a href="#print">Export all figures as one PDF →</a></p>
    </section>`;
}

function renderChapter(id) {
  const i = CHAPTERS.findIndex(c => String(c.id) === String(id));
  if (i < 0) return renderNotFound();
  const ch = CHAPTERS[i], prev = CHAPTERS[i - 1], next = CHAPTERS[i + 1];
  app.innerHTML = `
    <section class="page">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="#home">Contents</a></nav>
      <p class="kicker">${esc(ch.label)}</p>
      <h1>${esc(ch.title)}</h1>
      <p class="lede">${esc(ch.description)}</p>
      <h2 class="section-label">Figures</h2>
      <ol class="toc">
        ${figuresOf(ch.id).map(f => `<li><a href="${figHref(f)}">
          <span class="toc-num">${esc(f.id)}</span>
          <span><span class="toc-title">${esc(f.title)}</span><span class="toc-desc">${esc(f.subtitle)}</span></span>
          <span class="toc-meta">${status(f)}</span></a></li>`).join("")}
      </ol>
      <nav class="page-nav" aria-label="Chapter navigation">
        ${prev ? `<a href="${chapterHref(prev)}">← ${esc(prev.label)} · ${esc(prev.title)}</a>` : `<a href="#home">← Contents</a>`}
        ${next ? `<a href="${chapterHref(next)}">${esc(next.label)} · ${esc(next.title)} →</a>` : `<span></span>`}
      </nav>
    </section>`;
}

// Previous / next run through the whole book in reading order (prologue → chapters → appendix).
function renderFigure(fig) {
  const ch = chapterOf(fig);
  const i = FIGURES.indexOf(fig);
  const [prev, next] = [FIGURES[i - 1], FIGURES[i + 1]];
  app.innerHTML = `
    <section class="page figure-page">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="#home">Contents</a> <span aria-hidden="true">/</span> <a href="${chapterHref(ch)}">${esc(ch.label)} · ${esc(ch.title)}</a>
      </nav>
      <p class="kicker">${figKicker(fig)}</p>
      ${figureMeta(fig)}
      <h1>${esc(fig.title)}</h1>
      <p class="lede">${esc(fig.subtitle)}</p>
      ${bridgeHTML(fig)}
      <figure class="figure">${mountsHTML(fig)}</figure>
      <p class="data-links" hidden></p>
      <nav class="page-nav" aria-label="Figure navigation">
        ${prev ? `<a href="${figHref(prev)}">← ${esc(prev.id)} ${esc(prev.title)}</a>` : `<a href="#home">← Contents</a>`}
        ${next ? `<a href="${figHref(next)}">${esc(next.id)} ${esc(next.title)} →</a>` : `<span></span>`}
      </nav>
    </section>`;
  const version = routeVersion;
  Promise.all(fig.mounts.map(m => mountChart(app.querySelector(`#${m.mountId}`), fig, m, version)))
    .then(metas => { if (version === routeVersion) showDataLinks([...new Set(metas.flatMap(x => x ?? []))]); });
}

// One long page with every figure, laid out for the browser's "Save as PDF" (A4, see style.css).
function renderPrint() {
  const version = routeVersion;
  const ready = FIGURES.filter(f => f.mounts?.length);
  const groups = CHAPTERS.map(ch => ({ ch, figs: ready.filter(f => f.chapter === ch.id) })).filter(g => g.figs.length);
  const jobsTotal = ready.reduce((n, f) => n + f.mounts.length, 0);
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const credits = document.querySelector(".site-footer")?.innerText ?? "";
  // Print ids must be unique: the four prologue pages share one module, and mount ids repeat per figure.
  const printMountId = (f, m) => `print-${f.id.replace(/\W/g, "-")}-${m.mountId}`;

  app.innerHTML = `
    <div class="print-toolbar">
      <span class="print-status" role="status">Rendering 0 of ${jobsTotal} charts…</span>
      <button type="button" class="filter-button print-button" disabled>Save as PDF</button>
      <span class="print-hint">In the print dialog choose "Save as PDF"; turn on "Background graphics" if colours are missing.</span>
    </div>
    <article class="page print-doc">
      <section class="print-cover">
        <p class="kicker">An interactive study · all figures</p>
        <h1>The Court Is a Chessboard</h1>
        <p class="subtitle">Decoding the tactics of professional tennis</p>
        <p class="lede">Volunteer-charted Grand Slam and Tour Finals matches (2024–2025) and Hawk-Eye ball tracking
          (2019–2021). Charts are shown in their default view; the interactive versions are on the website.</p>
        <p class="print-date">Exported ${esc(date)}</p>
        <h2 class="section-label">Contents</h2>
        <ol class="toc print-toc">
          ${groups.map(({ ch, figs }) => `<li><span class="toc-num">${esc(ch.label)}</span><span><span class="toc-title">${esc(ch.title)}</span>
            <span class="toc-desc">${figs.map(f => `${esc(f.id)} ${esc(f.title)}`).join(" · ")}</span></span></li>`).join("")}
        </ol>
        <p class="print-credits">${esc(credits)}</p>
      </section>
      ${groups.map(({ ch, figs }) => `
        <section class="print-chapter">
          <header class="print-chapter-head">
            <p class="kicker">${esc(ch.label)}</p>
            <h1>${esc(ch.title)}</h1>
            <p class="lede">${esc(ch.description)}</p>
          </header>
          ${figs.map(f => `
            <section class="print-figure">
              <div class="print-figure-head">
                <p class="kicker">${figKicker(f)}</p>
                ${figureMeta(f)}
                <h2 class="print-figure-title">${esc(f.title)}</h2>
                <p class="lede">${esc(f.subtitle)}</p>
                ${bridgeHTML(f)}
              </div>
              <figure class="figure">${mountsHTML({ mounts: f.mounts.map(m => ({ ...m, mountId: printMountId(f, m) })) })}</figure>
            </section>`).join("")}
        </section>`).join("")}
    </article>`;

  const statusEl = app.querySelector(".print-status");
  const button = app.querySelector(".print-button");
  button.addEventListener("click", () => window.print());
  let done = 0;
  const jobs = ready.flatMap(f => f.mounts.map(m =>
    mountChart(app.querySelector(`#${printMountId(f, m)}`), f, m, version, { observeResize: false }).then(() => {
      if (version !== routeVersion) return;
      done += 1;
      statusEl.textContent = `Rendering ${done} of ${jobsTotal} charts…`;
    })));
  Promise.all(jobs).then(() => {
    if (version !== routeVersion) return;
    const failed = app.querySelectorAll(".chart-status.error").length;
    statusEl.textContent = `Ready: ${jobsTotal - failed} of ${jobsTotal} charts` + (failed ? ` (${failed} could not be drawn)` : "") + ".";
    button.disabled = false;
    document.body.dataset.printReady = "true";  // lets a headless browser know when to print
  });
}

function renderNotFound() {
  app.innerHTML = `<section class="page"><nav class="breadcrumb"><a href="#home">Contents</a></nav><h1>This page does not exist.</h1></section>`;
}

/* ---------- Chart mounting ---------- */

function showChartError(container, fig, error) {
  container.innerHTML = `<div class="chart-status error">Figure ${esc(fig.id)} could not be drawn: ${esc(error.message)}</div>`;
  console.error(`[${fig.id}]`, error);
}

// Resolves with the module's data paths once the chart has drawn (or shown its own error). observeResize = false
// on the print page: there charts are drawn once at the page width and only scaled by their viewBox when printed.
async function mountChart(container, fig, mount, version, { observeResize = true } = {}) {
  try {
    const [d3, mod] = await Promise.all([loadD3(), import(mount.file)]);
    if (version !== routeVersion) return;
    if (typeof mod.render !== "function") throw new Error(`${mount.file} does not export render().`);
    // static: the print page draws every chart in its final state (no scroll-driven steps).
    const options = { ...(mount.options ?? {}), ...(observeResize ? {} : { static: true }) };
    const ctx = { d3, theme, tooltip, bus, loadJSON, loadCSV: path => loadCSV(path, d3), options };
    const draw = () => Promise.resolve(mod.render(container, ctx)).catch(error => showChartError(container, fig, error));
    await draw();
    if (!observeResize) return mod.meta?.data;
    // Re-render on real width changes only; height changes from our own redraw are ignored.
    let lastWidth = container.clientWidth;
    const observer = new ResizeObserver(() => {
      if (Math.abs(container.clientWidth - lastWidth) < 2) return;
      lastWidth = container.clientWidth;
      draw();
    });
    observer.observe(container);
    observers.push(observer);
    return mod.meta?.data;
  } catch (error) {
    if (version === routeVersion) showChartError(container, fig, error);
  }
}

// Links to the data file and its documentation (.md), so readers can check definitions.
function showDataLinks(paths) {
  const el = app.querySelector(".data-links");
  if (!el || !paths.length) return;
  el.innerHTML = "Data: " + paths.map(p => {
    const name = p.split("/").pop();
    return `<a href="${esc(p)}">${esc(name)}</a> (<a href="${esc(p.replace(/\.(json|csv)$/, ".md"))}">documentation</a>)`;
  }).join(", ");
  el.hidden = false;
}

/* ---------- Routing ---------- */

function renderRoute() {
  observers.forEach(o => o.disconnect());
  observers = [];
  routeVersion += 1;
  tooltip.hide();
  delete document.body.dataset.printReady;
  const route = decodeURIComponent(window.location.hash.replace(/^#/, "")) || "home";
  const chapter = route.match(/^chapter-(\w+)$/i);
  const figure = route.match(/^fig-(.+)$/i);
  if (route === "home") renderHome();
  else if (route === "chapters") { renderHome(); document.querySelector("#chapters")?.scrollIntoView(); return; }
  else if (route === "print") renderPrint();
  else if (route === "appendix") renderChapter("A");
  else if (chapter) renderChapter(/^\d+$/.test(chapter[1]) ? Number(chapter[1]) : chapter[1].toUpperCase());
  else if (figure) {
    const fig = resolveRoute(figure[1]);
    if (!fig) renderNotFound();
    else {
      // Old anchors (#fig-2.1d) are rewritten in place, so the address bar and back button show the new number.
      if (fig.id !== figure[1]) history.replaceState(null, "", `#fig-${fig.id}`);
      renderFigure(fig);
    }
  }
  else renderNotFound();
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", renderRoute);
renderRoute();
