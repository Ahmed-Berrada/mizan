import { act } from 'react';

import { WeightChart } from '@/components/WeightChart';
import { createTestRoot } from '@/lib/testing';

jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Circle: 'Circle', Line: 'Line', Polygon: 'Polygon', Polyline: 'Polyline', Text: 'SvgText' }));

const points = [
  { date: '2026-02-01', kg: 74, trend: 74, outlier: false },
  { date: '2026-03-29', kg: 75, trend: 74.8, outlier: false },
];

/** How "Today" is anchored on a chart 300 wide. */
async function anchor(band: { date: string; low: number; high: number }[]) {
  const root = createTestRoot();
  await act(async () => root.render(<WeightChart points={points} band={band} today="2026-03-29" />));
  const frame = root.container.queryAll((n) => typeof n.props.onLayout === 'function')[0]!;
  await act(async () => (frame.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { width: 300 } } }));
  const label = root.container.queryAll((n) => n.props.children === 'Today' && n.props.textAnchor !== undefined)[0]!;
  await act(async () => root.unmount());
  return label.props.textAnchor;
}

it('keeps "Today" inside the chart when the axis ends today', async () => {
  expect(await anchor([])).toBe('end');
});

it('centres "Today" under its line when the goal runs past it', async () => {
  expect(await anchor([{ date: '2026-03-29', low: 74, high: 75 }, { date: '2026-05-01', low: 75, high: 76 }])).toBe('middle');
});
