import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, Trash2, X } from 'lucide-react';
import { getInkColorHex, INK_COLOR_OPTIONS, pointsToSvgPath } from '../lib/annotations';
import { useModalTransition } from '../lib/useModalTransition';
import type { InkColor, PdfInkPoint, SavedSignature } from '../types/viewer';

interface SignatureModalProps {
  open: boolean;
  savedSignatures: SavedSignature[];
  defaultColor: InkColor;
  onSaveAndPlace: (signature: SavedSignature) => void;
  onPlaceExisting: (signature: SavedSignature) => void;
  onDeleteSaved: (signatureId: string) => void;
  onClose: () => void;
}

export function SignatureModal({
  open,
  savedSignatures,
  defaultColor,
  onSaveAndPlace,
  onPlaceExisting,
  onDeleteSaved,
  onClose,
}: SignatureModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inkColor, setInkColor] = useState<InkColor>(defaultColor);
  const [strokes, setStrokes] = useState<Array<Array<{ x: number; y: number }>>>([]);
  const activeStrokeRef = useRef<Array<{ x: number; y: number }> | null>(null);
  const drawingPointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setInkColor(defaultColor);
    setStrokes([]);
    activeStrokeRef.current = null;
    drawingPointerIdRef.current = null;
  }, [defaultColor, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  const redrawCanvas = useCallback(
    (strokeList: Array<Array<{ x: number; y: number }>>, activeStroke: Array<{ x: number; y: number }> | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.floor(rect.width * dpr);
      const targetH = Math.floor(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, rect.width, rect.height);

      // Subtle baseline inside the pad
      ctx.strokeStyle = 'rgba(120, 120, 112, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const baselineY = rect.height * 0.76;
      ctx.moveTo(16, baselineY);
      ctx.lineTo(rect.width - 16, baselineY);
      ctx.stroke();

      ctx.strokeStyle = getInkColorHex(inkColor);
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const all = activeStroke ? [...strokeList, activeStroke] : strokeList;
      for (const pts of all) {
        if (pts.length === 0) continue;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        if (pts.length === 1) {
          ctx.lineTo(pts[0].x + 0.01, pts[0].y);
        } else {
          for (let i = 1; i < pts.length; i++) {
            const prev = pts[i - 1];
            const curr = pts[i];
            const midX = (prev.x + curr.x) / 2;
            const midY = (prev.y + curr.y) / 2;
            ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(last.x, last.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    },
    [inkColor]
  );

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      redrawCanvas(strokes, activeStrokeRef.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, redrawCanvas, strokes]);

  if (!mounted) return null;

  const getLocalPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(rect.width, e.clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, e.clientY - rect.top)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingPointerIdRef.current = e.pointerId;
    const pos = getLocalPos(e);
    activeStrokeRef.current = [pos];
    redrawCanvas(strokes, activeStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawingPointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    const pos = getLocalPos(e);
    const prev = activeStrokeRef.current[activeStrokeRef.current.length - 1];
    if (prev && Math.hypot(pos.x - prev.x, pos.y - prev.y) < 1.5) return;
    activeStrokeRef.current.push(pos);
    redrawCanvas(strokes, activeStrokeRef.current);
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawingPointerIdRef.current !== e.pointerId) return;
    drawingPointerIdRef.current = null;
    const completed = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (completed && completed.length > 0) {
      setStrokes((prev) => [...prev, completed]);
    }
  };

  const handleSaveAndPlace = () => {
    if (strokes.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const stroke of strokes) {
      for (const pt of stroke) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }

    const pad = 6;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;

    const bboxW = Math.max(24, maxX - minX);
    const bboxH = Math.max(16, maxY - minY);

    const normalizedStrokes: PdfInkPoint[][] = strokes.map((stroke) =>
      stroke.map((pt) => ({
        xRatio: (pt.x - minX) / bboxW,
        yRatio: (pt.y - minY) / bboxH,
      }))
    );

    const now = Date.now();
    const created: SavedSignature = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `sig-${now}-${Math.random().toString(36).slice(2, 7)}`,
      label: `Signature ${savedSignatures.length + 1}`,
      color: inkColor,
      aspectRatio: Math.max(0.6, Math.min(6, bboxW / bboxH)),
      strokes: normalizedStrokes,
      createdAt: now,
    };

    onSaveAndPlace(created);
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="signature-modal-title"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#141412]/45 p-4 backdrop-blur-sm dark:bg-black/65 ${
        closing ? 'modal-backdrop-out' : 'modal-backdrop-in'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[440px] rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-6 text-[#1a1a18] shadow-[0_28px_72px_rgba(26,26,24,0.22)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:text-[#f2f0eb] dark:shadow-[0_28px_80px_rgba(0,0,0,0.7)] ${
          closing ? 'modal-dialog-out' : 'modal-dialog-in'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1a1a18]/[0.07] text-[#1a1a18] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb]">
              <PenTool className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="signature-modal-title"
                className="font-display text-[17px] font-bold leading-tight text-[#1a1a18] dark:text-[#f2f0eb]"
              >
                Signatures
              </h2>
              <p className="text-[11.5px] text-[#5c5c56] dark:text-[#a3a199]">
                Draw or tap a saved signature to place
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature dialog"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] active:scale-95 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {savedSignatures.length > 0 ? (
          <div className="mt-4 border-t border-[#1a1a18]/[0.08] pt-3 dark:border-[#f2f0eb]/[0.09]">
            <p className="mb-2 text-[10.5px] font-semibold tracking-[0.08em] uppercase text-[#5c5c56] dark:text-[#a3a199]">
              Saved Signatures
            </p>
            <ul className="space-y-1">
              {savedSignatures.map((sig) => {
                const previewW = 140;
                const previewH = Math.max(24, Math.round(previewW / Math.max(0.8, sig.aspectRatio)));
                const strokeColor = getInkColorHex(sig.color);
                return (
                  <li key={sig.id} className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onPlaceExisting(sig)}
                      className="flex min-h-[38px] min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl bg-transparent px-1.5 py-1 text-left transition-colors hover:bg-[#1a1a18]/[0.05] active:scale-[0.99] dark:hover:bg-[#f2f0eb]/[0.07]"
                    >
                      <div className="flex h-8 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#f2f0eb] ring-1 ring-[#1a1a18]/[0.06]">
                        <svg
                          viewBox={`0 0 ${previewW} ${previewH}`}
                          className="h-6 w-20"
                          aria-hidden="true"
                        >
                          {sig.strokes.map((pts, idx) => (
                            <path
                              key={idx}
                              d={pointsToSvgPath(pts, previewW, previewH)}
                              fill="none"
                              stroke={strokeColor}
                              strokeWidth={2.5}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          ))}
                        </svg>
                      </div>
                      <span className="text-[12px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
                        Place on page
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteSaved(sig.id)}
                      aria-label={`Delete ${sig.label}`}
                      title="Delete saved signature"
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-transparent text-[#5c5c56] transition-colors hover:bg-[#b91c1c]/[0.1] hover:text-[#b91c1c] active:scale-95 dark:text-[#a3a199] dark:hover:bg-[#f87171]/[0.14] dark:hover:text-[#f87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="mt-4 border-t border-[#1a1a18]/[0.08] pt-3 dark:border-[#f2f0eb]/[0.09]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold tracking-[0.08em] uppercase text-[#5c5c56] dark:text-[#a3a199]">
              Draw New Signature
            </span>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Signature ink color">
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
                    onClick={() => setInkColor(opt.id)}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-transparent active:opacity-70"
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: opt.hex }}
                      className={`h-3.5 w-3.5 rounded-full border transition-transform ${
                        selected
                          ? 'scale-120 border-2 border-[#1a1a18] dark:border-[#f2f0eb]'
                          : 'border-[#1a1a18]/25 dark:border-white/30'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className="h-[140px] w-full touch-none cursor-crosshair rounded-2xl bg-[#f2f0eb] ring-1 ring-[#1a1a18]/[0.08]"
          />

          <div className="mt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStrokes([])}
              disabled={strokes.length === 0}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-transparent px-3 text-[12px] font-medium text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.09] dark:hover:text-[#f2f0eb]"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] px-4 text-[12.5px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] active:scale-[0.98] dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveAndPlace}
                disabled={strokes.length === 0}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1a1a18] px-4 text-[12.5px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#f2f0eb] dark:text-[#141412]"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save &amp; Place</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
