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

# Common gym movements the source doesn't have. Its photos are left out: their rights are unclear.
EXTRA = [
    (
        "Bulgarian_Split_Squat",
        "Bulgarian Split Squat",
        ["quadriceps"],
        ["glutes", "hamstrings", "adductors"],
    ),
    (
        "Dumbbell_Romanian_Deadlift",
        "Dumbbell Romanian Deadlift",
        ["hamstrings"],
        ["glutes", "lower back"],
    ),
]


def extra(row: tuple[str, str, list[str], list[str]]) -> dict:
    ident, name, primary, secondary = row
    return {
        "id": ident,
        "name": name,
        "equipment": "dumbbell",
        "category": "strength",
        "mechanic": "compound",
        "primary": primary,
        "secondary": secondary,
    }


def trim(entry: dict) -> dict:
    return {
        "id": entry["id"],
        "name": entry["name"],
        "equipment": entry.get("equipment") or "other",
        "category": entry["category"],
        "mechanic": entry.get("mechanic"),
        "primary": entry["primaryMuscles"],
        "secondary": entry["secondaryMuscles"],
    }


def main() -> None:
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    entries = [trim(e) for e in json.loads(src.read_text())] + [extra(row) for row in EXTRA]
    library = sorted(entries, key=lambda e: e["name"])
    dst.write_text(json.dumps(library, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(library)} exercises -> {dst}")


if __name__ == "__main__":
    main()
