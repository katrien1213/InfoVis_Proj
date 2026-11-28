// ARCHIVED, NOT LOADED. Snapshot of app.js before the routing rebuild (2026-11-17).
// Holds the six exploratory Chapter 1 figures (JS/ND shot direction, AO 2020/2021 tracking).
// Restore by loading it as the page script instead of app.js; its data files are still in Data/.
// Page content, hash navigation, and Chapter 1 figures for the tennis tactics study.
import * as theme from "./Shared_Vis/theme.js";
import * as sharedTooltip from "./Shared_Vis/tooltip.js";
import * as bus from "./Shared_Vis/bus.js";
import { loadJSON, loadCSV } from "./Shared_Vis/data.js";

const chapters = [
  { id: 1, title: "Reading the shot", description: "Where the two players direct the ball, and how each direction relates to the outcome of the point." },
  { id: 2, title: "Building the rally", description: "The patterns that turn a sequence of shots into a tactical advantage." },
  { id: 3, title: "Finding the opening", description: "How pressure, placement, and movement create chances to take control." },
  { id: 4, title: "Finishing the point", description: "The decisions and outcomes that bring a point to its conclusion." },
  { id: 5, title: "Coordinated views", description: "Linked views for exploring the patterns of Chapters 1–4 together." }
];

/* ---------- Modular charts: outline, registry, mounting ---------- */

// One entry per subsection; each gets a mount <div id={mountId}>. Add the rest of
// the outline here (id, title, desc, mountId) — nothing else needs to change.
// Titles are English placeholders taken from tablecontent.md; replace with final wording.
const TBD = "Figure in preparation.";
const OUTLINE = {
  intro: [
    { id: "Intro", title: "Cumulative points, point by point", desc: TBD, mountId: "intro-score-timeline" }
  ],
  1: [
    { id: "Demo", title: "Pipeline check (demo)", desc: "Mock data used only to test the chart pipeline; will be removed.", mountId: "chap0-demo" },
    { id: "1.1a", title: "Repeat placement (contours + bars)", desc: TBD, mountId: "chap1-1a" },
    { id: "1.1b", title: "Wide angles (parallel coordinates)", desc: TBD, mountId: "chap1-1b" },
    { id: "1.2a", title: "Net-approach rate by ranking tier (bars)", desc: TBD, mountId: "chap1-2a" },
    { id: "1.2b", title: "Volley win rate (bars)", desc: TBD, mountId: "chap1-2b" }
  ],
  2: [
    { id: "2.1a", title: "Rally-length distribution (histogram)", desc: TBD, mountId: "chap2-1a" },
    { id: "2.1b", title: "Server vs returner win rate by rally length", desc: TBD, mountId: "chap2-1b" },
    { id: "2.1c", title: "Shot sequences before winners (matrix + Sankey)", desc: TBD, mountId: "chap2-1c" },
    { id: "2.2a", title: "Tactical diversity by ranking tier", desc: TBD, mountId: "chap2-2a" },
    { id: "2.2b", title: "Shot-type mix (100% stacked bars)", desc: TBD, mountId: "chap2-2b" },
    { id: "2.2c", title: "Diversity vs points won (scatter)", desc: TBD, mountId: "chap2-2c" }
  ],
  3: [
    { id: "3.1a", title: "Player profiles (radar + scatter)", desc: TBD, mountId: "chap3-1a" },
    { id: "3.2a", title: "The underdog's tactical edge (dot plot)", desc: TBD, mountId: "chap3-2a" },
    { id: "3.2b", title: "Do underdogs change the tempo?", desc: TBD, mountId: "chap3-2b" }
  ],
  4: [
    { id: "4.1a", title: "Serve placement under pressure (slope + small multiples)", desc: TBD, mountId: "chap4-1a" },
    { id: "4.1b", title: "Winner-to-error ratio on key points (small multiples)", desc: TBD, mountId: "chap4-1b" },
    { id: "4.2", title: "Safe or risky under pressure (heatmap)", desc: TBD, mountId: "chap4-2" }
  ],
  5: [
    { id: "5", title: "Coordinated views", desc: TBD, mountId: "chap5-coordinated-views" }
  ]
};

// Registered charts. file is relative to app.js; mountId must exist in OUTLINE.
const CHARTS = [
  { id: "Chap0", file: "./Chapter1_Vis/Chap0_Demo.js", mountId: "chap0-demo" },
  { id: "Chap2.1a", file: "./Chapter2_Vis/Chap2.1a_RallyHistogram.js", mountId: "chap2-1a" }
];

const D3_URL = "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
let d3Promise = null;
let mountObservers = [];
// Bumped on every route change so a slow import can't draw into a page we've left.
let routeVersion = 0;

const loadD3 = () => (d3Promise ??= import(D3_URL).catch(error => {
  d3Promise = null;
  throw new Error(`Could not load D3 from ${D3_URL} (offline?). ${error.message}`);
}));

const escapeHTML = text => String(text).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

function subsectionHTML({ id, title, desc, mountId }) {
  return `
    <section class="subsection" id="${mountId}-block" aria-labelledby="${mountId}-title">
      <p class="kicker">${escapeHTML(id)}</p>
      <h2 class="subsection-title" id="${mountId}-title">${escapeHTML(title)}</h2>
      <p class="lede subsection-desc">${escapeHTML(desc)}</p>
      <div class="chart" id="${mountId}"><div class="chart-status">Figure in preparation.</div></div>
      <p class="data-note data-note-placeholder">Data note: sample, matches, period and definitions will appear here.</p>
    </section>`;
}

function showChartError(container, chart, error) {
  container.innerHTML = `<div class="chart-status error">Chart ${escapeHTML(chart.id)} failed to load: ${escapeHTML(error.message)}</div>`;
  console.error(`[${chart.id}]`, error);
}

// Loads every registered chart whose mount is on the current page. Each chart is
// isolated: a failing import or render only affects its own container.
function mountCharts(root) {
  const version = routeVersion;
  const charts = CHARTS.filter(chart => root.querySelector(`#${chart.mountId}`));
  return Promise.allSettled(charts.map(chart => mountChart(root.querySelector(`#${chart.mountId}`), chart, version)));
}

async function mountChart(container, chart, version) {
  container.innerHTML = `<div class="chart-status">Loading…</div>`;
  try {
    const [d3, mod] = await Promise.all([loadD3(), import(chart.file)]);
    if (version !== routeVersion) return;
    if (typeof mod.render !== "function") throw new Error(`${chart.file} does not export render().`);
    const block = container.closest(".subsection");
    if (block && mod.meta?.takeaway) block.querySelector(".subsection-desc").textContent = mod.meta.takeaway;
    const ctx = { d3, theme, tooltip: sharedTooltip, bus, loadJSON, loadCSV: path => loadCSV(path, d3), options: {} };
    const draw = () => Promise.resolve(mod.render(container, ctx)).catch(error => showChartError(container, chart, error));
    await draw();
    block?.querySelector(".data-note-placeholder")?.remove();
    // Re-render on real width changes only; height changes from our own redraw are ignored.
    let lastWidth = container.clientWidth;
    const observer = new ResizeObserver(() => {
      if (Math.abs(container.clientWidth - lastWidth) < 2) return;
      lastWidth = container.clientWidth;
      draw();
    });
    observer.observe(container);
    mountObservers.push(observer);
  } catch (error) {
    if (version === routeVersion) showChartError(container, chart, error);
  }
}

const chapterOneFigures = [
  {
    id: 1,
    title: "Shot direction by stroke",
    question: "Where does each player direct the ball with the forehand, the backhand, and the slice?",
    caption: "Share of each player’s shots with a given stroke that travel in each direction. Shares sum to 100% within each stroke and player; group headers give the number of shots (<i>n</i>).",
    reading: [
      "Both players build the forehand around the crosscourt ball, but ND turns to the inside-out forehand more often than JS (25% vs 18% of forehands).",
      "The clearest contrast is on the backhand: JS sends 43% of backhands down the middle, against 39% for ND, while ND hits proportionally more backhands crosscourt. Slice counts are small (<i>n</i> ≤ 14) and should be read as indicative only."
    ],
    draw: drawDistribution,
    table: distributionTable,
    legend: "players"
  },
  {
    id: 2,
    title: "How shots end the point",
    question: "When a shot ends the point, does it do so by forcing the outcome or by an error?",
    caption: "Point-ending shots as a share of all shots in that direction. Bars to the right of zero end the point in the hitter’s favour (winners, then forced errors induced from the opponent); bars to the left are the hitter’s unforced errors. Rates are not estimated where <i>n</i> < 5.",
    reading: [
      "Down-the-line backhands are JS’s most decisive pattern: 30% end the point in JS’s favour, against 10% that end in an unforced error.",
      "ND’s forehand down the line and inside-out forehand play a similar role, ending the point in ND’s favour on 30% and 20% of shots respectively, with unforced errors at 6% for both."
    ],
    draw: drawOutcomes,
    table: outcomesTable,
    legend: "outcomes"
  },
  {
    id: 3,
    title: "Points won by shot direction",
    question: "In points that contain a given shot, how often does the hitter go on to win the point?",
    caption: "Share of points won by the hitter among points in which the shot was played. Dots show the observed rate; horizontal lines show 95% Wilson score intervals. The vertical line marks 50%. Rates are not estimated where <i>n</i> < 5.",
    reading: [
      "Crosscourt and inside-out forehands are associated with winning points for both players (57–63%), and the intervals for ND’s inside-out forehand sit almost entirely above 50%.",
      "Neutral balls down the middle are the weakest pattern for JS’s forehand (28% of points won). Most backhand intervals straddle 50%, so differences there should not be over-read."
    ],
    draw: drawWinRates,
    table: winRatesTable,
    legend: "players-ci"
  },
  {
    id: 4,
    title: "Usage against effectiveness",
    question: "Do the players rely most on the patterns that win them the most points?",
    caption: "Each circle is one stroke–direction pattern for one player. Horizontal position: share of all the player’s shots; vertical position: share of points won (as in Figure 1.3); circle area is proportional to the number of shots. Patterns with <i>n</i> < 5 are omitted. FH = forehand, BH = backhand, SL = slice; CC = crosscourt, DM = down the middle, DL = down the line, IO = inside-out.",
    reading: [
      "The two most-used patterns for each player — crosscourt forehands and backhands down the middle or crosscourt — cluster just above 50%: dependable, but not decisive.",
      "Lower-volume patterns spread out vertically. ND’s inside-out forehand combines meaningful use with a 63% win rate, while JS’s forehand down the middle accounts for one shot in ten yet wins only 28% of its points."
    ],
    draw: drawUsageScatter,
    table: usageTable,
    legend: "players-size"
  },
  {
    id: 5,
    title: "Where the ball lands",
    question: "Which areas of the opponent’s court does each player land the ball in most often?",
    caption: "Landing (first-bounce) locations of each player’s shots, Australian Open 2020, men’s singles match MS142 (point-by-point tracking data; a different match and players from Figures 1.1–1.4). Each court is drawn from the hitter’s viewpoint: the hitter stands below the net and hits up the page, so left and right are the hitter’s left and right. Shading is a kernel density estimate (Gaussian, bandwidth 0.75 m) of the share of shots per square metre, on one colour scale shared by both panels and re-fitted to each shot type; dots are individual bounces. The data record the serve, the return, and the last shot of each point only. Last shots are counted from points of three or more shots, so they never repeat a serve or return. Balls that failed to cross the net are excluded.",
    reading: [
      "Serves make up nearly half of the recorded bounces, so for both players the densest area is a band just inside the service line. Serves that land in are spread almost identically: about 38% go down the T and 30% out wide.",
      "Returns separate the two players. ATPS0AG returns mostly through the centre third of the court (46%), whereas ATPPH71 sends 54% of returns to their own right. Both land about two-thirds of returns deep, beyond the service line, but 20% of ATPPH71’s returns land out, against 13% for ATPS0AG.",
      "The last shot of a point lands out more than 40% of the time for both players, because many points end in an error. Select <i>Last shot</i> to see this as a ring of bounces outside the lines."
    ],
    draw: drawLandingHeatmap,
    table: landingTable,
    legend: "density",
    load: loadLandingData,
    controls: { key: "shot", label: "Shot type", options: [["all", "All shots"], ["serve", "Serve"], ["return", "Return"], ["last", "Last shot"]] }
  },
  {
    id: 6,
    title: "The flight of a winning shot",
    question: "What path does the ball take on the shots that win points outright?",
    caption: "Final shots of points that landed in and were not returned (aces, unreturned serves, and outright winners), Australian Open 2021, men’s singles match MS142 (ball-tracking data, which records no player identities; a different match from Figures 1.1–1.5). Every shot is rotated so the hitter is on the left, hitting to the right. (a) Top view: tracked positions from the hit, through the net crossing, to the bounce and beyond. (b) Side view: height along the length of the court, drawn as a parabola through the hit and the bounce and fitted to the tracked peak and net-crossing heights; the vertical axis is stretched ×2. (c) Kernel density (Gaussian, bandwidth 0.75 m) of where these shots were struck and where they landed, on one shared scale; dots are individual shots. Points whose final shot was not fully tracked are excluded, and a few points counted here may be forced errors where the opponent’s touch was not tracked. Hover over a path to highlight the same shot in every view.",
    reading: [
      "Serves make up half of the 65 winning shots (33, of which 29 are first serves), and they form the tight blue bundle in panels (a) and (b). Struck from about 3 m, they clear the net by a median of only 18 cm and land close to the lines: 18 near the T, 13 out wide, and just 2 into the body, with 15 landing within 1 m of the service line.",
      "Rally winners cross the net higher (median clearance 44 cm) and peak at a median of 1.6 m; only three are lobs above 3 m. They win on angle rather than depth: 17 of 32 land within 1 m of a sideline and 10 land short, inside the service line, while only 6 land within 2 m of the baseline. With <i>Rally shots</i> selected, panel (c) shows this as two patches near the sidelines on the opponent’s side, rather than one band along the baseline."
    ],
    draw: drawTrajectories,
    table: trajectoryTable,
    legend: "trajectory",
    load: loadWinningShots,
    controls: { key: "shot", label: "Shot type", options: [["all", "All winning shots"], ["serve", "Serves"], ["rally", "Rally shots"]] }
  }
];

const figuresPerChapter = 4;
const figureCount = chapterId => chapterId === 1 ? chapterOneFigures.length : figuresPerChapter;
const players = ["JS", "ND"];
const strokes = ["Forehand", "Backhand", "Slice"];
const strokeCodes = { Forehand: "FH", Backhand: "BH", Slice: "SL" };
const directionCodes = { "crosscourt": "CC", "down middle": "DM", "down the line": "DL", "inside-out": "IO", "inside-in": "II" };
const MIN_N = 5;

const app = document.querySelector("#app");
const tooltip = document.querySelector("#tooltip");
const shotDirectionFiles = {
  JS: "Data/Chap1_JS%20Shot%20Direction.csv",
  ND: "Data/Chap1_ND%20Shot%20Directon.csv"
};
let shotDirectionData = null;
let activeResizeObserver = null;

const pad2 = number => String(number).padStart(2, "0");
const fmt = (value, digits = 0) => `${value.toFixed(digits)}%`;

/* ---------- Pages ---------- */

function renderHome() {
  app.innerHTML = `
    <section>
      <p class="kicker">An interactive study</p>
      <h1>The Court Is a Chessboard: Decoding the Tactics of Tennis</h1>
      <p class="lede">Every shot is a decision. Across five chapters, this study uses charted match data to examine where two players direct the ball, how those choices end points, and which patterns are associated with winning.</p>
      <h2 class="section-label" id="intro">Introduction</h2>
      ${OUTLINE.intro.map(subsectionHTML).join("")}
      <h2 class="section-label" id="chapters">Contents</h2>
      <ol class="toc">
        ${chapters.map(chapter => `
          <li><a href="#chapter-${chapter.id}">
            <span class="toc-num">Chapter ${chapter.id}</span>
            <span><span class="toc-title">${chapter.title}</span><span class="toc-desc">${chapter.description}</span></span>
            <span class="toc-meta">${OUTLINE[chapter.id].length ? `${OUTLINE[chapter.id].length} section${OUTLINE[chapter.id].length > 1 ? "s" : ""}` : "In preparation"}</span>
          </a></li>`).join("")}
      </ol>
    </section>`;
}

function renderChapter(chapterId) {
  const chapter = chapters.find(item => item.id === chapterId);
  if (!chapter) return renderNotFound();
  // The six exploratory Chapter 1 figures (#Chp1_Vis1–6) are no longer linked
  // here; their routes and code below are kept unchanged.
  const subsections = OUTLINE[chapterId] || [];
  const next = chapters.find(item => item.id === chapterId + 1);
  app.innerHTML = `
    <section>
      <a class="back-link" href="#home">← Contents</a>
      <p class="kicker">Chapter ${chapter.id}</p>
      <h1>${chapter.title}</h1>
      <p class="lede">${chapter.description}</p>
      ${subsections.length ? subsections.map(subsectionHTML).join("") : `<p class="chart-status">Sections in preparation.</p>`}
      <nav class="figure-nav" aria-label="Chapter navigation">
        <a href="#home">← Contents</a>
        ${next ? `<a href="#chapter-${next.id}">Chapter ${next.id} · ${next.title} →</a>` : `<span></span>`}
      </nav>
    </section>`;
}

function renderVisualization(chapterId, figureId) {
  const chapter = chapters.find(item => item.id === chapterId);
  if (!chapter || figureId < 1 || figureId > figureCount(chapterId)) return renderNotFound();
  if (chapterId === 1) return renderChapterOneFigure(chapterOneFigures[figureId - 1]);
  app.innerHTML = `
    <section>
      <a class="back-link" href="#chapter-${chapterId}">← Chapter ${chapterId}</a>
      <p class="kicker">Figure ${chapterId}.${figureId}</p>
      <h1>Figure in preparation</h1>
      <p class="lede">This figure for “${chapter.title}” has not been produced yet.</p>
    </section>`;
}

function renderChapterOneFigure(figure) {
  const previous = chapterOneFigures[figure.id - 2];
  const next = chapterOneFigures[figure.id];
  app.innerHTML = `
    <section>
      <a class="back-link" href="#chapter-1">← Chapter 1 · ${chapters[0].title}</a>
      <p class="kicker">Figure 1.${figure.id}</p>
      <h1>${figure.title}</h1>
      <p class="lede">${figure.question}</p>
      <figure class="figure">
        ${figure.controls ? controlsHTML(figure.controls) : ""}
        <div class="figure-legend" aria-label="Legend">${legendHTML(figure.legend)}</div>
        <div class="chart" id="chart"><div class="chart-status">Loading data…</div></div>
        <figcaption class="caption"><b>Figure 1.${figure.id}.</b> ${figure.caption}</figcaption>
      </figure>
      <details class="data-table" id="data-table"><summary>Show data table</summary><div class="table-scroll"></div></details>
      <div class="reading">${figure.reading.map(paragraph => `<p>${paragraph}</p>`).join("")}</div>
      <nav class="figure-nav" aria-label="Figure navigation">
        ${previous ? `<a href="#Chp1_Vis${previous.id}">← Fig. 1.${previous.id} ${previous.title}</a>` : `<span></span>`}
        ${next ? `<a href="#Chp1_Vis${next.id}">Fig. 1.${next.id} ${next.title} →</a>` : `<a href="#chapter-1">Chapter 1 contents →</a>`}
      </nav>
    </section>`;

  const container = document.querySelector("#chart");
  const state = figure.controls ? { [figure.controls.key]: figure.controls.options[0][0] } : {};
  (figure.load || loadShotDirectionData)().then(data => {
    if (!document.body.contains(container)) return;
    const draw = () => figure.draw(container, data, Math.max(320, container.clientWidth), state);
    draw();
    app.querySelectorAll(".filter-button").forEach(button => button.addEventListener("click", () => {
      state[figure.controls.key] = button.dataset.value;
      app.querySelectorAll(".filter-button").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
      draw();
    }));
    document.querySelector("#data-table .table-scroll").innerHTML = figure.table(data);
    let lastWidth = container.clientWidth;
    activeResizeObserver = new ResizeObserver(() => {
      if (Math.abs(container.clientWidth - lastWidth) < 2) return;
      lastWidth = container.clientWidth;
      draw();
    });
    activeResizeObserver.observe(container);
  }).catch(error => {
    container.innerHTML = `<div class="chart-status">${error.message} Open this page through a local web server so the CSV files can be loaded.</div>`;
  });
}

function controlsHTML({ label, options }) {
  return `<div class="filter-row" role="group" aria-label="${label}">
    <span class="filter-label">${label}</span>
    ${options.map(([value, text], index) => `<button class="filter-button" type="button" data-value="${value}" aria-pressed="${index === 0}">${text}</button>`).join("")}
  </div>`;
}

function legendHTML(kind) {
  if (kind === "trajectory") {
    return `<span><i class="swatch line" style="background:var(--js)"></i>Serve</span>
      <span><i class="swatch line" style="background:var(--nd)"></i>Rally shot</span>
      <span><i class="density-ramp"></i>Lower → higher density (panel c)</span>`;
  }
  if (kind === "density") {
    return `<span><i class="density-ramp"></i>Lower → higher share of shots per m²</span>
      <span><i class="swatch dot" style="background:var(--ink)"></i>One bounce</span>`;
  }
  const playerItems = players.map(player => `<span><i class="swatch${kind === "players" ? "" : " dot"}" style="background:var(--${player.toLowerCase()})"></i>${player}</span>`).join("");
  if (kind === "outcomes") {
    return `<span><i class="swatch" style="background:var(--unforced)"></i>Unforced error</span>
      <span><i class="swatch" style="background:var(--winner)"></i>Winner</span>
      <span><i class="swatch" style="background:var(--forced)"></i>Forced error induced</span>`;
  }
  if (kind === "players-ci") return `${playerItems}<span>— 95% interval</span>`;
  if (kind === "players-size") return `${playerItems}<span>Circle area ∝ number of shots</span>`;
  return playerItems;
}

function renderNotFound() {
  app.innerHTML = `<section><a class="back-link" href="#home">← Contents</a><h1>This page does not exist.</h1></section>`;
}

/* ---------- Data ---------- */

function parseShotDirectionCsv(csvText) {
  const count = value => Number.parseInt(value || "0", 10) || 0;
  return csvText.trim().split(/\r?\n/).slice(1).map(line => {
    const [label, total, pointEnding, winner, forced, unforced, pointsWon, pointsLost] = line.split(",");
    const match = label?.trim().match(/^(FH|BH|Slice)\s+(.+)$/i);
    if (!match || !/^\d+$/.test(total?.trim() || "")) return null;
    const code = match[1].toLowerCase();
    return {
      stroke: code === "fh" ? "Forehand" : code === "bh" ? "Backhand" : "Slice",
      direction: match[2].trim(),
      count: count(total),
      pointEnding: count(pointEnding),
      winner: count(winner),
      forced: count(forced),
      unforced: count(unforced),
      pointsWon: count(pointsWon),
      pointsLost: count(pointsLost)
    };
  }).filter(Boolean);
}

async function loadShotDirectionData() {
  if (shotDirectionData) return shotDirectionData;
  const responses = await Promise.all(players.map(player => fetch(shotDirectionFiles[player])));
  if (responses.some(response => !response.ok)) throw new Error("Could not load the Chapter 1 shot direction files.");
  const texts = await Promise.all(responses.map(response => response.text()));
  shotDirectionData = Object.fromEntries(players.map((player, index) => [player, parseShotDirectionCsv(texts[index])]));
  return shotDirectionData;
}

// Groups rows by stroke, with the union of both players' directions in file order.
function strokeGroups(data) {
  return strokes.map(stroke => {
    const directions = [...new Set(players.flatMap(player => data[player].filter(row => row.stroke === stroke).map(row => row.direction)))];
    const totals = Object.fromEntries(players.map(player => [player, data[player].filter(row => row.stroke === stroke).reduce((sum, row) => sum + row.count, 0)]));
    return {
      stroke,
      totals,
      rows: directions.map(direction => ({
        direction,
        values: Object.fromEntries(players.map(player => [player, data[player].find(row => row.stroke === stroke && row.direction === direction) || null]))
      }))
    };
  });
}

function wilson(successes, n, z = 1.96) {
  if (!n) return [0, 0];
  const p = successes / n;
  const denominator = 1 + z * z / n;
  const centre = (p + z * z / (2 * n)) / denominator;
  const half = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / denominator;
  return [Math.max(0, centre - half) * 100, Math.min(1, centre + half) * 100];
}

const shortCode = row => `${strokeCodes[row.stroke]} ${directionCodes[row.direction] || row.direction}`;
const capitalise = text => text.charAt(0).toUpperCase() + text.slice(1);

/* ---------- SVG helpers ---------- */

const SVG_NS = "http://www.w3.org/2000/svg";
function el(tag, attributes = {}, text) {
  const element = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
  if (text !== undefined) element.textContent = text;
  return element;
}

function linearScale([d0, d1], [r0, r1]) {
  return value => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

// Horizontal bar from x0 to x1 with only the data end rounded.
function barPath(x0, x1, y, height, radius = 3) {
  const width = Math.abs(x1 - x0);
  if (width < 0.5) return "";
  const r = Math.min(radius, width, height / 2);
  const dir = x1 >= x0 ? 1 : -1;
  const end = x1 - dir * r;
  return `M${x0},${y} H${end} A${r},${r} 0 0 ${dir > 0 ? 1 : 0} ${x1},${y + r} V${y + height - r} A${r},${r} 0 0 ${dir > 0 ? 1 : 0} ${end},${y + height} H${x0} Z`;
}

function showTooltip(event, title, rows) {
  tooltip.innerHTML = `<strong>${title}</strong>${rows.map(([label, value]) => `<div class="tt-row"><span>${label}</span><span>${value}</span></div>`).join("")}`;
  tooltip.hidden = false;
  positionTooltip(event);
}

function positionTooltip(event) {
  let x = event.clientX;
  let y = event.clientY;
  if (!x && !y) {
    const box = event.target.getBoundingClientRect();
    x = box.right;
    y = box.top;
  }
  const { offsetWidth: width, offsetHeight: height } = tooltip;
  tooltip.style.left = `${Math.min(x + 14, window.innerWidth - width - 8)}px`;
  tooltip.style.top = `${y + 14 + height > window.innerHeight ? y - height - 10 : y + 14}px`;
}

function hideTooltip() {
  tooltip.hidden = true;
}

// Invisible hit target; hovering highlights the marks sharing the same key.
function addHit(svg, shape, attributes, key, ariaLabel, title, rows) {
  const hit = el(shape, { ...attributes, class: "hit", tabindex: 0, role: "img", "aria-label": ariaLabel });
  const activate = event => {
    svg.classList.add("is-hovering");
    svg.querySelectorAll(`.mark[data-key="${key}"]`).forEach(mark => mark.classList.add("is-active"));
    showTooltip(event, title, rows);
  };
  const deactivate = () => {
    svg.classList.remove("is-hovering");
    svg.querySelectorAll(".mark.is-active").forEach(mark => mark.classList.remove("is-active"));
    hideTooltip();
  };
  hit.addEventListener("mouseenter", activate);
  hit.addEventListener("mousemove", positionTooltip);
  hit.addEventListener("mouseleave", deactivate);
  hit.addEventListener("focus", activate);
  hit.addEventListener("blur", deactivate);
  svg.append(hit);
}

/*
 * Shared layout for the row-based figures (1.1–1.3): one block per stroke,
 * one row per direction, one sub-row per player.
 */
const ROW = { group: 34, sub: 15, barHeight: 11, rowGap: 10, axis: 44 };

function rowFigure(container, data, width, { domain, ticks, tickFormat, axisTitle, drawPlayer, reference }) {
  const groups = strokeGroups(data);
  const labelWidth = width < 520 ? 118 : 168;
  const left = labelWidth + 28;
  const right = width - 12;
  const x = linearScale(domain, [left, right]);

  let height = 8;
  const layout = groups.map(group => {
    const groupY = height;
    height += ROW.group;
    const rows = group.rows.map(row => {
      const rowY = height;
      height += players.length * ROW.sub + ROW.rowGap;
      return { ...row, y: rowY };
    });
    return { ...group, y: groupY, rows };
  });
  const plotBottom = height;
  height += ROW.axis;

  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, height, role: "group", "aria-label": axisTitle });
  container.replaceChildren(svg);

  ticks.forEach(tick => {
    const tx = x(tick);
    svg.append(el("line", { x1: tx, x2: tx, y1: 8, y2: plotBottom, class: tick === 0 ? "axis-line" : "grid-line" }));
    svg.append(el("text", { x: tx, y: plotBottom + 16, class: "tick", "text-anchor": "middle" }, tickFormat(tick)));
  });
  if (reference !== undefined) svg.append(el("line", { x1: x(reference), x2: x(reference), y1: 8, y2: plotBottom, class: "ref-line" }));
  svg.append(el("text", { x: (left + right) / 2, y: plotBottom + 38, class: "axis-title", "text-anchor": "middle" }, axisTitle));

  layout.forEach(group => {
    svg.append(el("line", { x1: 0, x2: right, y1: group.y + ROW.group - 6, y2: group.y + ROW.group - 6, class: "row-rule" }));
    svg.append(el("text", { x: 0, y: group.y + 16, class: "group-label" }, group.stroke));
    const meta = players.map(player => `${player} n = ${group.totals[player]}`).join("  ·  ");
    svg.append(el("text", { x: right, y: group.y + 16, class: "group-meta", "text-anchor": "end" }, meta));

    group.rows.forEach(row => {
      svg.append(el("text", { x: 0, y: row.y + ROW.sub + 2, class: "row-label", "dominant-baseline": "middle" }, capitalise(row.direction)));
      players.forEach((player, index) => {
        const barY = row.y + index * ROW.sub + (ROW.sub - ROW.barHeight) / 2;
        svg.append(el("text", { x: left - 8, y: barY + ROW.barHeight / 2, class: "row-sublabel", "text-anchor": "end", "dominant-baseline": "middle" }, player));
        drawPlayer({ svg, x, player, group, row, record: row.values[player], y: barY, h: ROW.barHeight, left, right, key: `${group.stroke}|${row.direction}|${player}` });
      });
    });
  });
  return svg;
}

function naLabel(svg, x, y, h, record) {
  svg.append(el("text", { x, y: y + h / 2, class: "na-label", "dominant-baseline": "middle" }, record ? `n = ${record.count}, not estimated` : "not played"));
}

/* ---------- Figure 1.1: distribution ---------- */

function drawDistribution(container, data, width) {
  rowFigure(container, data, width, {
    domain: [0, 60],
    ticks: [0, 10, 20, 30, 40, 50, 60],
    tickFormat: tick => `${tick}%`,
    axisTitle: "Share of the player’s shots with this stroke",
    drawPlayer({ svg, x, player, group, row, record, y, h, key }) {
      if (!record) return naLabel(svg, x(0) + 4, y, h, null);
      const share = record.count / group.totals[player] * 100;
      svg.append(el("path", { d: barPath(x(0), x(share), y, h), fill: `var(--${player.toLowerCase()})`, class: "mark", "data-key": key }));
      addHit(svg, "rect", { x: x(0), y: y - 2, width: Math.max(24, x(share) - x(0) + 8), height: h + 4 }, key,
        `${player}, ${group.stroke} ${row.direction}: ${record.count} of ${group.totals[player]} shots, ${share.toFixed(1)} percent`,
        `${player} · ${group.stroke} ${row.direction}`,
        [["Shots", `${record.count} of ${group.totals[player]}`], ["Share", fmt(share, 1)]]);
    }
  });
}

function distributionTable(data) {
  return tableHTML(["Stroke", "Direction", ...players.flatMap(player => [`${player} shots`, `${player} share`])],
    strokeGroups(data).flatMap(group => group.rows.map(row => [
      group.stroke, capitalise(row.direction),
      ...players.flatMap(player => {
        const record = row.values[player];
        return record ? [record.count, fmt(record.count / group.totals[player] * 100, 1)] : ["—", "—"];
      })
    ])));
}

/* ---------- Figure 1.2: point-ending outcomes ---------- */

function drawOutcomes(container, data, width) {
  rowFigure(container, data, width, {
    domain: [-20, 50],
    ticks: [-20, -10, 0, 10, 20, 30, 40, 50],
    tickFormat: tick => `${Math.abs(tick)}%`,
    axisTitle: "← Unforced errors   ·   Share of shots in this direction   ·   Winners and forced errors →",
    drawPlayer({ svg, x, player, group, row, record, y, h, key }) {
      if (!record || record.count < MIN_N) return naLabel(svg, x(0) + 6, y, h, record);
      const rate = value => value / record.count * 100;
      const [winner, forced, unforced] = [rate(record.winner), rate(record.forced), rate(record.unforced)];
      const zero = x(0);
      const gap = 1;
      if (!record.pointEnding) svg.append(el("text", { x: zero + 6, y: y + h / 2, class: "na-label", "dominant-baseline": "middle" }, `none of ${record.count} shots ended the point`));
      if (unforced > 0) svg.append(el("path", { d: barPath(zero - gap, x(-unforced) - gap, y, h), fill: "var(--unforced)", class: "mark", "data-key": key }));
      if (winner > 0) svg.append(el("path", { d: forced > 0 ? `M${zero + gap},${y} H${x(winner) - gap} V${y + h} H${zero + gap} Z` : barPath(zero + gap, x(winner), y, h), fill: "var(--winner)", class: "mark", "data-key": key }));
      if (forced > 0) svg.append(el("path", { d: barPath(winner > 0 ? x(winner) + gap : zero + gap, x(winner + forced) + gap, y, h), fill: "var(--forced)", class: "mark", "data-key": key }));
      const hitLeft = Math.min(x(-unforced), zero - 12) - 4;
      const hitRight = Math.max(x(winner + forced), zero + 12) + 4;
      addHit(svg, "rect", { x: hitLeft, y: y - 2, width: hitRight - hitLeft, height: h + 4 }, key,
        `${player}, ${group.stroke} ${row.direction}: winners ${winner.toFixed(1)} percent, forced errors ${forced.toFixed(1)} percent, unforced errors ${unforced.toFixed(1)} percent of ${record.count} shots`,
        `${player} · ${group.stroke} ${row.direction}`,
        [["Shots", record.count], ["Winners", `${record.winner} (${fmt(winner, 1)})`], ["Forced errors", `${record.forced} (${fmt(forced, 1)})`], ["Unforced errors", `${record.unforced} (${fmt(unforced, 1)})`]]);
    }
  });
}

function outcomesTable(data) {
  return tableHTML(["Stroke", "Direction", "Player", "Shots", "Winners", "Forced errors", "Unforced errors", "Point-ending"],
    strokeGroups(data).flatMap(group => group.rows.flatMap(row => players.filter(player => row.values[player]).map(player => {
      const record = row.values[player];
      const cell = value => `${value} (${fmt(value / record.count * 100)})`;
      return [group.stroke, capitalise(row.direction), player, record.count, cell(record.winner), cell(record.forced), cell(record.unforced), cell(record.pointEnding)];
    }))));
}

/* ---------- Figure 1.3: points won with 95% intervals ---------- */

function drawWinRates(container, data, width) {
  rowFigure(container, data, width, {
    domain: [0, 100],
    ticks: [0, 25, 50, 75, 100],
    tickFormat: tick => `${tick}%`,
    axisTitle: "Points won by the hitter (95% Wilson interval)",
    reference: 50,
    drawPlayer({ svg, x, player, group, row, record, y, h, key }) {
      if (!record || record.count < MIN_N) return naLabel(svg, x(0) + 6, y, h, record);
      const rate = record.pointsWon / record.count * 100;
      const [low, high] = wilson(record.pointsWon, record.count);
      const cy = y + h / 2;
      const color = `var(--${player.toLowerCase()})`;
      svg.append(el("line", { x1: x(low), x2: x(high), y1: cy, y2: cy, stroke: color, "stroke-width": 2, "stroke-linecap": "round", opacity: .45, class: "mark", "data-key": key }));
      svg.append(el("circle", { cx: x(rate), cy, r: 4.5, fill: color, stroke: "var(--surface)", "stroke-width": 2, class: "mark", "data-key": key }));
      addHit(svg, "rect", { x: Math.min(x(low), x(rate) - 12) - 2, y: y - 2, width: Math.max(x(high), x(rate) + 12) - Math.min(x(low), x(rate) - 12) + 4, height: h + 4 }, key,
        `${player}, ${group.stroke} ${row.direction}: ${record.pointsWon} of ${record.count} points won, ${rate.toFixed(1)} percent, interval ${low.toFixed(0)} to ${high.toFixed(0)} percent`,
        `${player} · ${group.stroke} ${row.direction}`,
        [["Points won", `${record.pointsWon} of ${record.count}`], ["Rate", fmt(rate, 1)], ["95% interval", `${fmt(low)}–${fmt(high)}`]]);
    }
  });
}

function winRatesTable(data) {
  return tableHTML(["Stroke", "Direction", "Player", "Shots", "Points won", "Points lost", "Won", "95% interval"],
    strokeGroups(data).flatMap(group => group.rows.flatMap(row => players.filter(player => row.values[player]).map(player => {
      const record = row.values[player];
      const [low, high] = wilson(record.pointsWon, record.count);
      return [group.stroke, capitalise(row.direction), player, record.count, record.pointsWon, record.pointsLost, fmt(record.pointsWon / record.count * 100, 1), `${fmt(low)}–${fmt(high)}`];
    }))));
}

/* ---------- Figure 1.4: usage vs effectiveness ---------- */

function usagePoints(data) {
  return players.flatMap(player => {
    const total = data[player].reduce((sum, row) => sum + row.count, 0);
    return data[player].filter(row => row.count >= MIN_N).map(row => ({
      player, row, total,
      usage: row.count / total * 100,
      winRate: row.pointsWon / row.count * 100
    }));
  });
}

function drawUsageScatter(container, data, width) {
  const points = usagePoints(data).sort((a, b) => b.row.count - a.row.count);
  const margin = { top: 12, right: 16, bottom: 48, left: 52 };
  const height = Math.round(Math.min(500, Math.max(340, width * 0.6)));
  const x = linearScale([0, 25], [margin.left, width - margin.right]);
  const y = linearScale([0, 100], [height - margin.bottom, margin.top]);
  const radius = count => 2.5 + Math.sqrt(count) * 0.8;

  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, height, role: "group", "aria-label": "Scatter plot of usage share against points won" });
  container.replaceChildren(svg);

  [0, 5, 10, 15, 20, 25].forEach(tick => {
    svg.append(el("line", { x1: x(tick), x2: x(tick), y1: margin.top, y2: height - margin.bottom, class: tick === 0 ? "axis-line" : "grid-line" }));
    svg.append(el("text", { x: x(tick), y: height - margin.bottom + 16, class: "tick", "text-anchor": "middle" }, `${tick}%`));
  });
  [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].forEach(tick => {
    svg.append(el("line", { x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick), class: tick === 0 ? "axis-line" : tick === 50 ? "ref-line" : "grid-line" }));
    svg.append(el("text", { x: margin.left - 8, y: y(tick), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" }, `${tick}%`));
  });
  svg.append(el("text", { x: (margin.left + width - margin.right) / 2, y: height - 8, class: "axis-title", "text-anchor": "middle" }, "Share of all the player’s shots"));
  svg.append(el("text", { x: 0, y: 0, class: "axis-title", "text-anchor": "middle", transform: `translate(14 ${(margin.top + height - margin.bottom) / 2}) rotate(-90)` }, "Points won by the hitter"));

  // Larger circles first so small ones stay on top.
  points.forEach(point => {
    const key = `${point.player}|${shortCode(point.row)}`;
    svg.append(el("circle", { cx: x(point.usage), cy: y(point.winRate), r: radius(point.row.count), fill: `var(--${point.player.toLowerCase()})`, "fill-opacity": .8, stroke: "var(--surface)", "stroke-width": 2, class: "mark", "data-key": key }));
  });

  // Direct labels where they fit without colliding with circles or other labels.
  const placed = points.map(point => ({ x0: x(point.usage) - radius(point.row.count), x1: x(point.usage) + radius(point.row.count), y0: y(point.winRate) - radius(point.row.count), y1: y(point.winRate) + radius(point.row.count) }));
  const overlaps = box => placed.some(other => box.x0 < other.x1 && box.x1 > other.x0 && box.y0 < other.y1 && box.y1 > other.y0);
  [...points].sort((a, b) => b.row.count - a.row.count).forEach(point => {
    const label = `${point.player} ${shortCode(point.row)}`;
    const textWidth = label.length * 5.6;
    const cx = x(point.usage);
    const cy = y(point.winRate);
    const r = radius(point.row.count) + 3;
    const candidates = [
      { x: cx + r, y: cy, anchor: "start", box: { x0: cx + r, x1: cx + r + textWidth, y0: cy - 6, y1: cy + 6 } },
      { x: cx - r, y: cy, anchor: "end", box: { x0: cx - r - textWidth, x1: cx - r, y0: cy - 6, y1: cy + 6 } },
      { x: cx, y: cy - r - 5, anchor: "middle", box: { x0: cx - textWidth / 2, x1: cx + textWidth / 2, y0: cy - r - 12, y1: cy - r } },
      { x: cx, y: cy + r + 6, anchor: "middle", box: { x0: cx - textWidth / 2, x1: cx + textWidth / 2, y0: cy + r, y1: cy + r + 12 } }
    ];
    const spot = candidates.find(candidate => candidate.box.x0 >= margin.left && candidate.box.x1 <= width - margin.right && candidate.box.y0 >= margin.top && !overlaps(candidate.box));
    if (!spot) return;
    placed.push(spot.box);
    svg.append(el("text", { x: spot.x, y: spot.y, class: "point-label", "text-anchor": spot.anchor, "dominant-baseline": "middle" }, label));
  });

  [...points].reverse().forEach(point => {
    const key = `${point.player}|${shortCode(point.row)}`;
    addHit(svg, "circle", { cx: x(point.usage), cy: y(point.winRate), r: Math.max(12, radius(point.row.count) + 3) }, key,
      `${point.player}, ${point.row.stroke} ${point.row.direction}: ${point.usage.toFixed(1)} percent of shots, ${point.winRate.toFixed(1)} percent of points won`,
      `${point.player} · ${point.row.stroke} ${point.row.direction}`,
      [["Shots", `${point.row.count} of ${point.total}`], ["Usage", fmt(point.usage, 1)], ["Points won", fmt(point.winRate, 1)]]);
  });
}

function usageTable(data) {
  return tableHTML(["Player", "Pattern", "Shots", "Usage", "Points won"],
    usagePoints(data).map(point => [point.player, `${point.row.stroke} ${point.row.direction}`, point.row.count, fmt(point.usage, 1), fmt(point.winRate, 1)]));
}

/* ---------- Figure 1.5: landing heatmap (AO 2020 point-by-point) ---------- */

const landingFile = "Data/atp_australian_open_2020MS142_pbp.csv";
const landingPlayers = ["ATPS0AG", "ATPPH71"];
const shotTypeLabels = { serve: "Serve", return: "Return", last: "Last shot" };
// Court geometry in metres: x runs along the court (net at 0), y across it.
const COURT = { baseline: 11.885, serviceLine: 6.4, singles: 4.115, doubles: 5.485, depth: 14, halfWidth: 6.5 };
const DENSITY_RAMP = ["#fcfcfb", "#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
let landingData = null;

async function loadLandingData() {
  if (landingData) return landingData;
  const response = await fetch(landingFile);
  if (!response.ok) throw new Error("Could not load the Australian Open point-by-point file.");
  const [header, ...lines] = (await response.text()).trim().split(/\r?\n/);
  const columns = header.split(",");
  const num = value => (value === "" || value === "NA" || value === undefined ? null : Number(value));
  const bounces = [];

  // Rotate every bounce so the hitter is at negative x, facing +x; +y is then the hitter's left.
  const add = (player, shot, x, y, hitterEnd) => {
    if (x === null || y === null) return;
    const bx = hitterEnd > 0 ? -x : x;
    const by = hitterEnd > 0 ? -y : y;
    if (bx <= 0) return; // never crossed the net
    bounces.push({ player, shot, x: bx, y: by });
  };

  lines.forEach(line => {
    const row = Object.fromEntries(line.split(",").map((value, index) => [columns[index], value]));
    const serveImpact = num(row.x_ball_serve_impact);
    if (serveImpact === null) return;
    const serverEnd = Math.sign(serveImpact);
    add(row.server_id, "serve", num(row.x_serve_bounce), num(row.y_serve_bounce), serverEnd);
    add(row.returner_id, "return", num(row.serve_return_bounce_x), num(row.serve_return_bounce_y), -serverEnd);

    // The last ball's hitter is the player at the end opposite its bounce.
    const lastX = num(row.last_ball_bounce_x);
    if (lastX === null || Number(row.rally_length) < 3 || row.trapped_by_net === "True" || Math.abs(lastX) < 1) return;
    const hitter = Math.sign(lastX) === serverEnd ? row.returner_id : row.server_id;
    add(hitter, "last", lastX, num(row.last_ball_bounce_y), -Math.sign(lastX));
  });
  landingData = bounces;
  return landingData;
}

function densityGrid(points, cell = 0.25, bandwidth = 0.75) {
  const columns = Math.round((COURT.halfWidth * 2) / cell);
  const rows = Math.round(COURT.depth / cell);
  const values = new Float32Array(columns * rows);
  const norm = 1 / (2 * Math.PI * bandwidth * bandwidth * Math.max(points.length, 1));
  const reach = Math.ceil((3 * bandwidth) / cell);
  points.forEach(point => {
    const centreColumn = Math.floor((point.y + COURT.halfWidth) / cell);
    const centreRow = Math.floor(point.x / cell);
    for (let r = Math.max(0, centreRow - reach); r <= Math.min(rows - 1, centreRow + reach); r++) {
      for (let c = Math.max(0, centreColumn - reach); c <= Math.min(columns - 1, centreColumn + reach); c++) {
        const dx = (r + 0.5) * cell - point.x;
        const dy = (c + 0.5) * cell - COURT.halfWidth - point.y;
        values[r * columns + c] += Math.exp(-(dx * dx + dy * dy) / (2 * bandwidth * bandwidth)) * norm;
      }
    }
  });
  return { values, columns, rows, cell };
}

function rampColor(t) {
  const scaled = Math.min(1, Math.max(0, t)) * (DENSITY_RAMP.length - 1);
  const index = Math.min(DENSITY_RAMP.length - 2, Math.floor(scaled));
  const mix = scaled - index;
  const [a, b] = [DENSITY_RAMP[index], DENSITY_RAMP[index + 1]].map(hex => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)));
  return `rgb(${a.map((channel, i) => Math.round(channel + (b[i] - channel) * mix)).join(",")})`;
}

// Paints the grid one pixel per cell; the browser's image smoothing interpolates it when scaled.
function densityImage(grid, max) {
  const canvas = document.createElement("canvas");
  canvas.width = grid.columns;
  canvas.height = grid.rows;
  const context = canvas.getContext("2d");
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.columns; c++) {
      const t = grid.values[r * grid.columns + c] / max;
      if (t < 0.01) continue;
      context.globalAlpha = Math.min(1, t / 0.12);
      context.fillStyle = rampColor(t);
      // Canvas x runs from the hitter's left (+y) to right; canvas y from the far baseline to the net.
      context.fillRect(grid.columns - 1 - c, grid.rows - 1 - r, 1, 1);
    }
  }
  return canvas.toDataURL();
}

function landingZone(point) {
  const depth = point.x > COURT.baseline || Math.abs(point.y) > COURT.singles ? "Out" : point.x < COURT.serviceLine ? "Short" : "Deep";
  const third = (COURT.singles * 2) / 3;
  const side = point.y > third / 2 ? "Left" : point.y < -third / 2 ? "Right" : "Centre";
  return { depth, side };
}

function drawLandingHeatmap(container, data, width, state) {
  const selected = data.filter(point => state.shot === "all" || point.shot === state.shot);
  const sideBySide = width >= 560;
  const gap = sideBySide ? 32 : 0;
  const panelWidth = sideBySide ? (width - gap) / 2 : Math.min(width, 420);
  const scale = panelWidth / (COURT.halfWidth * 2);
  const titleHeight = 30;
  const footHeight = 34;
  const courtHeight = COURT.depth * scale;
  const panelHeight = titleHeight + courtHeight + footHeight;
  const height = sideBySide ? panelHeight : panelHeight * 2 + 24;

  const grids = landingPlayers.map(player => densityGrid(selected.filter(point => point.player === player)));
  const max = Math.max(...grids.flatMap(grid => Array.from(grid.values)));

  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, height, class: "heat", role: "group", "aria-label": "Court heatmaps of ball landing locations for each player" });
  container.replaceChildren(svg);

  landingPlayers.forEach((player, index) => {
    const offsetX = sideBySide ? index * (panelWidth + gap) : (width - panelWidth) / 2;
    const offsetY = sideBySide ? 0 : index * (panelHeight + 24);
    const points = selected.filter(point => point.player === player);
    // Hitter's left (+y) is drawn on the left; the net is at the bottom.
    const px = y => offsetX + (COURT.halfWidth - y) * scale;
    const py = x => offsetY + titleHeight + (COURT.depth - x) * scale;
    const panel = el("g");
    svg.append(panel);

    panel.append(el("text", { x: offsetX, y: offsetY + 14, class: "group-label" }, player));
    panel.append(el("text", { x: offsetX + panelWidth, y: offsetY + 14, class: "group-meta", "text-anchor": "end" }, `n = ${points.length} bounces`));

    panel.append(el("image", { href: densityImage(grids[index], max), x: offsetX, y: py(COURT.depth), width: panelWidth, height: courtHeight, preserveAspectRatio: "none" }));

    const line = (x1, y1, x2, y2, cls = "court-line") => panel.append(el("line", { x1: px(y1), y1: py(x1), x2: px(y2), y2: py(x2), class: cls }));
    [COURT.singles, -COURT.singles].forEach(y => line(0, y, COURT.baseline, y));
    [COURT.doubles, -COURT.doubles].forEach(y => line(0, y, COURT.baseline, y, "court-line faint"));
    line(COURT.baseline, -COURT.doubles, COURT.baseline, COURT.doubles);
    line(COURT.serviceLine, -COURT.singles, COURT.serviceLine, COURT.singles);
    line(0, 0, COURT.serviceLine, 0);
    line(COURT.baseline, 0, COURT.baseline - 0.15, 0);
    line(0, -COURT.halfWidth, 0, COURT.halfWidth, "court-net");

    points.forEach(point => {
      if (point.x > COURT.depth || Math.abs(point.y) > COURT.halfWidth) return;
      panel.append(el("circle", { cx: px(point.y), cy: py(point.x), r: 1.6, class: "bounce-dot" }));
    });

    // 1 m hover cells summarising the raw bounces.
    for (let x = 0; x < COURT.depth; x++) {
      for (let y = -Math.floor(COURT.halfWidth); y < Math.ceil(COURT.halfWidth); y++) {
        const inside = points.filter(point => point.x >= x && point.x < x + 1 && point.y >= y && point.y < y + 1);
        if (!inside.length) continue;
        const share = inside.length / points.length * 100;
        const zone = landingZone({ x: x + 0.5, y: y + 0.5 });
        addHit(panel, "rect", { x: px(y + 1), y: py(x + 1), width: scale, height: scale }, `${player}|${x}|${y}`,
          `${player}: ${inside.length} bounces, ${share.toFixed(1)} percent of shots, in this one-metre square`,
          `${player} · ${zone.depth === "Out" ? "out of court" : `${zone.depth.toLowerCase()}, ${zone.side.toLowerCase()}`}`,
          [["Bounces in this 1 m²", inside.length], ["Share of shots", fmt(share, 1)], ["Distance from net", `${x}–${x + 1} m`]]);
      }
    }

    const footY = offsetY + titleHeight + courtHeight;
    panel.append(el("text", { x: offsetX + panelWidth / 2, y: footY + 15, class: "row-sublabel", "text-anchor": "middle" }, "Net · hitter on this side, hitting up the page"));
    panel.append(el("text", { x: offsetX, y: footY + 15, class: "row-sublabel" }, "← Left"));
    panel.append(el("text", { x: offsetX + panelWidth, y: footY + 15, class: "row-sublabel", "text-anchor": "end" }, "Right →"));
  });
}

function landingTable(data) {
  const rows = [];
  landingPlayers.forEach(player => ["all", "serve", "return", "last"].forEach(shot => {
    const points = data.filter(point => point.player === player && (shot === "all" || point.shot === shot));
    const share = test => fmt(points.filter(test).length / points.length * 100);
    const zones = points.map(landingZone);
    const count = (key, value) => fmt(zones.filter(zone => zone[key] === value).length / points.length * 100);
    rows.push([player, shot === "all" ? "All shots" : shotTypeLabels[shot], points.length,
      count("depth", "Short"), count("depth", "Deep"), count("depth", "Out"),
      count("side", "Left"), count("side", "Centre"), count("side", "Right"),
      share(point => point.x >= COURT.baseline - 2.5 && point.x <= COURT.baseline && Math.abs(point.y) <= COURT.singles)]);
  }));
  return tableHTML(["Player", "Shot", "Bounces", "Short", "Deep", "Out", "Left third", "Centre third", "Right third", "Within 2.5 m of baseline"], rows);
}

/* ---------- Figure 1.6: winning-shot trajectories (AO 2021 ball tracking) ---------- */

const trajectoryFile = "Data/atp_australian_open_2021MS142_ball_trajectory.csv";
const LINE_TOLERANCE = 0.05; // metres; a ball touching the line is in
const VERTICAL_EXAGGERATION = 2;
let winningShotData = null;

// Net height rises from 0.914 m at the centre strap to 1.07 m at the singles sticks.
const netHeight = y => 0.914 + 0.156 * Math.min(Math.abs(y), 5.029) / 5.029;

async function loadWinningShots() {
  if (winningShotData) return winningShotData;
  const response = await fetch(trajectoryFile);
  if (!response.ok) throw new Error("Could not load the Australian Open ball-trajectory file.");
  const [header, ...lines] = (await response.text()).trim().split(/\r?\n/);
  const columns = header.split(",");
  const attempts = new Map();
  lines.forEach(line => {
    const row = Object.fromEntries(line.split(",").map((value, index) => [columns[index], value]));
    if (!row.strike_index) return;
    if (!attempts.has(row.point_ID)) attempts.set(row.point_ID, []);
    attempts.get(row.point_ID).push({ strike: Number(row.strike_index), position: row.position, x: Number(row.x), y: Number(row.y), z: Number(row.z), row });
  });

  // A point may have a first-serve fault followed by a second-serve record; keep the last attempt.
  const finalAttempt = new Map();
  attempts.forEach((records, id) => finalAttempt.set(id.replace(/_\d+$/, ""), records));

  const shots = [];
  finalAttempt.forEach(records => {
    const strike = Math.max(...records.map(record => record.strike));
    const path = records.filter(record => record.strike === strike);
    const hit = path.find(record => record.position === "hit");
    const bounce = path.find(record => record.position === "bounce");
    if (!hit || !bounce || Math.sign(hit.x) === Math.sign(bounce.x)) return;
    const isServe = strike === 1;
    const inside = isServe
      ? Math.abs(bounce.x) <= COURT.serviceLine + LINE_TOLERANCE && Math.abs(bounce.y) <= COURT.singles + LINE_TOLERANCE && (Math.sign(bounce.y) !== Math.sign(hit.y) || Math.abs(bounce.y) < LINE_TOLERANCE)
      : Math.abs(bounce.x) <= COURT.baseline + LINE_TOLERANCE && Math.abs(bounce.y) <= COURT.singles + LINE_TOLERANCE;
    if (!inside) return;

    // Rotate so the hitter is at negative x hitting towards +x; +y is then the hitter's left.
    const flip = hit.x > 0 ? -1 : 1;
    const points = path.map(record => ({ position: record.position, x: record.x * flip, y: record.y * flip, z: record.z }));
    const { row } = hit;
    const net = points.find(point => point.position === "net");
    const landing = points.find(point => point.position === "bounce");
    const preBounce = points.slice(0, points.indexOf(landing) + 1);
    shots.push({
      key: `${row.point_ID}|${strike}`,
      label: `Set ${row.set_num}, game ${row.game_num}, point ${row.point_num}`,
      type: isServe ? "serve" : "rally",
      serveNumber: Number(row.serve_num),
      strike,
      hitter: strike % 2 === 1 ? "Server" : "Returner",
      points,
      hit: points[0],
      landing,
      netClearance: net ? net.z - netHeight(net.y) : null,
      peakHeight: Math.max(...preBounce.map(point => point.z)),
      depth: isServe ? COURT.serviceLine - landing.x : COURT.baseline - landing.x,
      sideline: COURT.singles - Math.abs(landing.y)
    });
  });
  winningShotData = shots;
  return winningShotData;
}

// Flight up to the bounce: a parabola through the hit and the bounce, with its curvature fitted to
// the tracked points in between. After the bounce: a parabola peaking at the next tracked point.
function heightProfile(shot) {
  const bounceIndex = shot.points.indexOf(shot.landing);
  const pre = shot.points.slice(0, bounceIndex + 1);
  const span = shot.landing.x - shot.hit.x;
  const base = s => shot.hit.z + (shot.landing.z - shot.hit.z) * s / span;
  let numerator = 0;
  let denominator = 0;
  pre.slice(1, -1).forEach(point => {
    const s = point.x - shot.hit.x;
    const g = s * (s - span);
    numerator += (point.z - base(s)) * g;
    denominator += g * g;
  });
  const curvature = denominator ? numerator / denominator : 0;
  const samples = [];
  for (let i = 0; i <= 40; i++) {
    const s = span * i / 40;
    samples.push({ x: shot.hit.x + s, z: Math.max(0, base(s) + curvature * s * (s - span)) });
  }
  const after = shot.points.slice(bounceIndex + 1).filter(point => point.x > shot.landing.x);
  if (after.length) {
    const apex = after[0];
    const end = after[after.length - 1];
    const width = apex.x - shot.landing.x;
    const k = width > 0 ? (apex.z - shot.landing.z) / (width * width) : 0;
    for (let i = 1; i <= 20; i++) {
      const x = shot.landing.x + (end.x - shot.landing.x) * i / 20;
      samples.push({ x, z: Math.max(0, apex.z - k * (x - apex.x) ** 2), after: true });
    }
  }
  return samples;
}

function drawCourtPlan(svg, sx, sy) {
  const line = (x1, y1, x2, y2, cls = "court-line") => svg.append(el("line", { x1: sx(x1), y1: sy(y1), x2: sx(x2), y2: sy(y2), class: cls }));
  [-COURT.baseline, COURT.baseline].forEach(x => line(x, -COURT.doubles, x, COURT.doubles));
  [COURT.singles, -COURT.singles].forEach(y => line(-COURT.baseline, y, COURT.baseline, y));
  [COURT.doubles, -COURT.doubles].forEach(y => line(-COURT.baseline, y, COURT.baseline, y, "court-line faint"));
  [-COURT.serviceLine, COURT.serviceLine].forEach(x => line(x, -COURT.singles, x, COURT.singles));
  line(-COURT.serviceLine, 0, COURT.serviceLine, 0);
  line(0, -COURT.halfWidth, 0, COURT.halfWidth, "court-net");
}

const shotName = shot => shot.type === "serve" ? `${shot.serveNumber === 1 ? "First" : "Second"} serve` : `Rally shot ${shot.strike}`;

function shotTooltipRows(shot) {
  return [
    ["Shot", shotName(shot)],
    ["Hit by", shot.hitter],
    ["Net clearance", shot.netClearance === null ? "—" : `${shot.netClearance.toFixed(2)} m`],
    ["Highest point", `${shot.peakHeight.toFixed(2)} m`],
    [shot.type === "serve" ? "Inside service line" : "Inside baseline", `${shot.depth.toFixed(2)} m`],
    ["Inside sideline", `${shot.sideline.toFixed(2)} m`]
  ];
}

// A wide invisible stroke along the path; hovering highlights the same shot in every view.
function trajectoryHit(svg, shot, d, parent = svg) {
  const rows = shotTooltipRows(shot);
  const hit = el("path", { d, class: "hit trajectory-hit", tabindex: 0, role: "img",
    "aria-label": `${shot.label}: ${rows.map(([label, value]) => `${label} ${value}`).join(", ")}` });
  const activate = event => {
    svg.classList.add("is-hovering");
    svg.querySelectorAll(`.mark[data-key="${shot.key}"]`).forEach(mark => mark.classList.add("is-active"));
    showTooltip(event, shot.label, rows);
  };
  const deactivate = () => {
    svg.classList.remove("is-hovering");
    svg.querySelectorAll(".mark.is-active").forEach(mark => mark.classList.remove("is-active"));
    hideTooltip();
  };
  hit.addEventListener("mouseenter", activate);
  hit.addEventListener("mousemove", positionTooltip);
  hit.addEventListener("mouseleave", deactivate);
  hit.addEventListener("focus", activate);
  hit.addEventListener("blur", deactivate);
  parent.append(hit);
}

function drawTrajectories(container, data, width, state) {
  const shots = data.filter(shot => state.shot === "all" || shot.type === state.shot);
  const margin = { left: 40, right: 8 };
  const xDomain = [-17, 17];
  const scale = (width - margin.left - margin.right) / (xDomain[1] - xDomain[0]);
  const sx = x => margin.left + (x - xDomain[0]) * scale;
  const panelTitle = 26;
  const panelGap = 34;
  const planHeight = COURT.halfWidth * 2 * scale;
  const zMax = Math.max(4, Math.ceil(Math.max(...data.map(shot => shot.peakHeight))));
  const sideHeight = zMax * scale * VERTICAL_EXAGGERATION;

  const tops = {};
  let cursor = 0;
  [["plan", planHeight], ["side", sideHeight], ["heat", planHeight]].forEach(([panel, panelHeight]) => {
    tops[panel] = cursor + panelTitle;
    cursor = tops[panel] + panelHeight + 18 + panelGap;
  });
  const height = cursor - panelGap;
  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, height, class: "heat", role: "group", "aria-label": "Top view, side view, and heatmap of winning-shot trajectories" });
  container.replaceChildren(svg);
  const colour = shot => `var(--${shot.type === "serve" ? "js" : "nd"})`;
  const toPath = (points, project) => points.map((point, index) => `${index ? "L" : "M"}${project(point).map(value => value.toFixed(1)).join(",")}`).join(" ");
  // Each shot is drawn solid up to the bounce and faint afterwards, clipped to its panel.
  const defs = el("defs");
  svg.append(defs);
  const clipped = (id, x, y, w, h) => {
    const clip = el("clipPath", { id });
    clip.append(el("rect", { x, y, width: w, height: h }));
    defs.append(clip);
    const group = el("g", { "clip-path": `url(#${id})` });
    svg.append(group);
    return group;
  };
  const drawFlight = (group, shot, before, after) => {
    group.append(el("path", { d: after, class: "mark trajectory after", stroke: colour(shot), "data-key": shot.key }));
    group.append(el("path", { d: before, class: "mark trajectory", stroke: colour(shot), "data-key": shot.key }));
  };

  const title = (panel, text, meta) => {
    svg.append(el("text", { x: 0, y: tops[panel] - 12, class: "group-label" }, text));
    if (meta) svg.append(el("text", { x: width - margin.right, y: tops[panel] - 12, class: "group-meta", "text-anchor": "end" }, meta));
  };
  const courtLabels = (bottom) => {
    [[-COURT.baseline, "Hitter’s baseline"], [0, "Net"], [COURT.baseline, "Opponent’s baseline"]].forEach(([x, text]) =>
      svg.append(el("text", { x: sx(x), y: bottom + 15, class: "row-sublabel", "text-anchor": "middle" }, text)));
  };
  const planY = top => y => top + (COURT.halfWidth - y) * scale;

  // (a) Top view
  const syPlan = planY(tops.plan);
  title("plan", "(a) Top view", `n = ${shots.length} winning shots`);
  drawCourtPlan(svg, sx, syPlan);
  svg.append(el("text", { x: 0, y: syPlan(COURT.singles - 0.5), class: "row-sublabel" }, "Hitter’s left"));
  svg.append(el("text", { x: 0, y: syPlan(-COURT.singles + 0.7), class: "row-sublabel" }, "Hitter’s right"));
  const planGroup = clipped("clip-plan", margin.left, tops.plan, width - margin.left - margin.right, planHeight);
  const planPaths = shots.map(shot => {
    const project = point => [sx(point.x), syPlan(point.y)];
    const bounceIndex = shot.points.indexOf(shot.landing);
    const d = toPath(shot.points, project);
    drawFlight(planGroup, shot, toPath(shot.points.slice(0, bounceIndex + 1), project), toPath(shot.points.slice(bounceIndex), project));
    planGroup.append(el("circle", { cx: sx(shot.landing.x), cy: syPlan(shot.landing.y), r: 2.5, fill: colour(shot), stroke: "var(--surface)", "stroke-width": 1, class: "mark", "data-key": shot.key }));
    return d;
  });
  courtLabels(tops.plan + planHeight);

  // (b) Side view
  const sz = z => tops.side + sideHeight - z * scale * VERTICAL_EXAGGERATION;
  title("side", "(b) Side view", `height in metres, vertical scale ×${VERTICAL_EXAGGERATION}`);
  for (let z = 0; z <= zMax; z++) {
    svg.append(el("line", { x1: margin.left, x2: width - margin.right, y1: sz(z), y2: sz(z), class: z === 0 ? "axis-line" : "grid-line" }));
    svg.append(el("text", { x: margin.left - 6, y: sz(z), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" }, `${z} m`));
  }
  [-COURT.baseline, -COURT.serviceLine, COURT.serviceLine, COURT.baseline].forEach(x => svg.append(el("line", { x1: sx(x), x2: sx(x), y1: sz(0), y2: sz(0) + 5, class: "axis-line" })));
  const sideGroup = clipped("clip-side", margin.left, tops.side, width - margin.left - margin.right, sideHeight);
  const sidePaths = shots.map(shot => {
    const project = point => [sx(point.x), sz(point.z)];
    const profile = heightProfile(shot);
    const firstAfter = profile.findIndex(point => point.after);
    const before = firstAfter < 0 ? profile : profile.slice(0, firstAfter);
    const after = firstAfter < 0 ? [] : profile.slice(firstAfter - 1);
    drawFlight(sideGroup, shot, toPath(before, project), toPath(after, project));
    return toPath(profile, project);
  });
  svg.append(el("line", { x1: sx(0), x2: sx(0), y1: sz(0), y2: sz(0.914), class: "court-net" }));
  courtLabels(tops.side + sideHeight);

  // (c) Where the winning shots were struck (hitter's half) and where they landed (opponent's half)
  const syHeat = planY(tops.heat);
  title("heat", "(c) Where winning shots are struck (left of the net) and where they land (right)", "kernel density, share of shots per m²");
  // densityGrid covers one half, net to 14 m; mirror the struck positions into it.
  const struckGrid = densityGrid(shots.map(shot => ({ x: -shot.hit.x, y: -shot.hit.y })));
  const landedGrid = densityGrid(shots.map(shot => ({ x: shot.landing.x, y: shot.landing.y })));
  const max = Math.max(...struckGrid.values, ...landedGrid.values);
  // densityImage puts the net at the bottom edge and +y on the left; rotate each half into place.
  const halfLength = COURT.depth * scale;
  svg.append(el("image", { href: densityImage(landedGrid, max), width: planHeight, height: halfLength, preserveAspectRatio: "none",
    transform: `translate(${sx(0) + halfLength} ${tops.heat}) rotate(90)` }));
  svg.append(el("image", { href: densityImage(struckGrid, max), width: planHeight, height: halfLength, preserveAspectRatio: "none",
    transform: `translate(${sx(0) - halfLength} ${tops.heat + planHeight}) rotate(-90)` }));
  drawCourtPlan(svg, sx, syHeat);
  shots.forEach(shot => [shot.hit, shot.landing].forEach(point =>
    svg.append(el("circle", { cx: sx(point.x), cy: syHeat(point.y), r: 1.8, class: "bounce-dot mark", "data-key": shot.key }))));
  courtLabels(tops.heat + planHeight);

  // Hit targets last so they sit above every mark.
  shots.forEach((shot, index) => {
    trajectoryHit(svg, shot, planPaths[index], planGroup);
    trajectoryHit(svg, shot, sidePaths[index], sideGroup);
  });
}

function trajectoryTable(data) {
  return tableHTML(["Point", "Shot", "Hit by", "Net clearance (m)", "Highest point (m)", "Inside line (m)", "Inside sideline (m)"],
    data.map(shot => [shot.label, shotName(shot), shot.hitter, shot.netClearance === null ? "—" : shot.netClearance.toFixed(2),
      shot.peakHeight.toFixed(2), shot.depth.toFixed(2), shot.sideline.toFixed(2)]));
}

/* ---------- Tables ---------- */

function tableHTML(headers, rows) {
  const leftAligned = new Set(headers.map((header, index) => ["Stroke", "Direction", "Player", "Pattern", "Shot"].includes(header) ? index : -1));
  return `<table>
    <thead><tr>${headers.map((header, index) => `<th class="${leftAligned.has(index) ? "l" : ""}">${header}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map((cell, index) => `<td class="${leftAligned.has(index) ? "l" : ""}${cell === "—" ? " muted" : ""}">${cell}</td>`).join("")}</tr>`).join("")}</tbody>
  </table>`;
}

/* ---------- Routing ---------- */

function renderRoute() {
  activeResizeObserver?.disconnect();
  activeResizeObserver = null;
  mountObservers.forEach(observer => observer.disconnect());
  mountObservers = [];
  routeVersion += 1;
  hideTooltip();
  const route = window.location.hash.replace(/^#/, "") || "home";
  const visualizationRoute = route.match(/^Chp(\d+)_Vis(\d+)$/i);
  const chapterRoute = route.match(/^chapter-(\d+)$/i);
  if (visualizationRoute) renderVisualization(Number(visualizationRoute[1]), Number(visualizationRoute[2]));
  else if (chapterRoute) renderChapter(Number(chapterRoute[1]));
  else if (route === "home") renderHome();
  else if (route === "chapters") {
    renderHome();
    mountCharts(app);
    document.querySelector("#chapters")?.scrollIntoView();
    return;
  }
  else renderNotFound();
  mountCharts(app);
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", renderRoute);
renderRoute();
