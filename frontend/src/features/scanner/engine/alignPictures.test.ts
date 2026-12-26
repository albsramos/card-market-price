import { expect, it } from 'vitest';
import { andThen, invert, moveQuad, STILL, type Affine } from '../domain/affine';
import type { Quad } from '../domain/geometry';
import { alignPictures, pyramidOf } from './alignPictures';
import { isSamePicture } from './readBrightness';

const WIDTH = 90;
const HEIGHT = 160;
/** A bumpy landscape, seen after the camera moved. */
const pictureAfter = (motion: Affine, exposure = 0) => {
  const [a, b, c, d, e, f] = invert(motion);
  const data = Float32Array.from({ length: WIDTH * HEIGHT }, (_, i) => {
    const px = i % WIDTH;
    const py = Math.floor(i / WIDTH);
    const x = a * px + c * py + e;
    const y = b * px + d * py + f;
    return 120 + exposure + 40 * Math.sin(x / 7) * Math.cos(y / 9) + 30 * Math.sin((x + 2 * y) / 13);
  });
  return pyramidOf({ data, width: WIDTH, height: HEIGHT });
};
const card: Quad = [[20, 40], [70, 42], [68, 110], [18, 108]];

it('follows a card while the camera shifts, turns, comes closer and changes its exposure', () => {
  const motion: Affine = [1.03, 0.02, -0.02, 1.03, 3.5, -2.5];
  const found = alignPictures(pictureAfter(STILL), pictureAfter(motion, 10))!;
  const wanted = moveQuad(card, motion);
  moveQuad(card, found).forEach(([x, y], i) => {
    expect(Math.hypot(x - wanted[i]![0], y - wanted[i]![1])).toBeLessThan(0.3);
  });
});

it('stays put in front of a plain wall', () => {
  const wall = pyramidOf({ data: new Float32Array(WIDTH * HEIGHT).fill(90), width: WIDTH, height: HEIGHT });
  expect(alignPictures(wall, wall)).toEqual(STILL);
});

it('undoes a movement with its inverse', () => {
  const motion: Affine = [1.1, 0.2, -0.3, 0.9, 12, -7];
  andThen(motion, invert(motion)).forEach((value, i) => expect(value).toBeCloseTo(STILL[i]!));
});

it('notices a frame that is stored upside down, but not a different brightness range', () => {
  const [picture] = pictureAfter(STILL);
  const changed = (data: Float32Array) => ({ ...picture!, data });
  expect(isSamePicture(picture!, changed(picture!.data.map((value) => 16 + value * 0.86)))).toBe(true);
  expect(isSamePicture(picture!, changed(picture!.data.toReversed()))).toBe(false);
});
