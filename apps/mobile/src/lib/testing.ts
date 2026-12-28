import type { ReactElement } from 'react';

/** For tests only: the renderer that ships with jest-expo, typed for what the tests use. */
interface TestNode {
  props: Record<string, unknown>;
}
interface TestRoot {
  render: (el: ReactElement) => void;
  unmount: () => void;
  container: { queryAll: (match: (n: TestNode) => boolean) => TestNode[] };
}

export function createTestRoot(): TestRoot {
  const { resolve } = require as unknown as { resolve: (id: string, options?: { paths: string[] }) => string };
  const path = resolve('test-renderer', { paths: [resolve('jest-expo/package.json')] });
  return jest.requireActual<{ createRoot: () => TestRoot }>(path).createRoot();
}
