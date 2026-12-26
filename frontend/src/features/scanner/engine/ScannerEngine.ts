import type { Quad } from '../domain/geometry';
import type { Verdict } from '../domain/identity';
import type { Language } from '../domain/language';
import type { Signature } from '../domain/signature';
import type { Finding } from '../domain/scanLog';
import { isNumberWanted, Tracker, type View } from '../domain/tracker';
import { describeCameraError, openCamera } from './camera';
import type { DetectReply, DetectRequest, IdentifyReply, IdentifyRequest } from './messages';
import { framesOf, type RecordedFrame } from './recording';

export type VisibleCard = { trackId: number; quad: Quad; verdict: Verdict };

export type ScannerState = {
  phase: 'idle' | 'starting' | 'scanning' | 'reading' | 'finished' | 'failed';
  error: string | null;
  frame: { width: number; height: number };
  cards: VisibleCard[];
  /** Visible cards still without an answer. */
  waitingCount: number;
  /** How each found card looked to the camera, by card id. */
  views: ReadonlyMap<string, View>;
  /** How much of a photo or video has been read, from 0 to 1. */
  progress: number;
  /** Every card found in this scan. Kept after the scan is finished. */
  findings: readonly Finding[];
};

const IDLE: ScannerState = {
  phase: 'idle',
  error: null,
  frame: { width: 1280, height: 720 },
  cards: [],
  waitingCount: 0,
  views: new Map(),
  progress: 0,
  findings: [],
};

/** Cards read from one frame. More would hold the identifier on an old picture for too long. */
const READS_PER_FRAME = 3;
/** A recording waits for its reads, so every card in the frame can have one. */
const READS_PER_RECORDED_FRAME = 12;

/**
 * Runs the camera loop outside React. Each frame goes to the detector worker; when the identifier worker is free,
 * the same frame goes on to it with the best cards still waiting. There is no backlog of old frames: what to read
 * is decided again on every frame.
 */
export class ScannerEngine {
  private state = IDLE;
  private readonly listeners = new Set<() => void>();
  private readonly tracker = new Tracker();
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private detector: Worker | null = null;
  private identifier: Worker | null = null;
  private isIdentifierBusy = true;
  private isDetectorReady = false;
  private language: Language = 'en';
  private readonly signaturesSent = new Map<number, Signature>();
  /** The rest of the photo or video being read, instead of the camera. */
  private recording: AsyncGenerator<RecordedFrame> | null = null;
  private recordedAt = 0;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = () => this.state;

  /** Callback ref for the <video>; the returned cleanup runs on unmount. */
  readonly attach = (video: HTMLVideoElement) => {
    this.video = video;
    return () => {
      this.release();
      this.video = null;
    };
  };

  /** Starts a new scan, forgetting the last one. Must be called from a tap: browsers only show the camera prompt then. */
  async start(language: Language): Promise<void> {
    if (!this.video || this.isRunning) return;
    this.prepare(language);
    try {
      this.stream = await openCamera(this.video);
    } catch (error) {
      this.fail(describeCameraError(error));
      return;
    }
    this.startWorkers();
  }

  /** Reads a photo or video frame by frame. It takes as long as it needs, so a slow phone misses nothing. */
  startRecording(language: Language, file: File): void {
    if (this.isRunning) return;
    this.prepare(language);
    this.recording = framesOf(file);
    this.set({ phase: 'reading' });
    this.startWorkers();
  }

  private get isRunning(): boolean {
    return ['starting', 'scanning', 'reading'].includes(this.state.phase);
  }

  private prepare(language: Language): void {
    this.language = language;
    this.tracker.reset();
    this.set({ ...IDLE, phase: 'starting' });
  }

  /** Ends the scan and keeps what it found. */
  finish(): void {
    this.tracker.record();
    this.release();
    this.set({ phase: 'finished', cards: [], waitingCount: 0, findings: this.tracker.log.findings, views: this.tracker.bestViews });
  }

  /** Cards already found keep the language they were scanned in. */
  setLanguage(language: Language): void {
    this.language = language;
    this.tracker.retryUnsettled();
    this.publish();
  }

  /** Back to the start screen, to choose between the camera and a file again. */
  restart(): void {
    this.release();
    this.tracker.reset();
    this.set(IDLE);
  }

  resolve(key: string, cardId: string): void {
    this.tracker.resolve(key, cardId);
    this.publish();
  }

  remove(key: string): void {
    this.tracker.log.remove(key);
    this.publish();
  }

  private release(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.detector?.terminate();
    this.identifier?.terminate();
    this.detector = null;
    this.identifier = null;
    this.isIdentifierBusy = true;
    this.isDetectorReady = false;
    this.signaturesSent.clear();
    void this.recording?.return(undefined);
    this.recording = null;
    if (this.video) this.video.srcObject = null;
  }

  private startWorkers(): void {
    this.detector = new Worker(new URL('./detect.worker.ts', import.meta.url), { type: 'module', name: document.baseURI });
    this.identifier = new Worker(new URL('./identify.worker.ts', import.meta.url), { type: 'module', name: document.baseURI });
    this.detector.onmessage = (event: MessageEvent<DetectReply>) => this.onDetectReply(event.data);
    this.identifier.onmessage = (event: MessageEvent<IdentifyReply>) => this.onIdentifyReply(event.data);
    const onCrash = () => this.fail('The scanner could not load. Check your connection and try again.');
    this.detector.onerror = onCrash;
    this.identifier.onerror = onCrash;
  }

  private onDetectReply(reply: DetectReply): void {
    if (reply.type === 'failed') return this.fail(reply.message);
    if (reply.type === 'ready') {
      this.isDetectorReady = true;
      if (this.recording) {
        this.requestRecordedFrame();
        return;
      }
      this.set({ phase: 'scanning' });
      this.requestFrame();
      return;
    }

    const now = this.recording ? this.recordedAt : performance.now();
    const frame = { width: reply.frame.width, height: reply.frame.height, now };
    this.tracker.update(reply.detections, frame);
    const limit = this.recording ? READS_PER_RECORDED_FRAME : READS_PER_FRAME;
    const queue = this.isIdentifierBusy ? [] : this.tracker.queue(frame, limit);
    if (queue.length > 0 && this.identifier) {
      this.isIdentifierBusy = true;
      this.signaturesSent.clear();
      for (const track of queue) this.signaturesSent.set(track.id, track.signature);
      const cards = queue
        .filter((track) => !isNumberWanted(track))
        .map((track) => ({ trackId: track.id, quad: track.exactQuad }));
      const numbers = queue.flatMap((track) =>
        isNumberWanted(track) && track.verdict.kind === 'ambiguous'
          ? { trackId: track.id, quad: track.exactQuad, cardIds: track.verdict.cardIds }
          : [],
      );
      const request: IdentifyRequest = { type: 'identify', frame: reply.frame, language: this.language, cards, numbers };
      this.identifier.postMessage(request, [reply.frame]);
    } else {
      reply.frame.close();
    }
    this.publish(frame);
    if (!this.recording) this.requestFrame();
    else if (!this.isIdentifierBusy) this.requestRecordedFrame();
  }

  private onIdentifyReply(reply: IdentifyReply): void {
    if (reply.type === 'failed') return this.fail(reply.message);
    this.isIdentifierBusy = false;
    if (reply.type === 'ready') {
      if (this.recording) this.requestRecordedFrame();
      return;
    }
    const now = this.recording ? this.recordedAt : performance.now();
    for (const { trackId, read } of reply.reads) {
      const signature = this.signaturesSent.get(trackId);
      // A read that was on its way when the language changed is out of date.
      if (signature && read.language === this.language) this.tracker.addRead(trackId, read, signature, now);
    }
    for (const { trackId, read } of reply.numberReads) this.tracker.addNumberRead(trackId, read, now);
    this.publish();
    if (this.recording) this.requestRecordedFrame();
  }

  private requestFrame(): void {
    const video = this.video;
    if (!video || !this.detector) return;
    const grab = async () => {
      if (!this.detector) return;
      const frame = await createImageBitmap(video);
      const request: DetectRequest = { type: 'detect', frame };
      if (this.detector) this.detector.postMessage(request, [frame]);
      else frame.close();
    };
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(() => void grab());
    else requestAnimationFrame(() => void grab());
  }

  /** Asks for the next frame once both workers are done with the last one. */
  private requestRecordedFrame(): void {
    const { recording, detector } = this;
    if (!recording || !detector || !this.isDetectorReady || this.isIdentifierBusy) return;
    recording.next().then(
      ({ value, done }) => {
        if (recording !== this.recording) return value?.picture.close();
        if (done) return this.finish();
        this.recordedAt = value.now;
        this.set({ progress: value.progress });
        const request: DetectRequest = { type: 'detect', frame: value.picture };
        detector.postMessage(request, [value.picture]);
      },
      (error: unknown) => {
        console.error(error);
        if (recording === this.recording) this.fail('This file could not be read here. Try a photo, or another video.');
      },
    );
  }

  private publish(frame?: { width: number; height: number; now: number }): void {
    this.set({
      ...(frame && {
        frame: { width: frame.width, height: frame.height },
        waitingCount: this.tracker.waiting(frame).length,
      }),
      cards: this.detector ? this.tracker.visible.map(({ id, quad, verdict }) => ({ trackId: id, quad, verdict })) : [],
      findings: this.tracker.log.findings,
      views: this.tracker.bestViews,
    });
  }

  private fail(error: string): void {
    this.release();
    this.set({ phase: 'failed', error });
  }

  private set(change: Partial<ScannerState>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }
}
