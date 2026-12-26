import { useState, useSyncExternalStore } from 'react';
import { ScannerEngine } from '../engine/ScannerEngine';

export function useScanner() {
  const [engine] = useState(() => new ScannerEngine());
  const state = useSyncExternalStore(engine.subscribe, engine.getState);
  return {
    ...state,
    attachVideo: engine.attach,
    start: () => void engine.start(),
    finish: () => engine.finish(),
    resolve: (key: string, cardId: string) => engine.resolve(key, cardId),
    remove: (key: string) => engine.remove(key),
  };
}
