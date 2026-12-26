import type { Quad } from '../domain/geometry';
import type { Verdict } from '../domain/identity';
import type { Signature } from '../domain/signature';
import type { Finding } from '../domain/scanLog';
import { Tracker } from '../domain/tracker';
import { openCamera, describeCameraError } from './camera';
import type { DetectReply, DetectRequest, IdentifyReply, IdentifyRequest } from './messages';

export type VisibleCard = { trackId: number; quad: Quad; verdict: Verdict };

export type ScannerState = {
  phase: 'idle' | 'starting' | 'scanning' | 'finished' | 'failed';
  error: string | null;
  frame: { width: number; height: number };
  cards: VisibleCard[];
  /** Visible cards still without an answer. */
  waitingCount: number;
  /** Every card found in this scan. Kept after the scan is finished. */
  findings: readonly Finding[];
};

const IDLE: ScannerState = {
  phase: 'idle',
  error: null,
  frame: { width: 1280, height: 720 },
  cards: [],
  waitingCount: 0,
  findings: [],
};

/** Cards read from one frame. More would hold the identifier on an old picture for too long. */
const READS_PER_FRAME = 3;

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
  private readonly signaturesSent = new Map<number, Signature>();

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
  async start(): Promise<void> {
    if (!this.video || this.state.phase === 'starting' || this.state.phase === 'scanning') return;
    this.tracker.reset();
    this.set({ ...IDLE, phase: 'starting' });
    try {
      this.stream = await openCamera(this.video);
    } catch (error) {
      this.fail(describeCameraError(error));
      return;
    }
    this.startWorkers();
  }

  /** Ends the scan and keeps what it found. */
  finish(): void {
    this.release();
    this.set({ phase: 'finished', cards: [], waitingCount: 0 });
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
    this.signaturesSent.clear();
    if (this.video) this.video.srcObject = null;
  }

  private startWorkers(): void {
    this.detector = new Worker(new URL('./detect.worker.ts', import.meta.url), { type: 'module' });
    this.identifier = new Worker(new URL('./identify.worker.ts', import.meta.url), { type: 'module' });
    this.detector.onmessage = (event: MessageEvent<DetectReply>) => this.onDetectReply(event.data);
    this.identifier.onmessage = (event: MessageEvent<IdentifyReply>) => this.onIdentifyReply(event.data);
    const onCrash = () => this.fail('The scanner could not load. Check your connection and try again.');
    this.detector.onerror = onCrash;
    this.identifier.onerror = onCrash;
  }

  private onDetectReply(reply: DetectReply): void {
    if (reply.type === 'failed') return this.fail(reply.message);
    if (reply.type === 'ready') {
      this.set({ phase: 'scanning' });
      this.requestFrame();
      return;
    }

    const now = performance.now();
    const frame = { width: reply.frame.width, height: reply.frame.height, now };
    this.tracker.update(reply.detections, frame);
    const queue = this.isIdentifierBusy ? [] : this.tracker.queue(frame, READS_PER_FRAME);
    if (queue.length > 0 && this.identifier) {
      this.isIdentifierBusy = true;
      this.signaturesSent.clear();
      for (const track of queue) this.signaturesSent.set(track.id, track.signature);
      const cards = queue.map((track) => ({ trackId: track.id, quad: track.quad }));
      const request: IdentifyRequest = { type: 'identify', frame: reply.frame, cards };
      this.identifier.postMessage(request, [reply.frame]);
    } else {
      reply.frame.close();
    }
    this.publish(frame);
    this.requestFrame();
  }

  private onIdentifyReply(reply: IdentifyReply): void {
    if (reply.type === 'failed') return this.fail(reply.message);
    this.isIdentifierBusy = false;
    if (reply.type === 'ready') return;
    const now = performance.now();
    for (const { trackId, candidates } of reply.reads) {
      const signature = this.signaturesSent.get(trackId);
      if (signature) this.tracker.addRead(trackId, candidates, signature, now);
    }
    this.publish();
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

  private publish(frame?: { width: number; height: number; now: number }): void {
    this.set({
      ...(frame && {
        frame: { width: frame.width, height: frame.height },
        waitingCount: this.tracker.waiting(frame).length,
      }),
      cards: this.stream ? this.tracker.visible.map(({ id, quad, verdict }) => ({ trackId: id, quad, verdict })) : [],
      findings: this.tracker.log.findings,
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
