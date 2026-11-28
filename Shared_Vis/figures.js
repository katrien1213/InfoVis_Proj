// The book's outline: chapters, figure numbers, titles and which chart module draws each figure.
// Edit titles here, nowhere else (fix.md ③): `title` is the declarative headline (the finding),
// `subtitle` keeps the original question; optional `bridge` is a linking sentence shown under the subtitle. `formerly` is the pre-restructure number, shown in small print and
// used to redirect old links (#fig-2.1d -> #fig-1.1). Data file names and JSON fields did not change.
//
// `provisional: true` marks a headline that the per-figure revisions in fix.md may still rewrite once their
// new analyses are in (the alternative wording is in `ifNotSupported`).

export const CHAPTERS = [
  { id: 0, label: "Prologue", title: "The final",
    description: "The 2025 Roland Garros men's final, point by point: the match the book keeps coming back to." },
  { id: 1, label: "Chapter 1", title: "An old question from Wimbledon",
    description: "Walker and Wooders asked whether servers mix their serves the way game theory predicts. Hawk-Eye lets us ask again, and ask whether anyone could exploit the answer." },
  { id: 2, label: "Chapter 2", title: "Every visible edge is priced in",
    description: "Wide angles, net approaches and a varied shot mix look like advantages; once the opponent responds, none of them wins more points." },
  { id: 3, label: "Chapter 3", title: "So who wins?",
    description: "The serve and skill: the server's edge across rally lengths, the setups that finish points, and what separates better players and upset winners." },
  { id: 4, label: "Chapter 4", title: "The one moment the board tilts",
    description: "On break points the server gives a little back. Most of the gap is who is serving; the rest comes from the other side of the net." },
  { id: 5, label: "Chapter 5", title: "The board, revisited",
    description: "What the four chapters add up to: where the edge in a point really comes from." },
  { id: "A", label: "Appendix", title: "Appendix: supporting figures",
    description: "Full versions and side analyses behind the main figures. Each page names the figure it supports." }
];

const intro = panel => ({ file: "./Intro_Vis/Intro_ScoreTimeline.js", mountId: `fig-0-${panel}`, options: { panel } });
const one = (file, mountId) => [{ file, mountId }];

export const FIGURES = [
  // ---- Prologue: one match, one shared timeline; each page shows one panel of it.
  { id: "0.1", formerly: "Intro", chapter: 0, title: "The 2025 Roland Garros final: the scoreboard",
    subtitle: "How did the 2025 Roland Garros men's final unfold, point by point?", mounts: [intro("scoreboard")] },
  { id: "0.2", formerly: "Intro", chapter: 0, title: "The 2025 Roland Garros final: win probability",
    subtitle: "How likely was each player to win, point by point?", mounts: [intro("curve")] },
  { id: "0.3", formerly: "Intro", chapter: 0, title: "The 2025 Roland Garros final: the points that mattered",
    subtitle: "Which points moved the match most?", mounts: [intro("bubbles")] },
  { id: "0.4", formerly: "Intro", chapter: 0, title: "The 2025 Roland Garros final: championship points",
    subtitle: "What happened on the championship points? And can you guess where the next serve goes?", mounts: [intro("replay")] },

  // ---- Chapter 1
  { id: "1.1", formerly: "2.1d", chapter: 1, title: "Servers balance their payoffs, but not their timing",
    subtitle: "Do servers win equally often with every serve direction, and do they switch direction unpredictably?",
    // Animation layer for (a) after the figure (animation.md 1.1(a)); it follows the figure's buttons via the bus.
    mounts: [{ file: "./Chapter2_Vis/Chap2.1d_ServeMinimax.js", mountId: "chap2-1d" },
      { file: "./Chapter2_Vis/Chap1.1a_ShrinkAnim.js", mountId: "chap1-1a-anim", panel: "(a) step by step: from raw to shrunk win rates" },
      { file: "./Chapter2_Vis/Chap1.1b_ShuffleAnim.js", mountId: "chap1-1b-anim", panel: "(b) step by step: real payoffs vs shuffled payoffs" },
      { file: "./Chapter2_Vis/Chap1.1c_RunsAnim.js", mountId: "chap1-1c-anim", panel: "(c) step by step: one server's sequence, serve by serve" }] },
  { id: "1.2", formerly: "2.1e", chapter: 1, title: "Servers are predictable, but it doesn't cost them",
    subtitle: "Do servers win more when they repeat the previous serve direction than when they switch?",
    bridge: "Walker & Wooders found servers switch too often; we ask whether anyone can exploit it.",
    // Animation layers sit after the unchanged static figure (animation.md; layout of the static figure untouched).
    mounts: [{ file: "./Chapter2_Vis/Chap2.1e_RepeatSwitch.js", mountId: "chap2-1e" },
      { file: "./Chapter2_Vis/Chap1.2_WinStayAnim.js", mountId: "chap1-2-anim", panel: "(d) step by step: all points vs break points" }] },

  // ---- Chapter 2
  { id: "2.1", formerly: "1.1b + 1.1a", chapter: 2, title: "Wide angles pull the opponent out of position, but buy at most a few points",
    subtitle: "Do sharper angles pull the opponent out of position and win points?",
    mounts: [{ file: "./Chapter1_Vis/Chap1.1b_WideAngles.js", mountId: "chap1-1b" },
      { file: "./Chapter1_Vis/Chap2.1_AngleAnim.js", mountId: "chap2-1-anim", panel: "Step through it: from straight to wide" }] },
  { id: "2.2", formerly: "1.2a + 1.2b", chapter: 2,
    title: "Coming to the net wins more than two-thirds of points, but only because players pick their moment",
    subtitle: "Do higher-ranked players come to the net more often, and how often do they win there?",
    mounts: one("./Chapter1_Vis/Chap1.2_NetPuzzle.js", "chap1-2") },
  { id: "2.3", formerly: "2.2c", chapter: 2,
    title: "More varied players don't win more points; within a match, the more varied player usually wins fewer",
    subtitle: "Is tactical variety associated with winning more points?",
    mounts: [{ file: "./Chapter2_Vis/Chap2.2c_DiversityVsWinRate.js", mountId: "chap2-2c" },
      { file: "./Chapter2_Vis/Chap2.3_DiversityAnim.js", mountId: "chap2-3-anim", panel: "(a) step by step: raw vs controlling for rank" }] },

  // ---- Chapter 3
  { id: "3.1", formerly: "2.1b", chapter: 3, title: "The serve's edge fades in long rallies, but never disappears",
    subtitle: "Who wins short and long rallies — the server or the returner?",
    // Static figure first, then its animation layer (animation.md 3.1).
    mounts: [{ file: "./Chapter2_Vis/Chap2.1b_ServerReturnerByRally.js", mountId: "chap2-1b" },
      { file: "./Chapter2_Vis/Chap3.1_RallyAnim.js", mountId: "chap3-1-anim", panel: "Step through it: the server's share, rally length by rally length" }] },
  // Title numbers from shot_adjacency.json `headline` (all players, all surfaces); update them if the script is re-run.
  { id: "3.2", formerly: "2.1c", chapter: 3,
    title: "A few setups really do lead to winners: Drop/lob/other → BH cross finishes 4.5 times more often than usual",
    subtitle: "Which sequences of shots lead to winners?",
    mounts: [{ file: "./Chapter2_Vis/Chap2.1c_ShotSequences.js", mountId: "chap2-1c", options: { panel: "matrix" } }] },
  { id: "3.3", formerly: "3.1a", chapter: 3, title: "Better players do the same things, better",
    subtitle: "How do players' serve, return and error profiles compare?",
    mounts: [{ file: "./Chapter3_Vis/Chap3.1a_PlayerProfiles.js", mountId: "chap3-1a" },
      { file: "./Chapter3_Vis/Chap3.3_TierAnim.js", mountId: "chap3-3-anim", panel: "Step through it: from outside the top 100 to the top 10" }] },
  { id: "3.4", formerly: "3.2a", chapter: 3, title: "Upset winners win the way all winners do",
    subtitle: "What do lower-ranked winners do differently in upsets?",
    mounts: one("./Chapter3_Vis/Chap3.2a_UpsetDotplot.js", "chap3-2a") },

  // ---- Chapter 4
  { id: "4.1", formerly: "4.2b", chapter: 4, title: "Most of the break-point gap is who is serving",
    subtitle: "On break points, which parts of the server's game change: first serves, aces, double faults, rally length or errors?",
    mounts: [{ file: "./Chapter4_Vis/Chap4.2b_BreakPointDecomp.js", mountId: "chap4-2b" },
      { file: "./Chapter4_Vis/Chap4.1_DecompAnim.js", mountId: "chap4-1-anim", panel: "Step through it: naive → same player → same score" }] },
  { id: "4.2", formerly: "4.2c", chapter: 4, title: "Servers don't slow down on break points; it only looks that way",
    subtitle: "Do servers serve slower or faster when facing a break point?",
    // Static figure first, then its animation layer (animation.md 4.2).
    mounts: [{ file: "./Chapter4_Vis/Chap4.2c_ServeSpeedPressure.js", mountId: "chap4-2c" },
      { file: "./Chapter4_Vis/Chap4.2_SimpsonAnim.js", mountId: "chap4-2-anim", panel: "Step through it: pooled → by serve speed → each server" }] },
  { id: "4.3", formerly: "4.2d", chapter: 4, title: "On break points, the returner steps back",
    subtitle: "Facing a break point in the same match, does the serve lose its edge, and does the returner stand or return differently?",
    // Dose-response slope CI includes 0 (he_bp_dose.json), so per fix.md 4.3 ⑤ the title omits "and the serve's free points shrink".
    mounts: [{ file: "./Chapter4_Vis/Chap4.2d_ReturnerOnBreakPoints.js", mountId: "chap4-2d" },
      { file: "./Chapter4_Vis/Chap4.3_ReturnerAnim.js", mountId: "chap4-3-anim", panel: "Step through it: naive → same player → same score" }] },

  // ---- Chapter 5
  { id: "5.1", formerly: "5.1", chapter: 5, title: "The tilted chessboard",
    subtitle: "If tactical choices give no edge, what tilts the court toward one player?",
    mounts: one("./Chapter5_Vis/Chap5.1_TiltedBoard.js", "chap5-1") },
  { id: "5.2", formerly: "5.2", chapter: 5, title: "The chessboard ledger",
    subtitle: "How large is each finding, and how much of it survives comparing like with like?",
    mounts: one("./Chapter5_Vis/Chap5.2_LedgerForest.js", "chap5-2") },
  { id: "5.3", formerly: "5.3", chapter: 5, title: "Back to the final",
    subtitle: "Where did the 2025 Roland Garros final turn, seen through the book's findings?",
    mounts: one("./Chapter5_Vis/Chap5.3_BackToFinal.js", "chap5-3") },

  // ---- Appendix (titles unchanged; `supports` = the main figure each one backs up)
  { id: "A1", formerly: "1.1a", chapter: "A", supports: "2.1", title: "Repeat placement",
    subtitle: "Does hitting to the same zone twice in a row win more points?",
    mounts: one("./Chapter1_Vis/Chap1.1a_RepeatPlacement.js", "chap1-1a") },
  { id: "A2", formerly: "2.1a", chapter: "A", supports: "3.1", title: "Rally-length distribution",
    subtitle: "How many shots do most points last, and how does that differ by gender and surface?",
    mounts: one("./Chapter2_Vis/Chap2.1a_RallyHistogram.js", "chap2-1a") },
  { id: "A3", formerly: "2.2a", chapter: "A", supports: "2.3", title: "Tactical diversity by ranking tier",
    subtitle: "Do higher-ranked players use a more varied mix of shots?",
    mounts: one("./Chapter2_Vis/Chap2.2a_DiversityByTier.js", "chap2-2a") },
  { id: "A4", formerly: "2.2b", chapter: "A", supports: "2.3", title: "Shot-type mix",
    subtitle: "What mix of shot types do players use?",
    mounts: one("./Chapter2_Vis/Chap2.2b_ShotMix.js", "chap2-2b") },
  { id: "A5", formerly: "3.2b", chapter: "A", supports: "3.4", title: "Do underdogs change the tempo?",
    subtitle: "Did the underdogs shorten or lengthen the rallies?",
    mounts: one("./Chapter3_Vis/Chap3.2b_UpsetTempo.js", "chap3-2b") },
  { id: "A6", formerly: "4.1a", chapter: "A", supports: "4.2", title: "Serve placement under pressure",
    subtitle: "Do players change where they serve on break points?",
    mounts: one("./Chapter4_Vis/Chap4.1a_ServePressure.js", "chap4-1a") },
  { id: "A7", formerly: "4.1b", chapter: "A", supports: "4.1", title: "Winners and errors on key points",
    subtitle: "Does the balance of winners and errors shift when the score is tight?",
    mounts: one("./Chapter4_Vis/Chap4.1b_WinnerErrorRatio.js", "chap4-1b") },
  { id: "A8", formerly: "4.2", chapter: "A", supports: "4.1", title: "Safe or risky under pressure",
    subtitle: "Who plays safe and who takes risks on high-pressure points?",
    mounts: one("./Chapter4_Vis/Chap4.2_ClutchHeatmap.js", "chap4-2") },
  { id: "A9", formerly: "2.1c (b)", chapter: "A", supports: "3.2", title: "Case matches, point by point",
    subtitle: "How did the points of each case match flow from the serve to the outcome?",
    mounts: [{ file: "./Chapter2_Vis/Chap2.1c_ShotSequences.js", mountId: "chap2-1c-sankey", options: { panel: "sankey" } }] }
];

// Old number -> new number. "4.2" is ambiguous (old Clutch heatmap vs new 4.2): the new number wins in URLs,
// so OLD_TO_NEW is only for text and data written before the restructure (e.g. Chapter 5's source_fig), where
// "4.2" always meant the heatmap.
export const OLD_TO_NEW = {
  Intro: "0.1", "1.1a": "A1", "1.1b": "2.1", "1.2a": "2.2", "1.2b": "2.2",
  "2.1a": "A2", "2.1b": "3.1", "2.1c": "3.2", "2.1d": "1.1", "2.1e": "1.2",
  "2.2a": "A3", "2.2b": "A4", "2.2c": "2.3",
  "3.1a": "3.3", "3.2a": "3.4", "3.2b": "A5",
  "4.1a": "A6", "4.1b": "A7", "4.2": "A8", "4.2b": "4.1", "4.2c": "4.2", "4.2d": "4.3",
  "5.1": "5.1", "5.2": "5.2", "5.3": "5.3"
};

export const figureById = id => FIGURES.find(f => f.id.toLowerCase() === String(id).toLowerCase());

/** Figure for a URL id: a current number first, then an old one (so #fig-4.2 is the new 4.2). */
export const resolveRoute = id => figureById(id) ?? figureById(OLD_TO_NEW[id] ?? OLD_TO_NEW[String(id).toLowerCase()]);

/** New number for a figure id written before the restructure (data files, old notes). */
export const renumber = oldId => OLD_TO_NEW[oldId] ?? oldId;

/** "#fig-<new>" for an old anchor such as "#fig-2.1d" (Chapter 5's ledger stores old anchors). */
export const renumberAnchor = anchor => anchor.replace(/^#fig-(.+)$/, (_, id) => `#fig-${renumber(id)}`);

export const chapterOf = fig => CHAPTERS.find(c => c.id === fig.chapter);

/** "Figure 2.1", "Prologue 0.2", "Figure A3". */
export const figureLabel = fig => fig.chapter === 0 ? `Prologue ${fig.id}` : `Figure ${fig.id}`;

// Old figure numbers with a letter suffix ("2.1d", "4.2b") are unambiguous, so text written before the
// restructure (JSON meta and notes) can be renumbered for display. Bare numbers such as "4.2" are left alone:
// in data text they are usually values ("4.2 shots").
const SUFFIXED = new RegExp(`(?<![\\w.])(${Object.keys(OLD_TO_NEW).filter(k => /[a-e]$/.test(k)).map(k => k.replace(".", "\\.")).join("|")})(?![\\w])`, "g");
export const renumberText = text => text == null ? text : String(text).replace(SUFFIXED, id => OLD_TO_NEW[id]);
