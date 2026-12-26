import type { Language } from '../domain/language';
import { CardIndex } from './cardIndex';
import type { IdentifyReply, IdentifyRequest } from './messages';
import { createSession, ort, pageUrl } from './onnx';
import { readNumbers } from './numberReader';
import { warpCard } from './warp';

const WIDTH = 168;
const HEIGHT = 224;
const CANDIDATES = 5;
const MEAN = [0.485, 0.456, 0.406];
const DEVIATION = [0.229, 0.224, 0.225];

const reply = (message: IdentifyReply) => self.postMessage(message);

const loaded = Promise.all([
  createSession('models/card-features.onnx'),
  CardIndex.load(pageUrl('index')),
  createSession('models/card-number.onnx'),
]);
loaded.then(
  () => reply({ type: 'ready' }),
  (error: unknown) => {
    console.error(error);
    reply({ type: 'failed', message: 'The card list could not load. Check your connection and try again.' });
  },
);

self.onmessage = async (event: MessageEvent<IdentifyRequest>) => {
  const { frame, language, cards, numbers } = event.data;
  try {
    const [model, index, numberModel] = await loaded;
    const canvas = new OffscreenCanvas(frame.width, frame.height).getContext('2d', { willReadFrequently: true })!;
    canvas.drawImage(frame, 0, 0);
    const picture = canvas.getImageData(0, 0, frame.width, frame.height);
    const reads = cards.length > 0 ? await readCards(model, index, picture, language, cards) : [];
    const numberReads = await readNumbers(numberModel, picture, numbers);
    reply({ type: 'identified', reads, numberReads });
  } catch (error) {
    console.error(error);
    reply({ type: 'failed', message: 'Card matching stopped working. Start the scanner again.' });
  } finally {
    frame.close();
  }
};

async function readCards(
  model: ort.InferenceSession,
  index: CardIndex,
  picture: ImageData,
  language: Language,
  cards: IdentifyRequest['cards'],
) {
  const input = new Float32Array(cards.length * 3 * HEIGHT * WIDTH);
  cards.forEach(({ quad }, card) => {
    writeInput(warpCard(picture, quad, WIDTH, HEIGHT), input, card);
  });
  const output = await model.run({
    [model.inputNames[0]!]: new ort.Tensor('float32', input, [cards.length, 3, HEIGHT, WIDTH]),
  });
  const { data, dims } = output[model.outputNames[0]!]!;
  const size = dims[1]! * dims[2]!;
  const tokens = data as Float32Array;
  return cards.map(({ trackId }, card) => ({
    trackId,
    read: index.read(tokens.subarray(card * size, (card + 1) * size), language, CANDIDATES),
  }));
}

function writeInput(rgba: Uint8ClampedArray, input: Float32Array, card: number): void {
  const plane = WIDTH * HEIGHT;
  const start = card * 3 * plane;
  for (let channel = 0; channel < 3; channel++) {
    for (let i = 0; i < plane; i++) {
      input[start + channel * plane + i] = (rgba[i * 4 + channel]! / 255 - MEAN[channel]!) / DEVIATION[channel]!;
    }
  }
}
