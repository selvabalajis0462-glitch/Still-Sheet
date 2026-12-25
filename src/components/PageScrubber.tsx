import { useState } from 'react';
import type { ReadingFilter } from '../types/viewer';

interface PageScrubberProps {
  currentPage: number;
  numPages: number;
  readingFilter?: ReadingFilter;
  onGoToPage: (page: number) => void;
}

export function PageScrubber({
  currentPage,
  numPages,
  readingFilter = 'original',
  onGoToPage,
}: PageScrubberProps) {
  const [scrubPage, setScrubPage] = useState<number | null>(null);

  if (numPages <= 1) return null;

  const displayPage = scrubPage ?? currentPage;
  const ratio = numPages > 1 ? ((displayPage - 1) / (numPages - 1)) * 100 : 0;
  const padLen = String(numPages).length < 2 ? 2 : String(numPages).length;

  const commitPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(numPages, Math.trunc(nextPage) || 1));
    setScrubPage(null);
    onGoToPage(clamped);
  };

  const glassClass =
    readingFilter === 'night'
      ? 'bg-[#16181a]/78 border-[#f2f0eb]/[0.16] text-[#f7f6f2]'
      : readingFilter === 'sepia'
        ? 'bg-[#efe3c8]/82 border-[#6e5534]/[0.22] text-[#24190c]'
        : 'bg-[#f8f6f2]/80 border-[#1a1a18]/[0.12] text-[#111110] dark:bg-[#141412]/78 dark:border-[#f2f0eb]/[0.14] dark:text-[#f7f6f2]';

  const tooltipClass =
    readingFilter === 'night'
      ? 'border-[#f2f0eb]/20 bg-[#1a1c1e]/92 text-[#ffffff]'
      : readingFilter === 'sepia'
        ? 'border-[#6e5534]/25 bg-[#fcf7eb]/94 text-[#1e1409]'
        : 'border-[#1a1a18]/15 bg-[#fbfaf7]/94 text-[#1a1a18] dark:border-[#f2f0eb]/20 dark:bg-[#1e1e1b]/92 dark:text-[#f2f0eb]';

  return (
    <div
      role="region"
      aria-label="Page scrubber"
      className={`relative z-20 -mt-9 shrink-0 border-t backdrop-blur-xl transition-colors sm:-mt-[calc(2.25rem+var(--app-safe-bottom,0px))] sm:pb-[var(--app-safe-bottom,0px)] ${glassClass}`}
    >
      <div className="flex h-9 items-center gap-3 px-3 sm:px-5">
        <span className="font-mono-tabular shrink-0 text-[11px] font-bold tracking-[0.05em] uppercase whitespace-nowrap opacity-90">
          {String(displayPage).padStart(padLen, '0')} / {String(numPages).padStart(padLen, '0')}
        </span>

        <div className="relative flex flex-1 items-center">
          {scrubPage !== null ? (
            <div
              aria-hidden="true"
              style={{ left: `clamp(28px, ${ratio}%, calc(100% - 28px))` }}
              className={`font-mono-tabular pointer-events-none absolute -top-9 z-30 -translate-x-1/2 rounded-lg border px-2 py-0.5 text-[10.5px] font-bold tracking-[0.05em] uppercase whitespace-nowrap shadow-md backdrop-blur-xl ${tooltipClass}`}
            >
              P.{scrubPage}
            </div>
          ) : null}

          <input
            type="range"
            min={1}
            max={numPages}
            step={1}
            value={displayPage}
            aria-label="Jump to page"
            aria-valuetext={`Page ${displayPage} of ${numPages}`}
            onChange={(e) => {
              const val = Number(e.target.value);
              setScrubPage(val);
              onGoToPage(val);
            }}
            onPointerUp={(e) => {
              commitPage(Number(e.currentTarget.value));
            }}
            onTouchEnd={(e) => {
              commitPage(Number(e.currentTarget.value));
            }}
            onKeyUp={(e) => {
              commitPage(Number(e.currentTarget.value));
            }}
            onBlur={() => setScrubPage(null)}
            style={{
              background: `linear-gradient(to right, currentColor ${ratio}%, transparent ${ratio}%)`,
            }}
            className="page-scrubber w-full cursor-pointer"
          />
        </div>

        <span className="font-mono-tabular hidden shrink-0 text-[11px] font-bold tracking-[0.05em] uppercase opacity-75 sm:inline">
          {Math.round((displayPage / numPages) * 100)}%
        </span>
      </div>
    </div>
  );
}
