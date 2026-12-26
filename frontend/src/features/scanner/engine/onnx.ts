import * as ort from 'onnxruntime-web/wasm';
import scriptUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

// The runtime starts its threads by loading its own script again. Bundled, that script would be our worker, and
// every thread would start another scanner, so it has to stay a separate file.
ort.env.wasm.wasmPaths = { mjs: scriptUrl, wasm: wasmUrl };
// More than one thread needs cross-origin isolation headers, which vite.config.ts sets for dev and preview.
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.ceil(navigator.hardwareConcurrency / 2)) : 1;

/** Workers are named after the page's address, because their own files live in another folder. */
export function pageUrl(path: string): string {
  return new URL(path, self.name).href;
}

export function createSession(path: string): Promise<ort.InferenceSession> {
  return ort.InferenceSession.create(pageUrl(path), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}

export { ort };
