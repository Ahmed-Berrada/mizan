# 0005. Exercise figures rendered from an open anatomical model

- Date: 2026-12-28
- Status: accepted

## Context
Each exercise should show a believable man doing it, with muscle fibres visible and the working muscles shaded. The repo is public and nothing may be paid for. A flat figure drawn by code was tried first: too crude, and it bent an elbow the wrong way. The photos linked until then from free-exercise-db have unclear rights.

## Decision
- The body comes from Z-Anatomy (CC BY-SA 4.0), built on BodyParts3D (CC BY-SA 2.1 Japan): separate muscles with their fibres, plus head, hands and feet. The figure wears nothing and has a smooth neutral pelvis, like a mannequin: shorts were tried and looked wrong.
- A movement is data: grips, feet, torso angle, equipment and muscle levels. Our code finds the joints. Elbows and knees are hinges that only bend the human way, whatever the pose.
- Blender's engine renders the images once, on my computer. The app only plays them.
- Each movement is one looping animated WebP per theme, plus a still image for phones that ask for reduced motion. The app shows them like any picture: no canvas, no 3D, little memory.

## Alternatives
- Paid 3D clips: complete, but cost money and can't be published here.
- Flat drawing by code: light, but not realistic.
- Live 3D on the phone: any angle, but heavy for a gym and for the battery.

## Consequences
- Rendered images must stay under CC BY-SA 4.0 with both credits, in their own folder with their own licence. The code's licence doesn't change.
- Each new movement costs a few minutes of computing and a check by eye.
- The model files (about 80 MB) are downloaded by the script, not committed.

## Update, 2026-12-29: a skin and a build

The bare muscles looked like a corpse. The same model now wears one closed skin, computed over its muscles, with real
eyes; working muscles are still coloured, because each point of the skin knows the muscle below. Standing, he comes in
11 builds drawn ahead (7 lean, 4 with a belly, body mass index 18 to 32) and 24 angles. `packages/core/src/build.ts` picks
the closest from height, weight and waist, and widens it slightly in between. Drawing him live in 3D was left out: a new
dependency, and a much heavier page on a phone. The build is an estimate, and the app says so.

## Update, 2026-12-30: exercises drawn live in 3D

A movement is judged from the side, sometimes from the front, and an image shows one angle. On the web app, exercises
are now drawn live with three.js: one body (about 3.4 MB with its skin), 76 movements of 17 poses each (1.1 MB) and one
still image per movement for lists, for phones without 3D and outside the web app. This replaces about 30 MB of looping
images. The code loads only when an exercise opens; the files are stored for offline use after the app has opened.
