import { QUESTIONS, type Question } from '@mizan/core';

import type { Api } from './api';

/** Notifications of the web app: this phone's subscription, and the questions a tap brings back. */

/** Set while I want them on this phone: a subscription the phone dropped is then made again. */
const WANTED = 'mizan.push';
const READY_MS = 10_000;

export const phoneZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** What stands in the way. `install`: an iPhone only allows them for an app on the home screen. */
export function pushObstacle(): 'install' | 'unsupported' | 'blocked' | null {
  const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = (navigator as { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (iPhone && !installed) return 'install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return Notification.permission === 'denied' ? 'blocked' : null;
}

async function manager(): Promise<PushManager> {
  // `ready` never settles when the app's offline part could not be installed.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('no service worker')), READY_MS);
  });
  try {
    return (await Promise.race([navigator.serviceWorker.ready, late])).pushManager;
  } finally {
    clearTimeout(timer);
  }
}

/** This phone's subscription, without waiting for anything. */
async function current(): Promise<PushSubscription | null> {
  return (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null;
}

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function madeFor(subscription: PushSubscription, key: string): boolean {
  const used = subscription.options.applicationServerKey;
  return used !== null && String(new Uint8Array(used)) === String(bytes(key));
}

async function subscribe(api: Api, key: string): Promise<void> {
  const push = await manager();
  // One the server doesn't know, or made for other keys, is of no use.
  await (await push.getSubscription())?.unsubscribe();
  const subscription = await push.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  try {
    await save(api, subscription);
  } catch (error) {
    await subscription.unsubscribe().catch(() => false);
    throw error;
  }
}

function save(api: Api, subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON();
  return api.savePushAddress({ endpoint: endpoint ?? '', keys: { p256dh: keys?.p256dh ?? '', auth: keys?.auth ?? '' }, zone: phoneZone() });
}

/** One change at a time: a check at opening must not undo a tap. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const run = last.then(task, task);
  last = run.catch(() => undefined);
  return run;
}

/** Must be called straight from a tap: the phone shows its question only then. False when I refuse. */
export async function turnOnPush(api: Api, key: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await inTurn(async () => {
    await subscribe(api, key);
    localStorage.setItem(WANTED, '1');
  });
  return true;
}

/** Off here even without the server: the push service then refuses this address, and the server deletes it. */
export function turnOffPush(api: Api): Promise<void> {
  return inTurn(async () => {
    if (localStorage.getItem(WANTED) === null) return;
    localStorage.removeItem(WANTED);
    await (await current().catch(() => null))?.unsubscribe();
    await api.deletePushAddress().catch(() => undefined);
  });
}

/** The settings as the server has them, and whether this phone is really subscribed. */
export async function readPush(api: Api) {
  const settings = await api.push();
  const subscription = pushObstacle() === null ? await current() : null;
  return { ...settings, on: subscription !== null && subscription.endpoint === settings.address };
}
export type PushView = Awaited<ReturnType<typeof readPush>>;

/** At opening: repairs a subscription the phone, the push service or a restore lost, and tells my time zone. */
export function repairPush(api: Api): Promise<void> {
  return inTurn(async () => {
    if (localStorage.getItem(WANTED) === null || pushObstacle() !== null || Notification.permission !== 'granted') return;
    const { key, address, zone } = await api.push();
    const subscription = await current();
    if (!subscription || subscription.endpoint !== address || !madeFor(subscription, key)) await subscribe(api, key);
    else if (zone !== phoneZone()) await save(api, subscription);
  });
}

export interface Asked {
  question: Question;
  date: string;
}

/** The question an address or a notification is about, or null. */
export function askedBy(question: unknown, date: unknown): Asked | null {
  const known = QUESTIONS.find((q) => q === question);
  return known && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { question: known, date } : null;
}

/** Told when a notification is tapped while the app is already open. */
export function onAsked(show: (asked: Asked) => void): () => void {
  const listen = (e: MessageEvent<{ ask?: unknown } | null>) => {
    if (typeof e.data?.ask !== 'string') return;
    const params = new URL(e.data.ask, location.origin).searchParams;
    const asked = askedBy(params.get('question'), params.get('date'));
    // Without an answer, the notification opens the page itself.
    e.ports[0]?.postMessage('shown');
    if (asked) show(asked);
  };
  navigator.serviceWorker?.addEventListener('message', listen);
  return () => navigator.serviceWorker?.removeEventListener('message', listen);
}
