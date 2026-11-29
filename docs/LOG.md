# Log

## 2026-11-29
- Named the app Mizan (ميزان: scale, balance). iOS + Android, personal and non-commercial.
- M0: Expo SDK 58 scaffold, checks and CI; food pipeline from the full Open Food Facts dump (4.82M products, 1.25M in France) with store detection via store tags and house brands; additive risk table (727 additives, EFSA overexposure risk).
- Full pack built: 4,527,038 products, 1.18 GB SQLite (389 MB zstd -12), 8 min. Coverage: 3.43M with calories, 1.36M Nutri-Score, 1.11M NOVA, 3.24M photos, 260k linked to a store (Lidl 63k, Carrefour 46k, Aldi 34k, U 29k, Auchan 22k, Leclerc 21k…).
- Next: publish the pack, then M1 (scanner + health score).
- Decision: the home server becomes the source of truth, tailnet-only (ADR 0002); the phone becomes a thin offline-capable client. Measured bad product data (4 % energy mismatch, 2.2 % macros over 100 g…) → DATA-QUALITY.md. Plan rewritten (M1 server → M9 learning from my data), with a one-week real-use gate per milestone.
