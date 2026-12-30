# 0009. Questions sent by Web Push

- Date: 2026-12-30
- Status: accepted

## Context
Milon should ask about meals and training by itself, on an iPhone where it is a web app ([0003](0003-installable-web-app-for-iphone.md)). The vault is locked after every restart, and the questions must still leave.

## Decision
- The server sends Web Push messages with its own keys, made at first use. The `web-push` library encrypts and signs them; `outbound.ts` sends them, to the known push services only.
- A message holds the question's name and the day, encrypted for that phone. No health data.
- The times, push addresses and keys live in `<data>/push/state.json`, beside the vault. While the vault is open, the journal says whether a question is still worth asking; while it is locked, the question is asked.
- A question is written as asked **before** it is sent: a crash can lose one, never repeat it. It is tried again only when the push service was never reached or said it failed, and dropped one hour after its time.
- iPhone web apps show no buttons in a notification, so a tap opens a page with two large buttons.

## Alternatives
- Alarms of the phone or a Shortcut: nothing to maintain, but they ask even when the meal is logged, and open the app on no particular meal.
- A push provider: one more party that knows when I eat.

## Consequences
- Apple (or Google, Mozilla, Microsoft) sees that this server sends a message to this phone, and when.
- "Nothing" and "Not today" write nothing in the journal: an empty meal still looks like a meal not logged.
- On an iPhone it only works from the home screen icon, after my permission.
