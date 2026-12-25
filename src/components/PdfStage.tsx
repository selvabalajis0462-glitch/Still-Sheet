import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, GripHorizontal, MessageSquare, X } from 'lucide-react';
import type { RenderTask, TextItem } from 'pdfjs-dist/types/src/display/api';
import { getInkColorHex, pointsToSvgPath } from '../lib/annotations';
import { pdfjsLib, resolveDestinationPage } from '../lib/pdf';
import type {
  FitMode,
  HighlightRect,
  InkColor,
  PageLayoutMode,
  PageRotation,
  PageToneAdjustments,
  PdfInkPoint,
  PdfInkStroke,
  PdfShapeAnnotation,
  PdfSignaturePlacement,
  PdfStickyNote,
  PdfTextBox,
  PdfTextHighlight,
  PdfTextHighlightRect,
  ReadingFilter,
  SavedSignature,
  ShapeKind,
  TextCache,
  TextHighlightColor,
  TextHighlightStyle,
  ViewerDocument,
} from '../types/viewer';
import {
  getHighlightOverlayColor,
  HIGHLIGHT_COLOR_OPTIONS,
  HighlightOptionsPopover,
} from './HighlightOptionsPopover';
import { StickyNotePin } from './StickyNotePin';

function isInteractiveStageTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'a, button, input, textarea, select, [role="button"], .annotationLayer a, .annotationLayer button, .annotationLayer input, .annotationLayer select, .annotationLayer textarea, [data-signature-box="true"], [data-textbox="true"], [data-sticky-note="true"]'
    )
  );
}

function buildArrowPoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number
): string | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 6) return null;
  const headLen = Math.max(12, Math.min(34, strokeWidth * 4.8));
  const ux = dx / len;
  const uy = dy / len;
  const spread = headLen * 0.55;
  const lx = x2 - ux * headLen - uy * spread;
  const ly = y2 - uy * headLen + ux * spread;
  const rx = x2 - ux * headLen + uy * spread;
  const ry = y2 - uy * headLen - ux * spread;
  return `M ${lx.toFixed(1)} ${ly.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${rx.toFixed(1)} ${ry.toFixed(1)}`;
}

interface PdfStageProps {
  doc: ViewerDocument;
  scale: number;
  minScale: number;
  maxScale: number;
  currentPage: number;
  fitMode: FitMode;
  layoutMode: PageLayoutMode;
  readingFilter: ReadingFilter;
  toneAdjustments: PageToneAdjustments;
  rotationOffset: PageRotation;
  focusMode: boolean;
  topOverlayInset?: boolean;
  sidebarOpen: boolean;
  activeQuery: string;
  scrollRequest: {
    page: number;
    scrollRatio?: number;
    scrollTop?: number;
    scrollScale?: number;
    nonce: number;
  } | null;
  scrollTopRef?: React.MutableRefObject<number>;
  textCacheRef: React.MutableRefObject<TextCache>;
  userHighlights: PdfTextHighlight[];
  inkStrokes: PdfInkStroke[];
  shapes: PdfShapeAnnotation[];
  stickyNotes: PdfStickyNote[];
  signatures: PdfSignaturePlacement[];
  textBoxes: PdfTextBox[];
  eraserMode: boolean;
  drawMode: boolean;
  textMode: boolean;
  shapeMode: boolean;
  shapeKind: ShapeKind;
  stickyNoteMode: boolean;
  inkColor: InkColor;
  inkWidthRatio: number;
  pendingSignature: SavedSignature | null;
  onAddHighlights: (
    entries: Array<{ pageNumber: number; rects: PdfTextHighlightRect[]; text: string }>,
    color: TextHighlightColor,
    note?: string,
    style?: TextHighlightStyle
  ) => void;
  onRemoveHighlights: (highlightIds: string[]) => void;
  onAddInkStroke: (pageNumber: number, points: PdfInkPoint[]) => void;
  onRemoveInkStroke: (strokeId: string) => void;
  onAddShape: (
    pageNumber: number,
    startXRatio: number,
    startYRatio: number,
    endXRatio: number,
    endYRatio: number
  ) => void;
  onRemoveShape: (shapeId: string) => void;
  onAddStickyNote: (pageNumber: number, xRatio: number, yRatio: number) => string | null;
  onUpdateStickyNote: (
    id: string,
    patch: Partial<Pick<PdfStickyNote, 'text' | 'color' | 'xRatio' | 'yRatio'>>
  ) => void;
  onRemoveStickyNote: (id: string) => void;
  onPlaceSignature: (pageNumber: number, centerXRatio: number, centerYRatio: number) => void;
  onUpdateSignaturePlacement: (
    id: string,
    next: { xRatio: number; yRatio: number; widthRatio: number; heightRatio: number }
  ) => void;
  onRemoveSignaturePlacement: (id: string) => void;
  onAddTextBox: (pageNumber: number, xRatio: number, yRatio: number) => string | null;
  onUpdateTextBox: (
    id: string,
    patch: Partial<Pick<PdfTextBox, 'xRatio' | 'yRatio' | 'widthRatio' | 'text'>>
  ) => void;
  onRemoveTextBox: (id: string) => void;
  onFormFieldActivity?: () => void;
  onOpenHighlightNote?: (highlightId: string) => void;
  onLookupText?: (text: string) => void;
  isDark?: boolean;
  onLinkNavigate?: (fromPage: number, toPage: number) => void;
  onNavigatePage: (page: number) => void;
  onFitScaleComputed: (fitScale: number) => void;
  onPinchScaleCommit: (nextScale: number) => void;
  onDoubleTapZoom: () => void;
  onVisiblePageChange: (page: number) => void;
  onScrollProgressChange: (progress: number) => void;
}

interface LightweightLinkService {
  pagesCount: number;
  page: number;
  rotation: number;
  isInPresentationMode: boolean;
  externalLinkEnabled: boolean;
  eventBus: null;
  goToDestination: (dest: string | unknown[]) => Promise<void>;
  goToPage: (val: number | string) => void;
  goToXY: (pageNumber: number) => void;
  getDestinationHash: () => string;
  getAnchorUrl: (anchor: string) => string;
  addLinkAttributes: (link: HTMLAnchorElement, url: string, newWindow?: boolean) => void;
  setHash: () => void;
  executeNamedAction: (action: string) => void;
  executeSetOCGState: () => Promise<void>;
  cachePageRef: () => void;
  isPageVisible: () => boolean;
  isPageCached: () => boolean;
}

interface PlacedSignatureBoxProps {
  signature: PdfSignaturePlacement;
  pageWidth: number;
  pageHeight: number;
  selected: boolean;
  eraserMode: boolean;
  drawMode: boolean;
  onSelect: (id: string) => void;
  onUpdate: (
    id: string,
    next: { xRatio: number; yRatio: number; widthRatio: number; heightRatio: number }
  ) => void;
  onRemove: (id: string) => void;
}

function PlacedSignatureBox({
  signature,
  pageWidth,
  pageHeight,
  selected,
  eraserMode,
  drawMode,
  onSelect,
  onUpdate,
  onRemove,
}: PlacedSignatureBoxProps) {
  const [draft, setDraft] = useState<{
    xRatio: number;
    yRatio: number;
    widthRatio: number;
    heightRatio: number;
  } | null>(null);

  const activeRect = draft ?? {
    xRatio: signature.xRatio,
    yRatio: signature.yRatio,
    widthRatio: signature.widthRatio,
    heightRatio: signature.heightRatio,
  };

  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    pointerId: number;
    startX: number;
    startY: number;
    origin: { xRatio: number; yRatio: number; widthRatio: number; heightRatio: number };
  } | null>(null);

  const startDrag = (e: React.PointerEvent, mode: 'move' | 'resize') => {
    if (drawMode) return;
    e.stopPropagation();
    if (eraserMode) {
      onRemove(signature.id);
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    onSelect(signature.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origin: { ...activeRect },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dxRatio = (e.clientX - state.startX) / Math.max(1, pageWidth);
    const dyRatio = (e.clientY - state.startY) / Math.max(1, pageHeight);

    if (state.mode === 'move') {
      const nextX = Math.max(0, Math.min(1 - state.origin.widthRatio, state.origin.xRatio + dxRatio));
      const nextY = Math.max(0, Math.min(1 - state.origin.heightRatio, state.origin.yRatio + dyRatio));
      setDraft({
        ...state.origin,
        xRatio: nextX,
        yRatio: nextY,
      });
    } else {
      const aspect =
        (state.origin.widthRatio * pageWidth) / Math.max(1, state.origin.heightRatio * pageHeight);
      const nextW = Math.max(
        0.08,
        Math.min(1 - state.origin.xRatio, state.origin.widthRatio + dxRatio)
      );
      const nextH = Math.min(
        1 - state.origin.yRatio,
        (nextW * pageWidth) / Math.max(0.2, aspect * Math.max(1, pageHeight))
      );
      setDraft({
        xRatio: state.origin.xRatio,
        yRatio: state.origin.yRatio,
        widthRatio: nextW,
        heightRatio: Math.max(0.03, nextH),
      });
    }
  };

  const finishDrag = (e: React.PointerEvent) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragStateRef.current = null;
    if (draft) {
      onUpdate(signature.id, draft);
      setDraft(null);
    }
  };

  const svgW = 240;
  const svgH = Math.max(
    40,
    Math.round(
      svgW *
        ((activeRect.heightRatio * Math.max(1, pageHeight)) /
          Math.max(1, activeRect.widthRatio * Math.max(1, pageWidth)))
    )
  );
  const strokeColor = getInkColorHex(signature.color);

  return (
    <div
      data-signature-box="true"
      onPointerDown={(e) => startDrag(e, 'move')}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${activeRect.xRatio * 100}%`,
        top: `${activeRect.yRatio * 100}%`,
        width: `${activeRect.widthRatio * 100}%`,
        height: `${activeRect.heightRatio * 100}%`,
      }}
      className={`group absolute z-[5] touch-none select-none ${
        drawMode ? 'pointer-events-none' : 'pointer-events-auto'
      } ${
        eraserMode
          ? 'cursor-pointer hover:outline-2 hover:outline-[#b91c1c] dark:hover:outline-[#f87171]'
          : selected
            ? 'cursor-move outline-1 outline-dashed outline-[#1a1a18]/50 dark:outline-[#f2f0eb]/60'
            : 'cursor-move hover:outline-1 hover:outline-dashed hover:outline-[#1a1a18]/35 dark:hover:outline-[#f2f0eb]/40'
      }`}
    >
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        preserveAspectRatio="none"
        className="h-full w-full overflow-visible"
        aria-label="Placed signature"
      >
        {signature.strokes.map((pts, idx) => (
          <path
            key={idx}
            d={pointsToSvgPath(pts, svgW, svgH)}
            fill="none"
            stroke={strokeColor}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>

      {selected && !eraserMode && !drawMode ? (
        <>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRemove(signature.id);
            }}
            aria-label="Remove signature"
            title="Remove signature"
            className="absolute -top-3 -right-3 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#f2f0eb] text-[#1a1a18] shadow-sm hover:text-[#b91c1c] dark:bg-[#1e1e1b] dark:text-[#f2f0eb] dark:hover:text-[#f87171]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div
            role="presentation"
            title="Drag to resize signature"
            onPointerDown={(e) => startDrag(e, 'resize')}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            className="absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize rounded-full bg-[#1a1a18] ring-2 ring-white dark:bg-[#f2f0eb] dark:ring-[#141412]"
          />
        </>
      ) : null}
    </div>
  );
}

interface PlacedTextBoxProps {
  textBox: PdfTextBox;
  pageWidth: number;
  pageHeight: number;
  selected: boolean;
  autoFocus: boolean;
  eraserMode: boolean;
  drawMode: boolean;
  onSelect: (id: string | null) => void;
  onClearAutoFocus: () => void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<PdfTextBox, 'xRatio' | 'yRatio' | 'widthRatio' | 'text'>>
  ) => void;
  onRemove: (id: string) => void;
}

function PlacedTextBox({
  textBox,
  pageWidth,
  pageHeight,
  selected,
  autoFocus,
  eraserMode,
  drawMode,
  onSelect,
  onClearAutoFocus,
  onUpdate,
  onRemove,
}: PlacedTextBoxProps) {
  const [draftPos, setDraftPos] = useState<{ xRatio: number; yRatio: number } | null>(null);
  const [editing, setEditing] = useState(autoFocus);
  const [draftText, setDraftText] = useState(textBox.text);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    if (!editing) {
      setDraftText(textBox.text);
    }
  }, [editing, textBox.text]);

  useEffect(() => {
    if (autoFocus) {
      setEditing(true);
      onClearAutoFocus();
    }
  }, [autoFocus, onClearAutoFocus]);

  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [editing, draftText, pageWidth]);

  const xRatio = draftPos?.xRatio ?? textBox.xRatio;
  const yRatio = draftPos?.yRatio ?? textBox.yRatio;
  const fontSizePx = Math.max(8, textBox.fontSizeRatio * Math.max(1, pageWidth));
  const colorHex = getInkColorHex(textBox.color);

  const commitText = () => {
    setEditing(false);
    const trimmed = draftText.replace(/\s+$/g, '');
    if (!trimmed.trim()) {
      onRemove(textBox.id);
      return;
    }
    if (trimmed !== textBox.text) {
      onUpdate(textBox.id, { text: trimmed });
    }
  };

  const startMove = (e: React.PointerEvent) => {
    if (drawMode || eraserMode) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    onSelect(textBox.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: xRatio,
      originY: yRatio,
    };
  };

  const handleMove = (e: React.PointerEvent) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dxRatio = (e.clientX - state.startX) / Math.max(1, pageWidth);
    const dyRatio = (e.clientY - state.startY) / Math.max(1, pageHeight);
    setDraftPos({
      xRatio: Math.max(0, Math.min(1 - Math.min(textBox.widthRatio, 0.2), state.originX + dxRatio)),
      yRatio: Math.max(0, Math.min(0.96, state.originY + dyRatio)),
    });
  };

  const endMove = (e: React.PointerEvent) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    if (draftPos) {
      onUpdate(textBox.id, draftPos);
      setDraftPos(null);
    }
  };

  return (
    <div
      data-textbox="true"
      onClick={(e) => {
        e.stopPropagation();
        if (drawMode) return;
        if (eraserMode) {
          onRemove(textBox.id);
          return;
        }
        onSelect(textBox.id);
        setEditing(true);
      }}
      onPointerDown={(e) => {
        if (!editing && !eraserMode && !drawMode) {
          startMove(e);
        } else {
          e.stopPropagation();
        }
      }}
      onPointerMove={handleMove}
      onPointerUp={endMove}
      onPointerCancel={endMove}
      style={{
        left: `${xRatio * 100}%`,
        top: `${yRatio * 100}%`,
        width: `${textBox.widthRatio * 100}%`,
        color: colorHex,
        fontSize: `${fontSizePx}px`,
        lineHeight: 1.28,
      }}
      className={`group absolute z-[5] min-w-[48px] select-none ${
        drawMode ? 'pointer-events-none' : 'pointer-events-auto'
      } ${
        eraserMode
          ? 'cursor-pointer rounded-[2px] hover:outline-2 hover:outline-[#b91c1c] dark:hover:outline-[#f87171]'
          : editing || selected
            ? 'rounded-[2px] outline-1 outline-dashed outline-[#1a1a18]/55 dark:outline-[#f2f0eb]/60'
            : 'cursor-move rounded-[2px] hover:outline-1 hover:outline-dashed hover:outline-[#1a1a18]/30 dark:hover:outline-[#f2f0eb]/35'
      }`}
    >
      {selected && !eraserMode && !drawMode ? (
        <div className="pointer-events-auto absolute -top-5 left-0 flex items-center gap-0.5 rounded-[2px] bg-[#f2f0eb]/95 px-0.5 shadow-sm dark:bg-[#1e1e1b]/95">
          <button
            type="button"
            aria-label="Drag text box"
            title="Drag to move"
            onPointerDown={startMove}
            onPointerMove={handleMove}
            onPointerUp={endMove}
            onPointerCancel={endMove}
            onClick={(e) => e.stopPropagation()}
            className="flex h-4 w-5 cursor-move touch-none items-center justify-center bg-transparent text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]"
          >
            <GripHorizontal className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Delete text box"
            title="Delete text box"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onRemove(textBox.id);
            }}
            className="flex h-4 w-4 cursor-pointer items-center justify-center bg-transparent text-[#5c5c56] hover:text-[#b91c1c] dark:text-[#a3a199] dark:hover:text-[#f87171]"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {editing && !eraserMode && !drawMode ? (
        <textarea
          ref={textareaRef}
          rows={1}
          value={draftText}
          placeholder="Type text…"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            setDraftText(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${e.target.scrollHeight}px`;
          }}
          onBlur={commitText}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          style={{ fontSize: 'inherit', lineHeight: 'inherit', color: 'inherit' }}
          className="block w-full resize-none overflow-hidden bg-white/55 px-1 py-0.5 font-[Helvetica,Arial,sans-serif] outline-none placeholder:text-[#5c5c56]/60"
        />
      ) : (
        <div className="px-1 py-0.5 font-[Helvetica,Arial,sans-serif] whitespace-pre-wrap break-words">
          {textBox.text}
        </div>
      )}
    </div>
  );
}

interface PageSlotProps {
  doc: ViewerDocument;
  pageNumber: number;
  scale: number;
  rotationOffset: PageRotation;
  readingFilter: ReadingFilter;
  toneAdjustments: PageToneAdjustments;
  activeQuery: string;
  userHighlights: PdfTextHighlight[];
  inkStrokes: PdfInkStroke[];
  shapes: PdfShapeAnnotation[];
  stickyNotes: PdfStickyNote[];
  signatures: PdfSignaturePlacement[];
  textBoxes: PdfTextBox[];
  selectedSignatureId: string | null;
  selectedTextBoxId: string | null;
  openStickyNoteId: string | null;
  autoFocusTextBoxId: string | null;
  eraserMode: boolean;
  drawMode: boolean;
  textMode: boolean;
  shapeMode: boolean;
  shapeKind: ShapeKind;
  stickyNoteMode: boolean;
  inkColor: InkColor;
  inkWidthRatio: number;
  pendingSignature: SavedSignature | null;
  onSelectSignature: (id: string | null) => void;
  onSelectTextBox: (id: string | null) => void;
  onToggleStickyNoteOpen: (id: string | null) => void;
  onClearAutoFocusTextBox: () => void;
  onRemoveHighlight: (highlightId: string) => void;
  onAddInkStroke: (pageNumber: number, points: PdfInkPoint[]) => void;
  onRemoveInkStroke: (strokeId: string) => void;
  onAddShape: (
    pageNumber: number,
    startXRatio: number,
    startYRatio: number,
    endXRatio: number,
    endYRatio: number
  ) => void;
  onRemoveShape: (shapeId: string) => void;
  onAddStickyNote: (pageNumber: number, xRatio: number, yRatio: number) => string | null;
  onUpdateStickyNote: (
    id: string,
    patch: Partial<Pick<PdfStickyNote, 'text' | 'color' | 'xRatio' | 'yRatio'>>
  ) => void;
  onRemoveStickyNote: (id: string) => void;
  onPlaceSignature: (pageNumber: number, centerXRatio: number, centerYRatio: number) => void;
  onUpdateSignaturePlacement: (
    id: string,
    next: { xRatio: number; yRatio: number; widthRatio: number; heightRatio: number }
  ) => void;
  onRemoveSignaturePlacement: (id: string) => void;
  onAddTextBox: (pageNumber: number, xRatio: number, yRatio: number) => string | null;
  onUpdateTextBox: (
    id: string,
    patch: Partial<Pick<PdfTextBox, 'xRatio' | 'yRatio' | 'widthRatio' | 'text'>>
  ) => void;
  onRemoveTextBox: (id: string) => void;
  onFormFieldActivity?: () => void;
  onOpenHighlightNote?: (highlightId: string) => void;
  linkService: LightweightLinkService;
  fieldObjectsPromise: Promise<Map<string, object[]> | null>;
  observer: IntersectionObserver | null;
  alwaysRender?: boolean;
  textCacheRef: React.MutableRefObject<TextCache>;
  registerPageEl: (pageNumber: number, el: HTMLDivElement | null) => void;
}

function PageSlot({
  doc,
  pageNumber,
  scale,
  rotationOffset,
  readingFilter,
  toneAdjustments,
  activeQuery,
  userHighlights,
  inkStrokes,
  shapes,
  stickyNotes,
  signatures,
  textBoxes,
  selectedSignatureId,
  selectedTextBoxId,
  openStickyNoteId,
  autoFocusTextBoxId,
  eraserMode,
  drawMode,
  textMode,
  shapeMode,
  shapeKind,
  stickyNoteMode,
  inkColor,
  inkWidthRatio,
  pendingSignature,
  onSelectSignature,
  onSelectTextBox,
  onToggleStickyNoteOpen,
  onClearAutoFocusTextBox,
  onRemoveHighlight,
  onAddInkStroke,
  onRemoveInkStroke,
  onAddShape,
  onRemoveShape,
  onAddStickyNote,
  onUpdateStickyNote,
  onRemoveStickyNote,
  onPlaceSignature,
  onUpdateSignaturePlacement,
  onRemoveSignaturePlacement,
  onAddTextBox,
  onUpdateTextBox,
  onRemoveTextBox,
  onFormFieldActivity,
  onOpenHighlightNote,
  linkService,
  fieldObjectsPromise,
  observer,
  alwaysRender = false,
  textCacheRef,
  registerPageEl,
}: PageSlotProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const annotationLayerRef = useRef<HTMLDivElement | null>(null);
  const [inRange, setInRange] = useState(alwaysRender);
  const effectiveInRange = alwaysRender || inRange;
  const isQuarterTurn = rotationOffset === 90 || rotationOffset === 270;
  const fallbackBaseW = isQuarterTurn ? doc.baseHeight : doc.baseWidth;
  const fallbackBaseH = isQuarterTurn ? doc.baseWidth : doc.baseHeight;
  const intrinsicBaseRef = useRef<{ doc: ViewerDocument; pageNumber: number; w: number; h: number } | null>(null);
  const [size, setSize] = useState(() => ({
    width: Math.floor(fallbackBaseW * scale),
    height: Math.floor(fallbackBaseH * scale),
  }));
  const [highlights, setHighlights] = useState<HighlightRect[]>([]);
  const [liveInkPoints, setLiveInkPoints] = useState<PdfInkPoint[] | null>(null);
  const [liveShape, setLiveShape] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const drawingPointerIdRef = useRef<number | null>(null);
  const activePointsRef = useRef<PdfInkPoint[] | null>(null);
  const shapePointerIdRef = useRef<number | null>(null);
  const shapeStartRef = useRef<PdfInkPoint | null>(null);

  useEffect(() => {
    const cached = intrinsicBaseRef.current;
    if (cached && cached.doc === doc && cached.pageNumber === pageNumber) {
      const effW = isQuarterTurn ? cached.h : cached.w;
      const effH = isQuarterTurn ? cached.w : cached.h;
      setSize({
        width: Math.floor(effW * scale),
        height: Math.floor(effH * scale),
      });
      return;
    }
    setSize({
      width: Math.floor(fallbackBaseW * scale),
      height: Math.floor(fallbackBaseH * scale),
    });
  }, [doc, fallbackBaseH, fallbackBaseW, isQuarterTurn, pageNumber, scale]);

  useEffect(() => {
    const el = slotRef.current;
    registerPageEl(pageNumber, el);
    if (!el || !observer) return;

    const handleIntersect = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      setInRange(custom.detail);
    };

    el.addEventListener('pdf-page-range', handleIntersect);
    observer.observe(el);

    return () => {
      el.removeEventListener('pdf-page-range', handleIntersect);
      observer.unobserve(el);
      registerPageEl(pageNumber, null);
    };
  }, [observer, pageNumber, registerPageEl]);

  useEffect(() => {
    if (!effectiveInRange) {
      setHighlights([]);
      textLayerRef.current?.replaceChildren();
      annotationLayerRef.current?.replaceChildren();
      return;
    }

    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayer: InstanceType<typeof pdfjsLib.TextLayer> | null = null;
    let annotationLayer: InstanceType<typeof pdfjsLib.AnnotationLayer> | null = null;

    (async () => {
      try {
        const page = await doc.proxy.getPage(pageNumber);
        if (cancelled) return;

        const rawBaseViewport = page.getViewport({ scale: 1, rotation: page.rotate });
        intrinsicBaseRef.current = {
          doc,
          pageNumber,
          w: Math.max(1, rawBaseViewport.width),
          h: Math.max(1, rawBaseViewport.height),
        };
        const viewport = page.getViewport({
          scale,
          rotation: (page.rotate + rotationOffset) % 360,
        });
        const targetW = Math.floor(viewport.width);
        const targetH = Math.floor(viewport.height);
        setSize((prev) =>
          prev.width === targetW && prev.height === targetH
            ? prev
            : { width: targetW, height: targetH }
        );

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${targetW}px`;
        canvas.style.height = `${targetH}px`;

        renderTask = page.render({
          canvas,
          viewport,
          annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        await renderTask.promise;
        if (cancelled) return;

        const textContent = await page.getTextContent();
        if (cancelled) return;

        const items = textContent.items.filter(
          (item): item is TextItem => 'str' in item && typeof item.str === 'string'
        );
        if (!textCacheRef.current.has(pageNumber)) {
          textCacheRef.current.set(pageNumber, items);
        }

        const textContainer = textLayerRef.current;
        if (textContainer && !cancelled) {
          textContainer.replaceChildren();
          textContainer.style.setProperty('--total-scale-factor', String(viewport.scale));
          textLayer = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textContainer,
            viewport,
          });
          await textLayer.render();
          if (!cancelled && textContainer) {
            const end = document.createElement('div');
            end.className = 'endOfContent';
            textContainer.appendChild(end);
          }
        }
        if (cancelled) return;

        const annotationContainer = annotationLayerRef.current;
        if (annotationContainer && !cancelled) {
          annotationContainer.replaceChildren();
          annotationContainer.style.setProperty('--total-scale-factor', String(viewport.scale));
          annotationContainer.style.setProperty('--scale-factor', String(viewport.scale));
          annotationContainer.style.width = `${targetW}px`;
          annotationContainer.style.height = `${targetH}px`;

          const [annotations, fieldObjects] = await Promise.all([
            page.getAnnotations({ intent: 'display' }),
            fieldObjectsPromise,
          ]);
          if (!cancelled && annotations.length > 0 && annotationContainer) {
            const clonedViewport = viewport.clone({ dontFlip: true });
            annotationLayer = new pdfjsLib.AnnotationLayer({
              div: annotationContainer,
              accessibilityManager: null as never,
              annotationCanvasMap: new Map(),
              annotationEditorUIManager: null,
              annotationStorage: doc.proxy.annotationStorage,
              page,
              viewport: clonedViewport,
              structTreeLayer: null as never,
              commentManager: null as never,
              linkService: linkService as never,
            });
            await annotationLayer.render({
              viewport: clonedViewport,
              div: annotationContainer,
              annotations,
              page,
              linkService: linkService as never,
              annotationStorage: doc.proxy.annotationStorage,
              renderForms: true,
              enableAnnotationEditing: false,
              enableScripting: false,
              hasJSActions: false,
              fieldObjects,
            });
          }
        }
        if (cancelled) return;

        if (!activeQuery) {
          setHighlights([]);
          return;
        }

        const nextHighlights: HighlightRect[] = [];
        for (const item of items) {
          const lower = item.str.toLowerCase();
          if (!item.width || !lower) continue;

          let at = 0;
          let idx: number;
          while ((idx = lower.indexOf(activeQuery, at)) > -1) {
            const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
            const h = Math.hypot(tx[2], tx[3]);
            const w = item.width * viewport.scale;
            const len = lower.length;
            nextHighlights.push({
              left: tx[4] + (w * idx) / len,
              top: tx[5] - h,
              width: (w * activeQuery.length) / len,
              height: h * 1.15,
            });
            at = idx + activeQuery.length;
          }
        }
        if (!cancelled) {
          setHighlights(nextHighlights);
        }
      } catch {
        // Ignore cancelled render tasks when scrolling rapidly
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancellation errors
        }
      }
      if (textLayer) {
        try {
          textLayer.cancel();
        } catch {
          // Ignore cancellation errors
        }
      }
      if (annotationLayer) {
        try {
          annotationLayer.destroy();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [activeQuery, doc, effectiveInRange, fieldObjectsPromise, linkService, pageNumber, rotationOffset, scale, textCacheRef]);

  const filterParts: string[] = [];
  if (readingFilter === 'night') {
    filterParts.push('invert(0.9)', 'hue-rotate(180deg)');
  } else if (readingFilter === 'sepia') {
    filterParts.push('sepia(0.26)', 'brightness(0.96)', 'contrast(0.98)');
  }
  if (toneAdjustments.brightness !== 100) {
    filterParts.push(`brightness(${(toneAdjustments.brightness / 100).toFixed(2)})`);
  }
  const canvasFilterStyle = filterParts.length > 0 ? { filter: filterParts.join(' ') } : undefined;
  const warmthOpacity = Math.max(0, Math.min(0.42, (toneAdjustments.warmth / 100) * 0.42));
  const highlightBlendClass =
    readingFilter === 'night' ? 'mix-blend-screen opacity-80' : 'mix-blend-multiply';

  const svgVbWidth = 1000;
  const svgVbHeight = Math.max(100, Math.round(1000 * (size.height / Math.max(1, size.width))));

  const toNormalizedPoint = (e: { clientX: number; clientY: number }): PdfInkPoint => {
    const rect = slotRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { xRatio: 0, yRatio: 0 };
    return {
      xRatio: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      yRatio: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleDrawPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawMode) return;
    if (!e.isPrimary || drawingPointerIdRef.current !== null) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingPointerIdRef.current = e.pointerId;
    const pt = toNormalizedPoint(e);
    activePointsRef.current = [pt];
    setLiveInkPoints([pt]);
  };

  const handleDrawPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawingPointerIdRef.current !== e.pointerId || !activePointsRef.current) return;
    e.stopPropagation();
    const pt = toNormalizedPoint(e);
    const pts = activePointsRef.current;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.xRatio - prev.xRatio, pt.yRatio - prev.yRatio) < 0.0022) return;
    const next = [...pts, pt];
    activePointsRef.current = next;
    setLiveInkPoints(next);
  };

  const finishDrawStroke = (e: React.PointerEvent<SVGSVGElement>, commit: boolean) => {
    if (drawingPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    drawingPointerIdRef.current = null;
    const completed = activePointsRef.current;
    activePointsRef.current = null;
    setLiveInkPoints(null);
    if (commit && completed && completed.length > 0) {
      onAddInkStroke(pageNumber, completed);
    }
  };

  const handleShapePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!shapeMode) return;
    if (!e.isPrimary || shapePointerIdRef.current !== null) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    shapePointerIdRef.current = e.pointerId;
    const pt = toNormalizedPoint(e);
    shapeStartRef.current = pt;
    setLiveShape({ startX: pt.xRatio, startY: pt.yRatio, endX: pt.xRatio, endY: pt.yRatio });
  };

  const handleShapePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (shapePointerIdRef.current !== e.pointerId || !shapeStartRef.current) return;
    e.stopPropagation();
    const pt = toNormalizedPoint(e);
    setLiveShape({
      startX: shapeStartRef.current.xRatio,
      startY: shapeStartRef.current.yRatio,
      endX: pt.xRatio,
      endY: pt.yRatio,
    });
  };

  const finishShapeStroke = (e: React.PointerEvent<SVGSVGElement>, commit: boolean) => {
    if (shapePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    shapePointerIdRef.current = null;
    const start = shapeStartRef.current;
    shapeStartRef.current = null;
    const end = toNormalizedPoint(e);
    setLiveShape(null);
    if (commit && start && Math.hypot(end.xRatio - start.xRatio, end.yRatio - start.yRatio) > 0.008) {
      onAddShape(pageNumber, start.xRatio, start.yRatio, end.xRatio, end.yRatio);
    }
  };

  const renderShapeSvg = (
    kind: ShapeKind,
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    strokeColor: string,
    strokeW: number,
    isHitTarget = false
  ) => {
    const x1 = sx * svgVbWidth;
    const y1 = sy * svgVbHeight;
    const x2 = ex * svgVbWidth;
    const y2 = ey * svgVbHeight;
    const sw = isHitTarget ? Math.max(18, strokeW * 4) : strokeW;
    const color = isHitTarget ? 'transparent' : strokeColor;
    const cls = isHitTarget ? 'pointer-events-stroke cursor-pointer' : undefined;

    if (kind === 'rect') {
      return (
        <rect
          x={Math.min(x1, x2)}
          y={Math.min(y1, y2)}
          width={Math.max(1, Math.abs(x2 - x1))}
          height={Math.max(1, Math.abs(y2 - y1))}
          fill="none"
          stroke={color}
          strokeWidth={sw}
          rx={2}
          className={cls}
        />
      );
    }
    if (kind === 'ellipse') {
      return (
        <ellipse
          cx={(x1 + x2) / 2}
          cy={(y1 + y2) / 2}
          rx={Math.max(1, Math.abs(x2 - x1) / 2)}
          ry={Math.max(1, Math.abs(y2 - y1) / 2)}
          fill="none"
          stroke={color}
          strokeWidth={sw}
          className={cls}
        />
      );
    }
    const arrowHead = kind === 'arrow' ? buildArrowPoints(x1, y1, x2, y2, strokeW) : null;
    return (
      <g className={cls}>
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={color}
          strokeWidth={sw}
          strokeLinecap="round"
        />
        {arrowHead ? (
          <path
            d={arrowHead}
            fill="none"
            stroke={color}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
      </g>
    );
  };

  return (
    <div
      ref={slotRef}
      data-page-number={pageNumber}
      onClick={(e) => {
        if (pendingSignature) {
          e.stopPropagation();
          const pt = toNormalizedPoint(e);
          onPlaceSignature(pageNumber, pt.xRatio, pt.yRatio);
        } else if (stickyNoteMode && !eraserMode && !drawMode && !shapeMode) {
          e.stopPropagation();
          const pt = toNormalizedPoint(e);
          const createdId = onAddStickyNote(pageNumber, pt.xRatio, pt.yRatio);
          if (createdId) {
            onSelectSignature(null);
            onSelectTextBox(null);
            onToggleStickyNoteOpen(createdId);
          }
        } else if (textMode && !eraserMode && !drawMode && !shapeMode) {
          e.stopPropagation();
          const pt = toNormalizedPoint(e);
          const createdId = onAddTextBox(pageNumber, pt.xRatio, pt.yRatio);
          if (createdId) {
            onSelectSignature(null);
            onSelectTextBox(createdId);
          }
        } else {
          onSelectSignature(null);
          onSelectTextBox(null);
          onToggleStickyNoteOpen(null);
        }
      }}
      style={{ width: `${size.width}px`, height: `${size.height}px` }}
      className={`relative border border-[#1a1a18]/15 shadow-[0_6px_22px_rgba(26,26,24,0.12)] sm:shadow-[20px_20px_0px_rgba(26,26,24,0.06)] dark:border-[#2e2e2a] dark:shadow-[0_6px_24px_rgba(0,0,0,0.48)] sm:dark:shadow-[12px_12px_0px_rgba(0,0,0,0.45)] ${
        readingFilter === 'night'
          ? 'bg-[#1a1a18]'
          : readingFilter === 'sepia'
            ? 'bg-[#f4ecd8]'
            : 'bg-white'
      } ${pendingSignature || stickyNoteMode || shapeMode ? 'cursor-crosshair' : textMode ? 'cursor-text' : ''}`}
    >
      {effectiveInRange ? <canvas ref={canvasRef} style={canvasFilterStyle} className="block" /> : null}
      {warmthOpacity > 0 ? (
        <div
          aria-hidden="true"
          style={{ backgroundColor: `rgba(255, 168, 56, ${warmthOpacity.toFixed(3)})` }}
          className={`pointer-events-none absolute inset-0 z-[1] ${
            readingFilter === 'night' ? 'mix-blend-soft-light' : 'mix-blend-multiply'
          }`}
        />
      ) : null}
      {userHighlights.length > 0
        ? userHighlights.map((highlight) => {
            const noteText = highlight.note?.trim();
            const firstRect = highlight.rects[0];
            const swatchHex =
              HIGHLIGHT_COLOR_OPTIONS.find((opt) => opt.id === highlight.color)?.swatchHex ??
              '#facc15';
            const style = highlight.style ?? 'highlight';
            return (
              <span key={highlight.id} className="contents">
                {highlight.rects.map((rect, idx) => {
                  const commonPos = {
                    left: `${rect.leftRatio * 100}%`,
                    top: `${rect.topRatio * 100}%`,
                    width: `${rect.widthRatio * 100}%`,
                    height: `${rect.heightRatio * 100}%`,
                  };
                  const visualMarkup =
                    style === 'underline' ? (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: swatchHex }}
                        className="absolute inset-x-0 bottom-[6%] h-[max(2px,13%)] rounded-full opacity-95"
                      />
                    ) : style === 'strikethrough' ? (
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: swatchHex }}
                        className="absolute inset-x-0 top-1/2 h-[max(2px,13%)] -translate-y-1/2 rounded-full opacity-95"
                      />
                    ) : null;

                  return eraserMode ? (
                    <button
                      key={`${highlight.id}-${idx}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveHighlight(highlight.id);
                      }}
                      aria-label={`Erase ${highlight.color} ${style}`}
                      title={`Click to erase ${style}`}
                      style={{
                        ...commonPos,
                        backgroundColor:
                          style === 'highlight'
                            ? getHighlightOverlayColor(highlight.color)
                            : 'transparent',
                      }}
                      className={`pointer-events-auto absolute z-[3] cursor-pointer rounded-[1px] ${
                        style === 'highlight' ? highlightBlendClass : ''
                      } transition-opacity hover:opacity-75 hover:outline-2 hover:outline-[#b91c1c] focus-visible:outline-2 focus-visible:outline-[#1a1a18] dark:hover:outline-[#f87171] dark:focus-visible:outline-[#f2f0eb]`}
                    >
                      {visualMarkup}
                    </button>
                  ) : (
                    <div
                      key={`${highlight.id}-${idx}`}
                      style={{
                        ...commonPos,
                        backgroundColor:
                          style === 'highlight'
                            ? getHighlightOverlayColor(highlight.color)
                            : 'transparent',
                      }}
                      className={`pointer-events-none absolute z-[1] rounded-[1px] ${
                        style === 'highlight' ? highlightBlendClass : ''
                      }`}
                    >
                      {visualMarkup}
                    </div>
                  );
                })}
                {!eraserMode && noteText && firstRect ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenHighlightNote?.(highlight.id);
                    }}
                    title={noteText}
                    aria-label={`View note: ${noteText}`}
                    style={{
                      left: `${Math.min(96, (firstRect.leftRatio + firstRect.widthRatio) * 100)}%`,
                      top: `${Math.max(0, firstRect.topRatio * 100)}%`,
                      backgroundColor: swatchHex,
                    }}
                    className="pointer-events-auto absolute z-[4] flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[#1a1a18] shadow-[0_4px_12px_rgba(26,26,24,0.28)] transition-transform hover:scale-110"
                  >
                    <MessageSquare className="h-2.5 w-2.5" aria-hidden="true" />
                  </button>
                ) : null}
              </span>
            );
          })
        : null}
      {effectiveInRange && highlights.length > 0
        ? highlights.map((rect, idx) => (
            <div
              key={idx}
              style={{
                left: `${rect.left}px`,
                top: `${rect.top}px`,
                width: `${rect.width}px`,
                height: `${rect.height}px`,
              }}
              className={`pointer-events-none absolute z-[1] rounded-[2px] bg-[#d4ff00]/65 ${highlightBlendClass}`}
            />
          ))
        : null}

      {/* Freehand Ink & Shapes Layer */}
      {inkStrokes.length > 0 || liveInkPoints || shapes.length > 0 || liveShape ? (
        <svg
          viewBox={`0 0 ${svgVbWidth} ${svgVbHeight}`}
          className={`absolute inset-0 z-[2] h-full w-full overflow-visible ${
            eraserMode ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {inkStrokes.map((stroke) => {
            const pathD = pointsToSvgPath(stroke.points, svgVbWidth, svgVbHeight);
            const sw = Math.max(1.5, stroke.widthRatio * svgVbWidth);
            const colorHex = getInkColorHex(stroke.color);
            return (
              <g key={stroke.id}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={colorHex}
                  strokeWidth={sw}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {eraserMode ? (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={Math.max(18, sw * 4)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-stroke cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveInkStroke(stroke.id);
                    }}
                  />
                ) : null}
              </g>
            );
          })}
          {shapes.map((sh) => {
            const sw = Math.max(2, sh.widthRatio * svgVbWidth);
            const colorHex = getInkColorHex(sh.color);
            return (
              <g
                key={sh.id}
                onClick={
                  eraserMode
                    ? (e) => {
                        e.stopPropagation();
                        onRemoveShape(sh.id);
                      }
                    : undefined
                }
              >
                {renderShapeSvg(sh.kind, sh.startXRatio, sh.startYRatio, sh.endXRatio, sh.endYRatio, colorHex, sw)}
                {eraserMode
                  ? renderShapeSvg(
                      sh.kind,
                      sh.startXRatio,
                      sh.startYRatio,
                      sh.endXRatio,
                      sh.endYRatio,
                      colorHex,
                      sw,
                      true
                    )
                  : null}
              </g>
            );
          })}
          {liveInkPoints && liveInkPoints.length > 0 ? (
            <path
              d={pointsToSvgPath(liveInkPoints, svgVbWidth, svgVbHeight)}
              fill="none"
              stroke={getInkColorHex(inkColor)}
              strokeWidth={Math.max(1.5, inkWidthRatio * svgVbWidth)}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          {liveShape
            ? renderShapeSvg(
                shapeKind,
                liveShape.startX,
                liveShape.startY,
                liveShape.endX,
                liveShape.endY,
                getInkColorHex(inkColor),
                Math.max(2, inkWidthRatio * svgVbWidth)
              )
            : null}
        </svg>
      ) : null}

      {/* Floating Sticky Note Pins Layer */}
      {stickyNotes.map((sn) => (
        <StickyNotePin
          key={sn.id}
          note={sn}
          pageWidth={size.width}
          pageHeight={size.height}
          isOpen={openStickyNoteId === sn.id}
          eraserMode={eraserMode}
          interactiveBlocked={drawMode || shapeMode || Boolean(pendingSignature)}
          onToggleOpen={(id) => {
            onToggleStickyNoteOpen(id);
            if (id) {
              onSelectSignature(null);
              onSelectTextBox(null);
            }
          }}
          onUpdate={onUpdateStickyNote}
          onRemove={onRemoveStickyNote}
        />
      ))}

      {/* Placed Signatures Layer */}
      {signatures.map((sig) => (
        <PlacedSignatureBox
          key={sig.id}
          signature={sig}
          pageWidth={size.width}
          pageHeight={size.height}
          selected={selectedSignatureId === sig.id}
          eraserMode={eraserMode}
          drawMode={drawMode || shapeMode}
          onSelect={(id) => {
            onSelectSignature(id);
            onSelectTextBox(null);
          }}
          onUpdate={onUpdateSignaturePlacement}
          onRemove={onRemoveSignaturePlacement}
        />
      ))}

      {/* Placed Typed Text Boxes Layer */}
      {textBoxes.map((tb) => (
        <PlacedTextBox
          key={tb.id}
          textBox={tb}
          pageWidth={size.width}
          pageHeight={size.height}
          selected={selectedTextBoxId === tb.id}
          autoFocus={autoFocusTextBoxId === tb.id}
          eraserMode={eraserMode}
          drawMode={drawMode || shapeMode}
          onSelect={(id) => {
            onSelectTextBox(id);
            if (id) onSelectSignature(null);
          }}
          onClearAutoFocus={onClearAutoFocusTextBox}
          onUpdate={onUpdateTextBox}
          onRemove={onRemoveTextBox}
        />
      ))}

      {effectiveInRange ? (
        <>
          <div
            ref={textLayerRef}
            className="textLayer"
            onPointerDown={(e) => e.currentTarget.classList.add('selecting')}
            onPointerUp={(e) => e.currentTarget.classList.remove('selecting')}
            onPointerCancel={(e) => e.currentTarget.classList.remove('selecting')}
          />
          <div
            ref={annotationLayerRef}
            className="annotationLayer"
            onInput={() => onFormFieldActivity?.()}
            onChange={() => onFormFieldActivity?.()}
          />
        </>
      ) : null}

      {/* Active Pen Drawing Surface */}
      {drawMode ? (
        <svg
          aria-label={`Draw ink on page ${pageNumber}`}
          onPointerDown={handleDrawPointerDown}
          onPointerMove={handleDrawPointerMove}
          onPointerUp={(e) => finishDrawStroke(e, true)}
          onPointerCancel={(e) => finishDrawStroke(e, false)}
          className="absolute inset-0 z-[6] h-full w-full touch-none cursor-crosshair"
        />
      ) : null}

      {/* Active Shape Drawing Surface */}
      {shapeMode ? (
        <svg
          aria-label={`Draw ${shapeKind} shape on page ${pageNumber}`}
          onPointerDown={handleShapePointerDown}
          onPointerMove={handleShapePointerMove}
          onPointerUp={(e) => finishShapeStroke(e, true)}
          onPointerCancel={(e) => finishShapeStroke(e, false)}
          className="absolute inset-0 z-[6] h-full w-full touch-none cursor-crosshair"
        />
      ) : null}
    </div>
  );
}

function mergeLineRects(rects: PdfTextHighlightRect[]): PdfTextHighlightRect[] {
  if (rects.length <= 1) return rects;
  const sorted = [...rects].sort((a, b) =>
    Math.abs(a.topRatio - b.topRatio) < 0.004
      ? a.leftRatio - b.leftRatio
      : a.topRatio - b.topRatio
  );
  const merged: PdfTextHighlightRect[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    const sameRow =
      Math.abs(prev.topRatio - curr.topRatio) < 0.006 &&
      Math.abs(prev.heightRatio - curr.heightRatio) < 0.008;
    const prevRight = prev.leftRatio + prev.widthRatio;
    const currRight = curr.leftRatio + curr.widthRatio;
    if (sameRow && curr.leftRatio <= prevRight + 0.006) {
      const nextRight = Math.max(prevRight, currRight);
      const nextTop = Math.min(prev.topRatio, curr.topRatio);
      const nextBottom = Math.max(
        prev.topRatio + prev.heightRatio,
        curr.topRatio + curr.heightRatio
      );
      prev.leftRatio = Math.min(prev.leftRatio, curr.leftRatio);
      prev.topRatio = nextTop;
      prev.widthRatio = nextRight - prev.leftRatio;
      prev.heightRatio = nextBottom - nextTop;
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

interface ActiveSelectionState {
  x: number;
  y: number;
  placeBelow: boolean;
  openColorsBelow: boolean;
  text: string;
  pages: Array<{ pageNumber: number; rects: PdfTextHighlightRect[] }>;
  overlappingHighlightIds: string[];
}

function rectsIntersect(a: PdfTextHighlightRect, b: PdfTextHighlightRect, pad = 0.004): boolean {
  const aLeft = a.leftRatio - pad;
  const aTop = a.topRatio - pad;
  const aRight = a.leftRatio + a.widthRatio + pad;
  const aBottom = a.topRatio + a.heightRatio + pad;
  const bLeft = b.leftRatio;
  const bTop = b.topRatio;
  const bRight = b.leftRatio + b.widthRatio;
  const bBottom = b.topRatio + b.heightRatio;
  return aLeft < bRight && aRight > bLeft && aTop < bBottom && aBottom > bTop;
}

export function PdfStage({
  doc,
  scale,
  minScale,
  maxScale,
  currentPage,
  fitMode,
  layoutMode,
  readingFilter,
  toneAdjustments,
  rotationOffset,
  focusMode,
  topOverlayInset = false,
  sidebarOpen,
  activeQuery,
  scrollRequest,
  scrollTopRef,
  textCacheRef,
  userHighlights,
  inkStrokes,
  shapes,
  stickyNotes,
  signatures,
  textBoxes,
  eraserMode,
  drawMode,
  textMode,
  shapeMode,
  shapeKind,
  stickyNoteMode,
  inkColor,
  inkWidthRatio,
  pendingSignature,
  onAddHighlights,
  onRemoveHighlights,
  onAddInkStroke,
  onRemoveInkStroke,
  onAddShape,
  onRemoveShape,
  onAddStickyNote,
  onUpdateStickyNote,
  onRemoveStickyNote,
  onPlaceSignature,
  onUpdateSignaturePlacement,
  onRemoveSignaturePlacement,
  onAddTextBox,
  onUpdateTextBox,
  onRemoveTextBox,
  onFormFieldActivity,
  onOpenHighlightNote,
  onLookupText,
  isDark = false,
  onLinkNavigate,
  onNavigatePage,
  onFitScaleComputed,
  onPinchScaleCommit,
  onDoubleTapZoom,
  onVisiblePageChange,
  onScrollProgressChange,
}: PdfStageProps) {
  const stageRef = useRef<HTMLElement | null>(null);
  const pageElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const [observer, setObserver] = useState<IntersectionObserver | null>(null);
  const [selectedSignatureId, setSelectedSignatureId] = useState<string | null>(null);
  const [selectedTextBoxId, setSelectedTextBoxId] = useState<string | null>(null);
  const [openStickyNoteId, setOpenStickyNoteId] = useState<string | null>(null);
  const [autoFocusTextBoxId, setAutoFocusTextBoxId] = useState<string | null>(null);
  const programmaticScrollRef = useRef(false);
  const pendingScrollRatioRef = useRef<number | null>(null);
  const pendingScrollTopRef = useRef<{ top: number; scale: number } | null>(null);
  const pendingRatioTimerRef = useRef<number | null>(null);
  const lastComputedRef = useRef<{
    w: number;
    h: number;
    mode: FitMode;
    spread: boolean;
    single: boolean;
    overlayTop: boolean;
    rotation: PageRotation;
    baseW: number;
    baseH: number;
  }>({
    w: 0,
    h: 0,
    mode: null,
    spread: false,
    single: false,
    overlayTop: false,
    rotation: 0,
    baseW: 0,
    baseH: 0,
  });
  const pageBaseSizesRef = useRef<Map<number, { w: number; h: number }>>(new Map());
  const [activePageBaseSize, setActivePageBaseSize] = useState<{ w: number; h: number }>({
    w: doc.baseWidth,
    h: doc.baseHeight,
  });
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const layoutModeRef = useRef(layoutMode);
  layoutModeRef.current = layoutMode;
  const [activeSelection, setActiveSelection] = useState<ActiveSelectionState | null>(null);
  const noteComposerOpenRef = useRef(false);
  const userHighlightsRef = useRef(userHighlights);
  userHighlightsRef.current = userHighlights;
  const eraserModeRef = useRef(eraserMode);
  eraserModeRef.current = eraserMode;
  const drawModeRef = useRef(drawMode);
  drawModeRef.current = drawMode;
  const textModeRef = useRef(textMode);
  textModeRef.current = textMode;
  const shapeModeRef = useRef(shapeMode);
  shapeModeRef.current = shapeMode;
  const stickyNoteModeRef = useRef(stickyNoteMode);
  stickyNoteModeRef.current = stickyNoteMode;
  const focusModeRef = useRef(focusMode);
  focusModeRef.current = focusMode;
  const pendingSignatureRef = useRef(pendingSignature);
  pendingSignatureRef.current = pendingSignature;
  const lastTouchEdgeTapAtRef = useRef(0);
  const onNavigatePageRef = useRef(onNavigatePage);
  onNavigatePageRef.current = onNavigatePage;
  const onLinkNavigateRef = useRef(onLinkNavigate);
  onLinkNavigateRef.current = onLinkNavigate;

  const fieldObjectsPromise = useMemo(
    () => doc.proxy.getFieldObjects().catch(() => null),
    [doc]
  );

  const linkService = useMemo<LightweightLinkService>(
    () => {
      const navigateFromLink = (targetPage: number) => {
        if (targetPage <= 0) return;
        const clamped = Math.max(1, Math.min(doc.numPages, targetPage));
        const fromPage = currentPageRef.current;
        if (clamped !== fromPage) {
          onLinkNavigateRef.current?.(fromPage, clamped);
        }
        onNavigatePageRef.current(clamped);
      };
      return {
        get pagesCount() {
          return doc.numPages;
        },
        get page() {
          return currentPageRef.current;
        },
        set page(val: number) {
          navigateFromLink(val);
        },
        rotation: rotationOffset,
        isInPresentationMode: false,
        externalLinkEnabled: true,
        eventBus: null,
        async goToDestination(dest: string | unknown[]) {
          const targetPage = await resolveDestinationPage(doc.proxy, dest);
          if (targetPage > 0) {
            navigateFromLink(targetPage);
          }
        },
        goToPage(val: number | string) {
          const parsed = typeof val === 'number' ? val : parseInt(val, 10);
          if (!Number.isNaN(parsed) && parsed > 0) {
            navigateFromLink(parsed);
          }
        },
        goToXY(pageNumber: number) {
          if (pageNumber > 0) {
            navigateFromLink(pageNumber);
          }
        },
        getDestinationHash() {
          return '#';
        },
        getAnchorUrl(anchor: string) {
          return anchor || '#';
        },
        addLinkAttributes(link: HTMLAnchorElement, url: string, newWindow?: boolean) {
          if (!url || typeof url !== 'string') return;
          link.href = url;
          link.target = newWindow === false ? '_self' : '_blank';
          link.rel = 'noopener noreferrer nofollow';
        },
        setHash() {},
        executeNamedAction(action: string) {
          if (action === 'NextPage') {
            navigateFromLink(currentPageRef.current + 1);
          } else if (action === 'PrevPage') {
            navigateFromLink(currentPageRef.current - 1);
          } else if (action === 'FirstPage') {
            navigateFromLink(1);
          } else if (action === 'LastPage') {
            navigateFromLink(doc.numPages);
          }
        },
      async executeSetOCGState() {},
      cachePageRef() {},
      isPageVisible() {
        return true;
      },
      isPageCached() {
        return true;
      },
    };
  }, [doc, rotationOffset]);

  const isSingleMode = layoutMode === 'single';
  const effectiveSpread = layoutMode === 'spread' && doc.numPages > 1;

  // Touch pinch-to-zoom & double-tap state
  const [pinchPreviewRatio, setPinchPreviewRatio] = useState(1);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchRatioRef = useRef(1);
  const touchMovedRef = useRef(false);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const minScaleRef = useRef(minScale);
  minScaleRef.current = minScale;
  const maxScaleRef = useRef(maxScale);
  maxScaleRef.current = maxScale;

  // Single-page horizontal swipe tracking (instant navigation, no curl animation)
  const swipeStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    width: number;
    canSwipePrev: boolean;
    canSwipeNext: boolean;
  } | null>(null);
  const swipeSamplesRef = useRef<Array<{ x: number; t: number }>>([]);
  const swipeActiveRef = useRef(false);
  const swipeDxRef = useRef(0);
  const docNumPagesRef = useRef(doc.numPages);
  docNumPagesRef.current = doc.numPages;

  const navigateStep = useCallback((direction: 'next' | 'prev') => {
    const targetPage =
      direction === 'next' ? currentPageRef.current + 1 : currentPageRef.current - 1;
    if (targetPage < 1 || targetPage > docNumPagesRef.current) return;
    onNavigatePageRef.current(targetPage);
  }, []);

  const noopRegisterPageEl = useCallback(() => {}, []);

  const registerPageEl = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) {
      pageElsRef.current.set(pageNumber, el);
    } else {
      pageElsRef.current.delete(pageNumber);
    }
  }, []);

  const updateScrollProgress = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (scrollTopRef) {
      scrollTopRef.current = stage.scrollTop;
    }
    if (layoutModeRef.current === 'single') {
      onScrollProgressChange(
        doc.numPages <= 1 ? 1 : Math.min(1, Math.max(0, currentPageRef.current / doc.numPages))
      );
      return;
    }
    const maxScroll = stage.scrollHeight - stage.clientHeight;
    if (maxScroll <= 1) {
      onScrollProgressChange(
        doc.numPages <= 1 ? 1 : Math.min(1, Math.max(0, currentPageRef.current / doc.numPages))
      );
      return;
    }
    const ratio = Math.min(1, Math.max(0, stage.scrollTop / maxScroll));
    onScrollProgressChange(ratio);
  }, [doc.numPages, onScrollProgressChange, scrollTopRef]);

  // Setup IntersectionObserver for page virtualization
  useEffect(() => {
    const root = stageRef.current;
    if (!root) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target.dispatchEvent(
            new CustomEvent('pdf-page-range', { detail: entry.isIntersecting })
          );
        }
      },
      { root, rootMargin: '1200px 0px' }
    );

    setObserver(io);
    return () => {
      io.disconnect();
      setObserver(null);
    };
  }, [doc]);

  // Reset cached intrinsic page sizes when opening a different document
  useEffect(() => {
    pageBaseSizesRef.current.clear();
    pageBaseSizesRef.current.set(1, { w: doc.baseWidth, h: doc.baseHeight });
    setActivePageBaseSize({ w: doc.baseWidth, h: doc.baseHeight });
  }, [doc]);

  // Track the current page's actual intrinsic size in single-page mode for mixed-size PDFs
  useEffect(() => {
    if (!isSingleMode) {
      setActivePageBaseSize((prev) =>
        prev.w === doc.baseWidth && prev.h === doc.baseHeight
          ? prev
          : { w: doc.baseWidth, h: doc.baseHeight }
      );
      return;
    }
    const safePage = Math.max(1, Math.min(doc.numPages, currentPage));
    const cached = pageBaseSizesRef.current.get(safePage);
    if (cached) {
      setActivePageBaseSize((prev) =>
        prev.w === cached.w && prev.h === cached.h ? prev : cached
      );
      return;
    }
    let cancelled = false;
    doc.proxy
      .getPage(safePage)
      .then((page) => {
        if (cancelled) return;
        const vp = page.getViewport({ scale: 1, rotation: page.rotate });
        const nextSize = { w: Math.max(1, vp.width), h: Math.max(1, vp.height) };
        pageBaseSizesRef.current.set(safePage, nextSize);
        setActivePageBaseSize((prev) =>
          prev.w === nextSize.w && prev.h === nextSize.h ? prev : nextSize
        );
      })
      .catch(() => {
        // Fallback to document base size if page metadata fails
      });
    return () => {
      cancelled = true;
    };
  }, [currentPage, doc, isSingleMode]);

  // Fit-width / fit-screen auto-recalculation on container resize, rotation, layout, overlay inset, or sidebar toggle
  useLayoutEffect(() => {
    if (!fitMode) {
      lastComputedRef.current = {
        w: 0,
        h: 0,
        mode: null,
        spread: effectiveSpread,
        single: isSingleMode,
        overlayTop: topOverlayInset,
        rotation: rotationOffset,
        baseW: 0,
        baseH: 0,
      };
      return;
    }
    const stage = stageRef.current;
    if (!stage) return;

    const isQuarterTurn = rotationOffset === 90 || rotationOffset === 270;
    const sourceW = isSingleMode ? activePageBaseSize.w : doc.baseWidth;
    const sourceH = isSingleMode ? activePageBaseSize.h : doc.baseHeight;
    const effBaseW = isQuarterTurn ? sourceH : sourceW;
    const effBaseH = isQuarterTurn ? sourceW : sourceH;

    const computeAndApply = () => {
      const isMobile = stage.clientWidth < 640;
      const hPadding = isSingleMode && isMobile ? 10 : isMobile ? 16 : 48;
      const topInsetPx = topOverlayInset
        ? isSingleMode && isMobile
          ? 41 + 7
          : isMobile
            ? 41 + 16
            : 41 + 24
        : isSingleMode && isMobile
          ? 7
          : isMobile
            ? 16
            : 28;
      const bottomInsetPx = isSingleMode && isMobile ? 8 : isMobile ? 20 : 28;
      const vPadding = topInsetPx + bottomInsetPx;
      const availableW = stage.clientWidth - hPadding;
      const availableH = stage.clientHeight - vPadding;
      if (availableW <= 0 || availableH <= 0) return;

      const pageAvailW = effectiveSpread ? Math.max(120, (availableW - 16) / 2) : availableW;
      const widthMinBound = isSingleMode && isMobile ? 0.25 : minScale;
      const nextScale =
        fitMode === 'screen'
          ? Math.min(
              maxScale,
              Math.max(
                0.25,
                Math.min(pageAvailW / effBaseW, availableH / effBaseH)
              )
            )
          : Math.min(maxScale, Math.max(widthMinBound, pageAvailW / effBaseW));

      const prev = lastComputedRef.current;
      if (
        prev.mode !== fitMode ||
        prev.spread !== effectiveSpread ||
        prev.single !== isSingleMode ||
        prev.overlayTop !== topOverlayInset ||
        prev.rotation !== rotationOffset ||
        Math.abs(effBaseW - prev.baseW) >= 1 ||
        Math.abs(effBaseH - prev.baseH) >= 1 ||
        Math.abs(availableW - prev.w) >= 2 ||
        (fitMode === 'screen' && Math.abs(availableH - prev.h) >= 2)
      ) {
        lastComputedRef.current = {
          w: availableW,
          h: availableH,
          mode: fitMode,
          spread: effectiveSpread,
          single: isSingleMode,
          overlayTop: topOverlayInset,
          rotation: rotationOffset,
          baseW: effBaseW,
          baseH: effBaseH,
        };
        if (Math.abs(nextScale - scaleRef.current) > 0.001) {
          onFitScaleComputed(nextScale);
        }
      }
    };

    computeAndApply();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRecompute = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(computeAndApply, 120);
    };

    const ro = new ResizeObserver(scheduleRecompute);
    ro.observe(stage);
    window.addEventListener('orientationchange', scheduleRecompute);

    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', scheduleRecompute);
      if (timer) clearTimeout(timer);
      lastComputedRef.current = {
        w: 0,
        h: 0,
        mode: null,
        spread: effectiveSpread,
        single: isSingleMode,
        overlayTop: topOverlayInset,
        rotation: rotationOffset,
        baseW: 0,
        baseH: 0,
      };
    };
  }, [
    activePageBaseSize.h,
    activePageBaseSize.w,
    doc,
    effectiveSpread,
    fitMode,
    isSingleMode,
    maxScale,
    minScale,
    onFitScaleComputed,
    rotationOffset,
    sidebarOpen,
    topOverlayInset,
  ]);

  // Explicit scroll-to-page, exact scrollTop, or scroll-ratio resume requests
  useLayoutEffect(() => {
    if (!scrollRequest) return;
    const stage = stageRef.current;
    const pageEl = pageElsRef.current.get(scrollRequest.page);
    if (!stage || !pageEl) return;

    if (pendingRatioTimerRef.current !== null) {
      window.clearTimeout(pendingRatioTimerRef.current);
      pendingRatioTimerRef.current = null;
    }

    if (isSingleMode) {
      pendingScrollTopRef.current = null;
      pendingScrollRatioRef.current = null;
      programmaticScrollRef.current = true;
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
      updateScrollProgress();
      const frame = requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
      });
      return () => cancelAnimationFrame(frame);
    }

    const pageScrollTop = Math.max(
      0,
      pageEl.getBoundingClientRect().top - stage.getBoundingClientRect().top + stage.scrollTop - 12
    );
    const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
    const hasExactScrollTop =
      typeof scrollRequest.scrollTop === 'number' &&
      Math.abs((scrollRequest.scrollScale ?? scaleRef.current) - scaleRef.current) < 0.001;

    if (hasExactScrollTop) {
      const clampedTop = Math.max(0, Math.min(maxScroll, scrollRequest.scrollTop!));
      pendingScrollTopRef.current = { top: clampedTop, scale: scaleRef.current };
      pendingScrollRatioRef.current =
        typeof scrollRequest.scrollRatio === 'number'
          ? Math.min(1, Math.max(0, scrollRequest.scrollRatio))
          : null;
      pendingRatioTimerRef.current = window.setTimeout(() => {
        pendingScrollTopRef.current = null;
        pendingScrollRatioRef.current = null;
        pendingRatioTimerRef.current = null;
      }, 450);

      programmaticScrollRef.current = true;
      stage.scrollTop = clampedTop;
    } else if (typeof scrollRequest.scrollRatio === 'number') {
      const clampedRatio = Math.min(1, Math.max(0, scrollRequest.scrollRatio));
      pendingScrollTopRef.current = null;
      pendingScrollRatioRef.current = clampedRatio;
      pendingRatioTimerRef.current = window.setTimeout(() => {
        pendingScrollRatioRef.current = null;
        pendingRatioTimerRef.current = null;
      }, 450);

      programmaticScrollRef.current = true;
      stage.scrollTop = maxScroll > 1 ? Math.round(clampedRatio * maxScroll) : pageScrollTop;
    } else {
      pendingScrollTopRef.current = null;
      pendingScrollRatioRef.current = null;
      programmaticScrollRef.current = true;
      stage.scrollTop = pageScrollTop;
    }

    updateScrollProgress();

    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
        updateScrollProgress();
      });
    });
    return () => {
      cancelAnimationFrame(outerFrame);
      if (innerFrame) cancelAnimationFrame(innerFrame);
    };
  }, [isSingleMode, scrollRequest, updateScrollProgress]);

  // Keep current page (or pending initial scroll offset/ratio) anchored when zoom scale, layout, or spread changes
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const pageEl = pageElsRef.current.get(currentPageRef.current);
    if (!stage || !pageEl) return;

    if (isSingleMode) {
      programmaticScrollRef.current = true;
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
      updateScrollProgress();
      const frame = requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
      });
      return () => cancelAnimationFrame(frame);
    }

    programmaticScrollRef.current = true;
    const pendingTop = pendingScrollTopRef.current;
    const pendingRatio = pendingScrollRatioRef.current;
    const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
    if (pendingTop && Math.abs(pendingTop.scale - scale) < 0.001) {
      stage.scrollTop = Math.max(0, Math.min(maxScroll, pendingTop.top));
    } else if (pendingRatio !== null && maxScroll > 1) {
      stage.scrollTop = Math.round(pendingRatio * maxScroll);
    } else {
      stage.scrollTop = Math.max(
        0,
        pageEl.getBoundingClientRect().top - stage.getBoundingClientRect().top + stage.scrollTop - 12
      );
    }
    updateScrollProgress();

    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
        updateScrollProgress();
      });
    });
    return () => {
      cancelAnimationFrame(outerFrame);
      if (innerFrame) cancelAnimationFrame(innerFrame);
    };
  }, [effectiveSpread, isSingleMode, scale, updateScrollProgress]);

  // Passive scroll tracking & progress sync on resize
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    updateScrollProgress();

    let rafId = 0;
    const handleScroll = () => {
      if (rafId || programmaticScrollRef.current) return;
      if (layoutModeRef.current === 'single') {
        if (scrollTopRef) {
          scrollTopRef.current = stage.scrollTop;
        }
        return;
      }
      pendingScrollTopRef.current = null;
      pendingScrollRatioRef.current = null;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (programmaticScrollRef.current) return;
        const stageRect = stage.getBoundingClientRect();
        const threshold = stage.clientHeight / 3;
        let best = 1;
        let bestTop = -Infinity;
        for (let i = 1; i <= doc.numPages; i++) {
          const el = pageElsRef.current.get(i);
          if (!el) continue;
          const relTop = el.getBoundingClientRect().top - stageRect.top;
          if (relTop <= threshold) {
            if (relTop > bestTop + 8) {
              best = i;
              bestTop = relTop;
            }
          } else {
            break;
          }
        }
        onVisiblePageChange(best);
        updateScrollProgress();
      });
    };

    const ro = new ResizeObserver(() => {
      updateScrollProgress();
    });
    ro.observe(stage);

    stage.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      ro.disconnect();
      stage.removeEventListener('scroll', handleScroll);
      if (rafId) cancelAnimationFrame(rafId);
      if (pendingRatioTimerRef.current !== null) {
        window.clearTimeout(pendingRatioTimerRef.current);
        pendingRatioTimerRef.current = null;
      }
    };
  }, [doc, onVisiblePageChange, updateScrollProgress]);

  // Touch pinch-to-zoom & double-tap zoom
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const getDistance = (t1: Touch, t2: Touch) =>
      Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        if (e.cancelable) e.preventDefault();
        swipeStartRef.current = null;
        swipeActiveRef.current = false;
        swipeDxRef.current = 0;
        pinchStartDistRef.current = getDistance(e.touches[0], e.touches[1]);
        pinchRatioRef.current = 1;
        touchMovedRef.current = true;
        stage.querySelectorAll('.textLayer.selecting').forEach((el) => el.classList.remove('selecting'));
      } else if (e.touches.length === 1) {
        touchMovedRef.current = false;
        const touch = e.touches[0];
        touchStartPosRef.current = {
          x: touch.clientX,
          y: touch.clientY,
        };
        if (
          layoutModeRef.current === 'single' &&
          !eraserModeRef.current &&
          !drawModeRef.current &&
          !textModeRef.current &&
          !pendingSignatureRef.current &&
          !isInteractiveStageTarget(e.target) &&
          !window.getSelection()?.toString().trim()
        ) {
          const hasHOverflow = stage.scrollWidth > stage.clientWidth + 4;
          const activeEl = pageElsRef.current.get(currentPageRef.current);
          const pageWidth = activeEl?.getBoundingClientRect().width || stage.clientWidth || 360;
          const now = Date.now();
          swipeStartRef.current = {
            x: touch.clientX,
            y: touch.clientY,
            time: now,
            width: Math.max(200, pageWidth),
            canSwipePrev: !hasHOverflow || stage.scrollLeft <= 2,
            canSwipeNext:
              !hasHOverflow || stage.scrollLeft + stage.clientWidth >= stage.scrollWidth - 2,
          };
          swipeSamplesRef.current = [{ x: touch.clientX, t: now }];
          swipeActiveRef.current = false;
          swipeDxRef.current = 0;
        } else {
          swipeStartRef.current = null;
          swipeSamplesRef.current = [];
          swipeActiveRef.current = false;
          swipeDxRef.current = 0;
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        const currentDist = getDistance(e.touches[0], e.touches[1]);
        if (!pinchStartDistRef.current) {
          pinchStartDistRef.current = currentDist;
          pinchRatioRef.current = 1;
          return;
        }
        const rawRatio = currentDist / pinchStartDistRef.current;
        const minRatio = Math.min(minScaleRef.current, scaleRef.current) / scaleRef.current;
        const maxRatio = maxScaleRef.current / scaleRef.current;
        const clampedRatio = Math.min(maxRatio, Math.max(minRatio, rawRatio));
        pinchRatioRef.current = clampedRatio;
        setPinchPreviewRatio(clampedRatio);
      } else if (e.touches.length === 1 && touchStartPosRef.current) {
        const dxRaw = e.touches[0].clientX - touchStartPosRef.current.x;
        const dyRaw = e.touches[0].clientY - touchStartPosRef.current.y;
        const dx = Math.abs(dxRaw);
        const dy = Math.abs(dyRaw);
        if (dx > 12 || dy > 12) {
          touchMovedRef.current = true;
        }

        const swipeStart = swipeStartRef.current;
        if (swipeStart && layoutModeRef.current === 'single') {
          if (!swipeActiveRef.current) {
            if (dx > 12 && dx > dy * 1.25) {
              const goingPrev = dxRaw > 0;
              const allowed = goingPrev
                ? swipeStart.canSwipePrev && currentPageRef.current > 1
                : swipeStart.canSwipeNext && currentPageRef.current < docNumPagesRef.current;
              if (allowed) {
                swipeActiveRef.current = true;
              } else {
                swipeStartRef.current = null;
              }
            } else if (dy > 14) {
              swipeStartRef.current = null;
            }
          }
          if (swipeActiveRef.current) {
            if (e.cancelable) e.preventDefault();
            const now = Date.now();
            swipeSamplesRef.current.push({ x: e.touches[0].clientX, t: now });
            const cutoff = now - 140;
            while (swipeSamplesRef.current.length > 2 && swipeSamplesRef.current[0].t < cutoff) {
              swipeSamplesRef.current.shift();
            }
            swipeDxRef.current = dxRaw;
          }
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (pinchStartDistRef.current !== null && e.touches.length < 2) {
        const committedRatio = pinchRatioRef.current;
        pinchStartDistRef.current = null;
        pinchRatioRef.current = 1;
        setPinchPreviewRatio(1);
        if (Math.abs(committedRatio - 1) > 0.03) {
          const minBound = Math.min(minScaleRef.current, scaleRef.current);
          const nextScale = Math.min(
            maxScaleRef.current,
            Math.max(minBound, scaleRef.current * committedRatio)
          );
          onPinchScaleCommit(nextScale);
        }
        return;
      }

      if (e.touches.length === 0 && swipeStartRef.current && swipeActiveRef.current) {
        const start = swipeStartRef.current;
        const finalDx = swipeDxRef.current;
        const now = Date.now();
        const totalDt = Math.max(16, now - start.time);
        const avgVelocity = Math.abs(finalDx) / totalDt;
        const samples = swipeSamplesRef.current;
        let releaseVelocity = avgVelocity;
        if (samples.length >= 2) {
          const oldest = samples[0];
          const newest = samples[samples.length - 1];
          const sampleDt = newest.t - oldest.t;
          if (sampleDt >= 12) {
            releaseVelocity = Math.abs(newest.x - oldest.x) / sampleDt;
          }
        }
        const effectiveVelocity = Math.max(0, releaseVelocity * 0.75 + avgVelocity * 0.25);

        const direction: 'next' | 'prev' = finalDx < 0 ? 'next' : 'prev';
        const targetPage =
          direction === 'next' ? currentPageRef.current + 1 : currentPageRef.current - 1;
        const canTurn =
          direction === 'next'
            ? start.canSwipeNext && targetPage <= docNumPagesRef.current
            : start.canSwipePrev && targetPage >= 1;
        const shouldComplete =
          canTurn &&
          ((Math.abs(finalDx) >= Math.min(96, start.width * 0.24)) ||
            (effectiveVelocity >= 0.35 && Math.abs(finalDx) >= 34));

        swipeStartRef.current = null;
        swipeSamplesRef.current = [];
        swipeActiveRef.current = false;
        swipeDxRef.current = 0;
        lastTapRef.current = null;

        if (shouldComplete) {
          onNavigatePageRef.current(targetPage);
        }
        return;
      }

      if (e.touches.length === 0) {
        swipeStartRef.current = null;
        swipeSamplesRef.current = [];
        swipeActiveRef.current = false;
        swipeDxRef.current = 0;
      }

      if (e.touches.length === 0 && e.changedTouches.length === 1 && !touchMovedRef.current) {
        if (
          eraserModeRef.current ||
          drawModeRef.current ||
          textModeRef.current ||
          shapeModeRef.current ||
          stickyNoteModeRef.current ||
          pendingSignatureRef.current ||
          window.getSelection()?.toString().trim()
        ) {
          lastTapRef.current = null;
          return;
        }
        const touch = e.changedTouches[0];

        const edgeTapAllowed =
          focusModeRef.current ||
          layoutModeRef.current === 'single' ||
          layoutModeRef.current === 'spread';
        if (edgeTapAllowed && !isInteractiveStageTarget(e.target)) {
          const rect = stage.getBoundingClientRect();
          if (rect.width > 0) {
            const relX = (touch.clientX - rect.left) / rect.width;
            if (relX <= 0.22) {
              lastTouchEdgeTapAtRef.current = Date.now();
              lastTapRef.current = null;
              navigateStep('prev');
              return;
            }
            if (relX >= 0.78) {
              lastTouchEdgeTapAtRef.current = Date.now();
              lastTapRef.current = null;
              navigateStep('next');
              return;
            }
          }
        }

        const now = Date.now();
        const prev = lastTapRef.current;
        if (
          prev &&
          now - prev.time < 300 &&
          Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y) < 32
        ) {
          lastTapRef.current = null;
          onDoubleTapZoom();
        } else {
          lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
        }
      }
    };

    const handleWheelZoom = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.deltaY === 0) return;
      const factor = Math.exp(-e.deltaY * 0.008);
      const nextScale = Math.min(
        maxScaleRef.current,
        Math.max(minScaleRef.current, scaleRef.current * factor)
      );
      if (Math.abs(nextScale - scaleRef.current) > 0.002) {
        onPinchScaleCommit(nextScale);
      }
    };

    const preventSafariGesture = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };

    stage.addEventListener('touchstart', handleTouchStart, { passive: false });
    stage.addEventListener('touchmove', handleTouchMove, { passive: false });
    stage.addEventListener('touchend', handleTouchEnd, { passive: true });
    stage.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    stage.addEventListener('wheel', handleWheelZoom, { passive: false });
    stage.addEventListener('gesturestart', preventSafariGesture, { passive: false });
    stage.addEventListener('gesturechange', preventSafariGesture, { passive: false });
    stage.addEventListener('gestureend', preventSafariGesture, { passive: false });

    return () => {
      stage.removeEventListener('touchstart', handleTouchStart);
      stage.removeEventListener('touchmove', handleTouchMove);
      stage.removeEventListener('touchend', handleTouchEnd);
      stage.removeEventListener('touchcancel', handleTouchEnd);
      stage.removeEventListener('wheel', handleWheelZoom);
      stage.removeEventListener('gesturestart', preventSafariGesture);
      stage.removeEventListener('gesturechange', preventSafariGesture);
      stage.removeEventListener('gestureend', preventSafariGesture);
    };
  }, [navigateStep, onDoubleTapZoom, onPinchScaleCommit]);

  // Detect PDF text selection and show highlight options ONLY while text is selected
  const updateSelectionPopover = useCallback(() => {
    if (noteComposerOpenRef.current) return;
    const stage = stageRef.current;
    const selection = window.getSelection();
    if (!stage || !selection || selection.isCollapsed || selection.rangeCount === 0) {
      setActiveSelection(null);
      return;
    }

    const text = selection.toString().trim();
    if (!text) {
      setActiveSelection(null);
      return;
    }

    const range = selection.getRangeAt(0);
    if (!stage.contains(range.commonAncestorContainer)) {
      setActiveSelection(null);
      return;
    }

    const startEl =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    const endEl =
      range.endContainer instanceof Element
        ? range.endContainer
        : range.endContainer.parentElement;
    if (!startEl?.closest('.textLayer') && !endEl?.closest('.textLayer')) {
      setActiveSelection(null);
      return;
    }

    const perPageRects = new Map<number, PdfTextHighlightRect[]>();
    const clientRects = Array.from(range.getClientRects());

    for (const rect of clientRects) {
      if (rect.width < 2 || rect.height < 2) continue;

      for (const [pageNumber, pageEl] of pageElsRef.current.entries()) {
        const pageRect = pageEl.getBoundingClientRect();
        if (pageRect.width <= 0 || pageRect.height <= 0) continue;
        if (rect.height > pageRect.height * 0.5) continue;

        const intersects =
          rect.right > pageRect.left + 1 &&
          rect.left < pageRect.right - 1 &&
          rect.bottom > pageRect.top + 1 &&
          rect.top < pageRect.bottom - 1;
        if (!intersects) continue;

        const leftRatio = Math.max(0, Math.min(1, (rect.left - pageRect.left) / pageRect.width));
        const topRatio = Math.max(0, Math.min(1, (rect.top - pageRect.top) / pageRect.height));
        const rightRatio = Math.max(
          0,
          Math.min(1, (rect.right - pageRect.left) / pageRect.width)
        );
        const bottomRatio = Math.max(
          0,
          Math.min(1, (rect.bottom - pageRect.top) / pageRect.height)
        );
        const widthRatio = rightRatio - leftRatio;
        const heightRatio = bottomRatio - topRatio;

        if (widthRatio <= 0.001 || heightRatio <= 0.001) continue;

        const list = perPageRects.get(pageNumber) ?? [];
        list.push({ leftRatio, topRatio, widthRatio, heightRatio });
        perPageRects.set(pageNumber, list);
        break;
      }
    }

    const pages = Array.from(perPageRects.entries())
      .map(([pageNumber, rects]) => ({
        pageNumber,
        rects: mergeLineRects(rects),
      }))
      .filter((entry) => entry.rects.length > 0);

    if (pages.length === 0) {
      setActiveSelection(null);
      return;
    }

    const overlappingHighlightIds: string[] = [];
    for (const pageEntry of pages) {
      for (const highlight of userHighlightsRef.current) {
        if (highlight.pageNumber !== pageEntry.pageNumber) continue;
        const hits = pageEntry.rects.some((selRect) =>
          highlight.rects.some((hRect) => rectsIntersect(selRect, hRect))
        );
        if (hits) {
          overlappingHighlightIds.push(highlight.id);
        }
      }
    }

    const bounds = range.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const minX = Math.min(132, window.innerWidth / 2);
    const maxX = Math.max(minX, window.innerWidth - minX);
    const centerX = Math.min(maxX, Math.max(minX, bounds.left + bounds.width / 2));

    const maxBottomY = Math.min(window.innerHeight, stageRect.bottom);
    const placeBelow = bounds.top < stageRect.top + 116;
    const rawY = placeBelow ? bounds.bottom + 10 : bounds.top - 10;
    const clampedY = placeBelow
      ? Math.min(maxBottomY - 64, Math.max(stageRect.top + 8, rawY))
      : Math.max(stageRect.top + 108, Math.min(maxBottomY - 16, rawY));
    const openColorsBelow = placeBelow
      ? clampedY <= maxBottomY - 116
      : clampedY < stageRect.top + 112;

    setActiveSelection({
      x: centerX,
      y: clampedY,
      placeBelow,
      openColorsBelow,
      text,
      pages,
      overlappingHighlightIds,
    });
  }, []);

  useEffect(() => {
    let rafId = 0;
    const scheduleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        updateSelectionPopover();
      });
    };

    const stage = stageRef.current;
    document.addEventListener('selectionchange', scheduleUpdate);
    window.addEventListener('resize', scheduleUpdate);
    stage?.addEventListener('scroll', scheduleUpdate, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('selectionchange', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      stage?.removeEventListener('scroll', scheduleUpdate);
    };
  }, [updateSelectionPopover]);

  const handleSelectHighlightColor = useCallback(
    (color: TextHighlightColor, note?: string, style?: TextHighlightStyle) => {
      if (!activeSelection) return;
      noteComposerOpenRef.current = false;
      onAddHighlights(
        activeSelection.pages.map((entry) => ({
          pageNumber: entry.pageNumber,
          rects: entry.rects,
          text: activeSelection.text,
        })),
        color,
        note,
        style
      );
      window.getSelection()?.removeAllRanges();
      setActiveSelection(null);
    },
    [activeSelection, onAddHighlights]
  );

  const handleEraseSelectedHighlights = useCallback(() => {
    if (!activeSelection || activeSelection.overlappingHighlightIds.length === 0) return;
    noteComposerOpenRef.current = false;
    onRemoveHighlights(activeSelection.overlappingHighlightIds);
    window.getSelection()?.removeAllRanges();
    setActiveSelection(null);
  }, [activeSelection, onRemoveHighlights]);

  const handleNoteComposerChange = useCallback((open: boolean) => {
    noteComposerOpenRef.current = open;
  }, []);

  const handleCancelSelection = useCallback(() => {
    noteComposerOpenRef.current = false;
    window.getSelection()?.removeAllRanges();
    setActiveSelection(null);
  }, []);

  const handleRemoveSingleHighlight = useCallback(
    (highlightId: string) => {
      onRemoveHighlights([highlightId]);
    },
    [onRemoveHighlights]
  );

  const highlightsByPage = useMemo(() => {
    const map = new Map<number, PdfTextHighlight[]>();
    for (const h of userHighlights) {
      const existing = map.get(h.pageNumber);
      if (existing) {
        existing.push(h);
      } else {
        map.set(h.pageNumber, [h]);
      }
    }
    return map;
  }, [userHighlights]);

  const inkByPage = useMemo(() => {
    const map = new Map<number, PdfInkStroke[]>();
    for (const stroke of inkStrokes) {
      const existing = map.get(stroke.pageNumber);
      if (existing) {
        existing.push(stroke);
      } else {
        map.set(stroke.pageNumber, [stroke]);
      }
    }
    return map;
  }, [inkStrokes]);

  const signaturesByPage = useMemo(() => {
    const map = new Map<number, PdfSignaturePlacement[]>();
    for (const sig of signatures) {
      const existing = map.get(sig.pageNumber);
      if (existing) {
        existing.push(sig);
      } else {
        map.set(sig.pageNumber, [sig]);
      }
    }
    return map;
  }, [signatures]);

  const textBoxesByPage = useMemo(() => {
    const map = new Map<number, PdfTextBox[]>();
    for (const tb of textBoxes) {
      const existing = map.get(tb.pageNumber);
      if (existing) {
        existing.push(tb);
      } else {
        map.set(tb.pageNumber, [tb]);
      }
    }
    return map;
  }, [textBoxes]);

  const shapesByPage = useMemo(() => {
    const map = new Map<number, PdfShapeAnnotation[]>();
    for (const sh of shapes) {
      const existing = map.get(sh.pageNumber);
      if (existing) {
        existing.push(sh);
      } else {
        map.set(sh.pageNumber, [sh]);
      }
    }
    return map;
  }, [shapes]);

  const stickyNotesByPage = useMemo(() => {
    const map = new Map<number, PdfStickyNote[]>();
    for (const sn of stickyNotes) {
      const existing = map.get(sn.pageNumber);
      if (existing) {
        existing.push(sn);
      } else {
        map.set(sn.pageNumber, [sn]);
      }
    }
    return map;
  }, [stickyNotes]);

  const handleClearAutoFocusTextBox = useCallback(() => {
    setAutoFocusTextBoxId(null);
  }, []);

  const handleAddTextBoxFromStage = useCallback(
    (pageNumber: number, xRatio: number, yRatio: number) => {
      const id = onAddTextBox(pageNumber, xRatio, yRatio);
      if (id) {
        setAutoFocusTextBoxId(id);
      }
      return id;
    },
    [onAddTextBox]
  );

  const pageRows = useMemo(() => {
    if (isSingleMode) {
      return [[Math.max(1, Math.min(doc.numPages, currentPage))]];
    }
    if (!effectiveSpread) {
      return Array.from({ length: doc.numPages }, (_, i) => [i + 1]);
    }
    const rows: number[][] = [];
    for (let p = 1; p <= doc.numPages; p += 2) {
      rows.push(p + 1 <= doc.numPages ? [p, p + 1] : [p]);
    }
    return rows;
  }, [currentPage, doc.numPages, effectiveSpread, isSingleMode]);

  const handleStageClick = (e: React.MouseEvent<HTMLElement>) => {
    setSelectedSignatureId(null);
    setSelectedTextBoxId(null);
    setOpenStickyNoteId(null);

    const edgeTapAllowed =
      focusMode || layoutMode === 'single' || layoutMode === 'spread';
    if (
      !edgeTapAllowed ||
      drawMode ||
      textMode ||
      shapeMode ||
      stickyNoteMode ||
      eraserMode ||
      pendingSignature
    ) {
      return;
    }
    if (Date.now() - lastTouchEdgeTapAtRef.current < 500) return;
    if (window.getSelection()?.toString().trim()) return;
    if (isInteractiveStageTarget(e.target)) return;

    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relX = (e.clientX - rect.left) / rect.width;
    if (relX <= 0.22) {
      navigateStep('prev');
    } else if (relX >= 0.78) {
      navigateStep('next');
    }
  };

  const singlePageNumbers = useMemo(() => {
    if (!isSingleMode) return [];
    const safeCurrent = Math.max(1, Math.min(doc.numPages, currentPage));
    const list: number[] = [];
    if (safeCurrent > 1) list.push(safeCurrent - 1);
    list.push(safeCurrent);
    if (safeCurrent < doc.numPages) list.push(safeCurrent + 1);
    return list;
  }, [currentPage, doc.numPages, isSingleMode]);

  const safeCurrentPage = Math.max(1, Math.min(doc.numPages, currentPage));
  const prevSinglePageRef = useRef<number>(safeCurrentPage);
  const pageTurnDirRef = useRef<'next' | 'prev' | null>(null);
  if (prevSinglePageRef.current !== safeCurrentPage) {
    pageTurnDirRef.current = safeCurrentPage > prevSinglePageRef.current ? 'next' : 'prev';
    prevSinglePageRef.current = safeCurrentPage;
  }
  const pageTurnClass =
    isSingleMode && pageTurnDirRef.current === 'next'
      ? 'page-turn-next'
      : isSingleMode && pageTurnDirRef.current === 'prev'
        ? 'page-turn-prev'
        : '';

  return (
    <main
      ref={stageRef}
      aria-label="Document pages"
      onClick={handleStageClick}
      className={`pdf-scroll-stage relative min-h-0 min-w-0 flex-1 touch-pan-x touch-pan-y bg-[#e5e3de] dark:bg-[#0d0d0c] ${
        isSingleMode
          ? 'pdf-scroll-stage-single pb-1.5 md:pb-[calc(1.75rem+var(--app-safe-bottom,0px))]'
          : 'pb-5 md:pb-[calc(1.75rem+var(--app-safe-bottom,0px))]'
      } ${
        topOverlayInset
          ? isSingleMode
            ? 'pt-[calc(41px+0.375rem)] sm:pt-[calc(41px+1.5rem)]'
            : 'pt-[calc(41px+1rem)] sm:pt-[calc(41px+1.5rem)]'
          : isSingleMode
            ? 'pt-1.5 sm:pt-7'
            : 'pt-4 sm:pt-7'
      }`}
    >
      <div
        style={
          pinchPreviewRatio !== 1
            ? {
                transform: `scale(${pinchPreviewRatio})`,
                transformOrigin: 'top center',
              }
            : undefined
        }
        className={`mx-auto flex w-max min-w-full flex-col items-center ${
          pinchPreviewRatio === 1 ? 'transition-transform duration-150 ease-out' : ''
        } ${
          isSingleMode
            ? 'min-h-full justify-center gap-0 overflow-x-clip px-1 sm:gap-7 sm:px-6'
            : 'gap-4 px-2 sm:gap-7 sm:px-6'
        }`}
      >
        {isSingleMode ? (
          <div className="relative grid grid-cols-1 grid-rows-1 place-items-center">
            {singlePageNumbers.map((pageNumber) => {
              const isCurrent = pageNumber === safeCurrentPage;

              return (
                <div
                  key={pageNumber}
                  aria-hidden={!isCurrent || undefined}
                  className={
                    isCurrent
                      ? `col-start-1 row-start-1 relative z-10 ${pageTurnClass}`
                      : 'pointer-events-none invisible absolute inset-0 z-0 flex items-center justify-center opacity-0'
                  }
                >
                  <PageSlot
                    doc={doc}
                    pageNumber={pageNumber}
                    scale={scale}
                    rotationOffset={rotationOffset}
                    readingFilter={readingFilter}
                    toneAdjustments={toneAdjustments}
                    activeQuery={activeQuery}
                    userHighlights={highlightsByPage.get(pageNumber) ?? []}
                    inkStrokes={inkByPage.get(pageNumber) ?? []}
                    shapes={shapesByPage.get(pageNumber) ?? []}
                    stickyNotes={stickyNotesByPage.get(pageNumber) ?? []}
                    signatures={signaturesByPage.get(pageNumber) ?? []}
                    textBoxes={textBoxesByPage.get(pageNumber) ?? []}
                    selectedSignatureId={isCurrent ? selectedSignatureId : null}
                    selectedTextBoxId={isCurrent ? selectedTextBoxId : null}
                    openStickyNoteId={isCurrent ? openStickyNoteId : null}
                    autoFocusTextBoxId={isCurrent ? autoFocusTextBoxId : null}
                    eraserMode={isCurrent ? eraserMode : false}
                    drawMode={isCurrent ? drawMode : false}
                    textMode={isCurrent ? textMode : false}
                    shapeMode={isCurrent ? shapeMode : false}
                    shapeKind={shapeKind}
                    stickyNoteMode={isCurrent ? stickyNoteMode : false}
                    inkColor={inkColor}
                    inkWidthRatio={inkWidthRatio}
                    pendingSignature={isCurrent ? pendingSignature : null}
                    onSelectSignature={setSelectedSignatureId}
                    onSelectTextBox={setSelectedTextBoxId}
                    onToggleStickyNoteOpen={setOpenStickyNoteId}
                    onClearAutoFocusTextBox={handleClearAutoFocusTextBox}
                    onRemoveHighlight={handleRemoveSingleHighlight}
                    onAddInkStroke={onAddInkStroke}
                    onRemoveInkStroke={onRemoveInkStroke}
                    onAddShape={onAddShape}
                    onRemoveShape={onRemoveShape}
                    onAddStickyNote={onAddStickyNote}
                    onUpdateStickyNote={onUpdateStickyNote}
                    onRemoveStickyNote={onRemoveStickyNote}
                    onPlaceSignature={onPlaceSignature}
                    onUpdateSignaturePlacement={onUpdateSignaturePlacement}
                    onRemoveSignaturePlacement={onRemoveSignaturePlacement}
                    onAddTextBox={handleAddTextBoxFromStage}
                    onUpdateTextBox={onUpdateTextBox}
                    onRemoveTextBox={onRemoveTextBox}
                    onFormFieldActivity={onFormFieldActivity}
                    onOpenHighlightNote={onOpenHighlightNote}
                    linkService={linkService}
                    fieldObjectsPromise={fieldObjectsPromise}
                    observer={observer}
                    alwaysRender
                    textCacheRef={textCacheRef}
                    registerPageEl={isCurrent ? registerPageEl : noopRegisterPageEl}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          pageRows.map((row) => (
            <div
              key={row[0]}
              className={effectiveSpread ? 'flex items-start justify-center gap-4' : 'contents'}
            >
              {row.map((pageNumber) => (
                <PageSlot
                  key={pageNumber}
                  doc={doc}
                  pageNumber={pageNumber}
                  scale={scale}
                  rotationOffset={rotationOffset}
                  readingFilter={readingFilter}
                  toneAdjustments={toneAdjustments}
                  activeQuery={activeQuery}
                  userHighlights={highlightsByPage.get(pageNumber) ?? []}
                  inkStrokes={inkByPage.get(pageNumber) ?? []}
                  shapes={shapesByPage.get(pageNumber) ?? []}
                  stickyNotes={stickyNotesByPage.get(pageNumber) ?? []}
                  signatures={signaturesByPage.get(pageNumber) ?? []}
                  textBoxes={textBoxesByPage.get(pageNumber) ?? []}
                  selectedSignatureId={selectedSignatureId}
                  selectedTextBoxId={selectedTextBoxId}
                  openStickyNoteId={openStickyNoteId}
                  autoFocusTextBoxId={autoFocusTextBoxId}
                  eraserMode={eraserMode}
                  drawMode={drawMode}
                  textMode={textMode}
                  shapeMode={shapeMode}
                  shapeKind={shapeKind}
                  stickyNoteMode={stickyNoteMode}
                  inkColor={inkColor}
                  inkWidthRatio={inkWidthRatio}
                  pendingSignature={pendingSignature}
                  onSelectSignature={setSelectedSignatureId}
                  onSelectTextBox={setSelectedTextBoxId}
                  onToggleStickyNoteOpen={setOpenStickyNoteId}
                  onClearAutoFocusTextBox={handleClearAutoFocusTextBox}
                  onRemoveHighlight={handleRemoveSingleHighlight}
                  onAddInkStroke={onAddInkStroke}
                  onRemoveInkStroke={onRemoveInkStroke}
                  onAddShape={onAddShape}
                  onRemoveShape={onRemoveShape}
                  onAddStickyNote={onAddStickyNote}
                  onUpdateStickyNote={onUpdateStickyNote}
                  onRemoveStickyNote={onRemoveStickyNote}
                  onPlaceSignature={onPlaceSignature}
                  onUpdateSignaturePlacement={onUpdateSignaturePlacement}
                  onRemoveSignaturePlacement={onRemoveSignaturePlacement}
                  onAddTextBox={handleAddTextBoxFromStage}
                  onUpdateTextBox={onUpdateTextBox}
                  onRemoveTextBox={onRemoveTextBox}
                  onFormFieldActivity={onFormFieldActivity}
                  onOpenHighlightNote={onOpenHighlightNote}
                  linkService={linkService}
                  fieldObjectsPromise={fieldObjectsPromise}
                  observer={observer}
                  alwaysRender={false}
                  textCacheRef={textCacheRef}
                  registerPageEl={registerPageEl}
                />
              ))}
            </div>
          ))
        )}
      </div>

      {focusMode && !drawMode && !textMode && !shapeMode && !stickyNoteMode && !eraserMode && !pendingSignature ? (
        <>
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed top-1/2 left-2 z-20 -translate-y-1/2 text-[#1a1a18] transition-opacity dark:text-[#f2f0eb] ${
              currentPage > 1 ? 'opacity-25' : 'opacity-0'
            }`}
          >
            <ChevronLeft className="h-6 w-6" />
          </div>
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed top-1/2 right-2 z-20 -translate-y-1/2 text-[#1a1a18] transition-opacity dark:text-[#f2f0eb] ${
              currentPage < doc.numPages ? 'opacity-25' : 'opacity-0'
            }`}
          >
            <ChevronRight className="h-6 w-6" />
          </div>
        </>
      ) : null}

      {activeSelection ? (
        <HighlightOptionsPopover
          x={activeSelection.x}
          y={activeSelection.y}
          placeBelow={activeSelection.placeBelow}
          openColorsBelow={activeSelection.openColorsBelow}
          overlappingHighlightCount={activeSelection.overlappingHighlightIds.length}
          selectedText={activeSelection.text}
          readingFilter={readingFilter}
          isDark={isDark}
          onSelectColor={handleSelectHighlightColor}
          onErase={handleEraseSelectedHighlights}
          onLookupText={
            onLookupText
              ? (phrase) => {
                  noteComposerOpenRef.current = false;
                  window.getSelection()?.removeAllRanges();
                  setActiveSelection(null);
                  onLookupText(phrase);
                }
              : undefined
          }
          onJumpToNote={
            onOpenHighlightNote && activeSelection.overlappingHighlightIds.length > 0
              ? () => {
                  const targetId = activeSelection.overlappingHighlightIds[0];
                  noteComposerOpenRef.current = false;
                  window.getSelection()?.removeAllRanges();
                  setActiveSelection(null);
                  onOpenHighlightNote(targetId);
                }
              : undefined
          }
          onNoteComposerChange={handleNoteComposerChange}
          onCancelSelection={handleCancelSelection}
        />
      ) : null}
    </main>
  );
}
