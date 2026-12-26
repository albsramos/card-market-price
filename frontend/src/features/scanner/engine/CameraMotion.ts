import { STILL, type Affine } from '../domain/affine';
import { alignPictures, pyramidOf, type GreyPicture } from './alignPictures';

/** Longest side of the pictures that are compared. Small enough to do it for every video frame. */
const SIZE = 160;

/** Follows how the whole view moves from one video frame to the next, in pixels of the video. */
export class CameraMotion {
  private readonly canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  private last: GreyPicture[] | null = null;

  /** How the view moved since the frame before. Call it once for every frame. */
  next(video: HTMLVideoElement): Affine {
    const scale = SIZE / Math.max(video.videoWidth, video.videoHeight);
    const picture = pyramidOf(this.shrink(video, Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale)));
    const { last } = this;
    this.last = picture;
    // The phone may have been turned, which swaps width and height.
    if (last?.[0]!.width !== picture[0]!.width) return STILL;
    const motion = alignPictures(last, picture) ?? STILL;
    return [motion[0], motion[1], motion[2], motion[3], motion[4] / scale, motion[5] / scale];
  }

  reset(): void {
    this.last = null;
  }

  private shrink(video: HTMLVideoElement, width: number, height: number): GreyPicture {
    const { canvas } = this.canvas;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.canvas.drawImage(video, 0, 0, width, height);
    const rgba = this.canvas.getImageData(0, 0, width, height).data;
    const data = new Float32Array(width * height);
    for (let i = 0; i < data.length; i++) {
      data[i] = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
    }
    return { data, width, height };
  }
}
