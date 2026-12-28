# 0003. An installable web app for the iPhone, served by the home server

- Date: 2026-12-28
- Status: accepted (completes [0002](0002-home-server-over-tailscale.md))

## Context
My phone is an iPhone. A native iOS build that lasts needs a paid Apple developer account; free signing expires every 7 days and needs a Mac. The app had therefore never run on my own phone.

## Decision
- The same Expo code is exported for the web and **served by the home server itself**, on the same tailnet-only HTTPS address as the API. On the iPhone: Safari → Share → Add to Home Screen.
- The pages sit behind the same Tailscale identity check as the API, with a strict content security policy: no third-party script, only my server, product photos and exercise pictures.
- A service worker stores the app's files, so it opens and records without a network. API answers are never stored by it.
- The barcode reader (WebAssembly) ships with the app instead of being fetched from a public CDN.
- The Android and iOS projects stay buildable from the same code.

## Alternatives
- Paid Apple account + EAS: gives HealthKit and Face ID for 99 $ a year. Still possible later without rewriting anything.
- Expo Go: a development tool, not something to rely on every day.

## Consequences
- Updates reach the phone as soon as the server is rebuilt; no store, no signing.
- **No HealthKit and no Face ID lock.** Sleep, weight and steps have to be typed in, or sent by an iPhone Shortcut (to be decided separately).
- The pairing token lives in the browser's storage for this origin instead of the keychain. It can be revoked on the server, and works only from my tailnet.
- Safari may evict the storage of a site that isn't used. The server stays the source of truth; only entries not yet sent could be lost.
