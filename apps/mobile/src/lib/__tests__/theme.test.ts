import { LABEL_COLOR, LABEL_ON, PALETTES, type Palette } from '../theme';

jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** A colour that reads as blue. Graphite leans a little that way without being it: low chroma. */
const isBlue = (hex: string) => {
  const [r, g, b] = channels(hex) as [number, number, number];
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (chroma <= 12) return false;
  const sixth = max === r ? (g - b) / chroma : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const hue = (sixth * 60 + 360) % 360;
  return hue >= 170 && hue <= 280;
};

const all = (value: unknown): string[] => (typeof value === 'string' ? [value] : Object.values(value as object).flatMap(all));
const low = (pairs: [name: string, fore: string, back: string][], min: number) => pairs.filter(([, f, b]) => contrast(f, b) < min).map(([n, f, b]) => `${n}: ${contrast(f, b).toFixed(2)}`);

describe.each(Object.entries(PALETTES) as [string, Palette][])('the %s palette', (_, p) => {
  const grounds = [['bg', p.bg], ['card', p.card], ['chip', p.chip]] as const;

  test('writes every text at 4.5 or more', () => {
    const inks = { text: p.text, muted: p.muted, accentInk: p.accentInk, danger: p.danger, ...p.label };
    expect(
      low(
        [
          ...Object.entries(inks).flatMap(([ink, colour]) => grounds.map(([ground, back]): [string, string, string] => [`${ink} on ${ground}`, colour, back])),
          ['button text', p.accentText, p.accent],
          ['banner text', p.warningText, p.warning],
          ...Object.entries(LABEL_COLOR).map(([label, fill]): [string, string, string] => [`badge ${label}`, LABEL_ON, fill]),
        ],
        4.5,
      ),
    ).toEqual([]);
  });

  test('sets buttons and marks apart from their card at 3 or more', () => {
    expect(
      low(
        [
          ['button', p.accent, p.card],
          ['button on the page', p.accent, p.bg],
          ['banner button', p.warningText, p.warning],
          ['ticked set', p.done, p.card],
          ['line', p.line, p.card],
        ],
        3,
      ),
    ).toEqual([]);
  });

  test('holds no blue', () => {
    expect(all(p).filter(isBlue)).toEqual([]);
  });
});

test('the palettes are the chosen ones', () => {
  expect(PALETTES.dark).toMatchObject({ bg: '#0A0A0A', text: '#FFFFFF', muted: '#B4B4B4', line: '#808080', accent: '#FFFFFF' });
  expect(PALETTES.light).toMatchObject({ bg: '#FFFFFF', text: '#0A0A0A', muted: '#555555', line: '#767676', accent: '#0A0A0A' });
});

test('the blue finder sees the old colours and lets the greys pass', () => {
  expect(['#005FA8', '#62D9FF', '#26364A', '#93A3B8', '#007AFF', '#009688'].filter((c) => !isBlue(c))).toEqual([]);
  expect(['#1D1E21', '#B4B7BE', '#FF7A3D', '#4ADE94', '#FFD36B'].filter(isBlue)).toEqual([]);
});

/** Node, without its types: the app is typed for the phone. */
const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync: (dir: string, options: { withFileTypes: true }) => { name: string; isDirectory: () => boolean }[];
  readFileSync: (file: string, encoding: 'utf8') => string;
}>('node:fs');
const { join } = jest.requireActual<{ join: (...parts: string[]) => string }>('node:path');

// Jest runs from the folder of the app.
const app = '.';
const read = (file: string) => readFileSync(join(app, file), 'utf8');
const sources = (dir: string): string[] =>
  readdirSync(join(app, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '__tests__' ? [] : sources(join(dir, e.name))) : [join(dir, e.name)]));

test('no screen, page or manifest writes a blue of its own', () => {
  const files = [...sources('src'), ...sources('public').filter((f) => !f.endsWith('.png')), 'app.json'];
  const found = files.flatMap((f) => (read(f).match(/#[0-9a-fA-F]{6}\b/g) ?? []).filter(isBlue).map((c) => `${f}: ${c}`));
  expect(found).toEqual([]);
});

test('the page opens on the background the phone asks for, the manifest and the splash on black', () => {
  const bg = PALETTES.dark.bg;
  const manifest = JSON.parse(read('public/manifest.webmanifest')) as { background_color: string; theme_color: string };
  expect([manifest.background_color, manifest.theme_color]).toEqual([bg, bg]);
  for (const { bg: ground } of Object.values(PALETTES)) {
    expect(read('public/index.html')).toContain(`name="theme-color" content="${ground}"`);
    expect(read('public/reset.css')).toContain(`background: ${ground}`);
  }
  expect((JSON.parse(read('app.json')) as { expo: { android: { adaptiveIcon: { backgroundColor: string } } } }).expo.android.adaptiveIcon.backgroundColor).toBe(bg);
});

test('spinners and switches never keep the blue or teal of the browser', () => {
  // The only places that may use the plain ones: they give them their colours.
  const bare = sources('src').filter((f) => !/components\/(ui|Toggle)\.tsx$/.test(f) && /<(ActivityIndicator|Switch)\b/.test(read(f)));
  expect(bare).toEqual([]);
});
