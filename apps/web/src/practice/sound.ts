/**
 * Small synthesized key sounds: a soft click, a deeper thock and a low thud
 * for a wrong key. No audio files.
 */
let audio: AudioContext | undefined;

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
