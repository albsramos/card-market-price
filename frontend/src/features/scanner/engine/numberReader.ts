import type { NumberRead } from '../domain/identity';
import type { IdentifyRequest } from './messages';
import { ort } from './onnx';
import { warpCard } from './warp';

/** The bottom right of a flattened card, where the old sets print the number. Must match tools/train_number_reader.py. */
const CARD = { width: 735, height: 1011 };
const REGION = { left: 522, top: 912, width: 216, height: 88 };
const BLUR = 12;
/** Hundreds, tens, ones. Each is 0 to 9, or 10 for nothing printed there. */
const PLACES = 3;
const DIGITS = 11;

/** How well each possible card's number fits what is printed. */
export async function readNumbers(
  model: ort.InferenceSession,
  picture: ImageData,
  cards: IdentifyRequest['numbers'],
): Promise<{ trackId: number; read: NumberRead }[]> {
  if (cards.length === 0) return [];
  const size = REGION.width * REGION.height;
  const input = new Float32Array(cards.length * size);
  cards.forEach(({ quad }, card) => {
    input.set(contrast(warpCard(picture, quad, CARD.width, CARD.height, REGION)), card * size);
  });
  const output = await model.run({
    [model.inputNames[0]!]: new ort.Tensor('float32', input, [cards.length, 1, REGION.height, REGION.width]),
  });
  const scores = output[model.outputNames[0]!]!.data as Float32Array;
  return cards.map(({ trackId, cardIds }, card) => ({
    trackId,
    read: Object.fromEntries(
      cardIds.map((cardId) => [
        cardId,
        digitsOf(cardId).reduce((sum, digit, place) => sum + scores[(card * PLACES + place) * DIGITS + digit]!, 0),
      ]),
    ),
  }));
}

function digitsOf(cardId: string): number[] {
  const printed = cardId.slice(cardId.lastIndexOf('-') + 1);
  return [...printed.padStart(PLACES)].map((digit) => (digit === ' ' ? 10 : Number(digit)));
}

/** Grey, minus the surrounding brightness, so dark print on any colour looks alike. */
function contrast(rgba: Uint8ClampedArray): Float32Array {
  const grey = new Float32Array(REGION.width * REGION.height);
  for (let i = 0; i < grey.length; i++) {
    grey[i] = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
  }
  const surroundings = blurred(blurred(grey, REGION.width, REGION.height, 1), REGION.height, REGION.width, REGION.width);
  let energy = 0;
  for (let i = 0; i < grey.length; i++) {
    grey[i]! -= surroundings[i]!;
    energy += grey[i]! ** 2;
  }
  const scale = 1 / (Math.sqrt(energy / grey.length) + 3);
  return grey.map((value) => value * scale);
}

/** Gaussian blur along lines of `length` pixels that lie `step` apart in memory, mirrored at the ends. */
function blurred(source: Float32Array, length: number, lines: number, step: number): Float32Array {
  const reach = BLUR * 4;
  const weights = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * BLUR ** 2)));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const lineStep = step === 1 ? length : 1;
  const out = new Float32Array(source.length);
  for (let line = 0; line < lines; line++) {
    for (let at = 0; at < length; at++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) {
        const place = Math.abs(at + k);
        const mirrored = place < length ? place : 2 * (length - 1) - place;
        sum += source[line * lineStep + mirrored * step]! * weights[k + reach]!;
      }
      out[line * lineStep + at * step] = sum / total;
    }
  }
  return out;
}
