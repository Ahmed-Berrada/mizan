# 0005. Exercise figures drawn by code

- Date: 2026-12-28
- Status: proposed

## Context
Each exercise should show someone doing it, with the working muscles shaded. The repo is public and nothing may be paid for. The photos currently linked from free-exercise-db have unclear rights: only its data is public domain.

## Decision
A movement is data: two poses, equipment and muscle levels. One engine computes the joints, draws the figure and moves it. The body map uses the MIT-licensed drawings of react-native-body-highlighter, with its licence kept in the repo.

## Alternatives
- Paid 3D clips: complete, but cost money and can't be published in the repo.
- Free photos or videos: uneven, incomplete, or unclear rights.

## Consequences
- Light, sharp at any size, offline, in light and dark, and mine to publish.
- Side view only at first: exercises seen from the front (lateral raise) need a second view.
- Every new movement must be checked by eye in both poses.
