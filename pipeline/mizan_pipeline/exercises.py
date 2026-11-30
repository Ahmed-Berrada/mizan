"""Trim free-exercise-db (Unlicense) into the compact exercise library used by the app.

Usage:
    curl -L -o exercises.json \\
        https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
    uv run python -m mizan_pipeline.exercises exercises.json \\
        ../packages/core/src/data/exercises.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

IMAGE_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"


def trim(entry: dict) -> dict:
    return {
        "id": entry["id"],
        "name": entry["name"],
        "equipment": entry.get("equipment") or "other",
        "category": entry["category"],
        "mechanic": entry.get("mechanic"),
        "primary": entry["primaryMuscles"],
        "secondary": entry["secondaryMuscles"],
        "image": IMAGE_BASE + entry["images"][0] if entry.get("images") else None,
    }


def main() -> None:
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    library = sorted((trim(e) for e in json.loads(src.read_text())), key=lambda e: e["name"])
    dst.write_text(json.dumps(library, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(library)} exercises -> {dst}")


if __name__ == "__main__":
    main()
