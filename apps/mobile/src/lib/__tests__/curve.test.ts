import { blendAt, phaseAt, POSES, REPETITION } from '../milon3d/curve';

test('a repetition starts and ends at rest, and reaches the end of the movement', () => {
  expect(phaseAt(0)).toBe(0);
  expect(phaseAt(1.4)).toBe(1);
  expect(phaseAt(REPETITION - 0.01)).toBe(0);
  expect(phaseAt(REPETITION + 0.5)).toBeCloseTo(phaseAt(0.5));
});

test('he never jumps from one image to the next', () => {
  for (let s = 0; s < REPETITION; s += 1 / 60) expect(Math.abs(phaseAt(s + 1 / 60) - phaseAt(s))).toBeLessThan(0.03);
});

test('a pose that was written is shown as it is, both ends included', () => {
  for (let k = 0; k < POSES; k++) {
    const { poses, shares } = blendAt((1 - Math.cos((k / (POSES - 1)) * Math.PI)) / 2);
    expect(poses.reduce((sum, p, i) => sum + p * (shares[i] ?? 0), 0)).toBeCloseTo(k, 5);
    expect(poses.every((p) => p >= 0 && p < POSES)).toBe(true);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  }
});
