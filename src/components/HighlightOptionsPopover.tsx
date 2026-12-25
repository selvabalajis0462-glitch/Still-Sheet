import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eraser,
  Highlighter,
  MessageSquarePlus,
  Search,
  StickyNote,
  Strikethrough,
  Underline,
  X,
} from 'lucide-react';
import { getFloatingGlassClasses } from '../lib/chromeTheme';
import type { ReadingFilter, TextHighlightColor, TextHighlightStyle } from '../types/viewer';

export const HIGHLIGHT_COLOR_OPTIONS: ReadonlyArray<{
  id: TextHighlightColor;
  label: string;
  swatchHex: string;
  overlayRgba: string;
}> = [
  { id: 'red', label: 'Red', swatchHex: '#ef4444', overlayRgba: 'rgba(239, 68, 68, 0.36)' },
  { id: 'green', label: 'Green', swatchHex: '#22c55e', overlayRgba: 'rgba(34, 197, 94, 0.36)' },
  { id: 'blue', label: 'Blue', swatchHex: '#3b82f6', overlayRgba: 'rgba(59, 130, 246, 0.36)' },
  { id: 'pink', label: 'Pink', swatchHex: '#ec4899', overlayRgba: 'rgba(236, 72, 153, 0.36)' },
  { id: 'yellow', label: 'Yellow', swatchHex: '#facc15', overlayRgba: 'rgba(250, 204, 21, 0.45)' },
];

export function getHighlightOverlayColor(color: TextHighlightColor): string {
  return (
    HIGHLIGHT_COLOR_OPTIONS.find((option) => option.id === color)?.overlayRgba ??
    'rgba(250, 204, 21, 0.45)'
  );
}

interface HighlightOptionsPopoverProps {
  x: number;
  y: number;
  placeBelow: boolean;
  openColorsBelow: boolean;
  overlappingHighlightCount: number;
  selectedText?: string;
  readingFilter?: ReadingFilter;
  isDark?: boolean;
  onSelectColor: (color: TextHighlightColor, note?: string, style?: TextHighlightStyle) => void;
  onErase: () => void;
  onLookupText?: (text: string) => void;
  onJumpToNote?: () => void;
  onNoteComposerChange?: (open: boolean) => void;
  onCancelSelection?: () => void;
}

export function HighlightOptionsPopover({
  x,
  y,
  placeBelow,
  openColorsBelow,
  overlappingHighlightCount,
  selectedText = '',
  readingFilter = 'original',
  isDark = false,
  onSelectColor,
  onErase,
  onLookupText,
  onJumpToNote,
  onNoteComposerChange,
  onCancelSelection,
}: HighlightOptionsPopoverProps) {
  const [colorsOpen, setColorsOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteColor, setNoteColor] = useState<TextHighlightColor>('yellow');
  const [markupStyle, setMarkupStyle] = useState<TextHighlightStyle>('highlight');
  const [copied, setCopied] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const noteInputRef = useRef<HTMLInputElement | null>(null);
  const openedByHoverRef = useRef(false);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openColors = (viaHover = false) => {
    clearCloseTimer();
    if (viaHover && !colorsOpen) {
      openedByHoverRef.current = true;
    }
    setColorsOpen(true);
  };

  const scheduleCloseColors = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      openedByHoverRef.current = false;
      setColorsOpen(false);
    }, 150);
  };

  useEffect(() => {
    return () => {
      clearCloseTimer();
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      onNoteComposerChange?.(false);
    };
  }, [onNoteComposerChange]);

  useEffect(() => {
    if (!colorsOpen && !noteOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearCloseTimer();
        openedByHoverRef.current = false;
        setColorsOpen(false);
        if (noteOpen) {
          setNoteOpen(false);
          onNoteComposerChange?.(false);
          onCancelSelection?.();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [colorsOpen, noteOpen, onCancelSelection, onNoteComposerChange]);

  const openNoteComposer = () => {
    clearCloseTimer();
    setColorsOpen(false);
    onNoteComposerChange?.(true);
    setNoteOpen(true);
    requestAnimationFrame(() => {
      noteInputRef.current?.focus();
    });
  };

  const commitHighlightWithNote = () => {
    const trimmed = noteDraft.trim();
    onNoteComposerChange?.(false);
    setNoteOpen(false);
    onSelectColor(noteColor, trimmed || undefined, markupStyle);
  };

  const handleCopy = () => {
    const clean = selectedText.trim();
    if (!clean || !navigator.clipboard) return;
    void navigator.clipboard.writeText(clean).then(() => {
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1200);
    }).catch(() => {});
  };

  const glass = getFloatingGlassClasses(readingFilter, isDark);

  const actionBtn = `flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-transparent px-2 text-[11px] font-semibold whitespace-nowrap transition-colors active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 ${glass.iconBtnHover}`;

  const sep = (
    <span aria-hidden="true" className={`mx-0.5 h-3.5 w-px ${glass.divider}`} />
  );

  return (
    <div
      ref={rootRef}
      role="toolbar"
      aria-label="Selected text actions"
      style={{
        left: `${x}px`,
        top: `${y}px`,
        transform: placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
      }}
      onPointerDown={(e) => {
        if (noteOpen) {
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseDown={(e) => {
        if (noteOpen) {
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`fixed z-40 flex max-w-[calc(100vw-16px)] flex-wrap items-center gap-0.5 rounded-full px-1.5 py-1 transition-[background-color,border-color,box-shadow] duration-200 ${glass.surface}`}
    >
      {noteOpen ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitHighlightWithNote();
          }}
          className="flex flex-wrap items-center gap-1.5 px-1 py-0.5 sm:flex-nowrap"
        >
          <div className="flex items-center gap-0.5">
            {HIGHLIGHT_COLOR_OPTIONS.map((option) => {
              const selected = noteColor === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setNoteColor(option.id)}
                  aria-label={`Color ${option.label}`}
                  aria-pressed={selected}
                  title={option.label}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-transparent transition-transform active:opacity-70"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: option.swatchHex }}
                    className={`h-4 w-4 rounded-full transition-transform ${
                      selected
                        ? 'scale-125 ring-2 ring-[#1a1a18] dark:ring-[#f2f0eb]'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <input
            ref={noteInputRef}
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Add a note…"
            aria-label="Highlight note text"
            className={`h-7 w-[165px] rounded-full px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 sm:w-[205px] ${glass.input}`}
          />

          <button
            type="submit"
            aria-label="Save highlight with note"
            title="Save"
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 ${glass.primaryBtn}`}
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNoteOpen(false);
              onNoteComposerChange?.(false);
              onCancelSelection?.();
            }}
            aria-label="Cancel note"
            title="Cancel"
            className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent text-[#5c5c56] hover:bg-[#1a1a18]/[0.08] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      ) : (
        <>
          <div
            className="relative inline-flex items-center"
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch') {
                openColors(true);
              }
            }}
            onPointerMove={(e) => {
              if (e.pointerType !== 'touch' && !colorsOpen) {
                openColors(true);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'touch') {
                scheduleCloseColors();
              }
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                clearCloseTimer();
                openedByHoverRef.current = false;
                setColorsOpen(false);
              }
            }}
          >
            <button
              type="button"
              aria-expanded={colorsOpen}
              aria-haspopup="true"
              onClick={() => {
                clearCloseTimer();
                if (openedByHoverRef.current) {
                  openedByHoverRef.current = false;
                  setColorsOpen(true);
                  return;
                }
                setColorsOpen((prev) => !prev);
              }}
              className={actionBtn}
            >
              <Highlighter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Highlight</span>
              {openColorsBelow ? (
                <ChevronDown className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
              ) : (
                <ChevronUp className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
              )}
            </button>

            {colorsOpen ? (
              <div
                role="menu"
                aria-label="Highlight colors"
                className={`absolute left-1/2 z-50 -translate-x-1/2 ${
                  openColorsBelow ? 'top-full pt-1.5' : 'bottom-full pb-1.5'
                }`}
              >
                <div className={`flex flex-col gap-1 rounded-2xl p-1.5 popover-panel-in ${glass.subSurface}`}>
                  <div className={`flex items-center justify-center gap-0.5 rounded-full p-0.5 ${glass.chipBg.split(' ')[0]}`}>
                    {(
                      [
                        { id: 'highlight', label: 'Highlight', Icon: Highlighter },
                        { id: 'underline', label: 'Underline', Icon: Underline },
                        { id: 'strikethrough', label: 'Strike', Icon: Strikethrough },
                      ] as const
                    ).map(({ id, label, Icon }) => {
                      const active = markupStyle === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setMarkupStyle(id)}
                          aria-pressed={active}
                          title={label}
                          className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold transition-colors ${
                            active
                              ? glass.primaryBtn
                              : `${glass.mutedText} hover:opacity-100`
                          }`}
                        >
                          <Icon className="h-3 w-3" aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-center gap-0.5">
                    {HIGHLIGHT_COLOR_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        role="menuitem"
                        onClick={() => onSelectColor(option.id, undefined, markupStyle)}
                        aria-label={`${markupStyle} ${option.label}`}
                        title={option.label}
                        className="group flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent transition-transform duration-150 hover:bg-[#1a1a18]/[0.06] dark:hover:bg-[#f2f0eb]/[0.08]"
                      >
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: option.swatchHex }}
                          className="h-4 w-4 rounded-full transition-transform duration-150 group-hover:scale-110"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {sep}

          <button
            type="button"
            onClick={openNoteComposer}
            aria-label="Highlight with a text note"
            title="Add highlight with note"
            className={actionBtn}
          >
            <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Note</span>
          </button>

          {selectedText.trim() && onLookupText ? (
            <>
              {sep}
              <button
                type="button"
                onClick={() => onLookupText(selectedText.trim())}
                aria-label="Look up selected text in this PDF"
                title="Find all occurrences in this PDF"
                className={actionBtn}
              >
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Find</span>
              </button>
            </>
          ) : null}

          {selectedText.trim() ? (
            <button
              type="button"
              onClick={handleCopy}
              aria-label={copied ? 'Copied' : 'Copy selected text'}
              title={copied ? 'Copied' : 'Copy text'}
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.12]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#15803d] dark:text-[#4ade80]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          ) : null}

          {overlappingHighlightCount > 0 && onJumpToNote ? (
            <>
              {sep}
              <button
                type="button"
                onClick={onJumpToNote}
                aria-label="Jump to saved note"
                title="Jump to note in sidebar"
                className={actionBtn}
              >
                <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Open Note</span>
              </button>
            </>
          ) : null}

          {overlappingHighlightCount > 0 ? (
            <button
              type="button"
              onClick={onErase}
              aria-label="Erase highlight"
              title="Erase highlight"
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent text-[#b91c1c] transition-colors hover:bg-[#b91c1c]/[0.1] dark:text-[#f87171] dark:hover:bg-[#f87171]/[0.15]"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
