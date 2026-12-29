"""Trim free-exercise-db (Unlicense) into the compact exercise library used by the app.

Usage:
    curl -L -o exercises.json \\
        https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
    uv run python -m mizan_pipeline.exercises exercises.json \\
        ../packages/core/src/data/exercises.json \\
        ../packages/core/src/data/library-steps.json

The second file holds the source's English steps for the exercises whose instructions I haven't
rewritten in instructions.json (next to it).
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


def library_steps(entries: list[dict], wanted: set[str]) -> dict[str, list[str]]:
    steps = {
        e["id"]: [line.strip() for line in e.get("instructions", []) if line.strip()]
        for e in entries
        if e["id"] in wanted
    }
    return {ident: lines for ident, lines in sorted(steps.items()) if lines}


def main() -> None:
    src, dst, steps_dst = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    source = json.loads(src.read_text())
    entries = [trim(e) for e in source] + [extra(row) for row in EXTRA]
    library = sorted(entries, key=lambda e: e["name"])
    dst.write_text(json.dumps(library, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(library)} exercises -> {dst}")
    rewritten = set(json.loads(dst.with_name("instructions.json").read_text())["of"])
    steps = library_steps(source, {e["id"] for e in library} - rewritten)
    steps_dst.write_text(json.dumps(steps, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(steps)} exercises with original steps -> {steps_dst}")


if __name__ == "__main__":
    main()
