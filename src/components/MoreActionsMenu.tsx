import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronsDown,
  Columns2,
  Download,
  FileCode2,
  FileText,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  MoreVertical,
  Pencil,
  PenLine,
  PenTool,
  Printer,
  RotateCcw,
  RotateCw,
  Scan,
  ScanLine,
  ScrollText,
  Shapes,
  Share2,
  Stamp,
  StickyNote,
  Type,
  Volume2,
} from 'lucide-react';
import { formatReadingDuration, type DailyReadingStats } from '../lib/readingStats';
import type { FitMode, PageLayoutMode } from '../types/viewer';

interface MoreActionsMenuProps {
  fitMode: FitMode;
  layoutMode: PageLayoutMode;
  numPages: number;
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
  isExporting: boolean;
  isPrinting: boolean;
  hasAnnotations: boolean;
  hasHighlights: boolean;
  hasBookmarksOrHighlights: boolean;
  triggerClassName?: string;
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
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onToggleDrawMode: () => void;
  onToggleShapeMode: () => void;
  onToggleStickyNoteMode: () => void;
  onToggleTextMode: () => void;
  onOpenSignatureModal: () => void;
  onRenamePdf: () => void;
  onSharePdf: () => void;
  onExportPdf: () => void;
  onPrint: () => void;
}

const VIEW_OPTIONS: ReadonlyArray<{
  id: PageLayoutMode;
  label: string;
  Icon: typeof ScrollText;
}> = [
  { id: 'continuous', label: 'Continuous', Icon: ScrollText },
  { id: 'single', label: 'Single', Icon: FileText },
  { id: 'spread', label: 'Double', Icon: Columns2 },
];

export function MoreActionsMenu({
  fitMode,
  layoutMode,
  numPages,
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
  isExporting,
  isPrinting,
  hasAnnotations,
  hasHighlights,
  hasBookmarksOrHighlights,
  triggerClassName = '',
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
  onRotateLeft,
  onRotateRight,
  onToggleDrawMode,
  onToggleShapeMode,
  onToggleStickyNoteMode,
  onToggleTextMode,
  onOpenSignatureModal,
  onRenamePdf,
  onSharePdf,
  onExportPdf,
  onPrint,
}: MoreActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; maxHeight: number } | null>(
    null
  );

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
      const menuWidth = Math.min(280, vw - safeLeft - safeRight - 16);
      const left = Math.max(
        safeLeft + 8,
        Math.min(vw - safeRight - menuWidth - 8, rect.right - menuWidth)
      );
      const top = Math.min(vh - safeBottom - 120, rect.bottom + 8);
      const maxHeight = Math.max(160, vh - safeBottom - top - 12);
      setMenuPos({ top, left, maxHeight });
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

  const hasActiveTool =
    drawMode ||
    textMode ||
    shapeMode ||
    stickyNoteMode ||
    placingSignature ||
    readAloudOpen ||
    autoScrollOpen;

  const sectionLabelClass =
    'mb-1.5 px-2.5 text-[10px] font-semibold tracking-[0.1em] uppercase text-[#6e6d66] dark:text-[#9c9a92]';

  const tileBtnBase =
    'inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[11.5px] font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:focus-visible:ring-[#f2f0eb]/25';

  const tileActiveClass =
    'bg-[#1a1a18] text-[#f7f6f2] shadow-[0_2px_8px_rgba(26,26,24,0.18)] dark:bg-[#f2f0eb] dark:text-[#141412] dark:shadow-[0_2px_10px_rgba(0,0,0,0.45)]';

  const tileIdleClass =
    'bg-transparent text-[#242421] hover:bg-[#1a1a18]/[0.06] dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.08]';

  const rowBtnBase =
    'flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg bg-transparent px-2.5 py-2 text-left text-[#242421] transition-all duration-150 hover:bg-[#1a1a18]/[0.06] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.08] dark:focus-visible:ring-[#f2f0eb]/25';

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        title="More options"
        className={`relative ${triggerClassName}`}
      >
        {isExporting || isPrinting ? (
          <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
        ) : (
          <MoreVertical className="h-[18px] w-[18px]" aria-hidden="true" />
        )}
        {hasActiveTool && !isExporting && !isPrinting ? (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#1a1a18] dark:bg-[#5de8e0]"
          />
        ) : null}
      </button>

      {open && menuPos
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label="More options"
              style={{
                top: `${menuPos.top}px`,
                left: `${menuPos.left}px`,
                maxHeight: `${menuPos.maxHeight}px`,
                width: 'min(276px, calc(100vw - 16px))',
              }}
              className="popover-panel-in fixed z-[70] overflow-y-auto rounded-2xl bg-[#fbfaf7]/96 p-2.5 shadow-[0_18px_48px_rgba(26,26,24,0.16),0_4px_14px_rgba(26,26,24,0.08)] backdrop-blur-xl dark:bg-[#1c1c19]/96 dark:shadow-[0_22px_54px_rgba(0,0,0,0.62),0_4px_16px_rgba(0,0,0,0.35)]"
            >
              {/* Quick-Access Tools */}
              <div className="pb-2.5">
                <p className={sectionLabelClass}>Quick Tools</p>
                <div
                  className="grid grid-cols-3 gap-1 rounded-xl bg-[#1a1a18]/[0.04] p-1 dark:bg-[#f2f0eb]/[0.05]"
                  role="group"
                  aria-label="Quick tools"
                >
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={readAloudOpen}
                    onClick={() => {
                      onToggleReadAloud();
                      setOpen(false);
                    }}
                    className={`${tileBtnBase} flex-col gap-1 px-1 py-2 text-[10.5px] ${
                      readAloudOpen ? tileActiveClass : tileIdleClass
                    }`}
                  >
                    <Volume2 className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
                    <span>Read Aloud</span>
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={autoScrollOpen}
                    onClick={() => {
                      onToggleAutoScroll();
                      setOpen(false);
                    }}
                    className={`${tileBtnBase} flex-col gap-1 px-1 py-2 text-[10.5px] ${
                      autoScrollOpen ? tileActiveClass : tileIdleClass
                    }`}
                  >
                    <ChevronsDown className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
                    <span>Auto-Scroll</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isExporting}
                    onClick={() => {
                      onOpenProtectPdf();
                      setOpen(false);
                    }}
                    className={`${tileBtnBase} flex-col gap-1 px-1 py-2 text-[10.5px] ${tileIdleClass}`}
                  >
                    <Lock className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
                    <span>Protect</span>
                  </button>
                </div>
              </div>

              <div aria-hidden="true" className="mx-2 h-px bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.08]" />

              {/* Fit Options */}
              <div className="py-2.5">
                <p className={sectionLabelClass}>Fit Options</p>
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl bg-[#1a1a18]/[0.04] p-1 dark:bg-[#f2f0eb]/[0.05]"
                  role="group"
                  aria-label="Fit options"
                >
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={fitMode === 'width'}
                    onClick={() => {
                      onSelectFitMode('width');
                      setOpen(false);
                    }}
                    className={`${tileBtnBase} ${fitMode === 'width' ? tileActiveClass : tileIdleClass}`}
                  >
                    <Maximize2 className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
                    <span>Fit Width</span>
                  </button>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={fitMode === 'screen'}
                    onClick={() => {
                      onSelectFitMode('screen');
                      setOpen(false);
                    }}
                    className={`${tileBtnBase} ${fitMode === 'screen' ? tileActiveClass : tileIdleClass}`}
                  >
                    <Scan className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
                    <span>Fit Screen</span>
                  </button>
                </div>
              </div>

              <div aria-hidden="true" className="mx-2 h-px bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.08]" />

              {/* Page View */}
              <div className="py-2.5">
                <p className={sectionLabelClass}>Page View</p>
                <div
                  className="grid grid-cols-3 gap-1 rounded-xl bg-[#1a1a18]/[0.04] p-1 dark:bg-[#f2f0eb]/[0.05]"
                  role="group"
                  aria-label="Page view"
                >
                  {VIEW_OPTIONS.map((option) => {
                    const isSpreadDisabled = option.id === 'spread' && numPages <= 1;
                    const active = layoutMode === option.id && !isSpreadDisabled;
                    const OptionIcon = option.Icon;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        disabled={isSpreadDisabled}
                        title={isSpreadDisabled ? 'Needs 2+ pages' : option.label}
                        onClick={() => {
                          if (isSpreadDisabled) return;
                          onSelectLayoutMode(option.id);
                          setOpen(false);
                        }}
                        className={`${tileBtnBase} flex-col gap-1 px-1.5 py-2 text-[11px] ${
                          active ? tileActiveClass : tileIdleClass
                        }`}
                      >
                        <OptionIcon className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
                        <span>{option.label}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenPageGrid();
                    setOpen(false);
                  }}
                  className={`${rowBtnBase} mt-1.5`}
                >
                  <span className="flex items-center gap-3">
                    <LayoutGrid className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">All Pages Grid</span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#6e6d66] dark:text-[#9c9a92]">
                    {numPages}
                  </span>
                </button>
              </div>

              <div aria-hidden="true" className="mx-2 h-px bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.08]" />

              {/* Rotate Options */}
              <div className="py-2.5">
                <p className={sectionLabelClass}>Rotate</p>
                <div className="grid grid-cols-2 gap-1" role="group" aria-label="Rotate pages">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={onRotateLeft}
                    aria-label="Rotate pages 90 degrees left"
                    className={`${tileBtnBase} ${tileIdleClass}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                    <span>Left 90°</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={onRotateRight}
                    aria-label="Rotate pages 90 degrees right"
                    className={`${tileBtnBase} ${tileIdleClass}`}
                  >
                    <RotateCw className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                    <span>Right 90°</span>
                  </button>
                </div>
              </div>

              <div aria-hidden="true" className="mx-2 h-px bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.08]" />

              {/* Annotation Tools */}
              <div className="py-2">
                <p className={sectionLabelClass}>Annotate</p>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={drawMode}
                  onClick={() => {
                    onToggleDrawMode();
                    setOpen(false);
                  }}
                  className={`${rowBtnBase} ${
                    drawMode ? 'bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.1]' : ''
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <PenLine className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">
                      {drawMode ? 'Exit Freehand Ink' : 'Draw Freehand Ink'}
                    </span>
                  </span>
                  {drawMode ? (
                    <Check className="h-4 w-4 shrink-0 text-[#1a1a18] dark:text-[#5de8e0]" aria-hidden="true" />
                  ) : null}
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={shapeMode}
                  onClick={() => {
                    onToggleShapeMode();
                    setOpen(false);
                  }}
                  className={`${rowBtnBase} ${
                    shapeMode ? 'bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.1]' : ''
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Shapes className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">
                      {shapeMode ? 'Exit Shapes' : 'Shapes (Arrow, Box, Circle)'}
                    </span>
                  </span>
                  {shapeMode ? (
                    <Check className="h-4 w-4 shrink-0 text-[#1a1a18] dark:text-[#5de8e0]" aria-hidden="true" />
                  ) : null}
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={stickyNoteMode}
                  onClick={() => {
                    onToggleStickyNoteMode();
                    setOpen(false);
                  }}
                  className={`${rowBtnBase} ${
                    stickyNoteMode ? 'bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.1]' : ''
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <StickyNote className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">
                      {stickyNoteMode ? 'Exit Sticky Note' : 'Sticky Note Pin'}
                    </span>
                  </span>
                  {stickyNoteMode ? (
                    <Check className="h-4 w-4 shrink-0 text-[#1a1a18] dark:text-[#5de8e0]" aria-hidden="true" />
                  ) : null}
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={textMode}
                  onClick={() => {
                    onToggleTextMode();
                    setOpen(false);
                  }}
                  className={`${rowBtnBase} ${
                    textMode ? 'bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.1]' : ''
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Type className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">
                      {textMode ? 'Exit Text Box' : 'Text Box'}
                    </span>
                  </span>
                  {textMode ? (
                    <Check className="h-4 w-4 shrink-0 text-[#1a1a18] dark:text-[#5de8e0]" aria-hidden="true" />
                  ) : null}
                </button>

                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={placingSignature}
                  onClick={() => {
                    onOpenSignatureModal();
                    setOpen(false);
                  }}
                  className={`${rowBtnBase} ${
                    placingSignature ? 'bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.1]' : ''
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <PenTool className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">Signature</span>
                  </span>
                  {placingSignature ? (
                    <Check className="h-4 w-4 shrink-0 text-[#1a1a18] dark:text-[#5de8e0]" aria-hidden="true" />
                  ) : null}
                </button>
              </div>

              <div aria-hidden="true" className="mx-2 h-px bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.08]" />

              {/* Export & Print */}
              <div className="pt-2">
                <p className={sectionLabelClass}>File</p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onRenamePdf();
                    setOpen(false);
                  }}
                  className={rowBtnBase}
                >
                  <span className="flex items-center gap-3">
                    <Pencil className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">Rename PDF</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenImagesToPdf();
                    setOpen(false);
                  }}
                  className={rowBtnBase}
                >
                  <span className="flex items-center gap-3">
                    <ImagePlus className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">Images to PDF</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenScanDocument();
                    setOpen(false);
                  }}
                  className={rowBtnBase}
                >
                  <span className="flex items-center gap-3">
                    <ScanLine className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">Scan to PDF</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={isExporting}
                  onClick={() => {
                    onSharePdf();
                    setOpen(false);
                  }}
                  className={rowBtnBase}
                >
                  <span className="flex items-center gap-3">
                    <Share2 className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">Share PDF to Apps…</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={isExporting}
                  onClick={() => {
                    onExportPdf();
                    setOpen(false);
                  }}
                  className={rowBtnBase}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    {isExporting ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin opacity-75" aria-hidden="true" />
                    ) : (
                      <Download className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    )}
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium">
                        {isExporting ? 'Preparing PDF…' : 'Export PDF'}
                      </span>
                      {hasAnnotations || hasHighlights ? (
                        <span className="block text-[11px] text-[#6e6d66] dark:text-[#9c9a92]">
                          Includes annotations
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={isExporting}
                  onClick={() => {
                    onOpenExportOptions();
                    setOpen(false);
                  }}
                  className={rowBtnBase}
                >
                  <span className="flex items-center gap-3">
                    <Stamp className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">Page Numbers &amp; Stamp…</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!hasBookmarksOrHighlights}
                  onClick={() => {
                    onExportMarkdown();
                    setOpen(false);
                  }}
                  className={rowBtnBase}
                >
                  <span className="flex items-center gap-3">
                    <FileCode2 className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="text-[13px] font-medium">Export Notes (.md)</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={isPrinting}
                  onClick={() => {
                    onPrint();
                    setOpen(false);
                  }}
                  className={rowBtnBase}
                >
                  <span className="flex items-center gap-3">
                    {isPrinting ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin opacity-75" aria-hidden="true" />
                    ) : (
                      <Printer className="h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                    )}
                    <span className="text-[13px] font-medium">
                      {isPrinting ? 'Preparing Print…' : 'Print PDF'}
                    </span>
                  </span>
                </button>
              </div>
              {readingStats ? (
                <>
                  <div
                    aria-hidden="true"
                    className="mx-2 mt-2 h-px bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.08]"
                  />
                  {(() => {
                    const goalSeconds = Math.max(60, readingStats.goalMinutes * 60);
                    const pct = Math.min(
                      100,
                      Math.round((readingStats.secondsRead / goalSeconds) * 100)
                    );
                    const goalMet = readingStats.secondsRead >= goalSeconds;
                    return (
                      <div className="mx-1.5 mt-2 mb-0.5 rounded-xl bg-[#1a1a18]/[0.035] px-2.5 py-2 dark:bg-[#f2f0eb]/[0.045]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular truncate text-[10.5px] font-medium text-[#54534d] dark:text-[#b5b2a8]">
                            {formatReadingDuration(readingStats.secondsRead)} / {readingStats.goalMinutes}m
                            {readingStats.pagesReadCount > 0
                              ? ` · ${readingStats.pagesReadCount}p`
                              : ''}
                          </span>
                          {onCycleReadingGoal ? (
                            <button
                              type="button"
                              onClick={onCycleReadingGoal}
                              title="Tap to change daily reading goal"
                              className={`shrink-0 cursor-pointer rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                goalMet
                                  ? 'bg-[#2f6f4e]/12 text-[#24593e] dark:bg-[#5fae86]/18 dark:text-[#98d8b6]'
                                  : 'bg-[#1a1a18]/[0.06] text-[#5c5b55] hover:bg-[#1a1a18]/[0.11] dark:bg-[#f2f0eb]/[0.08] dark:text-[#cbc8be] dark:hover:bg-[#f2f0eb]/[0.14]'
                              }`}
                            >
                              {goalMet ? 'Goal met' : `${readingStats.goalMinutes}m goal`}
                            </button>
                          ) : (
                            <span className="shrink-0 text-[10px] font-medium text-[#6e6d66] dark:text-[#9c9a92]">
                              {goalMet ? 'Goal met' : `${pct}%`}
                            </span>
                          )}
                        </div>
                        <div
                          role="progressbar"
                          aria-label="Daily reading goal progress"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={pct}
                          className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1a1a18]/[0.08] dark:bg-[#f2f0eb]/[0.11]"
                        >
                          <div
                            className={`h-full rounded-full transition-[width] duration-300 ${
                              goalMet
                                ? 'bg-[#2f6f4e] dark:bg-[#6cb892]'
                                : 'bg-[#6b655c] dark:bg-[#cbc6bc]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {readingStats.streakDays > 0 ? (
                          <p className="mt-1.5 text-[10px] font-medium text-[#6e6d66] dark:text-[#9c9a92]">
                            {readingStats.streakDays}{' '}
                            {readingStats.streakDays === 1 ? 'day' : 'days'} streak
                          </p>
                        ) : null}
                      </div>
                    );
                  })()}
                </>
              ) : readingStatsSummary ? (
                <>
                  <div
                    aria-hidden="true"
                    className="mx-2 mt-2 h-px bg-[#1a1a18]/[0.07] dark:bg-[#f2f0eb]/[0.08]"
                  />
                  <p className="font-mono-tabular px-2.5 pt-2 pb-1 text-center text-[10.5px] font-medium text-[#6e6d66] dark:text-[#9c9a92]">
                    {readingStatsSummary}
                  </p>
                </>
              ) : null}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
