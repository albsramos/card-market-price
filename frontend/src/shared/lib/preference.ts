import { useSyncExternalStore } from 'react';

/** A setting kept in localStorage and shared by every component that reads it. */
export function createPreference<Value extends string>(key: string, allowed: readonly Value[], fallback: Value) {
  const listeners = new Set<() => void>();
  const read = (): Value => allowed.find((value) => value === localStorage.getItem(key)) ?? fallback;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const write = (value: Value) => {
    localStorage.setItem(key, value);
    listeners.forEach((listener) => listener());
  };
  return function usePreference() {
    return [useSyncExternalStore(subscribe, read), write] as const;
  };
}
