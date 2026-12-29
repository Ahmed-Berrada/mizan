import { MILON, MUSCLE_NAMES, TURN } from '../milon.data';
import { muscleAt, musclesAt, ringPath, wrapAngle, type BuildName, type Drawn } from '../milon';

const square = (muscle: string, x: number, y: number, side: number): Drawn => ({ muscle, rings: [[x, y, x + side, y, x + side, y + side, x, y + side]] });

it('finds the muscle under a finger, or the closest one', () => {
  const drawn = [square('chest', 100, 100, 50), square('lats', 200, 100, 50)];
  expect(muscleAt(drawn, 120, 120)).toBe('chest');
  expect(muscleAt(drawn, 195, 105)).toBe('lats');
  expect(muscleAt(drawn, 400, 400)).toBeNull();
});

it('draws a closed outline', () => expect(ringPath([1, 2, 3, 4, 5, 6])).toBe('M1 2L3 4L5 6Z'));

it('turns forever both ways', () => expect([-1, TURN.angles, TURN.angles + 2.4, 0].map(wrapAngle)).toEqual([TURN.angles - 1, 0, 2, 0]));

it('has outlines for every build and angle, and each muscle can be touched from some side', () => {
  for (const build of Object.keys(MILON) as BuildName[]) {
    const seen = new Set<string>();
    for (let angle = 0; angle < TURN.angles; angle++) {
      const drawn = musclesAt(build, angle);
      expect(drawn.length).toBeGreaterThan(5);
      for (const d of drawn) {
        seen.add(d.muscle);
        for (const ring of d.rings) expect(ring.length % 2 === 0 && ring.every(Number.isFinite)).toBe(true);
      }
    }
    expect([...seen].sort()).toEqual([...MUSCLE_NAMES].sort());
  }
});

it('shows the chest in front and the glutes behind', () => {
  const front = musclesAt('lean3', 0).map((d) => d.muscle);
  const back = musclesAt('lean3', TURN.angles / 2).map((d) => d.muscle);
  expect(front).toEqual(expect.arrayContaining(['chest', 'abdominals', 'quadriceps']));
  expect(back).toEqual(expect.arrayContaining(['glutes', 'lats', 'hamstrings']));
  expect(front).not.toContain('glutes');
  expect(back).not.toContain('chest');
});
