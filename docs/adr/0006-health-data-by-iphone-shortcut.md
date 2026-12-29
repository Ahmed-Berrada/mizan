# 0006. Health data sent by an iPhone Shortcut

- Date: 2026-12-28
- Status: accepted (completes [0003](0003-installable-web-app-for-iphone.md))

## Context
A web app can't read Apple Health, where the watch writes sleep, steps and resting heart rate.

## Decision
A Shortcut on the phone sends the last 7 days to `POST /api/health-import` each morning. Its token can only write health data: it reads nothing and is revocable. Resent data keeps the same ids, so nothing counts twice.

## Alternatives
- A paid bridge app: more automatic, costs money every year.
- A native app with HealthKit: needs a paid Apple account.

## Workouts (added 2026-12-29)
The same route also takes heart rate and active energy of the last hours, sent when a watch workout ends. The server measures my sessions with them, by time: the samples themselves are not kept. A web app can neither start a workout on the watch nor write to Health.

## Consequences
- Free, and nothing leaves my network.
- The Shortcut is set up by hand once, and runs only when the phone is unlocked.
- While the vault is locked after a restart, the send fails; the next one catches up.
