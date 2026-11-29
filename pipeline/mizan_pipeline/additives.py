"""Extract a compact additive table (name, class, EFSA risk) from the OFF additives taxonomy.

Usage:
    curl -s https://static.openfoodfacts.org/data/taxonomies/additives.json -o additives.json
    uv run python -m mizan_pipeline.additives additives.json \
        ../packages/core/src/data/additives.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

RISKS = {"en:high": "high", "en:moderate": "moderate", "en:no": "none"}


def _en(field: dict | None) -> str | None:
    return (field or {}).get("en")


def extract(taxonomy: dict) -> dict[str, dict]:
    """{'en:e250': {...}} -> {'e250': {'name', 'nameFr', 'classes', 'risk', 'efsaUrl'}}."""
    out: dict[str, dict] = {}
    for key, entry in sorted(taxonomy.items()):
        if not key.startswith("en:e"):
            continue
        names = entry.get("name", {})
        classes = _en(entry.get("additives_classes"))
        out[key[3:]] = {
            "name": names.get("en") or key[3:].upper(),
            "nameFr": names.get("fr"),
            "classes": [c.removeprefix("en:") for c in classes.split(",")] if classes else [],
            "risk": RISKS.get(_en(entry.get("efsa_evaluation_overexposure_risk")) or "", "unknown"),
            "efsaUrl": _en(entry.get("efsa_evaluation_url")),
        }
    return out


def main() -> None:
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    table = extract(json.loads(src.read_text()))
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps(table, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(f"{len(table)} additives -> {dst}")


if __name__ == "__main__":
    main()
