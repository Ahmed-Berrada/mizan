/** Sound from the microphone, made ready for the speech reader. Pure, no I/O. */

export const SPEECH_RATE = 16_000;

/** Half the width of the low-pass filter, in output samples. */
const LOBES = 8;

/** Chunks between -1 and 1 at `rate`, as 16-bit little-endian samples at 16 kHz. */
export function toSpeechSound(chunks: Float32Array[], rate: number): Uint8Array<ArrayBuffer> {
  const input = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    input.set(chunk, at);
    at += chunk.length;
  }
  const step = rate / SPEECH_RATE;
  // Going down in rate, everything above 8 kHz has to go first or it folds back into the voice.
  const cut = Math.min(1, 1 / step);
  const reach = Math.ceil(LOBES / cut);
  // Output samples fall on the same few places between input samples: one set of weights for each.
  const phases = SPEECH_RATE / gcd(rate, SPEECH_RATE);
  const filters = Array.from({ length: phases }, (_, phase) => {
    const offset = (phase * step) % 1;
    const weights = Float32Array.from({ length: 2 * reach + 1 }, (_, k) => {
      const x = (k - reach - offset) * cut;
      if (Math.abs(x) >= LOBES) return 0;
      return (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / LOBES));
    });
    const total = weights.reduce((sum, w) => sum + w, 0);
    return weights.map((w) => w / total);
  });
  const out = new Uint8Array(Math.floor(input.length / step) * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < out.length / 2; i++) {
    const weights = filters[i % phases] as Float32Array;
    const start = Math.floor(i * step + 1e-6) - reach;
    let sum = 0;
    for (let k = Math.max(0, -start); k < weights.length && start + k < input.length; k++) sum += (input[start + k] as number) * (weights[k] as number);
    view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, sum)) * 32767), true);
  }
  return out;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Loudness of a chunk, 0 to 1. */
export function loudness(chunk: Float32Array): number {
  if (chunk.length === 0) return 0;
  let sum = 0;
  for (const x of chunk) sum += x * x;
  return Math.sqrt(sum / chunk.length);
}

/** Below this a microphone gives nothing at all, not even the noise of a quiet room. */
export const DEAD_SOUND = 0.00005;
const VOICE = 0.008;
const VOICE_OVER_NOISE = 3;
const MIN_VOICE_S = 0.25;

/** Tells when I have stopped talking: some voice, then `pauseS` without any. */
export function speechEnd(pauseS: number): (level: number, seconds: number) => boolean {
  let noise = Infinity;
  let voiced = 0;
  let quiet = 0;
  return (level, seconds) => {
    // Falls at once, climbs slowly: a fan that starts becomes the new background.
    // Pure silence is a microphone still starting, not a quiet room.
    if (level >= DEAD_SOUND) noise = level < noise ? level : noise * 1.1 ** seconds;
    if (level > Math.max(VOICE, noise * VOICE_OVER_NOISE)) {
      voiced += seconds;
      quiet = 0;
    } else quiet += seconds;
    return voiced >= MIN_VOICE_S && quiet >= pauseS;
  };
}
