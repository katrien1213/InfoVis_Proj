// Number formatting shared by axes, tooltips and captions.
// Proportions are stored as 0–1 in Data/processed; these helpers render them as %.

const intFormat = new Intl.NumberFormat("en-US");

export const num = value => (value === null || value === undefined || Number.isNaN(value)) ? "—" : intFormat.format(value);

export const pct = (value, digits = 0) =>
  (value === null || value === undefined || Number.isNaN(value)) ? "—" : `${(value * 100).toFixed(digits)}%`;

/** "[41%, 55%]" for a 95% CI given as 0–1 bounds. */
export const ci = (low, high, digits = 0) =>
  (low === null || low === undefined || high === null || high === undefined) ? "—" : `[${pct(low, digits)}, ${pct(high, digits)}]`;

export const nLabel = n => `n = ${num(n)}`;
