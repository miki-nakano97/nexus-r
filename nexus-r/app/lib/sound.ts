/**
 * NEXUS sound: tiny synthesised effects (no audio files). Off by default; the user turns it on.
 * In arcade mode the same effects use square waves, like an old console.
 */
let ctx: AudioContext | null = null;
let enabled = false, retro = false;

export function setSound(on: boolean) { enabled = on; }
export function setRetro(on: boolean) { retro = on; }
export function soundOn() { return enabled; }

function audio() {
  if (!enabled || typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

function tone(freq: number, at: number, length: number, volume = 0.06, type: OscillatorType = 'triangle') {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at;
  const osc = a.createOscillator(), gain = a.createGain();
  osc.type = retro ? 'square' : type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(retro ? volume * 0.55 : volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(a.destination);
  osc.start(t); osc.stop(t + length + 0.02);
}

function noise(length: number, volume = 0.05) {
  const a = audio(); if (!a) return;
  const buffer = a.createBuffer(1, Math.floor(a.sampleRate * length), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource(), filter = a.createBiquadFilter(), gain = a.createGain();
  src.buffer = buffer; filter.type = 'bandpass';
  filter.frequency.setValueAtTime(400, a.currentTime); filter.frequency.exponentialRampToValueAtTime(2400, a.currentTime + length);
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(a.destination); src.start();
}

export const sfx = {
  /** One face of the roulette. */
  tick: () => tone(1200 + Math.random() * 200, 0, 0.035, 0.03, 'square'),
  /** Roulette lands, a mission is done. */
  land: () => [523.25, 659.25, 783.99].forEach((f, i) => tone(f, i * 0.07, 0.28, 0.05)),
  /** Level up: a rising arpeggio. */
  level: () => [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.4, 0.06)),
  /** Slide change in the cinema mode or the recap. */
  whoosh: () => noise(0.35, 0.04),
  /** Opening something. */
  open: () => { tone(330, 0, 0.12, 0.04); tone(660, 0.06, 0.18, 0.035); },
  click: () => tone(880, 0, 0.05, 0.025, 'sine'),
};
