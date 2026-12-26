import { useState, useSyncExternalStore } from 'react';
import type { Language } from '../domain/language';
import { ScannerEngine } from '../engine/ScannerEngine';

export function useScanner() {
  const [engine] = useState(() => new ScannerEngine());
  const state = useSyncExternalStore(engine.subscribe, engine.getState);
  return {
    ...state,
    attachVideo: engine.attach,
    attachOverlay: engine.attachOverlay,
    start: (language: Language) => void engine.start(language),
    startRecording: (language: Language, file: File) => engine.startRecording(language, file),
    setLanguage: (language: Language) => engine.setLanguage(language),
    restart: () => engine.restart(),
    finish: () => engine.finish(),
    resolve: (key: string, cardId: string) => engine.resolve(key, cardId),
    remove: (key: string) => engine.remove(key),
  };
}
