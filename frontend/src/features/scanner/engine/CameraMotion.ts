import { STILL, type Affine } from '../domain/affine';
import { alignPictures, pyramidOf, type GreyPicture } from './alignPictures';
import { isSamePicture, readBrightness } from './readBrightness';

/** Longest side of the pictures that are compared. Small enough to do it for every video frame. */
const SIZE = 160;
/** How often the fast way to read a frame is checked against the sure way. */
const FRAMES_PER_CHECK = 90;
/** Failed checks in a row that settle it. The video may move on between the two pictures once. */
const CHECKS_TO_DISTRUST = 3;

/** Follows how the whole view moves from one video frame to the next, in pixels of the video. */
export class CameraMotion {
  private readonly canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  private last: GreyPicture[] | null = null;
  private failedChecks = 'VideoFrame' in window ? 0 : CHECKS_TO_DISTRUST;
  private framesToCheck = 0;

  /** How the view moved since the frame before. Call it once for every frame, one at a time. */
  async next(video: HTMLVideoElement): Promise<Affine> {
    const scale = SIZE / Math.max(video.videoWidth, video.videoHeight);
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    const picture = pyramidOf(await this.shrink(video, width, height));
    const { last } = this;
    this.last = picture;
    // The phone may have been turned, which swaps width and height.
    if (last?.[0]!.width !== width) return STILL;
    const motion = alignPictures(last, picture) ?? STILL;
    return [motion[0], motion[1], motion[2], motion[3], motion[4] / scale, motion[5] / scale];
  }

  reset(): void {
    this.last = null;
    this.framesToCheck = 0;
  }

  private async shrink(video: HTMLVideoElement, width: number, height: number): Promise<GreyPicture> {
    if (this.failedChecks >= CHECKS_TO_DISTRUST) return this.draw(video, width, height);
    const isCheck = this.framesToCheck-- <= 0;
    // Both take the frame that is showing now. Only the copying comes later.
    const reading = readBrightness(video, width, height);
    const drawn = isCheck || this.failedChecks > 0 ? this.draw(video, width, height) : null;
    const fast = await reading;
    if (!drawn) return fast ?? this.draw(video, width, height);
    // Some phones store the camera picture turned.
    const isFine = fast !== null && isSamePicture(fast, drawn);
    this.failedChecks = isFine ? 0 : this.failedChecks + 1;
    if (isFine) this.framesToCheck = FRAMES_PER_CHECK;
    return drawn;
  }

  /** Works everywhere, but the browser converts the whole frame to colours first. */
  private draw(video: HTMLVideoElement, width: number, height: number): GreyPicture {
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
