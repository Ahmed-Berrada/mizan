/**
 * The only way this server reads something from the internet. Addresses are constants of the code:
 * nothing a phone, a product or a list says can add one, and redirects are refused.
 */
const HOSTS: ReadonlySet<string> = new Set([
  'api.tech.ec.europa.eu',
  'edlists.org',
  'health.ec.europa.eu',
  'eutils.ncbi.nlm.nih.gov',
  // Only for scripts/care-data.ts, run by hand.
  'static.openbeautyfacts.org',
]);

export type FetchText = (url: string, maxBytes?: number) => Promise<string>;

const TIMEOUT_MS = 60_000;

export const fetchText: FetchText = async (url, maxBytes = 8 * 1024 * 1024) => {
  const target = new URL(url);
  if (target.protocol !== 'https:' || !HOSTS.has(target.hostname)) throw new Error(`address not allowed: ${target.hostname}`);
  const res = await fetch(target, {
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; list-reader/1.0)', 'accept-language': 'en' },
  });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error(`${target.hostname} answered ${res.status}`);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    // Counted after decompression, so a small file can't unpack into a huge one.
    if (size > maxBytes) throw new Error(`${target.hostname} sent more than ${maxBytes} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
};
