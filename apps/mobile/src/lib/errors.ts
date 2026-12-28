import { ApiError } from './api';

/** What to tell me when an action fails. Never silent. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.offline) return "Can’t reach the server. Is Tailscale on?";
    if (error.locked) return 'The server is locked after a restart. Unlock it in the Me tab.';
    return `Server error (${error.status}).`;
  }
  // zod: the event didn't pass validation.
  const issues = (error as { issues?: { path: PropertyKey[] }[] } | null)?.issues;
  if (issues?.length) return `Not saved: check “${String(issues[0]?.path.at(-1) ?? 'value')}”.`;
  return 'Something went wrong. Nothing was saved.';
}
