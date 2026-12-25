import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckSquare,
  File,
  FileStack,
  FileText,
  HardDriveDownload,
  ImagePlus,
  LayoutGrid,
  List,
  Minimize2,
  Monitor,
  Moon,
  Pencil,
  Plus,
  ScanLine,
  Scissors,
  Search,
  Share2,
  Star,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getRecentProgressPercent } from '../lib/annotations';
import { isRecentDocAnnotated } from '../lib/backup';
import {
  formatFileSize,
  formatRecentTimestamp,
} from '../lib/recentDocs';
import type { RecentDocumentEntry, ThemePreference } from '../types/viewer';
import { FeatureBannerCarousel } from './FeatureBannerCarousel';
import { PWAInstallButton } from './PWAInstallButton';

type RecentSortKey = 'date' | 'name' | 'size';
type RecentSortDir = 'asc' | 'desc';
type RecentFilter = 'all' | 'pinned' | 'annotated';
type RecentViewMode = 'list' | 'grid';

const RECENT_SORT_STORAGE_KEY = 'quiet-pdf-recent-sort';
const RECENT_VIEW_STORAGE_KEY = 'still-sheet-recent-view-mode';

function loadSavedViewMode(): RecentViewMode {
  try {
    return localStorage.getItem(RECENT_VIEW_STORAGE_KEY) === 'grid' ? 'grid' : 'list';
  } catch {
    return 'list';
  }
}

function saveViewMode(mode: RecentViewMode): void {
  try {
    localStorage.setItem(RECENT_VIEW_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

function loadSavedSort(): { key: RecentSortKey; dir: RecentSortDir } {
  try {
    const raw = localStorage.getItem(RECENT_SORT_STORAGE_KEY);
    if (!raw) return { key: 'date', dir: 'desc' };
    const parsed = JSON.parse(raw) as { key?: string; dir?: string };
    const key: RecentSortKey =
      parsed.key === 'name' || parsed.key === 'size' || parsed.key === 'date'
        ? parsed.key
        : 'date';
    const dir: RecentSortDir = parsed.dir === 'asc' || parsed.dir === 'desc' ? parsed.dir : 'desc';
    return { key, dir };
  } catch {
    return { key: 'date', dir: 'desc' };
  }
}

function saveSort(key: RecentSortKey, dir: RecentSortDir): void {
  try {
    localStorage.setItem(RECENT_SORT_STORAGE_KEY, JSON.stringify({ key, dir }));
  } catch {
    // Ignore storage errors
  }
}

interface EmptyDropzoneProps {
  isDragging: boolean;
  errorMessage: string;
  isDark: boolean;
  themePref: ThemePreference;
  recentDocs: RecentDocumentEntry[];
  cachedRecentNames: Set<string>;
  recentProgressMap: Record<string, number>;
  annotatedDocKeys: Set<string>;
  coverThumbnails: Map<string, string>;
  onChooseFile: () => void;
  onOpenRecent: (entry: RecentDocumentEntry) => void;
  onTogglePinRecent: (entry: RecentDocumentEntry) => void;
  onShareRecent: (entry: RecentDocumentEntry) => void;
  onRenameRecent: (entry: RecentDocumentEntry) => void;
  onRemoveRecent: (entry: RecentDocumentEntry) => void;
  onMergeSelectedRecents?: (entries: RecentDocumentEntry[]) => void;
  onShareSelectedRecents?: (entries: RecentDocumentEntry[]) => void;
  onRemoveSelectedRecents?: (entries: RecentDocumentEntry[]) => void;
  onClearRecent: () => void;
  onOpenImagesToPdf: () => void;
  onOpenScanDocument: () => void;
  onOpenMergePdf: () => void;
  onOpenCompressPdf: () => void;
  onOpenSplitPdf: () => void;
  onOpenBackup: () => void;
  onToggleTheme: () => void;
  readingStatsSummary?: string;
  headerAction?: ReactNode;
}

export function EmptyDropzone({
  isDragging,
  errorMessage,
  isDark,
  themePref,
  recentDocs,
  recentProgressMap,
  annotatedDocKeys,
  coverThumbnails,
  onChooseFile,
  onOpenRecent,
  onTogglePinRecent,
  onShareRecent,
  onRenameRecent,
  onRemoveRecent,
  onMergeSelectedRecents,
  onShareSelectedRecents,
  onRemoveSelectedRecents,
  onClearRecent,
  onOpenImagesToPdf,
  onOpenScanDocument,
  onOpenMergePdf,
  onOpenCompressPdf,
  onOpenSplitPdf,
  onOpenBackup,
  onToggleTheme,
  readingStatsSummary,
  headerAction,
}: EmptyDropzoneProps) {
  const [logoError, setLogoError] = useState(false);
  const [recentQuery, setRecentQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<RecentFilter>('all');
  const [{ key: sortKey, dir: sortDir }, setSortState] = useState(loadSavedSort);
  const [viewMode, setViewMode] = useState<RecentViewMode>(loadSavedViewMode);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedNames, setSelectedNames] = useState<Set<string>>(() => new Set());

  const handleToggleViewMode = () => {
    const next: RecentViewMode = viewMode === 'list' ? 'grid' : 'list';
    setViewMode(next);
    saveViewMode(next);
  };

  const toggleSelectedName = (name: string) => {
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedNames(new Set());
  };

  const handleSortKeyChange = (nextKey: RecentSortKey) => {
    const nextDir: RecentSortDir = nextKey === 'name' ? 'asc' : 'desc';
    setSortState({ key: nextKey, dir: nextDir });
    saveSort(nextKey, nextDir);
  };

  const handleToggleSortDir = () => {
    const nextDir: RecentSortDir = sortDir === 'asc' ? 'desc' : 'asc';
    setSortState({ key: sortKey, dir: nextDir });
    saveSort(sortKey, nextDir);
  };

  const pinnedCount = useMemo(
    () => recentDocs.filter((entry) => Boolean(entry.pinned)).length,
    [recentDocs]
  );

  const annotatedCount = useMemo(
    () => recentDocs.filter((entry) => isRecentDocAnnotated(entry, annotatedDocKeys)).length,
    [annotatedDocKeys, recentDocs]
  );

  const lastReadDoc = useMemo(() => {
    if (recentDocs.length === 0) return null;
    return [...recentDocs].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0] ?? null;
  }, [recentDocs]);

  const trimmedRecentQuery = recentQuery.trim().toLowerCase();
  const filteredRecentDocs = useMemo(() => {
    const byFilter = recentDocs.filter((entry) => {
      if (activeFilter === 'pinned') return Boolean(entry.pinned);
      if (activeFilter === 'annotated') return isRecentDocAnnotated(entry, annotatedDocKeys);
      return true;
    });
    const matching = trimmedRecentQuery
      ? byFilter.filter((entry) => entry.name.toLowerCase().includes(trimmedRecentQuery))
      : [...byFilter];

    const multiplier = sortDir === 'asc' ? 1 : -1;
    matching.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      if (sortKey === 'name') {
        return (
          a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) *
          multiplier
        );
      }
      if (sortKey === 'size') {
        const sizeDiff = ((a.sizeBytes ?? 0) - (b.sizeBytes ?? 0)) * multiplier;
        if (sizeDiff !== 0) return sizeDiff;
        return b.lastOpenedAt - a.lastOpenedAt;
      }
      return (a.lastOpenedAt - b.lastOpenedAt) * multiplier;
    });
    return matching;
  }, [activeFilter, annotatedDocKeys, recentDocs, sortDir, sortKey, trimmedRecentQuery]);

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#f2f0eb] text-[#1a1a18] dark:bg-[#141412] dark:text-[#f2f0eb]">
      <header className="z-20 shrink-0 border-b border-[#1a1a18]/[0.08] bg-[#f2f0eb]/96 pt-[var(--app-safe-top,0px)] pl-[var(--app-safe-left,0px)] pr-[var(--app-safe-right,0px)] backdrop-blur-md dark:border-[#f2f0eb]/[0.09] dark:bg-[#141412]/96">
        <div className="flex h-12 items-center justify-between gap-2 px-3 sm:h-[52px] sm:px-4">
          <div className="inline-flex shrink-0 items-center gap-2.5 font-[Georgia,Times,serif] dark:text-[#f2f0eb]">
            {!logoError ? (
              <img
                src="/assets/stillsheet-icon.png"
                alt="Still Sheet"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-9 w-9 shrink-0 rounded-full object-cover sm:h-[38px] sm:w-[38px]"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1a1a18] text-[#f2f0eb] sm:h-[38px] sm:w-[38px]"
              >
                <FileText className="h-4 w-4" />
              </span>
            )}
            <span className="text-[19px] font-bold tracking-[-0.01em] whitespace-nowrap">
              Still Sheet
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            {headerAction}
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
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#242421] transition-colors hover:bg-[#1a1a18]/[0.07] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.09] dark:focus-visible:ring-[#f2f0eb]/25"
            >
              {themePref === 'light' ? (
                <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : themePref === 'dark' ? (
                <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Monitor className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <div className="block min-h-0 flex-1 overflow-y-auto bg-transparent pt-4 pr-[calc(0.875rem+var(--app-safe-right,0px))] pb-[calc(5.25rem+var(--app-safe-bottom,0px))] pl-[calc(0.875rem+var(--app-safe-left,0px))] sm:pt-6 sm:pr-[calc(2rem+var(--app-safe-right,0px))] sm:pb-[calc(6rem+var(--app-safe-bottom,0px))] sm:pl-[calc(2rem+var(--app-safe-left,0px))]">
        <div
          className={`mx-auto flex w-full max-w-3xl flex-col gap-5 transition-colors sm:gap-6 ${
            isDragging ? 'opacity-80' : ''
          }`}
        >
          <FeatureBannerCarousel />

          {isDragging || errorMessage ? (
            <div className="text-center">
              {isDragging ? (
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#1a1a18]/[0.08] text-[#1a1a18] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb]">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </div>
              ) : null}

              {errorMessage ? (
                <div
                  role="alert"
                  aria-live="polite"
                  className="mx-auto max-w-xl rounded-xl bg-[#b91c1c]/[0.08] px-3.5 py-2.5 text-sm font-medium text-[#b91c1c] dark:bg-[#f87171]/[0.12] dark:text-[#f87171]"
                >
                  {errorMessage}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex justify-center empty:hidden">
            <PWAInstallButton variant="dropzone" />
          </div>

          <section
            aria-label="Quick Tools"
            className="mx-auto w-full max-w-[682px]"
          >
            <div
              role="region"
              aria-label="Swipeable quick tools"
              className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pt-1.5 pb-2.5 -mt-1.5 -mb-2.5 scroll-smooth md:justify-center"
            >
              <button
                type="button"
                onClick={onOpenImagesToPdf}
                aria-label="Images to PDF"
                className="group flex h-[86px] w-[104px] shrink-0 snap-start cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#eef2ff] to-[#e0e7ff] px-1.5 py-2.5 text-center shadow-[0_3px_12px_rgba(79,70,229,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:from-[#e6ecff] hover:to-[#d5dfff] hover:shadow-[0_6px_16px_rgba(79,70,229,0.18)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4f46e5]/45 sm:h-[88px] dark:from-[#1d243f] dark:to-[#181f36] dark:shadow-[0_6px_16px_rgba(0,0,0,0.38)] dark:hover:from-[#232c4d] dark:hover:to-[#1d2642] dark:hover:shadow-[0_8px_20px_rgba(79,70,229,0.22)] dark:focus-visible:ring-[#818cf8]/50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6366f1] to-[#4338ca] text-white shadow-[0_3px_8px_rgba(79,70,229,0.3)] transition-transform duration-200 group-hover:scale-105 dark:from-[#818cf8] dark:to-[#4f46e5] dark:shadow-[0_4px_10px_rgba(99,102,241,0.34)]">
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="w-full text-[10.5px] font-semibold tracking-[-0.01em] leading-tight text-[#252b63] whitespace-nowrap sm:text-[11px] dark:text-[#e2e7ff]">
                  Images to PDF
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenScanDocument}
                aria-label="Scan Document to PDF"
                className="group flex h-[86px] w-[104px] shrink-0 snap-start cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#ecfdf5] to-[#d1fae5] px-1.5 py-2.5 text-center shadow-[0_3px_12px_rgba(5,150,105,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:from-[#e0fbf0] hover:to-[#bbf7d0] hover:shadow-[0_6px_16px_rgba(5,150,105,0.18)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#059669]/45 sm:h-[88px] dark:from-[#122e27] dark:to-[#0f2620] dark:shadow-[0_6px_16px_rgba(0,0,0,0.38)] dark:hover:from-[#16382f] dark:hover:to-[#123029] dark:hover:shadow-[0_8px_20px_rgba(16,185,129,0.2)] dark:focus-visible:ring-[#34d399]/50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#10b981] to-[#047857] text-white shadow-[0_3px_8px_rgba(5,150,105,0.3)] transition-transform duration-200 group-hover:scale-105 dark:from-[#34d399] dark:to-[#059669] dark:shadow-[0_4px_10px_rgba(16,185,129,0.32)]">
                  <ScanLine className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="w-full text-[10.5px] font-semibold tracking-[-0.01em] leading-tight text-[#0d4a37] whitespace-nowrap sm:text-[11px] dark:text-[#d1fae5]">
                  Scan to PDF
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenMergePdf}
                aria-label="Merge PDF"
                className="group flex h-[86px] w-[104px] shrink-0 snap-start cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#fff1f2] to-[#ffe4e6] px-1.5 py-2.5 text-center shadow-[0_3px_12px_rgba(225,29,72,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:from-[#ffe7ea] hover:to-[#fecdd3] hover:shadow-[0_6px_16px_rgba(225,29,72,0.18)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e11d48]/45 sm:h-[88px] dark:from-[#331620] dark:to-[#271018] dark:shadow-[0_6px_16px_rgba(0,0,0,0.38)] dark:hover:from-[#3f1c28] dark:hover:to-[#31141e] dark:hover:shadow-[0_8px_20px_rgba(244,63,94,0.2)] dark:focus-visible:ring-[#fb7185]/50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f43f5e] to-[#be123c] text-white shadow-[0_3px_8px_rgba(225,29,72,0.3)] transition-transform duration-200 group-hover:scale-105 dark:from-[#fb7185] dark:to-[#e11d48] dark:shadow-[0_4px_10px_rgba(244,63,94,0.32)]">
                  <FileStack className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="w-full text-[10.5px] font-semibold tracking-[-0.01em] leading-tight text-[#6b1428] whitespace-nowrap sm:text-[11px] dark:text-[#ffe4e6]">
                  Merge PDF
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenCompressPdf}
                aria-label="Compress PDF"
                className="group flex h-[86px] w-[104px] shrink-0 snap-start cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#ecfeff] to-[#cffafe] px-1.5 py-2.5 text-center shadow-[0_3px_12px_rgba(8,145,178,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:from-[#e0f9fc] hover:to-[#a5f3fc] hover:shadow-[0_6px_16px_rgba(8,145,178,0.18)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0891b2]/45 sm:h-[88px] dark:from-[#0e2a33] dark:to-[#0c232b] dark:shadow-[0_6px_16px_rgba(0,0,0,0.38)] dark:hover:from-[#123440] dark:hover:to-[#0f2b35] dark:hover:shadow-[0_8px_20px_rgba(6,182,212,0.2)] dark:focus-visible:ring-[#22d3ee]/50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#06b6d4] to-[#0e7490] text-white shadow-[0_3px_8px_rgba(8,145,178,0.3)] transition-transform duration-200 group-hover:scale-105 dark:from-[#22d3ee] dark:to-[#0891b2] dark:shadow-[0_4px_10px_rgba(34,211,238,0.32)]">
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="w-full text-[10.5px] font-semibold tracking-[-0.01em] leading-tight text-[#124250] whitespace-nowrap sm:text-[11px] dark:text-[#cffafe]">
                  Compress PDF
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenSplitPdf}
                aria-label="Split and Extract PDF"
                className="group flex h-[86px] w-[104px] shrink-0 snap-start cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#f5f3ff] to-[#ede9fe] px-1.5 py-2.5 text-center shadow-[0_3px_12px_rgba(124,58,237,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:from-[#ede9fe] hover:to-[#ddd6fe] hover:shadow-[0_6px_16px_rgba(124,58,237,0.18)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7c3aed]/45 sm:h-[88px] dark:from-[#241b3d] dark:to-[#1d1532] dark:shadow-[0_6px_16px_rgba(0,0,0,0.38)] dark:hover:from-[#2c214a] dark:hover:to-[#241a3d] dark:hover:shadow-[0_8px_20px_rgba(139,92,246,0.22)] dark:focus-visible:ring-[#a78bfa]/50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#8b5cf6] to-[#6d28d9] text-white shadow-[0_3px_8px_rgba(124,58,237,0.3)] transition-transform duration-200 group-hover:scale-105 dark:from-[#a78bfa] dark:to-[#7c3aed] dark:shadow-[0_4px_10px_rgba(139,92,246,0.34)]">
                  <Scissors className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="w-full text-[10.5px] font-semibold tracking-[-0.01em] leading-tight text-[#3d1d78] whitespace-nowrap sm:text-[11px] dark:text-[#ede9fe]">
                  Split &amp; Extract
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenBackup}
                aria-label="Backup and Restore"
                className="group flex h-[86px] w-[104px] shrink-0 snap-start cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#fff7ed] to-[#ffedd5] px-1.5 py-2.5 text-center shadow-[0_3px_12px_rgba(234,88,12,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:from-[#fff1df] hover:to-[#fed7aa] hover:shadow-[0_6px_16px_rgba(234,88,12,0.18)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ea580c]/45 sm:h-[88px] dark:from-[#332113] dark:to-[#291a0e] dark:shadow-[0_6px_16px_rgba(0,0,0,0.38)] dark:hover:from-[#3d2817] dark:hover:to-[#322012] dark:hover:shadow-[0_8px_20px_rgba(245,158,11,0.18)] dark:focus-visible:ring-[#fb923c]/50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f59e0b] to-[#c2410c] text-white shadow-[0_3px_8px_rgba(234,88,12,0.3)] transition-transform duration-200 group-hover:scale-105 dark:from-[#fb923c] dark:to-[#ea580c] dark:shadow-[0_4px_10px_rgba(249,115,22,0.32)]">
                  <HardDriveDownload className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="w-full text-[10.5px] font-semibold tracking-[-0.01em] leading-tight text-[#692f0c] whitespace-nowrap sm:text-[11px] dark:text-[#ffedd5]">
                  Backup
                </span>
              </button>
            </div>
          </section>

          {lastReadDoc && !recentQuery.trim() && activeFilter === 'all' ? (() => {
            const lastThumb = coverThumbnails.get(lastReadDoc.name);
            const lastProgress = getRecentProgressPercent(lastReadDoc, recentProgressMap);
            const lastSize = formatFileSize(lastReadDoc.sizeBytes);
            return (
              <section
                aria-label="Continue Reading"
                className="mx-auto w-full max-w-[440px]"
              >
                <button
                  type="button"
                  onClick={() => onOpenRecent(lastReadDoc)}
                  className="group flex w-full cursor-pointer items-center gap-2 rounded-xl border border-[#1a1a18]/[0.07] bg-white/65 px-2 py-1.5 text-left shadow-[0_3px_10px_rgba(26,26,24,0.05)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1a1a18]/[0.12] hover:bg-white/88 hover:shadow-[0_6px_16px_rgba(26,26,24,0.08)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 sm:gap-2.5 sm:px-2.5 sm:py-1.5 dark:border-[#7ee7df]/[0.14] dark:bg-[#0d191b]/72 dark:shadow-[0_4px_14px_rgba(0,0,0,0.32)] dark:hover:border-[#7ee7df]/[0.28] dark:hover:bg-[#102225]/88 dark:focus-visible:ring-[#7ee7df]/45"
                >
                  {lastThumb ? (
                    <span className="flex h-8 w-[24px] shrink-0 overflow-hidden rounded bg-white shadow-[0_2px_6px_rgba(26,26,24,0.12)] ring-1 ring-black/[0.05] dark:bg-[#232320] dark:shadow-[0_2px_8px_rgba(0,0,0,0.45)] dark:ring-white/[0.08]">
                      <img
                        src={lastThumb}
                        alt=""
                        aria-hidden="true"
                        className="h-full w-full object-cover object-top"
                      />
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-[24px] shrink-0 items-center justify-center rounded bg-[#1a1a18]/[0.06] text-[#1a1a18] dark:bg-[#7ee7df]/[0.12] dark:text-[#7ee7df]"
                    >
                      <File className="h-3.5 w-3.5" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <p className="text-[8.5px] font-semibold tracking-[0.1em] uppercase text-[#6e6d66] dark:text-[#7ee7df]/80">
                        Continue
                      </p>
                      <span aria-hidden="true" className="h-0.5 w-0.5 rounded-full bg-[#6e6d66]/45 dark:bg-[#7ee7df]/40" />
                      <p className="font-mono-tabular truncate text-[9px] text-[#6e6d66] dark:text-[#98b0ae]">
                        {lastReadDoc.numPages}p
                        {lastSize ? ` · ${lastSize}` : ''}
                        {lastProgress > 0 ? ` · ${lastProgress}%` : ''}
                      </p>
                    </div>
                    <p
                      title={lastReadDoc.name}
                      className="truncate font-[system-ui] text-[11.5px] font-semibold leading-tight text-[#1a1a18] sm:text-[12px] dark:text-[#f2f0eb]"
                    >
                      {lastReadDoc.name}
                    </p>
                    {lastProgress > 0 ? (
                      <div className="mt-1 h-[2px] w-full max-w-[120px] overflow-hidden rounded-full bg-[#1a1a18]/[0.09] dark:bg-[#7ee7df]/[0.16]">
                        <div
                          style={{ width: `${Math.min(100, lastProgress)}%` }}
                          className="h-full rounded-full bg-[#1a1a18]/80 dark:bg-[#7ee7df]"
                        />
                      </div>
                    ) : null}
                  </div>
                  <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-[#1a1a18] px-2 text-[10px] font-semibold text-[#f7f6f2] transition-all duration-150 group-hover:bg-[#2c2c28] sm:h-6.5 sm:px-2.5 dark:bg-[#7ee7df]/95 dark:text-[#041416] dark:group-hover:bg-[#7ee7df]">
                    <span>Resume</span>
                    <ArrowRight className="h-2.5 w-2.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </button>
              </section>
            );
          })() : null}

          <section
            aria-label="Recent Documents"
            className="mx-auto w-full max-w-[560px] text-left"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="shrink-0 text-[11.5px] font-semibold tracking-[0.08em] uppercase text-[#5c5c56] dark:text-[#a3a199]">
                  Recent Documents
                </h2>
                {readingStatsSummary ? (
                  <span className="font-mono-tabular truncate text-[10px] font-medium text-[#6e6d66]/85 dark:text-[#7ee7df]/75">
                    {readingStatsSummary}
                  </span>
                ) : null}
              </div>
              {recentDocs.length > 0 ? (
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                    aria-pressed={selectMode}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:focus-visible:ring-[#f2f0eb]/25 ${
                      selectMode
                        ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
                        : 'bg-transparent text-[#5c5c56] hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.09] dark:hover:text-[#f2f0eb]'
                    }`}
                  >
                    <CheckSquare className="h-3 w-3" aria-hidden="true" />
                    <span>{selectMode ? 'Done' : 'Select'}</span>
                  </button>
                  {!selectMode ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRecentQuery('');
                        onClearRecent();
                      }}
                      aria-label="Clear recent documents"
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-transparent px-2 text-[11px] font-medium text-[#5c5c56] transition-colors hover:bg-[#b91c1c]/[0.09] hover:text-[#b91c1c] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#a3a199] dark:hover:bg-[#f87171]/[0.12] dark:hover:text-[#f87171] dark:focus-visible:ring-[#f2f0eb]/25"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {selectMode ? (
              <div
                role="region"
                aria-label="Selected documents actions"
                className="mb-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#1a1a18]/[0.055] px-2.5 py-1.5 dark:bg-[#7ee7df]/[0.1]"
              >
                <span className="font-mono-tabular text-[11px] font-semibold text-[#1a1a18] dark:text-[#7ee7df]">
                  {selectedNames.size} selected
                </span>
                <div className="flex items-center gap-1">
                  {onMergeSelectedRecents ? (
                    <button
                      type="button"
                      disabled={selectedNames.size === 0}
                      onClick={() => {
                        const entries = recentDocs.filter((d) => selectedNames.has(d.name));
                        if (entries.length === 0) return;
                        onMergeSelectedRecents(entries);
                        exitSelectMode();
                      }}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-[#1a1a18] px-2.5 text-[11px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 disabled:opacity-35 dark:bg-[#7ee7df] dark:text-[#041416]"
                    >
                      <FileStack className="h-3 w-3" aria-hidden="true" />
                      <span>Merge</span>
                    </button>
                  ) : null}
                  {onShareSelectedRecents ? (
                    <button
                      type="button"
                      disabled={selectedNames.size === 0}
                      onClick={() => {
                        const entries = recentDocs.filter((d) => selectedNames.has(d.name));
                        if (entries.length === 0) return;
                        onShareSelectedRecents(entries);
                        exitSelectMode();
                      }}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-[#1a1a18]/[0.08] px-2 text-[11px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] disabled:opacity-35 dark:bg-[#f2f0eb]/[0.12] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.18]"
                    >
                      <Share2 className="h-3 w-3" aria-hidden="true" />
                      <span>Share</span>
                    </button>
                  ) : null}
                  {onRemoveSelectedRecents ? (
                    <button
                      type="button"
                      disabled={selectedNames.size === 0}
                      onClick={() => {
                        const entries = recentDocs.filter((d) => selectedNames.has(d.name));
                        if (entries.length === 0) return;
                        onRemoveSelectedRecents(entries);
                        exitSelectMode();
                      }}
                      aria-label="Delete selected documents"
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-[#b91c1c]/[0.1] text-[#b91c1c] transition-colors hover:bg-[#b91c1c]/[0.18] disabled:opacity-35 dark:bg-[#f87171]/[0.16] dark:text-[#f87171] dark:hover:bg-[#f87171]/[0.24]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="mb-2.5 flex flex-col gap-1.5 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#5c5c56] dark:text-[#a3a199]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={recentQuery}
                  onChange={(e) => setRecentQuery(e.target.value)}
                  placeholder="Search recent PDFs…"
                  aria-label="Search recent documents by file name"
                  className="h-8 w-full rounded-lg bg-[#1a1a18]/[0.05] pr-7 pl-8 text-[12.5px] text-[#1a1a18] placeholder:text-[#5c5c56]/75 transition-colors focus-visible:bg-[#1a1a18]/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.06] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/75 dark:focus-visible:bg-[#f2f0eb]/[0.1] dark:focus-visible:ring-[#f2f0eb]/25"
                />
                {recentQuery ? (
                  <button
                    type="button"
                    onClick={() => setRecentQuery('')}
                    aria-label="Clear recent search"
                    className="absolute top-1/2 right-1 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.08] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <select
                  value={sortKey}
                  onChange={(e) => handleSortKeyChange(e.target.value as RecentSortKey)}
                  aria-label="Sort recent documents by"
                  className="h-8 cursor-pointer rounded-lg bg-[#1a1a18]/[0.05] px-2.5 text-[11.5px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.06] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.1] dark:focus-visible:ring-[#f2f0eb]/25"
                >
                  <option value="date" className="bg-[#f2f0eb] text-[#1a1a18] dark:bg-[#1e1e1b] dark:text-[#f2f0eb]">
                    Date opened
                  </option>
                  <option value="name" className="bg-[#f2f0eb] text-[#1a1a18] dark:bg-[#1e1e1b] dark:text-[#f2f0eb]">
                    Name
                  </option>
                  <option value="size" className="bg-[#f2f0eb] text-[#1a1a18] dark:bg-[#1e1e1b] dark:text-[#f2f0eb]">
                    File size
                  </option>
                </select>
                <button
                  type="button"
                  onClick={handleToggleSortDir}
                  aria-label={sortDir === 'asc' ? 'Sort ascending' : 'Sort descending'}
                  title={sortDir === 'asc' ? 'Ascending (tap to reverse)' : 'Descending (tap to reverse)'}
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#1a1a18]/[0.05] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.06] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.11] dark:focus-visible:ring-[#f2f0eb]/25"
                >
                  {sortDir === 'asc' ? (
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleToggleViewMode}
                  aria-label={viewMode === 'list' ? 'Switch to cover grid view' : 'Switch to compact list view'}
                  title={viewMode === 'list' ? 'Cover grid view' : 'Compact list view'}
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#1a1a18]/[0.05] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.06] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.11] dark:focus-visible:ring-[#f2f0eb]/25"
                >
                  {viewMode === 'list' ? (
                    <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Filter Pills */}
            <div
              role="group"
              aria-label="Filter recent documents"
              className="mb-2.5 flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'all', label: 'All', count: recentDocs.length },
                  { id: 'pinned', label: 'Pinned', count: pinnedCount },
                  { id: 'annotated', label: 'Annotated', count: annotatedCount },
                ] as const
              ).map((pill) => {
                const active = activeFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveFilter(pill.id)}
                    className={`inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
                        : 'bg-[#1a1a18]/[0.05] text-[#5c5c56] hover:bg-[#1a1a18]/[0.09] hover:text-[#1a1a18] dark:bg-[#f2f0eb]/[0.07] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.12] dark:hover:text-[#f2f0eb]'
                    }`}
                  >
                    <span>{pill.label}</span>
                    {pill.count > 0 ? (
                      <span
                        className={`font-mono-tabular text-[9.5px] ${
                          active ? 'opacity-80' : 'opacity-65'
                        }`}
                      >
                        {pill.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {recentDocs.length === 0 ? (
              <div className="mx-auto flex w-full max-w-md flex-col items-center justify-center rounded-2xl border border-[#1a1a18]/[0.07] bg-white/55 px-4 py-8 text-center shadow-[0_4px_16px_rgba(26,26,24,0.04)] backdrop-blur-md sm:py-10 dark:border-[#f2f0eb]/[0.08] dark:bg-[#1c1d1a]/55 dark:shadow-[0_6px_20px_rgba(0,0,0,0.28)]">
                <p className="text-[13.5px] font-semibold tracking-[0.04em] uppercase text-[#1a1a18] dark:text-[#f2f0eb]">
                  No documents opened
                </p>
                <p className="mt-1 text-[11.5px] text-[#5c5c56] dark:text-[#a3a199]">
                  Tap the + button to open a PDF from your device
                </p>
              </div>
            ) : filteredRecentDocs.length > 0 ? (
              viewMode === 'grid' ? (
                <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3">
                  {filteredRecentDocs.map((entry) => {
                    const progress = getRecentProgressPercent(entry, recentProgressMap);
                    const thumbUrl = coverThumbnails.get(entry.name);
                    const isSelected = selectedNames.has(entry.name);
                    return (
                      <li key={`${entry.name}-${entry.lastOpenedAt}`}>
                        <button
                          type="button"
                          onClick={() =>
                            selectMode ? toggleSelectedName(entry.name) : onOpenRecent(entry)
                          }
                          aria-pressed={selectMode ? isSelected : undefined}
                          className={`group flex w-full cursor-pointer flex-col rounded-2xl border p-2 text-left backdrop-blur-md transition-all duration-200 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:focus-visible:ring-[#7ee7df]/45 ${
                            isSelected
                              ? 'border-[#1a1a18]/60 bg-white/88 shadow-[0_8px_20px_rgba(26,26,24,0.1)] ring-1 ring-[#1a1a18]/25 dark:border-[#7ee7df]/75 dark:bg-[#132426]/85 dark:shadow-[0_10px_24px_rgba(0,0,0,0.45)] dark:ring-[#7ee7df]/30'
                              : 'border-[#1a1a18]/[0.07] bg-white/62 shadow-[0_3px_12px_rgba(26,26,24,0.045)] hover:-translate-y-0.5 hover:border-[#1a1a18]/[0.14] hover:bg-white/86 hover:shadow-[0_10px_24px_rgba(26,26,24,0.095),0_2px_6px_rgba(26,26,24,0.04)] dark:border-[#f2f0eb]/[0.09] dark:bg-[#1c1d1a]/65 dark:shadow-[0_4px_14px_rgba(0,0,0,0.3)] dark:hover:border-[#7ee7df]/[0.26] dark:hover:bg-[#172122]/85 dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.48)]'
                          }`}
                        >
                          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-white shadow-[0_3px_10px_rgba(26,26,24,0.11)] ring-1 ring-black/[0.05] dark:bg-[#232320] dark:shadow-[0_4px_12px_rgba(0,0,0,0.45)] dark:ring-white/[0.08]">
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt=""
                                aria-hidden="true"
                                loading="lazy"
                                className="h-full w-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-[#1a1a18]/[0.04] text-[#5c5c56] dark:bg-[#f2f0eb]/[0.05] dark:text-[#a3a199]">
                                <File className="h-5 w-5" aria-hidden="true" />
                              </div>
                            )}
                            {selectMode ? (
                              <span
                                aria-hidden="true"
                                className={`absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full shadow-sm ${
                                  isSelected
                                    ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
                                    : 'bg-white/90 ring-1 ring-[#1a1a18]/25 dark:bg-[#1c1c19]/90 dark:ring-white/25'
                                }`}
                              >
                                {isSelected ? <Check className="h-3 w-3 stroke-[2.5]" /> : null}
                              </span>
                            ) : entry.pinned ? (
                              <span
                                aria-hidden="true"
                                className="absolute top-1.5 right-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-white/90 text-[#1a1a18] shadow-sm dark:bg-[#141412]/85 dark:text-[#7ee7df]"
                              >
                                <Star className="h-2.5 w-2.5 fill-current" />
                              </span>
                            ) : null}
                            {progress > 0 ? (
                              <div className="absolute inset-x-0 bottom-0 h-[3px] bg-black/15">
                                <div
                                  style={{ width: `${Math.min(100, progress)}%` }}
                                  className="h-full bg-[#1a1a18] dark:bg-[#7ee7df]"
                                />
                              </div>
                            ) : null}
                          </div>
                          <p
                            title={entry.name}
                            className="mt-2 line-clamp-2 font-[system-ui] text-[11px] font-semibold leading-tight text-[#1a1a18] dark:text-[#f2f0eb]"
                          >
                            {entry.name}
                          </p>
                          <p className="font-mono-tabular mt-0.5 text-[9.5px] text-[#5c5c56] dark:text-[#a3a199]">
                            {entry.numPages}p
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <ul className="space-y-2">
                  {filteredRecentDocs.map((entry) => {
                    const sizeLabel = formatFileSize(entry.sizeBytes);
                    const progress = getRecentProgressPercent(entry, recentProgressMap);
                    const thumbUrl = coverThumbnails.get(entry.name);
                    const isSelected = selectedNames.has(entry.name);
                    return (
                      <li
                        key={`${entry.name}-${entry.lastOpenedAt}`}
                        className={`group flex items-center gap-0.5 rounded-2xl border px-1.5 py-0.5 backdrop-blur-md transition-all duration-200 ease-out ${
                          isSelected
                            ? 'border-[#1a1a18]/55 bg-white/88 shadow-[0_6px_18px_rgba(26,26,24,0.09)] ring-1 ring-[#1a1a18]/20 dark:border-[#7ee7df]/70 dark:bg-[#132426]/85 dark:shadow-[0_10px_24px_rgba(0,0,0,0.45)] dark:ring-[#7ee7df]/28'
                            : 'border-[#1a1a18]/[0.07] bg-white/62 shadow-[0_2px_10px_rgba(26,26,24,0.04)] hover:-translate-y-0.5 hover:border-[#1a1a18]/[0.14] hover:bg-white/88 hover:shadow-[0_10px_24px_rgba(26,26,24,0.085),0_2px_6px_rgba(26,26,24,0.035)] dark:border-[#f2f0eb]/[0.09] dark:bg-[#1c1d1a]/65 dark:shadow-[0_3px_12px_rgba(0,0,0,0.28)] dark:hover:border-[#7ee7df]/[0.26] dark:hover:bg-[#172122]/85 dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.46)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            selectMode ? toggleSelectedName(entry.name) : onOpenRecent(entry)
                          }
                          aria-pressed={selectMode ? isSelected : undefined}
                          className="flex min-h-[52px] min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl bg-transparent px-1.5 py-1.5 text-left transition-opacity active:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:focus-visible:ring-[#f2f0eb]/25"
                        >
                          {selectMode ? (
                            <span
                              aria-hidden="true"
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                                isSelected
                                  ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
                                  : 'bg-transparent ring-1.5 ring-[#5c5c56]/50 dark:ring-[#a3a199]/50'
                              }`}
                            >
                              {isSelected ? <Check className="h-3 w-3 stroke-[2.5]" /> : null}
                            </span>
                          ) : null}
                          {thumbUrl ? (
                            <span className="flex h-10 w-[30px] shrink-0 overflow-hidden rounded-lg bg-white shadow-[0_2px_7px_rgba(26,26,24,0.12)] ring-1 ring-black/[0.06] dark:bg-[#232320] dark:shadow-[0_3px_9px_rgba(0,0,0,0.45)] dark:ring-white/[0.09]">
                              <img
                                src={thumbUrl}
                                alt=""
                                aria-hidden="true"
                                loading="lazy"
                                className="h-full w-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                              />
                            </span>
                          ) : (
                            <span
                              aria-hidden="true"
                              className="flex h-10 w-[30px] shrink-0 items-center justify-center rounded-lg bg-[#1a1a18]/[0.05] text-[#5c5c56] ring-1 ring-[#1a1a18]/[0.06] transition-colors group-hover:bg-[#1a1a18]/[0.08] group-hover:text-[#1a1a18] dark:bg-[#f2f0eb]/[0.07] dark:text-[#a3a199] dark:ring-[#f2f0eb]/[0.08] dark:group-hover:text-[#f2f0eb]"
                            >
                              <File className="h-3.5 w-3.5" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p
                              title={entry.name}
                              className="truncate font-[system-ui] text-[12.5px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]"
                            >
                              {entry.name}
                            </p>
                            <p className="font-mono-tabular mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-[#5c5c56] dark:text-[#a3a199]">
                              <span>
                                {entry.numPages} {entry.numPages === 1 ? 'page' : 'pages'}
                                {sizeLabel ? ` · ${sizeLabel}` : ''}
                                {` · ${formatRecentTimestamp(entry.lastOpenedAt)}`}
                              </span>
                            </p>
                            {progress > 0 ? (
                              <div
                                aria-label={`Reading progress ${progress}%`}
                                className="mt-1.5 h-[2.5px] w-full max-w-[150px] overflow-hidden rounded-full bg-[#1a1a18]/[0.08] dark:bg-[#f2f0eb]/[0.11]"
                              >
                                <div
                                  style={{ width: `${Math.min(100, progress)}%` }}
                                  className="h-full rounded-full bg-[#1a1a18]/70 dark:bg-[#7ee7df]/90"
                                />
                              </div>
                            ) : null}
                          </div>
                        </button>

                        {!selectMode ? (
                          <div className="flex shrink-0 items-center gap-0.5 pr-0.5">
                            <button
                              type="button"
                              onClick={() => onTogglePinRecent(entry)}
                              aria-label={entry.pinned ? `Unpin ${entry.name}` : `Pin ${entry.name}`}
                              aria-pressed={Boolean(entry.pinned)}
                              title={entry.pinned ? 'Unpin favorite' : 'Pin to top'}
                              className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-transparent transition-colors hover:bg-[#1a1a18]/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:hover:bg-[#f2f0eb]/[0.1] dark:focus-visible:ring-[#7ee7df]/35 ${
                                entry.pinned
                                  ? 'text-[#1a1a18] dark:text-[#7ee7df]'
                                  : 'text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
                              }`}
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${entry.pinned ? 'fill-current' : ''}`}
                                aria-hidden="true"
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => onShareRecent(entry)}
                              aria-label={`Share ${entry.name}`}
                              title="Share to apps"
                              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb] dark:focus-visible:ring-[#7ee7df]/35"
                            >
                              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onRenameRecent(entry)}
                              aria-label={`Rename ${entry.name}`}
                              title="Rename PDF"
                              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb] dark:focus-visible:ring-[#7ee7df]/35"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onRemoveRecent(entry)}
                              aria-label={`Remove ${entry.name} from recents`}
                              title="Remove from recents"
                              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-transparent text-[#5c5c56] transition-colors hover:bg-[#b91c1c]/[0.1] hover:text-[#b91c1c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:text-[#a3a199] dark:hover:bg-[#f87171]/[0.14] dark:hover:text-[#f87171] dark:focus-visible:ring-[#7ee7df]/35"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )
            ) : (
              <div className="rounded-2xl border border-[#1a1a18]/[0.07] bg-white/55 px-4 py-6 text-center text-[12.5px] text-[#5c5c56] shadow-[0_3px_12px_rgba(26,26,24,0.035)] backdrop-blur-md dark:border-[#f2f0eb]/[0.08] dark:bg-[#1c1d1a]/55 dark:text-[#a3a199] dark:shadow-[0_4px_16px_rgba(0,0,0,0.25)]">
                {trimmedRecentQuery
                  ? `No recent PDFs match “${recentQuery.trim()}”.`
                  : activeFilter === 'pinned'
                    ? 'No pinned PDFs yet. Tap the star icon on a document to pin it.'
                    : 'No annotated PDFs yet. Highlight or draw on a PDF to see it here.'}
              </div>
            )}
          </section>
        </div>
      </div>

      <button
        type="button"
        onClick={onChooseFile}
        aria-label="Choose a PDF"
        title="Open PDF"
        className="absolute right-[calc(1rem+var(--app-safe-right,0px))] bottom-[calc(1.1rem+var(--app-safe-bottom,0px))] z-20 inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18] text-[#f7f6f2] shadow-[0_10px_28px_rgba(26,26,24,0.24)] transition-all duration-150 hover:scale-[1.04] hover:opacity-95 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2f0eb] sm:right-[calc(1.5rem+var(--app-safe-right,0px))] sm:bottom-[calc(1.5rem+var(--app-safe-bottom,0px))] dark:bg-[#7ee7df] dark:text-[#041416] dark:shadow-[0_12px_32px_rgba(0,0,0,0.55),0_0_0_1px_rgba(126,231,223,0.22)] dark:focus-visible:ring-[#7ee7df]/50 dark:focus-visible:ring-offset-[#141412]"
      >
        <Plus className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );
}
