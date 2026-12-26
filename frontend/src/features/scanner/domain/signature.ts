/**
 * A signature is a tiny, lighting-normalised thumbnail of a flattened card. It is far cheaper than the neural
 * fingerprint, so it is computed for every card in every frame. It answers "have I seen this one already?",
 * never "which card is this?".
 */
export type Signature = Float32Array;

/** The same few pixels before normalising (RGBA). Shown blurred until the real picture loads. */
export type Thumbnail = Uint8ClampedArray<ArrayBuffer>;

export const SIGNATURE_WIDTH = 12;
export const SIGNATURE_HEIGHT = 16;

/** Normalises each colour channel to zero mean, then the whole vector to length 1. */
export function toSignature(rgba: Uint8ClampedArray): Signature {
  const pixels = rgba.length / 4;
  const out = new Float32Array(pixels * 3);
  let energy = 0;
  for (let channel = 0; channel < 3; channel++) {
    let mean = 0;
    for (let i = 0; i < pixels; i++) mean += rgba[i * 4 + channel]!;
    mean /= pixels;
    for (let i = 0; i < pixels; i++) {
      const value = rgba[i * 4 + channel]! - mean;
      out[i * 3 + channel] = value;
      energy += value * value;
    }
  }
  const scale = energy > 0 ? 1 / Math.sqrt(energy) : 0;
  for (let i = 0; i < out.length; i++) out[i]! *= scale;
  return out;
}

/** 1 for the same picture, around 0 for unrelated ones. */
export function similarity(a: Signature, b: Signature): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i]! * b[i]!;
  return dot;
}
