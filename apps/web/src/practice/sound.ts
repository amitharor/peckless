/**
 * Small synthesized sounds for lessons: a soft click for a right key, a low
 * thud for a wrong one and a chime for a finished screen. No audio files.
 */
const KEY = "peckless.sound.v1";
let audio: AudioContext | undefined;

export function soundOn(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSound(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // The choice still holds for this visit.
  }
}

function tone(
  frequency: number,
  ms: number,
  type: OscillatorType,
  volume: number,
  delay = 0,
): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    const start = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + ms / 1000);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + ms / 1000 + 0.02);
  } catch {
    // No audio on this device: lessons work the same in silence.
  }
}

export const playKey = () => tone(1250, 45, "triangle", 0.05);
/** A deeper, rounder key, like a heavy mechanical switch. */
export const playThock = () => {
  tone(190, 70, "sine", 0.12);
  tone(2400, 12, "square", 0.012);
};
export const playMiss = () => tone(150, 150, "sine", 0.14);
export function playWin(stars: number): void {
  [523, 659, 784].slice(0, Math.max(1, stars)).forEach((note, index) => {
    tone(note, 220, "triangle", 0.09, index * 0.11);
  });
}
