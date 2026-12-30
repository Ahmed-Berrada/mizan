/**
 * The only way this server talks to the internet. Hosts are constants of the code: nothing a
 * phone, a product or a list says can add one, and redirects are refused.
 */
const HOSTS: ReadonlySet<string> = new Set([
  'api.tech.ec.europa.eu',
  'edlists.org',
  'health.ec.europa.eu',
  'eutils.ncbi.nlm.nih.gov',
  // A scanned barcode the food pack doesn't have (lookup.ts).
  'world.openfoodfacts.org',
  // Only for scripts/care-data.ts, run by hand.
  'static.openbeautyfacts.org',
]);

export type FetchText = (url: string, maxBytes?: number, timeoutMs?: number) => Promise<string>;

/** The other side answered, but not with what was asked. */
export class OutboundError extends Error {
  constructor(
    host: string,
    readonly status: number,
  ) {
    super(`${host} answered ${status}`);
  }
}

const TIMEOUT_MS = 60_000;

export const fetchText: FetchText = async (url, maxBytes = 8 * 1024 * 1024, timeoutMs = TIMEOUT_MS) => {
  const target = new URL(url);
  if (target.protocol !== 'https:' || !HOSTS.has(target.hostname)) throw new Error(`address not allowed: ${target.hostname}`);
  const res = await fetch(target, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; list-reader/1.0)', 'accept-language': 'en' },
  });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new OutboundError(target.hostname, res.status);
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

/** The push services of Apple, Google, Mozilla and Microsoft: the browser picks one of their addresses. */
const PUSH_HOSTS = /^(([\w-]+\.)*push\.apple\.com|fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)+notify\.windows\.com)$/;

/**
 * Whether a phone's push address may be called. Known hosts only, on the usual port: no address
 * can point this server at itself or at another machine of my network.
 */
export function isPushAddress(address: string): boolean {
  if (address.length > 1000 || !URL.canParse(address)) return false;
  const { protocol, hostname, port, username, password } = new URL(address);
  return protocol === 'https:' && port === '' && username === '' && password === '' && PUSH_HOSTS.test(hostname);
}

/**
 * The push service's status, 'unsent' when it was never reached (trying again can't ask twice),
 * or 'unknown' when the connection broke before the answer.
 */
export type PushAnswer = number | 'unsent' | 'unknown';
export type PostPush = (address: string, headers: Record<string, string>, body: Uint8Array) => Promise<PushAnswer>;

const UNREACHED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT']);

export const postPush: PostPush = async (address, headers, body) => {
  if (!isPushAddress(address)) throw new Error('push address not allowed');
  try {
    const res = await fetch(address, { method: 'POST', headers, body: new Uint8Array(body), redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    await res.body?.cancel();
    return res.status;
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code;
    return code && UNREACHED.has(code) ? 'unsent' : 'unknown';
  }
};
