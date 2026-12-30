import { ApiError, type Status } from '../api';
import { serverState } from '../serverState';

const answering = (status: () => Promise<Partial<Status>>) => serverState({ status: status as () => Promise<Status> });

it('tells an open server from a locked one', async () => {
  expect(await answering(async () => ({ unlocked: true }))).toBe('ready');
  expect(await answering(async () => ({ unlocked: false }))).toBe('locked');
});

it('calls a server that gives no answer, or a proxy error, unreachable', async () => {
  for (const status of [0, 502]) {
    expect(await answering(() => Promise.reject(new ApiError(status, 'x')))).toBe('unreachable');
  }
});
