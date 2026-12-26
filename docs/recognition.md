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

## Languages

The user says which language they are scanning, and only that part of the index is searched. A classifier in
`cards.bin` also guesses Latin, Japanese or Chinese from the same features. It is a safety check, not a detector: on
blurry real footage it is confidently wrong about 1 time in 10, so three such reads are needed before the app says a
card looks like another language.

On clean simulated shots it flags about 77% of Japanese and Chinese cards scanned as English. About 17-19% would show
an English price after one frame, so choosing the right language matters.

- **Portuguese** shares the English pictures and prices. Reprints from sets never sold in Portuguese are dropped.
  Oldest cards tested on simulated shots are from 2011 (98% right card first). The source has no pictures of older ones.
- **Japanese and Chinese** matches are only suggested, because about 70% of those cards have no picture to compare
  with. A missing card matched some other card in 13% of tests, and no score cutoff separates the two.

## Marks that stay on the card

The card finder answers a few times per second, about a picture that is old by then. `CameraMotion` compares a 90×160 copy
of every video frame with the one before (Lucas-Kanade, `alignPictures.ts`), and the engine moves the whole layer of marks
and labels by the result. When an answer arrives, the tracked corners are first moved to where they should be, so smoothing
doesn't make them trail.

The copy comes straight from the brightness data of the frame (`readBrightness.ts`), which took 0.8 ms where drawing it took
8.5 ms. Slower following cost found cards in the same time. Some phones may store frames turned, so it is checked against a
drawn copy now and then, and dropped if they keep differing.

Measured on real footage, for cards fully in view and an answer every 167 ms: corners were off by 22% of a card's width when
left where they were found, and by 1.7% with this, which is mostly jitter of the card finder. It assumes the cards lie still.
A card moved by hand is only corrected at the next answer. Cards cut off by the edge of the screen fit less well, because the
finder guesses their hidden corners.

## Twins

In old sets the holo and the plain card share a picture and differ in number and price. These pairs are listed in
`cards.json` as `twins`, and the matcher can't tell them apart: it preferred the plain Vileplume for a holo one in real
footage. Foil shine doesn't settle it either, because the swirls are also printed on the scans of holo cards and most
frames show no reflection.

The printed number settles it. `card-number.onnx` reads the bottom right of the flattened card and gives the odds of each
digit. Only the two numbers of the pair are compared. Looks from several frames add up until one number leads by
`IDENTITY.numberLead`. Looks that fit neither number are ignored. Until then the card asks the user, with the likelier version first.

`tools/train_number_reader.py` trains it on catalogue pictures made to look like camera shots. The cards of every pair are
left out of training and used as the test.

| Card width in the frame | One look favours the right version | Settled within 16 looks | Settled wrongly, of 229 cards |
|---|---|---|---|
| 200 px | 80% | 72% | 1 |
| 240 px | 89% | 90% | 0 |
| 300 px | 95% | 95% | 0 |
| 400 px | 98% | 97% | 0 |

Those shots are simulated. In real footage of six old Portuguese cards about 490 px wide, 69 of 73 looks favoured the right
version, the other 4 were near ties, and the app settled all six correctly. In a heavily compressed copy it asked about 3.

It can't help where two versions share a number, such as reverse holos.

## 1st Edition

The app prices Unlimited cards only. 1st Edition is dropped from the TCGplayer prices and filtered out of the Cardmarket
link. Cardmarket's own figure is one number per card and can't be split by edition.

The picture source, and two others tried, only have 1st Edition scans of Base, Jungle, Fossil, Team Rocket, Gym and Neo.
`tools/first_edition.py` finds the stamp and paints it over in 938 pictures, for display only. `make artifact` writes them
to `frontend/public/unlimited`.

## Photos and videos

`recording.ts` steps through a file instead of playing it, and waits for every read. A 4-second phone video of old
Portuguese cards took about 30 seconds on one thread. All 6 cards that were fully in view were found.

## Known limits

- The corner model misses cards in crowded frames, and often those under glare.
- Fully covered cards in a stack can't be seen.
- Normal and reverse holo printings look the same to the app.
