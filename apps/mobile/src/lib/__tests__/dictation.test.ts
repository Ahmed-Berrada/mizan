import { ApiError } from '../api';
import { dictationProblem, readingProblem } from '../dictation';

it('names why the recording could not be read', () => {
  expect(readingProblem(new ApiError(423, 'locked'))).toBe('locked');
  expect(readingProblem(new ApiError(0, 'offline'))).toBe('offline');
  expect(readingProblem(new ApiError(500, 'error'))).toBe('unread');
  expect(readingProblem(new Error('x'))).toBe('unread');
});

it('says nothing without a reason, or with one it does not know', () => {
  for (const why of [undefined, '', 'nonsense', 'toString']) expect(dictationProblem(why)).toBeNull();
  expect(dictationProblem('locked')).toBe('The server is locked after a restart.');
});
