import { useEffect, useRef } from "react";

const DELAY_MS = 800;

/**
 * Saves a form without a button: shortly after the last change, and at once when the user leaves the
 * screen or the app. Nothing is saved while `value` is null (not complete or not valid yet) or
 * unchanged. Returns `stop`, for when the thing being edited is removed.
 */
export function useAutosave<T>(value: T | null, save: (value: T) => void): () => void {
  const now = JSON.stringify(value);
  const saved = useRef(now);
  const flush = () => {
    if (value === null || now === saved.current) return;
    saved.current = now;
    save(value);
  };
  const latest = useRef<(() => void) | null>(flush);
  const stopped = useRef(false);
  latest.current = stopped.current ? null : flush;

  // biome-ignore lint/correctness/useExhaustiveDependencies: restarts on every change
  useEffect(() => {
    const t = setTimeout(() => latest.current?.(), DELAY_MS);
    return () => clearTimeout(t);
  }, [now]);
  useEffect(() => {
    const leave = () => latest.current?.();
    document.addEventListener("visibilitychange", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      leave();
    };
  }, []);

  return () => {
    stopped.current = true;
    latest.current = null;
  };
}
