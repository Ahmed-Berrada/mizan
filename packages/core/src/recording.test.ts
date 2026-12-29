import { describe, expect, it } from 'vitest';

import { loudness, speechEnd, SPEECH_RATE, toSpeechSound } from './recording';

const tone = (hz: number, rate: number, seconds: number, size = 0.5) =>
  Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => size * Math.sin((2 * Math.PI * hz * i) / rate));
const levels = (sound: Uint8Array) => loudness(Float32Array.from(new Int16Array(sound.buffer), (x) => x / 32767));

describe('toSpeechSound', () => {
  it.each([48_000, 44_100, 16_000])('keeps a voice as it is, from %i Hz', (rate) => {
    const sound = toSpeechSound([tone(440, rate, 0.5), tone(440, rate, 0.5)], rate);
    expect(sound.length / 2).toBeCloseTo(SPEECH_RATE, -1);
    expect(levels(sound)).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });

  it('removes what 16 kHz can’t hold', () => {
    expect(levels(toSpeechSound([tone(12_000, 48_000, 0.5)], 48_000))).toBeLessThan(0.01);
  });

  it('stays within bounds and copes with nothing', () => {
    expect(new Int16Array(toSpeechSound([new Float32Array(100).fill(3)], 16_000).buffer)[50]).toBe(32767);
    expect(toSpeechSound([], 48_000)).toHaveLength(0);
  });
});

describe('speechEnd', () => {
  const run = (parts: [level: number, seconds: number][]) => {
    const ended = speechEnd(2);
    let time = 0;
    for (const [level, seconds] of parts) {
      for (let s = 0; s < seconds; s += 0.1) {
        time += 0.1;
        if (ended(level, 0.1)) return Math.round(time * 10) / 10;
      }
    }
    return null;
  };

  it('ends two seconds after the last word', () => {
    expect(run([[0.001, 1], [0.1, 2], [0.001, 5]])).toBeCloseTo(5, 0);
  });

  it('waits through a short pause, and as long as nothing was said', () => {
    expect(run([[0.001, 0.5], [0.1, 1], [0.001, 1.5], [0.1, 1], [0.001, 1]])).toBeNull();
    expect(run([[0.001, 20]])).toBeNull();
  });

  it('still ends when the microphone starts with pure silence', () => {
    expect(run([[0, 0.2], [0.012, 1], [0.1, 2], [0.012, 5]])).toBeCloseTo(5.2, 0);
  });

  it('hears a voice over a noisy gym', () => {
    expect(run([[0.02, 1], [0.15, 2], [0.02, 5]])).toBeCloseTo(5, 0);
  });
});
