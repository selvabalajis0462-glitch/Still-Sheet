import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Maximize2, Scan } from 'lucide-react';
import type { FitMode } from '../types/viewer';

interface FitModeMenuProps {
  fitMode: FitMode;
  onSelectFitMode: (mode: 'width' | 'screen') => void;
  placement?: 'bottom' | 'top';
  triggerClassName?: string;
  compact?: boolean;
}

export function FitModeMenu({
  fitMode,
  onSelectFitMode,
  placement = 'bottom',
  triggerClassName = '',
  compact = false,
}: FitModeMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }

    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 176;
      const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
      if (placement === 'top') {
        setMenuPos({ bottom: Math.max(8, window.innerHeight - rect.top + 8), left });
      } else {
        setMenuPos({ top: Math.min(window.innerHeight - 120, rect.bottom + 8), left });
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, placement]);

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

  const activeLabel = fitMode === 'screen' ? 'Fit Screen' : 'Fit Width';
  const ActiveIcon = fitMode === 'screen' ? Scan : Maximize2;

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Fit options (${fitMode === 'screen' ? 'Fit to screen' : fitMode === 'width' ? 'Fit to width' : 'Custom zoom'})`}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Fit options"
        className={triggerClassName}
      >
        <ActiveIcon className={compact ? 'h-[18px] w-[18px]' : 'h-[18px] w-[18px] xl:hidden'} aria-hidden="true" />
        {!compact ? (
          <span className="hidden items-center gap-1 xl:inline-flex">
            <span>{activeLabel}</span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        ) : null}
      </button>

      {open && menuPos
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label="Fit options"
              style={{
                left: `${menuPos.left}px`,
                ...(menuPos.top !== undefined ? { top: `${menuPos.top}px` } : {}),
                ...(menuPos.bottom !== undefined ? { bottom: `${menuPos.bottom}px` } : {}),
              }}
              className="popover-panel-in fixed z-[70] w-48 rounded-2xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-1.5 shadow-[0_18px_48px_rgba(26,26,24,0.16),0_4px_14px_rgba(26,26,24,0.08)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:shadow-[0_22px_54px_rgba(0,0,0,0.62),0_4px_16px_rgba(0,0,0,0.35)]"
            >
              <button
                type="button"
                role="menuitemradio"
                aria-checked={fitMode === 'width'}
                onClick={() => {
                  onSelectFitMode('width');
                  setOpen(false);
                }}
                className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-[#1a1a18] transition-all duration-150 hover:bg-[#1a1a18]/[0.06] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.08] dark:focus-visible:ring-[#f2f0eb]/25 ${
                  fitMode === 'width' ? 'bg-[#1a1a18]/[0.06] dark:bg-[#f2f0eb]/[0.09]' : 'bg-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Maximize2 className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                  <span>Fit to Width</span>
                </span>
                {fitMode === 'width' ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
              </button>

              <button
                type="button"
                role="menuitemradio"
                aria-checked={fitMode === 'screen'}
                onClick={() => {
                  onSelectFitMode('screen');
                  setOpen(false);
                }}
                className={`mt-0.5 flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-[#1a1a18] transition-all duration-150 hover:bg-[#1a1a18]/[0.06] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.08] dark:focus-visible:ring-[#f2f0eb]/25 ${
                  fitMode === 'screen' ? 'bg-[#1a1a18]/[0.06] dark:bg-[#f2f0eb]/[0.09]' : 'bg-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Scan className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
                  <span>Fit to Screen</span>
                </span>
                {fitMode === 'screen' ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
              </button>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
