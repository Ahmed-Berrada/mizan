import { createLock } from '../lock';

it('ignores a second press while the first one runs', async () => {
  const run = createLock(0);
  let release = () => {};
  const task = jest.fn(() => new Promise<void>((resolve) => (release = resolve)));
  const first = run(task);
  await expect(run(task)).resolves.toBe(false);
  release();
  await expect(first).resolves.toBe(true);
  expect(task).toHaveBeenCalledTimes(1);
  const again = run(task);
  release();
  await expect(again).resolves.toBe(true);
});

it('stays held for a moment after success, then frees', async () => {
  jest.useFakeTimers();
  const run = createLock(400);
  await run(async () => {});
  await expect(run(async () => {})).resolves.toBe(false);
  jest.advanceTimersByTime(400);
  await expect(run(async () => {})).resolves.toBe(true);
  jest.useRealTimers();
});

it('frees itself after a failure and reports pending', async () => {
  const run = createLock(0);
  const pending = jest.fn();
  await expect(run(() => Promise.reject(new Error('no')), pending)).rejects.toThrow('no');
  expect(pending.mock.calls).toEqual([[true], [false]]);
  await expect(run(() => {})).resolves.toBe(true);
});
