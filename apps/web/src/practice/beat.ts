/**
 * An optional beat for Learn: one soft tick per key, a little slower than
 * the typist's own pace. Typing to a beat trades bursts and stalls for an
 * even flow, which is what speed is later built on.
 */
const MIN_MS = 300;
const MAX_MS = 900;
const DEFAULT_MS = 600;

let audio: AudioContext | undefined;
let timer: number | undefined;

/** A comfortable tick interval, given the typist's typical gap between keys. */
export function beatInterval(medianMs: number | null): number {
  if (medianMs === null) return DEFAULT_MS;
  return Math.round(Math.min(MAX_MS, Math.max(MIN_MS, medianMs * 1.1)));
}

function tick(): void {
  if (!audio) return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.0001, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.12, audio.currentTime + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.06);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.07);
}

export function startBeat(intervalMs: number): void {
  stopBeat();
  try {
    audio ??= new AudioContext();
    void audio.resume();
    tick();
    timer = window.setInterval(tick, intervalMs);
  } catch {
    // No audio on this device: Learn works the same without the beat.
  }
}

export function stopBeat(): void {
  window.clearInterval(timer);
  timer = undefined;
}
