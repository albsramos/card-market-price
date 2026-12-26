import type { Quad } from '../domain/geometry';
import type { Read } from '../domain/identity';
import type { Language } from '../domain/language';
import type { Detection } from '../domain/tracker';

/** Frames travel to the detector and back, then on to the identifier, by transfer: pixels are never copied. */
export type DetectRequest = { type: 'detect'; frame: ImageBitmap };
export type DetectReply =
  | { type: 'ready' }
  | { type: 'detected'; frame: ImageBitmap; detections: Detection[] }
  | { type: 'failed'; message: string };

export type IdentifyRequest = {
  type: 'identify';
  frame: ImageBitmap;
  language: Language;
  cards: { trackId: number; quad: Quad }[];
};
export type IdentifyReply =
  | { type: 'ready' }
  | { type: 'identified'; reads: { trackId: number; read: Read }[] }
  | { type: 'failed'; message: string };
