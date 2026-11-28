// Event bus for Chapter 5 linked views: charts never import each other, they
// only emit and listen for events such as "filter" or "highlight".

const target = new EventTarget();
// Last payload per event type, so a chart that mounts after its partner has already drawn can catch up
// (e.g. the 1.1 animation layer reading the 1.1 figure's DATA / VIEW state).
const last = new Map();

/** Subscribe; returns an unsubscribe function so render() can clean up on re-render. */
export function on(type, handler) {
  const listener = event => handler(event.detail);
  target.addEventListener(type, listener);
  return () => target.removeEventListener(type, listener);
}

export function emit(type, detail) {
  last.set(type, detail);
  target.dispatchEvent(new CustomEvent(type, { detail }));
}

/** The most recent payload emitted for this type, or undefined. */
export const latest = type => last.get(type);
