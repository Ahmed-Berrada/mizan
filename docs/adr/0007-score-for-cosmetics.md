# 0007. A score for cosmetics, made only from official statuses

- Date: 2026-12-29
- Status: accepted (supersedes the "no score out of 100" part of [0004](0004-cosmetics-rated-from-official-lists.md))

## Context
After using the sheets, I want one number per cosmetic, and better products of the same kind when it is low. ADR 0004 refused a score because labels give no doses, so a number could look more exact than it is.

## Decision
- A score out of 100 computed from the statuses of ADR 0004 and nothing else: no study, no opinion, no percentage of endocrine disruption.
- The worst ingredient sets the ceiling, so it can't be averaged away: banned 10, recognised disruptor 40, under evaluation 65. Legal limits cost 1 point each, 10 at most. The numbers are my choice; the statuses aren't.
- Always shown with its reasons. No score when the list is missing, cut short or under five names (except simple oils, butters and soaps), when more than one name in five isn't recognised, or when an unread name looks like a flagged one.
- Better options are products of the same kind, with a list read in full and at least 10 more points. The kind is worked out by the pipeline and left empty in doubt. Fluoride, sun protection and the effect of an antiperspirant are never traded for a better score.

## Alternatives
- Keep statuses only: exact, but two products are hard to compare at a glance.
- Weigh ingredients by their place in the list: a rough hint of the dose, wrong below 1%, where the law lets the order be free.
- Give 0 instead of 10 to a banned ingredient classified as a cause of cancer, genetic damage or harm to fertility: the official file leaves that column empty for most recent bans, Lilial included, so the ranking would be wrong.
- Take points off for every limited ingredient without a ceiling: a normal sunscreen or perfume would look bad for respecting the law.

## Consequences
- Scores fall in groups: 90 to 100, 45 to 65, 40 and less. The gap is real: official lists have nothing in between.
- 100 means "nothing found on the lists", which the screen says is not a proof of safety.
- Most products without a category or a telling name get a score but no better options.
- A change in an official list changes scores by itself.
