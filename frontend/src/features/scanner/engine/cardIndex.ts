import type { Candidate, Read } from '../domain/identity';
import { LANGUAGES, toCardId, type Language, type Script } from '../domain/language';

/** Lead the best script needs over the next before a picture is said to look like it. See docs/recognition.md. */
const SCRIPT_MARGIN = 0.5;

/** A reprint from a set never sold in Portuguese gives way to a card that was, unless it fits this much better. */
const REPRINT_MARGIN = 0.1;

/** Written by tools/build_index.py; see docs/recognition.md for the layout. */
type Manifest = {
  cardIds: string[];
  /** Which cards belong to which script, in the order of the classifier's rows. */
  groups: { script: Script; start: number; end: number }[];
  /** Pairs with the same picture in the same set. */
  twins: string[][];
  /** Sets that were printed in Portuguese. */
  portugueseSets: string[];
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
  private readonly classifier: Float32Array;
  private readonly projection: Int16Array;
  private readonly vectors: Int8Array;
  private readonly portugueseSets: Set<string>;

  constructor(manifest: Manifest, data: ArrayBuffer) {
    const length = manifest.cells.rows * manifest.cells.columns * manifest.patches.size;
    this.manifest = manifest;
    this.portugueseSets = new Set(manifest.portugueseSets);
    this.mean = new Float32Array(data, 0, length);
    // One row per script: a weight for each feature, then an offset.
    this.classifier = new Float32Array(data, this.mean.byteLength, manifest.groups.length * (length + 1));
    const projectionStart = this.mean.byteLength + this.classifier.byteLength;
    this.projection = new Int16Array(data, projectionStart, length * manifest.dimensions);
    this.vectors = new Int8Array(data, projectionStart + this.projection.byteLength);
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

  /**
   * `tokens` is one card's model output: a summary token, then one per patch, row by row. The card is only compared
   * with cards in the chosen language, because a Japanese card matches its English twin's picture very well.
   */
  read(tokens: Float32Array, language: Language, count: number): Read {
    const features = this.features(tokens);
    const group = this.manifest.groups.find(({ script }) => script === LANGUAGES[language].script)!;
    const nearest = this.nearest(this.fingerprint(features), group, count * 3);
    const candidates = (language === 'pt' ? this.preferPortuguese(nearest) : nearest)
      .slice(0, count)
      .map((candidate) => this.describe(candidate, language));
    return { language, looksLike: this.scriptOf(features), candidates };
  }

  private preferPortuguese(candidates: Candidate[]): Candidate[] {
    const isPortuguese = ({ cardId }: Candidate) => this.portugueseSets.has(cardId.slice(0, cardId.lastIndexOf('-')));
    const best = candidates.find(isPortuguese);
    return candidates.filter((c) => isPortuguese(c) || !best || c.score - best.score >= REPRINT_MARGIN);
  }

  /** English and Portuguese share one part of the index, with bare ids. */
  private describe({ cardId, score }: Candidate, language: Language): Candidate {
    const toOwnId = (id: string) => (language === 'pt' ? toCardId('pt', id) : id);
    const twinIds = this.manifest.twins.filter((pair) => pair.includes(cardId)).flat().filter((id) => id !== cardId);
    return { cardId: toOwnId(cardId), score, twinIds: twinIds.map(toOwnId) };
  }

  private features(tokens: Float32Array): Float32Array {
    const { patches, cells } = this.manifest;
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
    for (let i = 0; i < pooled.length; i++) pooled[i]! -= this.mean[i]!;
    return pooled;
  }

  private scriptOf(features: Float32Array): Script | null {
    const scored = this.manifest.groups
      .map((group, row) => {
        const start = row * (features.length + 1);
        let score = this.classifier[start + features.length]!;
        for (let i = 0; i < features.length; i++) score += features[i]! * this.classifier[start + i]!;
        return { group, score };
      })
      .sort((a, b) => b.score - a.score);
    return scored[0]!.score - scored[1]!.score >= SCRIPT_MARGIN ? scored[0]!.group.script : null;
  }

  private fingerprint(features: Float32Array): Float32Array {
    const { dimensions, projectionScale } = this.manifest;
    const out = new Float32Array(dimensions);
    for (let d = 0; d < dimensions; d++) {
      let sum = 0;
      const row = d * features.length;
      for (let i = 0; i < features.length; i++) sum += features[i]! * this.projection[row + i]!;
      out[d] = sum * projectionScale;
    }
    return normalise(out);
  }

  /** The closest cards, best first. Scores are cosine similarities. */
  private nearest(fingerprint: Float32Array, { start, end }: { start: number; end: number }, count: number): Candidate[] {
    const { cardIds, dimensions } = this.manifest;
    const best: { index: number; score: number }[] = [];
    for (let index = start; index < end; index++) {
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
