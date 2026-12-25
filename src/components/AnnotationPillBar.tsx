import {
  ArrowUpRight,
  Check,
  Circle,
  Eraser,
  Minus,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { INK_COLOR_OPTIONS, TEXT_SIZE_OPTIONS } from '../lib/annotations';
import { getFloatingGlassClasses } from '../lib/chromeTheme';
import type { InkColor, ReadingFilter, ShapeKind, TextHighlightColor } from '../types/viewer';
import { HIGHLIGHT_COLOR_OPTIONS } from './HighlightOptionsPopover';

const INK_WIDTH_OPTIONS: ReadonlyArray<{
  label: string;
  ratio: number;
  dotPx: number;
}> = [
  { label: 'Fine stroke', ratio: 0.0022, dotPx: 5 },
  { label: 'Medium stroke', ratio: 0.0042, dotPx: 8 },
  { label: 'Bold stroke', ratio: 0.0075, dotPx: 12 },
];

const SHAPE_OPTIONS: ReadonlyArray<{
  id: ShapeKind;
  label: string;
  Icon: typeof Square;
}> = [
  { id: 'rect', label: 'Rectangle', Icon: Square },
  { id: 'ellipse', label: 'Circle', Icon: Circle },
  { id: 'arrow', label: 'Arrow', Icon: ArrowUpRight },
  { id: 'line', label: 'Line', Icon: Minus },
];

interface AnnotationPillBarProps {
  drawMode: boolean;
  textMode: boolean;
  shapeMode: boolean;
  stickyNoteMode: boolean;
  eraserMode: boolean;
  placingSignature: boolean;
  shapeKind: ShapeKind;
  stickyNoteColor: TextHighlightColor;
  inkColor: InkColor;
  inkWidthRatio: number;
  textColor: InkColor;
  textSizeRatio: number;
  canUndo: boolean;
  readingFilter?: ReadingFilter;
  isDark?: boolean;
  onSelectShapeKind: (kind: ShapeKind) => void;
  onSelectStickyNoteColor: (color: TextHighlightColor) => void;
  onSelectInkColor: (color: InkColor) => void;
  onSelectInkWidthRatio: (ratio: number) => void;
  onSelectTextColor: (color: InkColor) => void;
  onSelectTextSizeRatio: (ratio: number) => void;
  onToggleEraser: () => void;
  onUndo: () => void;
  onDone: () => void;
}

export function AnnotationPillBar({
  drawMode,
  textMode,
  shapeMode,
  stickyNoteMode,
  eraserMode,
  placingSignature,
  shapeKind,
  stickyNoteColor,
  inkColor,
  inkWidthRatio,
  textColor,
  textSizeRatio,
  canUndo,
  readingFilter = 'original',
  isDark = false,
  onSelectShapeKind,
  onSelectStickyNoteColor,
  onSelectInkColor,
  onSelectInkWidthRatio,
  onSelectTextColor,
  onSelectTextSizeRatio,
  onToggleEraser,
  onUndo,
  onDone,
}: AnnotationPillBarProps) {
  if (!drawMode && !textMode && !shapeMode && !stickyNoteMode && !eraserMode && !placingSignature) {
    return null;
  }

  const glass = getFloatingGlassClasses(readingFilter, isDark);

  const iconBtn = `inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 ${glass.iconBtnHover}`;

  const doneBtn = `inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 text-[11.5px] font-semibold transition-all active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 ${glass.primaryBtn}`;

  const divider = (
    <span aria-hidden="true" className={`h-4 w-px shrink-0 ${glass.divider}`} />
  );

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(3.75rem+var(--app-safe-bottom,0px))] z-40 flex justify-center px-3 md:bottom-[calc(1.25rem+var(--app-safe-bottom,0px))]">
      <div
        role={placingSignature ? 'status' : 'toolbar'}
        aria-label={
          drawMode
            ? 'Freehand ink controls'
            : shapeMode
              ? 'Shape drawing controls'
              : stickyNoteMode
                ? 'Sticky note controls'
                : textMode
                  ? 'Text box controls'
                  : eraserMode
                    ? 'Eraser controls'
                    : 'Signature placement controls'
        }
        className={`pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-full px-2 py-1.5 transition-[background-color,border-color,box-shadow] duration-300 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden popover-panel-in ${glass.surface}`}
      >
        {drawMode ? (
          <>
            <div className="flex shrink-0 items-center gap-0.5" role="radiogroup" aria-label="Ink color">
              {INK_COLOR_OPTIONS.map((opt) => {
                const selected = inkColor === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={opt.label}
                    title={opt.label}
                    onClick={() => onSelectInkColor(opt.id)}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                      selected
                        ? 'bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.18]'
                        : 'hover:bg-[#1a1a18]/[0.06] dark:hover:bg-[#f2f0eb]/[0.08]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: opt.hex }}
                      className={`h-4 w-4 rounded-full transition-transform ${
                        selected ? 'scale-110 ring-2 ring-[#1a1a18]/70 dark:ring-[#f2f0eb]/80' : ''
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {divider}

            <div className="flex shrink-0 items-center gap-0.5" role="radiogroup" aria-label="Stroke width">
              {INK_WIDTH_OPTIONS.map((opt) => {
                const selected = Math.abs(inkWidthRatio - opt.ratio) < 0.0005;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={opt.label}
                    title={opt.label}
                    onClick={() => onSelectInkWidthRatio(opt.ratio)}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all ${
                      selected
                        ? 'bg-[#1a1a18]/[0.12] opacity-100 dark:bg-[#f2f0eb]/[0.18]'
                        : 'opacity-45 hover:bg-[#1a1a18]/[0.06] hover:opacity-80 dark:hover:bg-[#f2f0eb]/[0.08]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      style={{ width: `${opt.dotPx}px`, height: `${opt.dotPx}px` }}
                      className="rounded-full bg-[#1a1a18] dark:bg-[#f2f0eb]"
                    />
                  </button>
                );
              })}
            </div>

            {divider}

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo last annotation"
              title="Undo"
              className={iconBtn}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onToggleEraser}
              aria-label="Switch to eraser"
              title="Eraser"
              className={iconBtn}
            >
              <Eraser className="h-4 w-4" aria-hidden="true" />
            </button>

            <button type="button" onClick={onDone} className={doneBtn}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Done</span>
            </button>
          </>
        ) : shapeMode ? (
          <>
            <div className="flex shrink-0 items-center gap-0.5" role="radiogroup" aria-label="Shape type">
              {SHAPE_OPTIONS.map(({ id, label, Icon }) => {
                const selected = shapeKind === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={label}
                    title={label}
                    onClick={() => onSelectShapeKind(id)}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                      selected
                        ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#f2f0eb] dark:text-[#141412]'
                        : 'text-[#242421] hover:bg-[#1a1a18]/[0.07] dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.1]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            {divider}

            <div className="flex shrink-0 items-center gap-0.5" role="radiogroup" aria-label="Shape color">
              {INK_COLOR_OPTIONS.map((opt) => {
                const selected = inkColor === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={opt.label}
                    title={opt.label}
                    onClick={() => onSelectInkColor(opt.id)}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                      selected
                        ? 'bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.18]'
                        : 'hover:bg-[#1a1a18]/[0.06] dark:hover:bg-[#f2f0eb]/[0.08]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: opt.hex }}
                      className={`h-3.5 w-3.5 rounded-full transition-transform ${
                        selected ? 'scale-110 ring-2 ring-[#1a1a18]/70 dark:ring-[#f2f0eb]/80' : ''
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {divider}

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo last annotation"
              title="Undo"
              className={iconBtn}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onToggleEraser}
              aria-label="Switch to eraser"
              title="Eraser"
              className={iconBtn}
            >
              <Eraser className="h-4 w-4" aria-hidden="true" />
            </button>

            <button type="button" onClick={onDone} className={doneBtn}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Done</span>
            </button>
          </>
        ) : stickyNoteMode ? (
          <>
            <span className="hidden shrink-0 pl-1.5 text-[11px] font-medium whitespace-nowrap text-[#5c5c56] sm:inline dark:text-[#a3a199]">
              Tap page to pin note
            </span>

            <div className="flex shrink-0 items-center gap-0.5" role="radiogroup" aria-label="Sticky note color">
              {HIGHLIGHT_COLOR_OPTIONS.map((opt) => {
                const selected = stickyNoteColor === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={`${opt.label} sticky note`}
                    title={opt.label}
                    onClick={() => onSelectStickyNoteColor(opt.id)}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                      selected
                        ? 'bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.18]'
                        : 'hover:bg-[#1a1a18]/[0.06] dark:hover:bg-[#f2f0eb]/[0.08]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: opt.swatchHex }}
                      className={`h-4 w-4 rounded-full transition-transform ${
                        selected ? 'scale-110 ring-2 ring-[#1a1a18]/70 dark:ring-[#f2f0eb]/80' : ''
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {divider}

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo last annotation"
              title="Undo"
              className={iconBtn}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button type="button" onClick={onDone} className={doneBtn}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Done</span>
            </button>
          </>
        ) : textMode ? (
          <>
            <span className="hidden shrink-0 pl-1.5 text-[11px] font-medium whitespace-nowrap text-[#5c5c56] sm:inline dark:text-[#a3a199]">
              Tap page
            </span>

            <div className="flex shrink-0 items-center gap-0.5" role="radiogroup" aria-label="Text color">
              {INK_COLOR_OPTIONS.map((opt) => {
                const selected = textColor === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={opt.label}
                    title={opt.label}
                    onClick={() => onSelectTextColor(opt.id)}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors ${
                      selected
                        ? 'bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.18]'
                        : 'hover:bg-[#1a1a18]/[0.06] dark:hover:bg-[#f2f0eb]/[0.08]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: opt.hex }}
                      className={`h-4 w-4 rounded-full transition-transform ${
                        selected ? 'scale-110 ring-2 ring-[#1a1a18]/70 dark:ring-[#f2f0eb]/80' : ''
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {divider}

            <div className="flex shrink-0 items-center gap-0.5" role="radiogroup" aria-label="Text size">
              {TEXT_SIZE_OPTIONS.map((opt) => {
                const selected = Math.abs(textSizeRatio - opt.ratio) < 0.002;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={opt.label}
                    title={opt.label}
                    onClick={() => onSelectTextSizeRatio(opt.ratio)}
                    className={`font-mono-tabular flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
                      selected
                        ? 'bg-[#1a1a18]/[0.12] text-[#1a1a18] dark:bg-[#f2f0eb]/[0.18] dark:text-[#f2f0eb]'
                        : 'text-[#5c5c56] hover:bg-[#1a1a18]/[0.06] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.08] dark:hover:text-[#f2f0eb]'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>

            {divider}

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo last annotation"
              title="Undo"
              className={iconBtn}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button type="button" onClick={onDone} className={doneBtn}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Done</span>
            </button>
          </>
        ) : eraserMode ? (
          <>
            <span className="shrink-0 pl-2 text-[11.5px] font-medium whitespace-nowrap text-[#b91c1c] dark:text-[#f87171]">
              Tap item to erase
            </span>
            {divider}
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo last annotation"
              title="Undo"
              className={iconBtn}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={onDone} className={doneBtn}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Done</span>
            </button>
          </>
        ) : (
          <>
            <span className="shrink-0 pl-2 text-[11.5px] font-medium whitespace-nowrap text-[#1a1a18] dark:text-[#f2f0eb]">
              Tap page to place signature
            </span>
            {divider}
            <button
              type="button"
              onClick={onDone}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#1a1a18]/[0.08] px-3 text-[11.5px] font-semibold text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.12] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.18] dark:focus-visible:ring-[#f2f0eb]/25"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
