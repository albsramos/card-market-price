# Recognition

Read this before changing `engine/`, `domain/tracker.ts`, `domain/identity.ts`, the models or the index.

## From frame to price

1. **Find** (`detect.worker.ts`). `card-corners.onnx` returns four corners per card. Each card also gets a sharpness
   score and a *signature*, a 12×16 colour thumbnail.
2. **Follow** (`tracker.ts`). Outlines are matched to known cards by looks first, then distance. A label is held to
   how the card looked when it was identified, so it can't slide to a neighbour.
3. **Recall** (`sessionMemory.ts`). A new outline is compared with the signatures of cards already settled. A match is
   labelled at once and never queued.
4. **Queue**. Only undecided cards, sharp and central first, up to 3 per frame, and only when the identifier is free.
   The queue is rebuilt every frame, so cards that left the view are never read.
5. **Identify** (`identify.worker.ts`, `cardIndex.ts`). The flattened card goes through DINOv2. Its 16×12 patches are
   averaged into 4×3 cells, which keeps the layout, then projected to 512 numbers and compared with every card.
6. **Decide** (`identity.ts`). A clear lead settles it. A small lead needs agreement from two frames. A strong tie is
   the same picture printed in several sets, so the user picks.

A remembered card that appears next to another with the same answer is read once more, because signatures can't tell
some lookalikes apart. Only then does it count as a second copy.

## The index

`make index` writes `cards.json` (ids and sizes) and `cards.bin`: the mean (float32), the projection (int16) and one
int8 vector per card. The browser must compute the same fingerprint as `tools/build_index.py`: same model file, input
size, cells and normalisation. Changing any of them means rebuilding the index.

## Measurements, December 2026

500 catalogue pictures, distorted to look like camera shots (blur, tilt, glare, colour cast), against all 19,800
English cards:

| Fingerprint | Right card first | In top 5 |
|---|---|---|
| Whole-card summary, 813 cards only | 82% | 95% |
| 4×3 cells, 256 numbers | 95.0% | 99.2% |
| 4×3 cells, 512 numbers (used) | 95.6% | 100% |

On real, blurry binder footage, right answers led second place by 0.05 or more and wrong ones by 0.03 or less. That
is where the margins in `identity.ts` come from. It was one short clip, so expect to adjust them.

Whole app in desktop Chromium on 4 cores, about 5 frames a second:

- Simulated binder, 18 cards, leaving view, returning and changing page: 17 found, none wrong.
- Real clip: 6 cards found, none wrong. Others in view were missed.

Not measured yet: any phone, and binders held by a person in normal use.

## Known limits

- The corner model misses cards in crowded frames, and often those under glare.
- Fully covered cards in a stack can't be seen.
- Normal and reverse holo printings look the same to the app.
