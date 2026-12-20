export type AmbientPresetId = "none" | "warm" | "piano" | "pulse";

export const AMBIENT_PRESETS: Array<{ id: AmbientPresetId; label: string; desc: string }> = [
  { id: "none", label: "None", desc: "Voice narration only" },
  { id: "warm", label: "Warm Lo-Fi", desc: "Soft sustained analog pad" },
  { id: "piano", label: "Soft Keys", desc: "Gentle repeating chord bed" },
  { id: "pulse", label: "Minimal Beat", desc: "Subtle low creator rhythm" },
];

/**
 * Generates an in-memory stereo AudioBuffer of gentle royalty-free background
 * ambience so both live preview and exported WebM videos stay clean and synced.
 */
export function createAmbientBuffer(
  ctx: BaseAudioContext,
  preset: AmbientPresetId,
  durationSec: number
): AudioBuffer | null {
  if (preset === "none") return null;
  const sampleRate = ctx.sampleRate;
  const safeDur = Math.max(2, Math.min(180, durationSec));
  const length = Math.floor(sampleRate * safeDur);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Clean minor-7 / major-9 harmonic chords
  const chords =
    preset === "piano"
      ? [
          [261.63, 329.63, 392.0, 493.88], // Cmaj7
          [220.0, 261.63, 329.63, 392.0], // Am7
          [174.61, 220.0, 261.63, 329.63], // Fmaj7
          [196.0, 246.94, 293.66, 392.0], // G6
        ]
      : [
          [130.81, 196.0, 246.94, 293.66],
          [110.0, 164.81, 196.0, 261.63],
          [146.83, 220.0, 261.63, 329.63],
          [98.0, 146.83, 196.0, 246.94],
        ];

  const chordLen = 4.0;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.floor(t / chordLen) % chords.length;
    const localT = t % chordLen;
    const freqs = chords[chordIdx];

    let sampleL = 0;
    let sampleR = 0;

    if (preset === "warm") {
      const env = Math.min(1, localT / 0.8) * Math.min(1, (chordLen - localT) / 0.8);
      for (let f = 0; f < freqs.length; f++) {
        const detune = f % 2 === 0 ? 1.002 : 0.998;
        sampleL += Math.sin(2 * Math.PI * freqs[f] * t) * 0.08 * env;
        sampleR += Math.sin(2 * Math.PI * freqs[f] * detune * t) * 0.08 * env;
      }
    } else if (preset === "piano") {
      const strikeEnv = Math.exp(-localT * 1.45) * Math.min(1, localT / 0.02);
      for (let f = 0; f < freqs.length; f++) {
        const v = Math.sin(2 * Math.PI * freqs[f] * t) + 0.2 * Math.sin(2 * Math.PI * freqs[f] * 2 * t);
        sampleL += v * 0.065 * strikeEnv * (f < 2 ? 1 : 0.7);
        sampleR += v * 0.065 * strikeEnv * (f >= 2 ? 1 : 0.7);
      }
    } else {
      // pulse: soft bass + gentle pad + tiny tick
      const beatT = t % 0.6;
      const kick = Math.exp(-beatT * 14) * Math.sin(2 * Math.PI * (55 + 40 * Math.exp(-beatT * 28)) * beatT);
      const padEnv = 0.55 + 0.25 * Math.sin(2 * Math.PI * 0.25 * t);
      const pad = Math.sin(2 * Math.PI * freqs[0] * t) * 0.09 * padEnv + Math.sin(2 * Math.PI * freqs[2] * t) * 0.04;
      sampleL = kick * 0.14 + pad;
      sampleR = kick * 0.14 + pad * 0.95;
    }

    // Soft master fade-in / fade-out
    const fadeIn = Math.min(1, t / 0.5);
    const fadeOut = Math.min(1, (safeDur - t) / 1.0);
    const master = fadeIn * fadeOut;

    left[i] = Math.max(-0.9, Math.min(0.9, sampleL * master));
    right[i] = Math.max(-0.9, Math.min(0.9, sampleR * master));
  }

  return buffer;
}
