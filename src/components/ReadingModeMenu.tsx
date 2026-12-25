import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Contrast, RotateCcw } from 'lucide-react';
import type { PageToneAdjustments, ReadingFilter } from '../types/viewer';

interface ReadingModeMenuProps {
  readingFilter: ReadingFilter;
  toneAdjustments: PageToneAdjustments;
  onSelectReadingFilter: (filter: ReadingFilter) => void;
  onChangeToneAdjustments: (next: PageToneAdjustments) => void;
  triggerClassName?: string;
}

const FILTER_OPTIONS: ReadonlyArray<{
  id: ReadingFilter;
  label: string;
  hint: string;
  swatchClass: string;
}> = [
  {
    id: 'original',
    label: 'Original',
    hint: 'Crisp white paper',
    swatchClass: 'bg-white border-[#1a1a18]/30 dark:border-[#f2f0eb]/40',
  },
  {
    id: 'sepia',
    label: 'Sepia',
    hint: 'Warm soft contrast',
    swatchClass: 'bg-[#f4ecd8] border-[#7c6646]/50',
  },
  {
    id: 'night',
    label: 'Night Paper',
    hint: 'Dark page invert',
    swatchClass: 'bg-[#1b1b18] border-[#f2f0eb]/50',
  },
];

export function ReadingModeMenu({
  readingFilter,
  toneAdjustments,
  onSelectReadingFilter,
  onChangeToneAdjustments,
  triggerClassName = '',
}: ReadingModeMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }

    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const safeBottom =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-safe-bottom')) || 0;
      const safeRight =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-safe-right')) || 0;
      const safeLeft =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-safe-left')) || 0;
      const menuWidth = Math.min(232, vw - safeLeft - safeRight - 16);
      const left = Math.max(
        safeLeft + 8,
        Math.min(vw - safeRight - menuWidth - 8, rect.right - menuWidth)
      );
      const top = Math.max(8, Math.min(vh - safeBottom - 280, rect.bottom + 8));
      setMenuPos({ top, left });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    window.visualViewport?.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.visualViewport?.removeEventListener('resize', updatePosition);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !containerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const current = FILTER_OPTIONS.find((opt) => opt.id === readingFilter) ?? FILTER_OPTIONS[0];

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Page tone: ${current.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Page tone: ${current.label}`}
        className={triggerClassName}
      >
        <Contrast className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>

      {open && menuPos
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label="Page reading tone"
              style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}
              className="popover-panel-in fixed z-[70] w-[232px] rounded-2xl bg-[#fbfaf7]/96 p-2 shadow-[0_18px_48px_rgba(26,26,24,0.16),0_4px_14px_rgba(26,26,24,0.08)] backdrop-blur-xl dark:bg-[#1c1c19]/96 dark:shadow-[0_22px_54px_rgba(0,0,0,0.62),0_4px_16px_rgba(0,0,0,0.35)]"
            >
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-[0.1em] uppercase text-[#6e6d66] dark:text-[#9c9a92]">
                Page Tone
              </p>
              {FILTER_OPTIONS.map((option) => {
                const active = readingFilter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      onSelectReadingFilter(option.id);
                      setOpen(false);
                    }}
                    className={`flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-[#242421] transition-all duration-150 hover:bg-[#1a1a18]/[0.06] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.08] dark:focus-visible:ring-[#f2f0eb]/25 ${
                      active ? 'bg-[#1a1a18]/[0.06] dark:bg-[#f2f0eb]/[0.09]' : 'bg-transparent'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`h-4 w-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)] ${option.swatchClass}`}
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium">
                          {option.label}
                        </span>
                        <span className="block text-[11px] text-[#6e6d66] dark:text-[#9c9a92]">
                          {option.hint}
                        </span>
                      </span>
                    </span>
                    {active ? (
                      <Check className="h-4 w-4 shrink-0 text-[#1a1a18] dark:text-[#5de8e0]" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}

              <div
                aria-hidden="true"
                className="mx-2 my-2 h-px bg-[#1a1a18]/[0.08] dark:bg-[#f2f0eb]/[0.09]"
              />

              <div className="space-y-2.5 px-2.5 pt-0.5 pb-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold tracking-[0.1em] uppercase text-[#6e6d66] dark:text-[#9c9a92]">
                    Fine Tune
                  </p>
                  {toneAdjustments.brightness !== 100 || toneAdjustments.warmth !== 0 ? (
                    <button
                      type="button"
                      onClick={() => onChangeToneAdjustments({ brightness: 100, warmth: 0 })}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#1a1a18]/[0.06] px-2 py-0.5 text-[10px] font-semibold text-[#242421] transition-colors hover:bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.09] dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.16]"
                    >
                      <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  ) : null}
                </div>

                <label className="block">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#242421] dark:text-[#eae8e1]">
                    <span>Brightness</span>
                    <span className="font-mono-tabular text-[10.5px] text-[#6e6d66] dark:text-[#9c9a92]">
                      {toneAdjustments.brightness}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={125}
                    step={1}
                    value={toneAdjustments.brightness}
                    onChange={(e) =>
                      onChangeToneAdjustments({
                        ...toneAdjustments,
                        brightness: Number(e.target.value),
                      })
                    }
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#1a1a18]/[0.12] accent-[#1a1a18] dark:bg-[#f2f0eb]/[0.16] dark:accent-[#f2f0eb]"
                  />
                </label>

                <label className="block">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#242421] dark:text-[#eae8e1]">
                    <span>Warmth</span>
                    <span className="font-mono-tabular text-[10.5px] text-[#6e6d66] dark:text-[#9c9a92]">
                      {toneAdjustments.warmth}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={toneAdjustments.warmth}
                    onChange={(e) =>
                      onChangeToneAdjustments({
                        ...toneAdjustments,
                        warmth: Number(e.target.value),
                      })
                    }
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-gradient-to-r from-[#1a1a18]/[0.12] to-[#d97706]/60 accent-[#d97706] dark:from-[#f2f0eb]/[0.16] dark:to-[#f59e0b]/70 dark:accent-[#f59e0b]"
                  />
                </label>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
