# 0004. Rate cosmetics from official lists, in their own database

- Date: 2026-12-28
- Status: accepted, except "no score out of 100", superseded by [0007](0007-score-for-cosmetics.md)

## Context
I want to scan cosmetics and see worrying ingredients. The EU registry of products (CPNP) is closed to the public. Labels list ingredients, not doses. Studies disagree and single studies are often overturned.

## Decision
- Products come from Open Beauty Facts, in a separate read-only `beauty.sqlite`.
- An ingredient's status comes only from official lists: CosIng annexes and edlists.org. No home-made percentage or score out of 100.
- New studies are shown for information and never change a status.

## Alternatives
- A single score like Yuka: easier to read, but hides that the dose is unknown.
- Letting a language model judge studies: can't be checked, and can be wrong with confidence.

## Consequences
- Every status can be traced to a public source and a date.
- About two French products out of three lack an ingredient list: I have to add it by photo or text.
- A list that changes format needs a parser fix; the last good copy is used meanwhile.
