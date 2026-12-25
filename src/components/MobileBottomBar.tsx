import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import { getFloatingGlassClasses } from '../lib/chromeTheme';
import type { ReadingFilter } from '../types/viewer';

interface MobileBottomBarProps {
  currentPage: number;
  numPages: number;
  readingFilter?: ReadingFilter;
  isDark?: boolean;
  onGoToPage: (page: number) => void;
  onOpenPageGrid: () => void;
}

export function MobileBottomBar({
  currentPage,
  numPages,
  readingFilter = 'original',
  isDark = false,
  onGoToPage,
  onOpenPageGrid,
}: MobileBottomBarProps) {
  const [editingPage, setEditingPage] = useState(false);
  const [pageInput, setPageInput] = useState(String(currentPage));
  const pageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editingPage) {
      setPageInput(String(currentPage));
    }
  }, [currentPage, editingPage]);

  const commitPage = () => {
    setEditingPage(false);
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(1, Math.min(numPages, parsed));
      setPageInput(String(clamped));
      onGoToPage(clamped);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    commitPage();
    pageInputRef.current?.blur();
  };

  const glass = getFloatingGlassClasses(readingFilter, isDark);

  const iconBtn = `inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-transparent transition-colors active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 ${glass.iconBtnHover}`;

  return (
    <nav
      aria-label="Mobile reading controls"
      className={`z-30 shrink-0 pb-[var(--app-safe-bottom,0px)] pl-[var(--app-safe-left,0px)] pr-[var(--app-safe-right,0px)] transition-[background-color,border-color,box-shadow] duration-300 ease-out md:hidden ${glass.dockSurface}`}
    >
      <div className="flex h-12 w-full items-center justify-between gap-2 px-3">
        <div className="w-9 shrink-0" aria-hidden="true" />

        {/* Centered responsive page navigation */}
        <div
          className={`flex items-center gap-0.5 rounded-xl px-1 py-0.5 ${glass.chipBg.split(' ')[0]}`}
          role="group"
          aria-label="Page navigation"
        >
          <button
            type="button"
            onClick={() => onGoToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            aria-label="Previous page"
            className={iconBtn}
          >
            <ChevronLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          <form onSubmit={handleSubmit} className="flex items-center gap-1">
            <input
              ref={pageInputRef}
              type="number"
              inputMode="numeric"
              enterKeyHint="go"
              min={1}
              max={numPages}
              value={pageInput}
              placeholder={String(currentPage)}
              aria-label="Go to page"
              title="Go to page"
              onFocus={(e) => {
                setEditingPage(true);
                e.currentTarget.select();
              }}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={commitPage}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setEditingPage(false);
                  setPageInput(String(currentPage));
                  e.currentTarget.blur();
                }
              }}
              className={`font-mono-tabular h-8 w-11 [appearance:textfield] rounded-lg bg-transparent px-1 text-center text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${glass.text} ${readingFilter === 'sepia' ? 'focus-visible:bg-[#fcf7eb]/90 focus-visible:ring-[#5e4426]/30' : readingFilter === 'night' || isDark ? 'focus-visible:bg-[#232320] focus-visible:ring-[#7ee7df]/35' : 'focus-visible:bg-white focus-visible:ring-[#1a1a18]/20'}`}
            />
            <span className={`font-mono-tabular pr-1 text-xs whitespace-nowrap ${glass.mutedText}`}>
              / {numPages}
            </span>
          </form>

          <button
            type="button"
            onClick={() => onGoToPage(currentPage + 1)}
            disabled={currentPage >= numPages}
            aria-label="Next page"
            className={iconBtn}
          >
            <ChevronRight className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenPageGrid}
          aria-label="All pages grid"
          title="All pages grid"
          className={iconBtn}
        >
          <LayoutGrid className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
