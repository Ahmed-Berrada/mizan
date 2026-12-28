import { ApiError } from './api';

/** Problems on the server's side that no retry or passphrase will fix. */
export function serverTrouble(error: ApiError): string | null {
  if (error.code === 'vault_damaged') return 'Some server files are missing: restore a backup on the server (docs/SECURITY.md).';
  if (error.code === 'storage_error') return 'The server can’t write to its disk. Check its free space.';
  return null;
}

/** What to tell me when an action fails. Never silent. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.offline) return "Can’t reach the server. Is Tailscale on?";
    if (error.code === 'not_a_photo') return 'This picture could not be read. Try another one.';
    if (error.locked) return 'The server is locked after a restart. Unlock it in the Me tab.';
    return serverTrouble(error) ?? `Server error (${error.status}).`;
  }
  // zod: the event didn't pass validation.
  const issues = (error as { issues?: { path: PropertyKey[] }[] } | null)?.issues;
  if (issues?.length) return `Not saved: check “${String(issues[0]?.path.at(-1) ?? 'value')}”.`;
  return 'Something went wrong. Nothing was saved.';
}
