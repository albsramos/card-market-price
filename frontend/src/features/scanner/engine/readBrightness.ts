import type { GreyPicture } from './alignPictures';

/** Formats that start with the brightness of every pixel, one byte each. */
const BRIGHTNESS_FIRST = new Set(['I420', 'I420A', 'I422', 'I444', 'NV12']);
/** Each small pixel is the average of this many samples across and down. */
const SAMPLES = 4;
const MIN_LIKENESS = 0.9;

let buffer = new Uint8Array(0);

/**
 * A small brightness picture straight from the video's own data, about ten times faster than drawing it. Null if this
 * browser or camera stores its frames in another way. Not for use by two callers at once.
 */
export async function readBrightness(video: HTMLVideoElement, width: number, height: number): Promise<GreyPicture | null> {
  let frame: VideoFrame | null = null;
  try {
    frame = new VideoFrame(video);
    const area = frame.visibleRect;
    if (!frame.format || !BRIGHTNESS_FIRST.has(frame.format) || !area) return null;
    if (area.width !== video.videoWidth || area.height !== video.videoHeight) return null;
    if (buffer.length < frame.allocationSize()) buffer = new Uint8Array(frame.allocationSize());
    const [plane] = await frame.copyTo(buffer);
    return average(buffer, plane!, area, width, height);
  } catch (error) {
    console.warn('Reading camera frames directly does not work here', error);
    return null;
  } finally {
    frame?.close();
  }
}

function average(
  bytes: Uint8Array,
  plane: PlaneLayout,
  full: { width: number; height: number },
  width: number,
  height: number,
): GreyPicture {
  const columns = Int32Array.from({ length: width * SAMPLES }, (_, i) => ((i + 0.5) * full.width) / (width * SAMPLES));
  const data = new Float32Array(width * height);
  for (let row = 0; row < height * SAMPLES; row++) {
    const line = plane.offset + Math.floor(((row + 0.5) * full.height) / (height * SAMPLES)) * plane.stride;
    const out = Math.floor(row / SAMPLES) * width;
    for (let i = 0; i < columns.length; i++) data[out + ((i / SAMPLES) | 0)]! += bytes[line + columns[i]!]!;
  }
  for (let i = 0; i < data.length; i++) data[i]! /= SAMPLES * SAMPLES;
  return { data, width, height };
}

/** Correlation, so a different range of brightness doesn't matter. An even picture matches anything. */
export function isSamePicture({ data: a }: GreyPicture, { data: b }: GreyPicture): boolean {
  const mean = (data: Float32Array) => data.reduce((sum, value) => sum + value, 0) / data.length;
  const meanA = mean(a);
  const meanB = mean(b);
  let both = 0;
  let onlyA = 0;
  let onlyB = 0;
  for (let i = 0; i < a.length; i++) {
    both += (a[i]! - meanA) * (b[i]! - meanB);
    onlyA += (a[i]! - meanA) ** 2;
    onlyB += (b[i]! - meanB) ** 2;
  }
  if (onlyA < a.length && onlyB < b.length) return true;
  return both >= MIN_LIKENESS * Math.sqrt(onlyA * onlyB);
}
