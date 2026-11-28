// Cached loaders for Data/processed files. Caching the promise (not the result)
// means two charts asking for the same file at once share one request.

const cache = new Map();

const hint = "If you opened the HTML file directly, run `python -m http.server 8000` in the project root and open http://localhost:8000/.";

async function fetchText(path) {
  let response;
  try {
    response = await fetch(path);
  } catch (error) {
    throw new Error(`Could not fetch ${path}. ${hint}`);
  }
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status}).`);
  return response.text();
}

function cached(key, load) {
  if (!cache.has(key)) {
    // Drop failed loads so a later retry can succeed.
    cache.set(key, load().catch(error => { cache.delete(key); throw error; }));
  }
  return cache.get(key);
}

export function loadJSON(path) {
  return cached(`json:${path}`, async () => {
    const text = await fetchText(path);
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new Error(`${path} is not valid JSON: ${error.message}`);
    }
  });
}

/** Uses d3.csvParse with autoType when d3 is passed; plain strings otherwise. */
export function loadCSV(path, d3) {
  return cached(`csv:${path}`, async () => {
    const text = await fetchText(path);
    if (d3) return d3.csvParse(text, d3.autoType);
    const [header, ...lines] = text.trim().split(/\r?\n/);
    const keys = header.split(",");
    return lines.map(line => Object.fromEntries(line.split(",").map((value, i) => [keys[i], value])));
  });
}
