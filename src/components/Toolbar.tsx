import { useEffect, useState, type FormEvent, type RefObject } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileText,
  Home,
  Maximize2,
  Monitor,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import type {
  FitMode,
  PageLayoutMode,
  PageToneAdjustments,
  ReadingFilter,
  ThemePreference,
} from '../types/viewer';
import type { DailyReadingStats } from '../lib/readingStats';
import { MoreActionsMenu } from './MoreActionsMenu';
import { PWAInstallButton } from './PWAInstallButton';
import { ReadingModeMenu } from './ReadingModeMenu';

interface OpenTabSummary {
  id: string;
  fileName: string;
  currentPage: number;
  numPages: number;
}

interface ToolbarProps {
  fileName: string;
  currentPage: number;
  numPages: number;
  scrollProgress: number;
  fitMode: FitMode;
  layoutMode: PageLayoutMode;
  sidebarOpen: boolean;
  mobileSearchOpen: boolean;
  searchQueryInput: string;
  searchStatus: string;
  hasSearchResults: boolean;
  isDark: boolean;
  themePref: ThemePreference;
  isPrinting: boolean;
  isExporting: boolean;
  hasHighlights: boolean;
  hasAnnotations: boolean;
  hasBookmarksOrHighlights: boolean;
  canUndoAnnotation: boolean;
  eraserMode: boolean;
  drawMode: boolean;
  textMode: boolean;
  shapeMode: boolean;
  stickyNoteMode: boolean;
  placingSignature: boolean;
  readAloudOpen: boolean;
  autoScrollOpen: boolean;
  readingStats?: DailyReadingStats;
  readingStatsSummary?: string;
  onCycleReadingGoal?: () => void;
  isCurrentPageBookmarked: boolean;
  readingFilter: ReadingFilter;
  toneAdjustments: PageToneAdjustments;
  focusMode: boolean;
  openTabs: OpenTabSummary[];
  activeTabId: string | null;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onToggleSidebar: () => void;
  onToggleMobileSearch: () => void;
  onChooseFile: () => void;
  onGoToPage: (page: number) => void;
  onSelectFitMode: (mode: 'width' | 'screen') => void;
  onSelectLayoutMode: (mode: PageLayoutMode) => void;
  onOpenPageGrid: () => void;
  onToggleReadAloud: () => void;
  onToggleAutoScroll: () => void;
  onOpenProtectPdf: () => void;
  onOpenImagesToPdf: () => void;
  onOpenScanDocument: () => void;
  onOpenExportOptions: () => void;
  onExportMarkdown: () => void;
  onRenamePdf: () => void;
  onSearchInputChange: (val: string) => void;
  onSearchSubmit: () => void;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onPrint: () => void;
  onSharePdf: () => void;
  onExportPdf: () => void;
  onToggleTheme: () => void;
  onToggleFocusMode: () => void;
  onGoHome: () => void;
  onToggleEraserMode: () => void;
  onToggleDrawMode: () => void;
  onToggleShapeMode: () => void;
  onToggleStickyNoteMode: () => void;
  onToggleTextMode: () => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onOpenSignatureModal: () => void;
  onUndoAnnotation: () => void;
  onToggleBookmark: () => void;
  onSelectReadingFilter: (filter: ReadingFilter) => void;
  onChangeToneAdjustments: (next: PageToneAdjustments) => void;
  onSelectOpenTab: (tabId: string) => void;
  onCloseOpenTab: (tabId: string) => void;
  className?: string;
}

export function Toolbar({
  fileName,
  currentPage,
  numPages,
  scrollProgress,
  fitMode,
  layoutMode,
  sidebarOpen,
  mobileSearchOpen,
  searchQueryInput,
  searchStatus,
  hasSearchResults,
  isDark,
  themePref,
  isPrinting,
  isExporting,
  hasHighlights,
  hasAnnotations,
  hasBookmarksOrHighlights,
  canUndoAnnotation,
  eraserMode,
  drawMode,
  textMode,
  shapeMode,
  stickyNoteMode,
  placingSignature,
  readAloudOpen,
  autoScrollOpen,
  readingStats,
  readingStatsSummary,
  onCycleReadingGoal,
  isCurrentPageBookmarked,
  readingFilter,
  toneAdjustments,
  focusMode,
  openTabs,
  activeTabId,
  searchInputRef,
  onToggleSidebar,
  onToggleMobileSearch,
  onChooseFile,
  onGoToPage,
  onSelectFitMode,
  onSelectLayoutMode,
  onOpenPageGrid,
  onToggleReadAloud,
  onToggleAutoScroll,
  onOpenProtectPdf,
  onOpenImagesToPdf,
  onOpenScanDocument,
  onOpenExportOptions,
  onExportMarkdown,
  onRenamePdf,
  onSearchInputChange,
  onSearchSubmit,
  onPrevMatch,
  onNextMatch,
  onPrint,
  onSharePdf,
  onExportPdf,
  onToggleTheme,
  onToggleFocusMode,
  onGoHome,
  onToggleEraserMode,
  onToggleDrawMode,
  onToggleShapeMode,
  onToggleStickyNoteMode,
  onToggleTextMode,
  onRotateLeft,
  onRotateRight,
  onOpenSignatureModal,
  onUndoAnnotation,
  onToggleBookmark,
  onSelectReadingFilter,
  onChangeToneAdjustments,
  onSelectOpenTab,
  onCloseOpenTab,
  className = '',
}: ToolbarProps) {
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [editingPage, setEditingPage] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [searchMounted, setSearchMounted] = useState(mobileSearchOpen);
  const [searchClosing, setSearchClosing] = useState(false);

  useEffect(() => {
    if (mobileSearchOpen) {
      setSearchMounted(true);
      setSearchClosing(false);
      return;
    }
    if (!searchMounted) return;
    setSearchClosing(true);
    const timer = window.setTimeout(() => {
      setSearchMounted(false);
      setSearchClosing(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [mobileSearchOpen, searchMounted]);

  useEffect(() => {
    if (!editingPage) {
      setPageInput(String(currentPage));
    }
  }, [currentPage, editingPage]);

  const commitPageInput = () => {
    setEditingPage(false);
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      onGoToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const handleSearchFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearchSubmit();
  };

  const btnBase =
    'inline-flex h-8 shrink-0 items-center justify-center rounded-lg bg-transparent px-2.5 text-[12px] font-medium text-[#242421] whitespace-nowrap transition-colors hover:bg-[#1a1a18]/[0.06] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.08] dark:focus-visible:ring-[#f2f0eb]/25 cursor-pointer sm:h-9';

  const iconBtnBase =
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-transparent text-[#242421] whitespace-nowrap transition-colors hover:bg-[#1a1a18]/[0.06] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.08] dark:focus-visible:ring-[#f2f0eb]/25 cursor-pointer sm:h-9 sm:w-9';

  const clampedProgress = Math.min(1, Math.max(0, scrollProgress));
  const progressPercent = Math.round(clampedProgress * 100);
  const isScrolled = clampedProgress > 0.008;

  const progressTrackClass =
    readingFilter === 'night'
      ? 'bg-[#16181a]/75'
      : readingFilter === 'sepia'
        ? 'bg-[#efe3c8]/75'
        : isDark
          ? 'bg-[#141412]/75'
          : 'bg-[#f4f1ec]/75';

  const primaryBarGlassClass =
    readingFilter === 'night'
      ? isScrolled
        ? 'border-[#f2f0eb]/[0.14] bg-[#16181a]/82 shadow-[0_12px_30px_-10px_rgba(0,0,0,0.58),0_2px_8px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-2xl backdrop-saturate-[185%]'
        : 'border-[#f2f0eb]/[0.1] bg-[#16181a]/68 shadow-[0_6px_20px_-8px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl backdrop-saturate-[160%]'
      : readingFilter === 'sepia'
        ? isScrolled
          ? 'border-[#6e5534]/[0.22] bg-[#f4ead5]/86 shadow-[0_12px_28px_-10px_rgba(61,47,28,0.18),0_2px_8px_rgba(61,47,28,0.08),inset_0_1px_0_rgba(255,252,244,0.8)] backdrop-blur-2xl backdrop-saturate-[180%]'
          : 'border-[#6e5534]/[0.15] bg-[#f4ead5]/72 shadow-[0_6px_18px_-8px_rgba(61,47,28,0.1),inset_0_1px_0_rgba(255,252,244,0.68)] backdrop-blur-xl backdrop-saturate-[155%]'
        : isDark
          ? isScrolled
            ? 'border-[#f2f0eb]/[0.14] bg-[#191916]/82 shadow-[0_12px_30px_-10px_rgba(0,0,0,0.58),0_2px_8px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-2xl backdrop-saturate-[185%]'
            : 'border-[#f2f0eb]/[0.1] bg-[#191916]/68 shadow-[0_6px_20px_-8px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl backdrop-saturate-[160%]'
          : isScrolled
            ? 'border-[#1a1a18]/[0.12] bg-[#fbfaf7]/84 shadow-[0_12px_30px_-10px_rgba(26,26,24,0.14),0_2px_8px_rgba(26,26,24,0.06),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-2xl backdrop-saturate-[185%]'
            : 'border-[#1a1a18]/[0.08] bg-[#fbfaf7]/70 shadow-[0_6px_20px_-8px_rgba(26,26,24,0.075),inset_0_1px_0_rgba(255,255,255,0.78)] backdrop-blur-xl backdrop-saturate-[160%]';

  const tabBarGlassClass =
    readingFilter === 'night'
      ? isScrolled
        ? 'bg-[#151719]/84 border-[#f2f0eb]/[0.14] text-[#f7f6f2] shadow-[0_12px_28px_-10px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl backdrop-saturate-[185%]'
        : 'bg-[#16181a]/74 border-[#f2f0eb]/[0.11] text-[#f7f6f2] shadow-[0_6px_18px_-8px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-xl backdrop-saturate-[160%]'
      : readingFilter === 'sepia'
        ? isScrolled
          ? 'bg-[#efe3c8]/86 border-[#6e5534]/[0.2] text-[#24190c] shadow-[0_10px_26px_-10px_rgba(61,47,28,0.16),inset_0_1px_0_rgba(255,252,244,0.65)] backdrop-blur-2xl backdrop-saturate-[180%]'
          : 'bg-[#efe3c8]/76 border-[#6e5534]/[0.15] text-[#24190c] shadow-[0_5px_16px_-8px_rgba(61,47,28,0.08),inset_0_1px_0_rgba(255,252,244,0.52)] backdrop-blur-xl backdrop-saturate-[155%]'
        : isDark
          ? isScrolled
            ? 'bg-[#141412]/84 border-[#f2f0eb]/[0.14] text-[#f7f6f2] shadow-[0_12px_28px_-10px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl backdrop-saturate-[185%]'
            : 'bg-[#141412]/74 border-[#f2f0eb]/[0.11] text-[#f7f6f2] shadow-[0_6px_18px_-8px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-xl backdrop-saturate-[160%]'
          : isScrolled
            ? 'bg-[#f8f6f2]/84 border-[#1a1a18]/[0.11] text-[#111110] shadow-[0_10px_26px_-10px_rgba(26,26,24,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl backdrop-saturate-[185%]'
            : 'bg-[#f8f6f2]/72 border-[#1a1a18]/[0.08] text-[#111110] shadow-[0_5px_16px_-8px_rgba(26,26,24,0.06),inset_0_1px_0_rgba(255,255,255,0.72)] backdrop-blur-xl backdrop-saturate-[160%]';

  const searchDrawerGlassClass =
    readingFilter === 'night'
      ? 'border-[#f2f0eb]/[0.12] bg-[#16181a]/86 shadow-[0_14px_30px_-10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)]'
      : readingFilter === 'sepia'
        ? 'border-[#6e5534]/[0.18] bg-[#f4ead5]/88 shadow-[0_12px_26px_-10px_rgba(61,47,28,0.16),inset_0_1px_0_rgba(255,252,244,0.72)]'
        : isDark
          ? 'border-[#f2f0eb]/[0.12] bg-[#191916]/86 shadow-[0_14px_30px_-10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)]'
          : 'border-[#1a1a18]/[0.1] bg-[#fbfaf7]/86 shadow-[0_12px_28px_-10px_rgba(26,26,24,0.12),inset_0_1px_0_rgba(255,255,255,0.88)]';

  const tabActiveClass =
    readingFilter === 'night'
      ? 'bg-[#f2f0eb]/[0.15] text-[#ffffff] ring-1 ring-[#7ee7df]/50 shadow-[0_1px_6px_rgba(0,0,0,0.28)]'
      : readingFilter === 'sepia'
        ? 'bg-[#fcf7eb]/94 text-[#1e1409] ring-1 ring-[#5e4426]/28 shadow-[0_1px_5px_rgba(61,47,28,0.12)]'
        : isDark
          ? 'bg-[#f2f0eb]/[0.15] text-[#ffffff] ring-1 ring-[#7ee7df]/50 shadow-[0_1px_6px_rgba(0,0,0,0.3)]'
          : 'bg-white/95 text-[#0e0e0d] ring-1 ring-[#1a1a18]/[0.15] shadow-[0_1px_6px_rgba(26,26,24,0.09)]';

  const tabInactiveClass =
    readingFilter === 'night'
      ? 'bg-transparent text-[#f0ede6]/82 hover:bg-[#f2f0eb]/[0.09] hover:text-[#ffffff]'
      : readingFilter === 'sepia'
        ? 'bg-transparent text-[#46341f]/88 hover:bg-[#3d2f1c]/[0.09] hover:text-[#1e1409]'
        : isDark
          ? 'bg-transparent text-[#eae8e1]/84 hover:bg-[#f2f0eb]/[0.09] hover:text-[#ffffff]'
          : 'bg-transparent text-[#2d2d29]/85 hover:bg-[#1a1a18]/[0.06] hover:text-[#0e0e0d]';

  const tabIconActiveClass =
    readingFilter === 'night'
      ? 'text-[#7ee7df]'
      : readingFilter === 'sepia'
        ? 'text-[#7a4f21]'
        : isDark
          ? 'text-[#7ee7df]'
          : 'text-[#1a1a18]';

  const tabDividerClass =
    readingFilter === 'night'
      ? 'bg-[#f2f0eb]/[0.18]'
      : readingFilter === 'sepia'
        ? 'bg-[#5e4426]/[0.2]'
        : isDark
          ? 'bg-[#f2f0eb]/[0.16]'
          : 'bg-[#1a1a18]/[0.12]';

  const tabActionClass =
    readingFilter === 'night'
      ? 'text-[#e5e2d8] hover:bg-[#f2f0eb]/[0.12] hover:text-[#ffffff] focus-visible:ring-[#7ee7df]/45'
      : readingFilter === 'sepia'
        ? 'text-[#46341f] hover:bg-[#3d2f1c]/[0.1] hover:text-[#1e1409] focus-visible:ring-[#5e4426]/35'
        : isDark
          ? 'text-[#e5e2d8] hover:bg-[#f2f0eb]/[0.11] hover:text-[#ffffff] focus-visible:ring-[#7ee7df]/45'
          : 'text-[#2d2d29] hover:bg-[#1a1a18]/[0.08] hover:text-[#0e0e0d] focus-visible:ring-[#1a1a18]/25';

  const tabCloseClass =
    readingFilter === 'night'
      ? 'text-[#d8d5cb]/80 hover:bg-[#f2f0eb]/[0.16] hover:text-[#ffffff] focus-visible:ring-[#7ee7df]/45'
      : readingFilter === 'sepia'
        ? 'text-[#543f26]/75 hover:bg-[#3d2f1c]/[0.12] hover:text-[#1e1409] focus-visible:ring-[#5e4426]/35'
        : isDark
          ? 'text-[#d8d5cb]/80 hover:bg-[#f2f0eb]/[0.15] hover:text-[#ffffff] focus-visible:ring-[#7ee7df]/45'
          : 'text-[#3c3c36]/75 hover:bg-[#1a1a18]/[0.1] hover:text-[#0e0e0d] focus-visible:ring-[#1a1a18]/25';

  const tabFocusRingClass =
    readingFilter === 'night'
      ? 'focus-visible:ring-[#7ee7df]/45'
      : readingFilter === 'sepia'
        ? 'focus-visible:ring-[#5e4426]/35'
        : isDark
          ? 'focus-visible:ring-[#7ee7df]/45'
          : 'focus-visible:ring-[#1a1a18]/25';

  const tabEraserActiveClass =
    readingFilter === 'night'
      ? 'text-[#f87171]'
      : readingFilter === 'sepia'
        ? 'text-[#a62626]'
        : isDark
          ? 'text-[#f87171]'
          : 'text-[#b91c1c]';

  return (
    <header
      className={`z-30 shrink-0 bg-transparent pt-[var(--app-safe-top,0px)] pl-[var(--app-safe-left,0px)] pr-[var(--app-safe-right,0px)] ${className || 'relative'}`}
    >
      {/* Document scroll progress bar at the very top */}
      <div
        role="progressbar"
        aria-label="Document reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressPercent}
        className={`h-[2px] w-full overflow-hidden backdrop-blur-md transition-colors duration-300 ${progressTrackClass}`}
      >
        <div
          style={{ transform: `scaleX(${clampedProgress})` }}
          className="h-full w-full origin-left bg-[#1a1a18]/75 transition-transform duration-150 ease-out motion-reduce:transition-none dark:bg-[#7ee7df]/85"
        />
      </div>

      {/* Primary top bar row */}
      <div className={`relative z-10 flex h-12 items-center justify-between gap-0.5 overflow-x-auto overscroll-x-contain border-b px-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden transition-[background-color,border-color,box-shadow,backdrop-filter] duration-300 ease-out sm:mx-2.5 sm:mt-1.5 sm:h-[52px] sm:gap-2 sm:rounded-2xl sm:border sm:px-3.5 lg:px-4 ${primaryBarGlassClass}`}>
        {/* Left: Brand, Home, Sidebar */}
        <div className="flex shrink-0 items-center gap-0 sm:gap-1.5">
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Still Sheet Home"
            title="Still Sheet"
            className='inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg pr-0.5 font-[Georgia,Times,serif] transition-opacity hover:opacity-85 active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 sm:pr-1 dark:text-[#f2f0eb] dark:focus-visible:ring-[#f2f0eb]/25'
          >
            {!logoError ? (
              <img
                src="/assets/stillsheet-icon.png"
                alt="Still Sheet"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-8 w-8 shrink-0 rounded-full object-cover sm:h-[38px] sm:w-[38px]"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1a1a18] text-[#f2f0eb] sm:h-[38px] sm:w-[38px]"
              >
                <FileText className="h-4 w-4" />
              </span>
            )}
            <span className="hidden text-[17px] font-bold tracking-[-0.01em] whitespace-nowrap lg:inline">
              Still Sheet
            </span>
          </button>

          <span
            aria-hidden="true"
            className="mx-0.5 hidden h-5 w-px bg-[#1a1a18]/[0.12] lg:block dark:bg-[#f2f0eb]/[0.14]"
          />

          <button
            type="button"
            onClick={onGoHome}
            aria-label="Home"
            title="Home"
            className={iconBtnBase}
          >
            <Home className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle sidebar"
            aria-expanded={sidebarOpen}
            title="Sidebar"
            className={iconBtnBase}
          >
            <PanelLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>

        {/* Center: Tablet & Desktop Page Navigation */}
        <div
          className="hidden shrink-0 items-center gap-0.5 rounded-xl bg-[#1a1a18]/[0.04] px-1 py-0.5 md:flex dark:bg-[#f2f0eb]/[0.05]"
          role="group"
          aria-label="Page navigation"
        >
          <button
            type="button"
            onClick={() => onGoToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            aria-label="Previous page"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#242421] transition-colors hover:bg-[#1a1a18]/[0.07] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.1] dark:focus-visible:ring-[#f2f0eb]/25"
          >
            <ChevronLeft className="h-[17px] w-[17px]" aria-hidden="true" />
          </button>

          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={numPages}
            value={pageInput}
            aria-label="Page number"
            onFocus={(e) => {
              setEditingPage(true);
              e.currentTarget.select();
            }}
            onChange={(e) => setPageInput(e.target.value)}
            onBlur={commitPageInput}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setEditingPage(false);
                setPageInput(String(currentPage));
                e.currentTarget.blur();
              }
            }}
            className="font-mono-tabular h-7 w-11 [appearance:textfield] rounded-md bg-transparent px-1 text-center text-[13px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.06] focus-visible:bg-[#ffffff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.08] dark:focus-visible:bg-[#232320] dark:focus-visible:ring-[#f2f0eb]/25 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />

          <span className="font-mono-tabular pr-1 text-xs whitespace-nowrap text-[#6e6d66] dark:text-[#9c9a92]">
            / {numPages}
          </span>

          <button
            type="button"
            onClick={() => onGoToPage(currentPage + 1)}
            disabled={currentPage >= numPages}
            aria-label="Next page"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#242421] transition-colors hover:bg-[#1a1a18]/[0.07] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.1] dark:focus-visible:ring-[#f2f0eb]/25"
          >
            <ChevronRight className="h-[17px] w-[17px]" aria-hidden="true" />
          </button>
        </div>

        {/* Right: Neatly ordered, always-visible Reading Controls */}
        <div className="flex shrink-0 items-center gap-0 sm:gap-1">
          {/* Desktop inline search */}
          <div className="hidden items-center gap-1 xl:flex">
            <form onSubmit={handleSearchFormSubmit} className="flex items-center gap-1">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6e6d66] dark:text-[#9c9a92]"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQueryInput}
                  onChange={(e) => onSearchInputChange(e.target.value)}
                  placeholder="Search PDF…"
                  aria-label="Search text"
                  className="h-8 w-[164px] rounded-lg bg-[#1a1a18]/[0.05] pr-2.5 pl-8 text-[12.5px] text-[#1a1a18] placeholder:text-[#6e6d66]/75 transition-colors focus-visible:bg-[#1a1a18]/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 2xl:w-[200px] dark:bg-[#f2f0eb]/[0.06] dark:text-[#f2f0eb] dark:placeholder:text-[#9c9a92]/75 dark:focus-visible:bg-[#f2f0eb]/[0.1] dark:focus-visible:ring-[#f2f0eb]/25"
                />
              </div>
              <button type="submit" className={btnBase}>
                Find
              </button>
            </form>

            {hasSearchResults ? (
              <>
                <button
                  type="button"
                  onClick={onPrevMatch}
                  aria-label="Previous match"
                  className={iconBtnBase}
                >
                  <ChevronLeft className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onNextMatch}
                  aria-label="Next match"
                  className={iconBtnBase}
                >
                  <ChevronRight className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              </>
            ) : null}

            {searchStatus ? (
              <span
                aria-live="polite"
                className="font-mono-tabular px-1 text-[11px] whitespace-nowrap text-[#6e6d66] dark:text-[#9c9a92]"
              >
                {searchStatus}
              </span>
            ) : null}
          </div>

          {/* 1. Search (always visible on mobile & tablet) */}
          <button
            type="button"
            onClick={onToggleMobileSearch}
            aria-label="Search document"
            aria-expanded={mobileSearchOpen}
            title="Search"
            className={`${iconBtnBase} ${
              mobileSearchOpen ? 'bg-[#1a1a18]/[0.09] dark:bg-[#f2f0eb]/[0.12]' : ''
            } xl:hidden`}
          >
            <Search className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          {/* 2. Bookmark current page */}
          <button
            type="button"
            onClick={onToggleBookmark}
            aria-label={
              isCurrentPageBookmarked
                ? `Remove bookmark on page ${currentPage}`
                : `Bookmark page ${currentPage}`
            }
            aria-pressed={isCurrentPageBookmarked}
            title={
              isCurrentPageBookmarked
                ? `Remove bookmark on page ${currentPage} (B)`
                : `Bookmark page ${currentPage} (B)`
            }
            className={iconBtnBase}
          >
            <Bookmark
              className={`h-[18px] w-[18px] ${
                isCurrentPageBookmarked ? 'fill-current text-[#1a1a18] dark:text-[#7ee7df]' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {/* Contextual Undo & Erase (sm+ inline; mobile shown in tabs bar right side so header never clips) */}
          {canUndoAnnotation ? (
            <button
              type="button"
              onClick={onUndoAnnotation}
              aria-label="Undo last annotation"
              title="Undo annotation (Ctrl+Z)"
              className={`${iconBtnBase} hidden sm:inline-flex`}
            >
              <Undo2 className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          ) : null}

          {hasAnnotations || eraserMode ? (
            <button
              type="button"
              onClick={onToggleEraserMode}
              aria-label={eraserMode ? 'Exit erase mode' : 'Erase highlights, ink, or signatures'}
              aria-pressed={eraserMode}
              title={
                eraserMode
                  ? 'Exit erase mode (Esc)'
                  : 'Erase mode (tap highlight, ink, or signature to remove)'
              }
              className={`${iconBtnBase} hidden sm:inline-flex ${
                eraserMode ? 'text-[#b91c1c] dark:text-[#f87171]' : ''
              }`}
            >
              <Eraser className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          ) : null}

          <PWAInstallButton variant="toolbar" />

          <span
            aria-hidden="true"
            className="mx-0.5 hidden h-5 w-px bg-[#1a1a18]/[0.12] sm:block dark:bg-[#f2f0eb]/[0.14]"
          />

          {/* 3. Reading Tone */}
          <ReadingModeMenu
            readingFilter={readingFilter}
            toneAdjustments={toneAdjustments}
            onSelectReadingFilter={onSelectReadingFilter}
            onChangeToneAdjustments={onChangeToneAdjustments}
            triggerClassName={iconBtnBase}
          />

          {/* 4. Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              themePref === 'light'
                ? 'Theme Toggle: Light theme active. Switch to dark theme.'
                : themePref === 'dark'
                  ? 'Theme Toggle: Dark theme active. Switch to system theme.'
                  : `Theme Toggle: System theme active (${isDark ? 'dark' : 'light'}). Switch to light theme.`
            }
            title={
              themePref === 'light'
                ? 'Theme: Light (switch to Dark)'
                : themePref === 'dark'
                  ? 'Theme: Dark (switch to System)'
                  : 'Theme: System (switch to Light)'
            }
            className={iconBtnBase}
          >
            {themePref === 'light' ? (
              <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : themePref === 'dark' ? (
              <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Monitor className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </button>

          {/* 5. Fullscreen Toggle */}
          <button
            type="button"
            onClick={onToggleFocusMode}
            aria-label={focusMode ? 'Exit fullscreen reader mode' : 'Enter distraction-free fullscreen mode'}
            aria-pressed={focusMode}
            title="Distraction-free fullscreen mode (F)"
            className={iconBtnBase}
          >
            <Maximize2 className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>

          {/* 6. More Options (3-dot popup) */}
          <MoreActionsMenu
            fitMode={fitMode}
            layoutMode={layoutMode}
            numPages={numPages}
            drawMode={drawMode}
            textMode={textMode}
            shapeMode={shapeMode}
            stickyNoteMode={stickyNoteMode}
            placingSignature={placingSignature}
            readAloudOpen={readAloudOpen}
            autoScrollOpen={autoScrollOpen}
            readingStats={readingStats}
            readingStatsSummary={readingStatsSummary}
            onCycleReadingGoal={onCycleReadingGoal}
            isExporting={isExporting}
            isPrinting={isPrinting}
            hasAnnotations={hasAnnotations}
            hasHighlights={hasHighlights}
            hasBookmarksOrHighlights={hasBookmarksOrHighlights}
            triggerClassName={iconBtnBase}
            onSelectFitMode={onSelectFitMode}
            onSelectLayoutMode={onSelectLayoutMode}
            onOpenPageGrid={onOpenPageGrid}
            onToggleReadAloud={onToggleReadAloud}
            onToggleAutoScroll={onToggleAutoScroll}
            onOpenProtectPdf={onOpenProtectPdf}
            onOpenImagesToPdf={onOpenImagesToPdf}
            onOpenScanDocument={onOpenScanDocument}
            onOpenExportOptions={onOpenExportOptions}
            onExportMarkdown={onExportMarkdown}
            onRenamePdf={onRenamePdf}
            onRotateLeft={onRotateLeft}
            onRotateRight={onRotateRight}
            onToggleDrawMode={onToggleDrawMode}
            onToggleShapeMode={onToggleShapeMode}
            onToggleStickyNoteMode={onToggleStickyNoteMode}
            onToggleTextMode={onToggleTextMode}
            onOpenSignatureModal={onOpenSignatureModal}
            onSharePdf={onSharePdf}
            onExportPdf={onExportPdf}
            onPrint={onPrint}
          />
        </div>
      </div>

      {/* Open PDFs Quick Switcher Tabs */}
      <div
        role="tablist"
        aria-label="Open PDF documents"
        className={`relative flex h-10 items-center justify-between gap-2 border-b px-2.5 transition-[background-color,border-color,box-shadow,backdrop-filter] duration-300 ease-out sm:mx-2.5 sm:mt-1 sm:rounded-xl sm:border sm:px-3.5 ${tabBarGlassClass}`}
      >
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1">
          {(openTabs.length > 0
            ? openTabs
            : [{ id: activeTabId ?? fileName, fileName, currentPage, numPages }]
          ).map((tab) => {
            const isActive = tab.id === activeTabId || openTabs.length === 0;
            return (
              <div
                key={tab.id}
                className={`group inline-flex h-[30px] shrink-0 items-center rounded-lg pl-0.5 pr-1 transition-all duration-150 ${
                  isActive ? tabActiveClass : tabInactiveClass
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  title={`${tab.fileName} (Page ${tab.currentPage} of ${tab.numPages})`}
                  onClick={() => onSelectOpenTab(tab.id)}
                  className={`inline-flex h-full max-w-[164px] cursor-pointer items-center gap-1.5 rounded-l-md bg-transparent pl-2 pr-1 text-left text-[12px] tracking-[-0.01em] active:opacity-75 sm:max-w-[248px] focus-visible:outline-none focus-visible:ring-2 ${
                    isActive ? 'font-bold' : 'font-semibold'
                  } ${tabFocusRingClass}`}
                >
                  <FileText
                    className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                      isActive ? tabIconActiveClass : 'opacity-75'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{tab.fileName}</span>
                  {isActive && tab.numPages > 0 ? (
                    <span className="font-mono-tabular hidden shrink-0 text-[10px] font-bold tracking-[0.02em] opacity-65 sm:inline">
                      {tab.currentPage}/{tab.numPages}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => onCloseOpenTab(tab.id)}
                  aria-label={`Close ${tab.fileName}`}
                  title={`Close ${tab.fileName}`}
                  className={`inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md bg-transparent transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 ${tabCloseClass}`}
                >
                  <X className="h-3 w-3 stroke-[2.25]" aria-hidden="true" />
                </button>
              </div>
            );
          })}

          <span
            aria-hidden="true"
            className={`mx-0.5 h-4 w-px shrink-0 rounded-full ${tabDividerClass}`}
          />

          <button
            type="button"
            onClick={onChooseFile}
            aria-label="Open another PDF in a new tab"
            title="Open another PDF"
            className={`inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-transparent px-2.5 text-[11.5px] font-bold tracking-[-0.01em] transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 ${tabActionClass}`}
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.4]" aria-hidden="true" />
            <span className="hidden sm:inline">Open PDF</span>
          </button>
        </div>

        {/* Mobile contextual Undo & Erase buttons */}
        {canUndoAnnotation || hasAnnotations || eraserMode ? (
          <div className="flex shrink-0 items-center gap-0.5 sm:hidden">
            {canUndoAnnotation ? (
              <button
                type="button"
                onClick={onUndoAnnotation}
                aria-label="Undo last annotation"
                title="Undo annotation"
                className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 ${tabActionClass}`}
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
            {hasAnnotations || eraserMode ? (
              <button
                type="button"
                onClick={onToggleEraserMode}
                aria-label={eraserMode ? 'Exit erase mode' : 'Erase highlights, ink, or signatures'}
                aria-pressed={eraserMode}
                title={eraserMode ? 'Exit erase mode' : 'Erase mode'}
                className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                  eraserMode ? `${tabEraserActiveClass} ${tabFocusRingClass}` : tabActionClass
                }`}
              >
                <Eraser className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Collapsible Search Drawer for Mobile & Tablet */}
      {searchMounted ? (
        <div
          className={`flex flex-wrap items-center gap-1.5 border-b px-2.5 py-2 backdrop-blur-2xl backdrop-saturate-[185%] transition-[background-color,border-color,box-shadow] duration-300 ease-out sm:mx-2.5 sm:mt-1 sm:rounded-xl sm:border xl:hidden ${searchDrawerGlassClass} ${
            searchClosing ? 'pointer-events-none search-drawer-out' : 'search-drawer-in'
          }`}
        >
          <form onSubmit={handleSearchFormSubmit} className="flex min-w-0 flex-1 items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6e6d66] dark:text-[#9c9a92]"
                aria-hidden="true"
              />
              <input
                type="search"
                enterKeyHint="search"
                autoFocus
                value={searchQueryInput}
                onChange={(e) => onSearchInputChange(e.target.value)}
                onFocus={(e) => e.currentTarget.select()}
                placeholder="Search document…"
                aria-label="Search text"
                className="h-9 w-full rounded-lg bg-[#1a1a18]/[0.06] pr-3 pl-8 text-[13px] text-[#1a1a18] placeholder:text-[#6e6d66]/75 transition-colors focus-visible:bg-[#1a1a18]/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#9c9a92]/75 dark:focus-visible:bg-[#f2f0eb]/[0.12] dark:focus-visible:ring-[#f2f0eb]/25"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#1a1a18] px-3 text-[12px] font-medium whitespace-nowrap text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/30 dark:bg-[#f2f0eb] dark:text-[#141412] dark:focus-visible:ring-[#f2f0eb]/30"
            >
              Find
            </button>
          </form>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={onPrevMatch}
              disabled={!hasSearchResults}
              aria-label="Previous match"
              className={iconBtnBase}
            >
              <ChevronLeft className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onNextMatch}
              disabled={!hasSearchResults}
              aria-label="Next match"
              className={iconBtnBase}
            >
              <ChevronRight className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>

            {searchStatus ? (
              <span
                aria-live="polite"
                className="font-mono-tabular px-1 text-[11px] whitespace-nowrap text-[#5c5c56] dark:text-[#a3a199]"
              >
                {searchStatus}
              </span>
            ) : null}

            <button
              type="button"
              onClick={onToggleMobileSearch}
              aria-label="Close search"
              className={iconBtnBase}
            >
              <X className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </header>
  );
}
