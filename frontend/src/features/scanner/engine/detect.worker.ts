import type { Quad } from '../domain/geometry';
import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH, toSignature, type Thumbnail } from '../domain/signature';
import type { Detection } from '../domain/tracker';
import type { DetectReply, DetectRequest } from './messages';
import { createSession, ort } from './onnx';
import { decodePoses } from './decodePoses';
import { sharpnessOf, warpCard } from './warp';

const INPUT = 480;
const PADDING = 114;
/** Frames are read back at this size for signatures; the identifier uses the full frame. */
const PREVIEW = 960;
const SHARPNESS_WIDTH = 96;
const SHARPNESS_HEIGHT = 128;

const reply = (message: DetectReply, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

const input = new OffscreenCanvas(INPUT, INPUT).getContext('2d', { willReadFrequently: true })!;
const preview = new OffscreenCanvas(PREVIEW, PREVIEW).getContext('2d', { willReadFrequently: true })!;
const tensorData = new Float32Array(3 * INPUT * INPUT);

const session = createSession('models/card-corners.onnx');
session.then(
  () => reply({ type: 'ready' }),
  (error: unknown) => {
    console.error(error);
    reply({ type: 'failed', message: 'The card finder could not load. Check your connection and try again.' });
  },
);

self.onmessage = async (event: MessageEvent<DetectRequest>) => {
  const { frame } = event.data;
  try {
    const detections = describe(frame, await findCards(frame));
    reply({ type: 'detected', frame, detections }, [frame]);
  } catch (error) {
    console.error(error);
    frame.close();
    reply({ type: 'failed', message: 'Card detection stopped working. Start the scanner again.' });
  }
};

async function findCards(frame: ImageBitmap): Promise<Quad[]> {
  const scale = INPUT / Math.max(frame.width, frame.height);
  input.fillStyle = `rgb(${PADDING} ${PADDING} ${PADDING})`;
  input.fillRect(0, 0, INPUT, INPUT);
  input.drawImage(frame, 0, 0, frame.width * scale, frame.height * scale);
  const { data } = input.getImageData(0, 0, INPUT, INPUT);
  const plane = INPUT * INPUT;
  for (let i = 0; i < plane; i++) {
    tensorData[i] = data[i * 4]! / 255;
    tensorData[i + plane] = data[i * 4 + 1]! / 255;
    tensorData[i + 2 * plane] = data[i * 4 + 2]! / 255;
  }
  const model = await session;
  const output = await model.run({
    [model.inputNames[0]!]: new ort.Tensor('float32', tensorData, [1, 3, INPUT, INPUT]),
  });
  const result = output[model.outputNames[0]!]!;
  return decodePoses(result.data as Float32Array, result.dims[2]!, scale);
}

function describe(frame: ImageBitmap, quads: Quad[]): Detection[] {
  if (quads.length === 0) return [];
  const scale = Math.min(1, PREVIEW / Math.max(frame.width, frame.height));
  const width = Math.round(frame.width * scale);
  const height = Math.round(frame.height * scale);
  preview.drawImage(frame, 0, 0, width, height);
  const picture = preview.getImageData(0, 0, width, height);
  return quads.map((quad) => {
    const small = quad.map(([x, y]) => [x * scale, y * scale] as const) as unknown as Quad;
    const flat = warpCard(picture, small, SHARPNESS_WIDTH, SHARPNESS_HEIGHT);
    const thumbnail = shrink(flat);
    return {
      quad,
      thumbnail,
      sharpness: sharpnessOf(flat, SHARPNESS_WIDTH, SHARPNESS_HEIGHT),
      signature: toSignature(thumbnail),
    };
  });
}

/** Averages the flat card down to signature size (both sizes divide evenly). */
function shrink(flat: Uint8ClampedArray): Thumbnail {
  const block = SHARPNESS_WIDTH / SIGNATURE_WIDTH;
  const out = new Uint8ClampedArray(SIGNATURE_WIDTH * SIGNATURE_HEIGHT * 4);
  for (let y = 0; y < SIGNATURE_HEIGHT; y++) {
    for (let x = 0; x < SIGNATURE_WIDTH; x++) {
      out[(y * SIGNATURE_WIDTH + x) * 4 + 3] = 255;
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        for (let j = 0; j < block; j++) {
          for (let i = 0; i < block; i++) {
            sum += flat[((y * block + j) * SHARPNESS_WIDTH + x * block + i) * 4 + channel]!;
          }
        }
        out[(y * SIGNATURE_WIDTH + x) * 4 + channel] = sum / (block * block);
      }
    }
  }
  return out;
}
