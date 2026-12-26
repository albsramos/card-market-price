import type { Candidate } from '../domain/identity';

/** Written by tools/build_index.py; see docs/recognition.md for the layout. */
type Manifest = {
  cardIds: string[];
  dimensions: number;
  /** The model's patch grid, and how many cells it is averaged down to. */
  patches: { rows: number; columns: number; size: number };
  cells: { rows: number; columns: number };
  projectionScale: number;
};

/** Turns model output into a fingerprint and finds the closest known cards. */
export class CardIndex {
  private readonly manifest: Manifest;
  private readonly mean: Float32Array;
  private readonly projection: Int16Array;
  private readonly vectors: Int8Array;

  constructor(manifest: Manifest, data: ArrayBuffer) {
    const length = manifest.cells.rows * manifest.cells.columns * manifest.patches.size;
    this.manifest = manifest;
    this.mean = new Float32Array(data, 0, length);
    this.projection = new Int16Array(data, length * 4, length * manifest.dimensions);
    this.vectors = new Int8Array(data, length * 4 + this.projection.byteLength);
    if (this.vectors.length !== manifest.cardIds.length * manifest.dimensions) {
      throw new Error('Card index files do not match each other');
    }
  }

  static async load(baseUrl: string): Promise<CardIndex> {
    const [manifest, data] = await Promise.all([
      fetchOk(`${baseUrl}/cards.json`).then((response) => response.json() as Promise<Manifest>),
      fetchOk(`${baseUrl}/cards.bin`).then((response) => response.arrayBuffer()),
    ]);
    return new CardIndex(manifest, data);
  }

  /** `tokens` is one card's model output: a summary token, then one per patch, row by row. */
  fingerprint(tokens: Float32Array): Float32Array {
    const { patches, cells, dimensions, projectionScale } = this.manifest;
    const pooled = new Float32Array(this.mean.length);
    for (let row = 0; row < patches.rows; row++) {
      for (let column = 0; column < patches.columns; column++) {
        const cell =
          Math.floor((row * cells.rows) / patches.rows) * cells.columns +
          Math.floor((column * cells.columns) / patches.columns);
        const from = (1 + row * patches.columns + column) * patches.size;
        for (let i = 0; i < patches.size; i++) pooled[cell * patches.size + i]! += tokens[from + i]!;
      }
    }
    // Each cell counts equally, however strong its features are.
    for (let cell = 0; cell < cells.rows * cells.columns; cell++) {
      normalise(pooled.subarray(cell * patches.size, (cell + 1) * patches.size));
    }

    const out = new Float32Array(dimensions);
    for (let d = 0; d < dimensions; d++) {
      let sum = 0;
      const row = d * pooled.length;
      for (let i = 0; i < pooled.length; i++) sum += (pooled[i]! - this.mean[i]!) * this.projection[row + i]!;
      out[d] = sum * projectionScale;
    }
    return normalise(out);
  }

  /** The closest cards, best first. Scores are cosine similarities. */
  nearest(fingerprint: Float32Array, count: number): Candidate[] {
    const { cardIds, dimensions } = this.manifest;
    const best: { index: number; score: number }[] = [];
    for (let index = 0; index < cardIds.length; index++) {
      let dot = 0;
      const from = index * dimensions;
      for (let d = 0; d < dimensions; d++) dot += fingerprint[d]! * this.vectors[from + d]!;
      const score = dot / 127;
      if (best.length === count && score <= best[count - 1]!.score) continue;
      best.push({ index, score });
      best.sort((a, b) => b.score - a.score);
      if (best.length > count) best.pop();
    }
    return best.map(({ index, score }) => ({ cardId: cardIds[index]!, score }));
  }
}

function normalise(vector: Float32Array): Float32Array {
  let energy = 0;
  for (const value of vector) energy += value * value;
  const scale = energy > 0 ? 1 / Math.sqrt(energy) : 0;
  for (let i = 0; i < vector.length; i++) vector[i]! *= scale;
  return vector;
}

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response;
}
