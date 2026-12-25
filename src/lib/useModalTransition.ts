import { useEffect, useState } from 'react';

const DEFAULT_EXIT_MS = 190;

/**
 * Keeps a modal mounted briefly after `open` flips to `false` so CSS exit
 * animations can play smoothly before unmounting.
 */
export function useModalTransition(
  open: boolean,
  durationMs: number = DEFAULT_EXIT_MS
): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }

    if (!mounted) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || durationMs <= 0) {
      setClosing(false);
      setMounted(false);
      return;
    }

    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, durationMs);

    return () => window.clearTimeout(timer);
  }, [durationMs, mounted, open]);

  return { mounted, closing };
}
