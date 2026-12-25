import { useEffect, useRef, useState } from 'react';
import { ChevronsDown, Minus, Pause, Play, Plus, X } from 'lucide-react';
import { getFloatingGlassClasses } from '../lib/chromeTheme';
import type { ReadingFilter } from '../types/viewer';

const SPEED_OPTIONS = [0.5, 1, 1.5, 2, 3] as const;
const BASE_PX_PER_SEC = 42;

interface AutoScrollPillBarProps {
  open: boolean;
  layoutMode: 'continuous' | 'single' | 'spread';
  readingFilter?: ReadingFilter;
  isDark?: boolean;
  onClose: () => void;
}

export function AutoScrollPillBar({
  open,
  layoutMode,
  readingFilter = 'original',
  isDark = false,
  onClose,
}: AutoScrollPillBarProps) {
  const [playing, setPlaying] = useState(true);
  const [speedIndex, setSpeedIndex] = useState(1); // 1x default
  const [note, setNote] = useState('');

  const playingRef = useRef(playing);
  const speedRef = useRef<number>(SPEED_OPTIONS[speedIndex]);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const carryRef = useRef(0);

  playingRef.current = playing;
  speedRef.current = SPEED_OPTIONS[speedIndex];

  useEffect(() => {
    if (!open) {
      setPlaying(true);
      setNote('');
      return;
    }
    setPlaying(true);
    setNote(layoutMode === 'single' ? 'Switch to Continuous' : '');
  }, [layoutMode, open]);

  useEffect(() => {
    if (!open || !playing || layoutMode === 'single') {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastTsRef.current = null;
      carryRef.current = 0;
      return;
    }

    const stage = document.querySelector<HTMLElement>('.pdf-scroll-stage');
    if (!stage) return;

    const pauseOnManualInput = () => {
      if (playingRef.current) {
        setPlaying(false);
        setNote('Paused');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setPlaying((prev) => {
          const next = !prev;
          setNote(next ? '' : 'Paused');
          return next;
        });
      }
    };

    stage.addEventListener('wheel', pauseOnManualInput, { passive: true });
    stage.addEventListener('touchstart', pauseOnManualInput, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    const step = (ts: number) => {
      if (!playingRef.current) return;
      if (lastTsRef.current === null) {
        lastTsRef.current = ts;
      }
      const dt = Math.min(0.1, Math.max(0, (ts - lastTsRef.current) / 1000));
      lastTsRef.current = ts;

      const delta = BASE_PX_PER_SEC * speedRef.current * dt + carryRef.current;
      const wholePx = Math.trunc(delta);
      carryRef.current = delta - wholePx;

      if (wholePx > 0) {
        const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
        if (stage.scrollTop >= maxScroll - 1) {
          setPlaying(false);
          setNote('End of PDF');
          return;
        }
        stage.scrollTop = Math.min(maxScroll, stage.scrollTop + wholePx);
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      stage.removeEventListener('wheel', pauseOnManualInput);
      stage.removeEventListener('touchstart', pauseOnManualInput);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [layoutMode, onClose, open, playing]);

  if (!open) return null;

  const glass = getFloatingGlassClasses(readingFilter, isDark);

  const iconBtn = `inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 ${glass.iconBtnHover}`;

  const handleTogglePlay = () => {
    if (layoutMode === 'single') return;
    setPlaying((prev) => {
      const next = !prev;
      setNote(next ? '' : 'Paused');
      return next;
    });
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(3.75rem+var(--app-safe-bottom,0px))] z-40 flex justify-center px-3 md:bottom-[calc(1.25rem+var(--app-safe-bottom,0px))]">
      <div
        role="region"
        aria-label="Auto-scroll reading controls"
        className={`pointer-events-auto flex max-w-full items-center gap-1 rounded-full px-2 py-1.5 transition-[background-color,border-color,box-shadow] duration-300 popover-panel-in ${glass.surface}`}
      >
        <span
          aria-hidden="true"
          className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-full sm:inline-flex ${glass.chipBg.split(' ')[0]} ${glass.text}`}
        >
          <ChevronsDown className="h-3.5 w-3.5" />
        </span>

        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={layoutMode === 'single'}
          aria-label={playing ? 'Pause auto-scroll' : 'Resume auto-scroll'}
          title={playing ? 'Pause (Space)' : 'Resume (Space)'}
          className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all active:scale-[0.95] disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 ${glass.primaryBtn}`}
        >
          {playing && layoutMode !== 'single' ? (
            <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          ) : (
            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSpeedIndex((prev) => Math.max(0, prev - 1))}
          disabled={speedIndex === 0}
          aria-label="Slower auto-scroll"
          title="Slower"
          className={iconBtn}
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <span className={`font-mono-tabular shrink-0 min-w-[2.5rem] text-center text-[11.5px] font-semibold ${glass.text}`}>
          {SPEED_OPTIONS[speedIndex]}×
        </span>

        <button
          type="button"
          onClick={() => setSpeedIndex((prev) => Math.min(SPEED_OPTIONS.length - 1, prev + 1))}
          disabled={speedIndex === SPEED_OPTIONS.length - 1}
          aria-label="Faster auto-scroll"
          title="Faster"
          className={iconBtn}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {note ? (
          <>
            <span
              aria-hidden="true"
              className={`mx-0.5 h-4 w-px shrink-0 ${glass.divider}`}
            />
            <span className={`shrink-0 px-1 text-[11px] font-medium whitespace-nowrap ${glass.mutedText}`}>
              {note}
            </span>
          </>
        ) : null}

        <span
          aria-hidden="true"
          className={`mx-0.5 h-4 w-px shrink-0 ${glass.divider}`}
        />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close auto-scroll"
          title="Stop & close"
          className={iconBtn}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
