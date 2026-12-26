/** Time between the frames that are read. Enough looks at each card in a quick pan. */
const STEP_SECONDS = 0.125;
/** Long videos are read with bigger steps, so they still finish in a reasonable time. */
const MAX_FRAMES = 400;
/** A photo is shown this many times, because a second copy only counts after several frames. */
const PHOTO_FRAMES = 12;
/** Phones film in 4K, which costs a lot of memory and adds nothing at the size cards are read. */
const MAX_SIDE = 1920;
const SEEK_TIMEOUT_MS = 4000;

export type RecordedFrame = { picture: ImageBitmap; now: number; progress: number };

/** Every frame worth reading, as fast or slow as the reader asks for them. */
export async function* framesOf(file: File): AsyncGenerator<RecordedFrame> {
  if (file.type.startsWith('image/')) yield* photoFrames(file);
  else yield* videoFrames(file);
}

async function* photoFrames(file: File): AsyncGenerator<RecordedFrame> {
  const photo = await createImageBitmap(file);
  try {
    for (let i = 0; i < PHOTO_FRAMES; i++) {
      const picture = await shrink(photo, photo.width, photo.height);
      yield { picture, now: i * STEP_SECONDS * 1000, progress: i / PHOTO_FRAMES };
    }
  } finally {
    photo.close();
  }
}

async function* videoFrames(file: File): AsyncGenerator<RecordedFrame> {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    // Safari on iPhone only decodes frames after playback has been started once.
    await video.play();
    video.pause();
    const step = Math.max(STEP_SECONDS, video.duration / MAX_FRAMES);
    for (let time = 0; time < video.duration; time += step) {
      await seek(video, time);
      const picture = await shrink(video, video.videoWidth, video.videoHeight);
      yield { picture, now: time * 1000, progress: time / video.duration };
    }
  } finally {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The video stopped responding')), SEEK_TIMEOUT_MS);
    const onSeeked = () => {
      clearTimeout(timer);
      resolve();
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    video.currentTime = time;
  });
}

function shrink(source: ImageBitmapSource, width: number, height: number): Promise<ImageBitmap> {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  if (scale === 1) return createImageBitmap(source);
  return createImageBitmap(source, {
    resizeWidth: Math.round(width * scale),
    resizeHeight: Math.round(height * scale),
    resizeQuality: 'medium',
  });
}
