/**
 * Ambient colour of an artwork from its RGBA pixels: vivid, reasonably lit pixels count most; grey,
 * dark and transparent ones barely count. The result is brightened to a fixed peak so the page glow
 * is visible but never loud. Returns null for artwork without a clear colour (it keeps the NEXUS red).
 */
export function vividColor(data: ArrayLike<number>): [number, number, number] | null {
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const R = data[i], G = data[i + 1], B = data[i + 2], A = data[i + 3];
    if (A < 128) continue;
    const max = Math.max(R, G, B), min = Math.min(R, G, B);
    if (max < 40) continue;
    const saturation = (max - min) / max;
    const weight = saturation * saturation;
    r += R * weight; g += G * weight; b += B * weight; w += weight;
  }
  if (w < 0.5) return null;
  const color = [r / w, g / w, b / w];
  const peak = Math.max(...color);
  const k = peak ? 225 / peak : 1;
  return color.map(v => Math.round(Math.min(255, v * k))) as [number, number, number];
}

/** Konami code detector: feed it every key, it returns true when the sequence completes. */
export const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
export function sequenceDetector(sequence: string[] = KONAMI) {
  // A sliding window of the last keys, so overlaps such as an extra first ↑ still match.
  let recent: string[] = [];
  return (key: string) => {
    recent.push(key.length === 1 ? key.toLowerCase() : key);
    if (recent.length > sequence.length) recent.shift();
    if (recent.length === sequence.length && recent.every((k, i) => k === sequence[i])) { recent = []; return true; }
    return false;
  };
}
