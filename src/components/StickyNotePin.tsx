import { useEffect, useRef, useState } from 'react';
import { StickyNote, Trash2, X } from 'lucide-react';
import type { PdfStickyNote, TextHighlightColor } from '../types/viewer';
import { HIGHLIGHT_COLOR_OPTIONS } from './HighlightOptionsPopover';

interface StickyNotePinProps {
  note: PdfStickyNote;
  pageWidth: number;
  pageHeight: number;
  isOpen: boolean;
  eraserMode: boolean;
  interactiveBlocked: boolean;
  onToggleOpen: (id: string | null) => void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<PdfStickyNote, 'text' | 'color' | 'xRatio' | 'yRatio'>>
  ) => void;
  onRemove: (id: string) => void;
}

export function StickyNotePin({
  note,
  pageWidth,
  pageHeight,
  isOpen,
  eraserMode,
  interactiveBlocked,
  onToggleOpen,
  onUpdate,
  onRemove,
}: StickyNotePinProps) {
  const [draftPos, setDraftPos] = useState<{ xRatio: number; yRatio: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [isOpen]);

  const swatch =
    HIGHLIGHT_COLOR_OPTIONS.find((o) => o.id === note.color)?.swatchHex ?? '#facc15';
  const activeX = draftPos?.xRatio ?? note.xRatio;
  const activeY = draftPos?.yRatio ?? note.yRatio;

  const openLeft = activeX > 0.62;
  const openAbove = activeY > 0.65;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (interactiveBlocked) return;
    e.stopPropagation();
    if (eraserMode) {
      onRemove(note.id);
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: activeX,
      originY: activeY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) < 5) return;
    state.moved = true;
    const nextX = Math.max(0.02, Math.min(0.98, state.originX + dx / Math.max(1, pageWidth)));
    const nextY = Math.max(0.02, Math.min(0.98, state.originY + dy / Math.max(1, pageHeight)));
    setDraftPos({ xRatio: nextX, yRatio: nextY });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    if (state.moved && draftPos) {
      onUpdate(note.id, draftPos);
      setDraftPos(null);
    } else {
      setDraftPos(null);
      onToggleOpen(isOpen ? null : note.id);
    }
  };

  return (
    <div
      data-sticky-note="true"
      style={{
        left: `${activeX * 100}%`,
        top: `${activeY * 100}%`,
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className={`absolute -translate-x-1/2 -translate-y-1/2 ${
        isOpen ? 'z-[18]' : 'z-[5]'
      }`}
    >
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
          setDraftPos(null);
        }}
        title={note.text.trim() || 'Sticky note (click to edit, drag to move)'}
        aria-label={eraserMode ? 'Erase sticky note' : 'Open sticky note'}
        style={{ backgroundColor: swatch }}
        className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#1a1a18] shadow-[0_6px_16px_rgba(26,26,24,0.28)] transition-transform active:scale-[0.94] ${
          eraserMode ? 'ring-2 ring-[#b91c1c]' : isOpen ? 'scale-110 ring-2 ring-[#1a1a18] dark:ring-[#f2f0eb]' : 'hover:scale-110'
        }`}
      >
        <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {isOpen && !eraserMode ? (
        <div
          role="dialog"
          aria-label="Sticky note editor"
          className={`absolute w-[236px] rounded-2xl bg-[#fbfaf7]/98 p-3 shadow-[0_18px_46px_rgba(26,26,24,0.26)] backdrop-blur-xl dark:bg-[#1e1e1b]/98 dark:shadow-[0_22px_54px_rgba(0,0,0,0.68)] ${
            openLeft ? 'right-0' : 'left-0'
          } ${openAbove ? 'bottom-9' : 'top-9'}`}
        >
          <div className="mb-2 flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-0.5">
              {HIGHLIGHT_COLOR_OPTIONS.map((opt) => {
                const selected = note.color === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdate(note.id, { color: opt.id as TextHighlightColor })}
                    aria-label={`${opt.label} note color`}
                    className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full"
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: opt.swatchHex }}
                      className={`h-3.5 w-3.5 rounded-full transition-transform ${
                        selected ? 'scale-110 ring-2 ring-[#1a1a18] dark:ring-[#f2f0eb]' : 'opacity-75 hover:opacity-100'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => onRemove(note.id)}
                aria-label="Delete sticky note"
                title="Delete note"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#b91c1c] transition-colors hover:bg-[#b91c1c]/[0.1] dark:text-[#f87171] dark:hover:bg-[#f87171]/[0.15]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onToggleOpen(null)}
                aria-label="Close sticky note"
                title="Close"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.08] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.12] dark:hover:text-[#f2f0eb]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <textarea
            ref={textareaRef}
            value={note.text}
            onChange={(e) => onUpdate(note.id, { text: e.target.value })}
            placeholder="Write a note…"
            rows={4}
            className="w-full resize-none rounded-xl bg-[#1a1a18]/[0.05] px-2.5 py-2 text-[12.5px] leading-relaxed text-[#1a1a18] placeholder:text-[#6e6d66]/75 focus:outline-none focus:ring-2 focus:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.07] dark:text-[#f2f0eb] dark:placeholder:text-[#9c9a92]/75 dark:focus:ring-[#f2f0eb]/25"
          />
        </div>
      ) : null}
    </div>
  );
}
