import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Maximize2, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  cropImageFileWithQuad,
  detectDocumentQuad,
  FULL_IMAGE_QUAD,
  isConvexQuad,
  type DocumentQuad,
  type NormalizedPoint,
} from '../lib/autoCrop';
import { getScanFilterCss, type ScanFilter } from '../lib/scanFilters';

interface ManualCropModalProps {
  file: File;
  pageNumber: number;
  rotationDelta: number;
  filter: ScanFilter;
  initialQuad: DocumentQuad | null;
  isCurrentlyCropped: boolean;
  onApply: (croppedFile: File, quad: DocumentQuad) => void;
  onRevert: () => void;
  onClose: () => void;
}

interface ImageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function rotatePointCW(p: NormalizedPoint, steps: number): NormalizedPoint {
  let x = p.x;
  let y = p.y;
  for (let i = 0; i < steps; i++) {
    const nx = 1 - y;
    const ny = x;
    x = nx;
    y = ny;
  }
  return { x, y };
}

function rotatePointCCW(p: NormalizedPoint, steps: number): NormalizedPoint {
  let x = p.x;
  let y = p.y;
  for (let i = 0; i < steps; i++) {
    const nx = y;
    const ny = 1 - x;
    x = nx;
    y = ny;
  }
  return { x, y };
}

function origQuadToVisual(quad: DocumentQuad, steps: number): DocumentQuad {
  if (steps === 0) return quad;
  const out = [0, 1, 2, 3].map((i) => rotatePointCW(quad[(i + 4 - steps) % 4], steps));
  return out as DocumentQuad;
}

function visualQuadToOrig(quad: DocumentQuad, steps: number): DocumentQuad {
  if (steps === 0) return quad;
  const out = [0, 1, 2, 3].map((i) => rotatePointCCW(quad[(i + steps) % 4], steps));
  return out as DocumentQuad;
}

function isFullQuad(quad: DocumentQuad): boolean {
  const eps = 0.008;
  return (
    quad[0].x <= eps &&
    quad[0].y <= eps &&
    quad[1].x >= 1 - eps &&
    quad[1].y <= eps &&
    quad[2].x >= 1 - eps &&
    quad[2].y >= 1 - eps &&
    quad[3].x <= eps &&
    quad[3].y >= 1 - eps
  );
}

function minEdgeLength(quad: DocumentQuad): number {
  let minLen = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const len = Math.hypot(a.x - b.x, a.y - b.y);
    if (len < minLen) minLen = len;
  }
  return minLen;
}

function polygonArea(quad: DocumentQuad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function isValidManualQuad(quad: DocumentQuad): boolean {
  return isConvexQuad(quad) && minEdgeLength(quad) >= 0.08 && polygonArea(quad) >= 0.015;
}

type DragTarget =
  | { kind: 'corner'; index: number }
  | {
      kind: 'edge';
      index: number; // 0=top (0-1), 1=right (1-2), 2=bottom (2-3), 3=left (3-0)
      startPointer: NormalizedPoint;
      startQuad: DocumentQuad;
    };

export function ManualCropModal({
  file,
  pageNumber,
  rotationDelta,
  filter,
  initialQuad,
  isCurrentlyCropped,
  onApply,
  onRevert,
  onClose,
}: ManualCropModalProps) {
  const rotSteps = (((rotationDelta % 360) + 360) % 360) / 90;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgElRef = useRef<HTMLImageElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [imgRect, setImgRect] = useState<ImageRect>({ left: 0, top: 0, width: 0, height: 0 });
  const [quad, setQuad] = useState<DocumentQuad>(FULL_IMAGE_QUAD);
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice('');
      noticeTimerRef.current = null;
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Build upright display image URL (only redraws via canvas when rotationDelta !== 0)
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    async function prepareImage() {
      const baseUrl = URL.createObjectURL(file);
      if (rotSteps === 0) {
        createdUrl = baseUrl;
        if (!cancelled) setImageUrl(baseUrl);
        return;
      }

      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Failed to load image'));
          el.src = baseUrl;
        });

        const swap = rotSteps % 2 === 1;
        const canvas = document.createElement('canvas');
        canvas.width = swap ? img.naturalHeight : img.naturalWidth;
        canvas.height = swap ? img.naturalWidth : img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          createdUrl = baseUrl;
          if (!cancelled) setImageUrl(baseUrl);
          return;
        }
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((rotSteps * Math.PI) / 2);
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
        );
        URL.revokeObjectURL(baseUrl);
        if (!blob || cancelled) return;

        createdUrl = URL.createObjectURL(blob);
        setImageUrl(createdUrl);
      } catch {
        createdUrl = baseUrl;
        if (!cancelled) setImageUrl(baseUrl);
      }
    }

    void prepareImage();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [file, rotSteps]);

  // Compute exact displayed image rect inside stage so handles stay glued to photo edges
  const updateImageRect = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !naturalSize) return;
    const cw = stage.clientWidth;
    const ch = stage.clientHeight;
    if (!cw || !ch) return;

    const cRatio = cw / ch;
    const iRatio = naturalSize.w / naturalSize.h;
    let width = cw;
    let height = ch;
    if (iRatio > cRatio) {
      height = cw / iRatio;
    } else {
      width = ch * iRatio;
    }
    setImgRect({
      left: (cw - width) * 0.5,
      top: (ch - height) * 0.5,
      width,
      height,
    });
  }, [naturalSize]);

  useEffect(() => {
    updateImageRect();
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateImageRect);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [updateImageRect]);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!busy) onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [busy, onClose]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    imgElRef.current = img;
    setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });

    if (initialQuad) {
      setQuad(origQuadToVisual(initialQuad, rotSteps));
      return;
    }

    const detected = detectDocumentQuad(img, 260);
    if (detected) {
      setQuad(detected);
    } else {
      // Friendly slight inset so corner handles are immediately obvious & grabbable
      setQuad([
        { x: 0.06, y: 0.06 },
        { x: 0.94, y: 0.06 },
        { x: 0.94, y: 0.94 },
        { x: 0.06, y: 0.94 },
      ]);
    }
  };

  // Draw magnifying loupe when actively dragging a corner handle
  useEffect(() => {
    if (activeCorner === null) return;
    const canvas = loupeCanvasRef.current;
    const img = imgElRef.current;
    if (!canvas || !img || !img.naturalWidth || !img.naturalHeight) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = quad[activeCorner];
    const size = 96;
    const zoom = 2.4;
    const sampleSpan = Math.min(img.naturalWidth, img.naturalHeight) * (0.18 / zoom);
    const sx = pt.x * img.naturalWidth - sampleSpan * 0.5;
    const sy = pt.y * img.naturalHeight - sampleSpan * 0.5;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0c1214';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, sx, sy, sampleSpan, sampleSpan, 0, 0, size, size);

    // Subtle crosshair
    ctx.strokeStyle = 'rgba(126, 231, 223, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(size * 0.5 - 10, size * 0.5);
    ctx.lineTo(size * 0.5 + 10, size * 0.5);
    ctx.moveTo(size * 0.5, size * 0.5 - 10);
    ctx.lineTo(size * 0.5, size * 0.5 + 10);
    ctx.stroke();
  }, [activeCorner, quad]);

  const clientToNormalized = (clientX: number, clientY: number): NormalizedPoint | null => {
    const stage = stageRef.current;
    if (!stage || imgRect.width <= 0 || imgRect.height <= 0) return null;
    const sRect = stage.getBoundingClientRect();
    const x = (clientX - sRect.left - imgRect.left) / imgRect.width;
    const y = (clientY - sRect.top - imgRect.top) / imgRect.height;
    return { x: clamp01(x), y: clamp01(y) };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragTarget) return;
    const pt = clientToNormalized(e.clientX, e.clientY);
    if (!pt) return;

    if (dragTarget.kind === 'corner') {
      setQuad((prev) => {
        const next = prev.map((p, idx) => (idx === dragTarget.index ? pt : p)) as DocumentQuad;
        return isValidManualQuad(next) ? next : prev;
      });
    } else {
      const dx = pt.x - dragTarget.startPointer.x;
      const dy = pt.y - dragTarget.startPointer.y;
      const i1 = dragTarget.index;
      const i2 = (dragTarget.index + 1) % 4;
      const next = dragTarget.startQuad.map((p, idx) => {
        if (idx === i1 || idx === i2) {
          return { x: clamp01(p.x + dx), y: clamp01(p.y + dy) };
        }
        return p;
      }) as DocumentQuad;
      if (isValidManualQuad(next)) {
        setQuad(next);
      }
    }
  };

  const stopDragging = () => {
    setDragTarget(null);
    setActiveCorner(null);
  };

  const handleAutoDetect = () => {
    const img = imgElRef.current;
    if (!img) return;
    const detected = detectDocumentQuad(img, 260);
    if (detected) {
      setQuad(detected);
      showNotice('Corners snapped to page edges');
    } else {
      showNotice('No clear edges found — drag corners manually');
    }
  };

  const handleApply = async () => {
    if (busy) return;
    if (isFullQuad(quad)) {
      if (isCurrentlyCropped) {
        onRevert();
      } else {
        onClose();
      }
      return;
    }

    setBusy(true);
    try {
      const origQuad = visualQuadToOrig(quad, rotSteps);
      const result = await cropImageFileWithQuad(file, origQuad);
      if (result.cropped) {
        onApply(result.file, origQuad);
      } else {
        showNotice('Could not crop image. Try adjusting the corners.');
      }
    } catch {
      showNotice('Could not crop image. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const filterCss = getScanFilterCss(filter);
  const w = imgRect.width;
  const h = imgRect.height;

  const polyPoints =
    w > 0 && h > 0 ? quad.map((p) => `${p.x * w},${p.y * h}`).join(' ') : '';
  const outerPath =
    w > 0 && h > 0
      ? `M 0 0 H ${w} V ${h} H 0 Z M ${quad[0].x * w} ${quad[0].y * h} L ${quad[1].x * w} ${quad[1].y * h} L ${quad[2].x * w} ${quad[2].y * h} L ${quad[3].x * w} ${quad[3].y * h} Z`
      : '';

  const loupeRightSide = activeCorner !== null && quad[activeCorner].x < 0.5;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Crop page ${pageNumber}`}
      className="modal-fullscreen-in fixed inset-0 z-[105] flex flex-col bg-[#080d0e]/97 text-[#f2f0eb] backdrop-blur-md select-none"
    >
      {/* Top header */}
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-[calc(0.75rem+var(--app-safe-top,0px))] pb-2.5 sm:px-6">
        <div className="min-w-0">
          <p className="font-mono-tabular text-[12px] font-semibold text-[#7ee7df]">
            Crop Page {pageNumber}
          </p>
          <p className="truncate text-[11.5px] text-[#f2f0eb]/70">
            Drag corners or edges to frame the page
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Cancel crop"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-40"
        >
          <X className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>

      {/* Main interactive stage */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-5 py-4 sm:px-10 sm:py-6">
        <div
          ref={stageRef}
          className="relative flex h-full w-full items-center justify-center"
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={`Crop preview for page ${pageNumber}`}
              onLoad={handleImageLoad}
              draggable={false}
              style={filterCss !== 'none' ? { filter: filterCss } : undefined}
              className="max-h-full max-w-full object-contain shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
            />
          ) : (
            <Loader2 className="h-6 w-6 animate-spin text-[#7ee7df]" aria-hidden="true" />
          )}

          {/* SVG corner & edge crop overlay aligned strictly to rendered image rect */}
          {imageUrl && w > 0 && h > 0 ? (
            <svg
              viewBox={`0 0 ${w} ${h}`}
              style={{
                left: imgRect.left,
                top: imgRect.top,
                width: w,
                height: h,
              }}
              onPointerMove={handlePointerMove}
              onPointerUp={stopDragging}
              onPointerCancel={stopDragging}
              className="absolute touch-none overflow-visible"
            >
              {/* Dark dimmed mask outside crop quad */}
              <path
                d={outerPath}
                fill="rgba(4, 9, 10, 0.58)"
                fillRule="evenodd"
                className="pointer-events-none"
              />

              {/* Subtle rule-of-thirds interior guide lines while dragging */}
              {dragTarget ? (
                <g className="pointer-events-none" stroke="rgba(255,255,255,0.22)" strokeWidth="1">
                  {[1 / 3, 2 / 3].map((t) => {
                    const lx = quad[0].x * (1 - t) + quad[3].x * t;
                    const ly = quad[0].y * (1 - t) + quad[3].y * t;
                    const rx = quad[1].x * (1 - t) + quad[2].x * t;
                    const ry = quad[1].y * (1 - t) + quad[2].y * t;
                    const tx = quad[0].x * (1 - t) + quad[1].x * t;
                    const ty = quad[0].y * (1 - t) + quad[1].y * t;
                    const bx = quad[3].x * (1 - t) + quad[2].x * t;
                    const by = quad[3].y * (1 - t) + quad[2].y * t;
                    return (
                      <g key={t}>
                        <line x1={lx * w} y1={ly * h} x2={rx * w} y2={ry * h} />
                        <line x1={tx * w} y1={ty * h} x2={bx * w} y2={by * h} />
                      </g>
                    );
                  })}
                </g>
              ) : null}

              {/* Crop polygon border */}
              <polygon
                points={polyPoints}
                fill="transparent"
                stroke="#7ee7df"
                strokeWidth="2.5"
                strokeLinejoin="round"
                className="pointer-events-none"
              />

              {/* Draggable edge midpoints */}
              {[0, 1, 2, 3].map((edgeIdx) => {
                const a = quad[edgeIdx];
                const b = quad[(edgeIdx + 1) % 4];
                const mx = (a.x + b.x) * 0.5 * w;
                const my = (a.y + b.y) * 0.5 * h;
                const angle =
                  (Math.atan2((b.y - a.y) * h, (b.x - a.x) * w) * 180) / Math.PI;
                return (
                  <g
                    key={`edge-${edgeIdx}`}
                    transform={`translate(${mx}, ${my}) rotate(${angle})`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = clientToNormalized(e.clientX, e.clientY);
                      if (!pt) return;
                      e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                      setDragTarget({
                        kind: 'edge',
                        index: edgeIdx,
                        startPointer: pt,
                        startQuad: quad,
                      });
                    }}
                    className="cursor-move"
                  >
                    <rect
                      x="-22"
                      y="-16"
                      width="44"
                      height="32"
                      fill="transparent"
                    />
                    <rect
                      x="-12"
                      y="-3"
                      width="24"
                      height="6"
                      rx="3"
                      fill="#7ee7df"
                      stroke="#081214"
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}

              {/* Draggable corner handles with generous 44px touch targets */}
              {quad.map((p, idx) => {
                const isActive = activeCorner === idx;
                return (
                  <g
                    key={`corner-${idx}`}
                    transform={`translate(${p.x * w}, ${p.y * h})`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                      setActiveCorner(idx);
                      setDragTarget({ kind: 'corner', index: idx });
                    }}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <circle r="24" fill="transparent" />
                    <circle
                      r={isActive ? 13 : 10.5}
                      fill={isActive ? '#7ee7df' : '#081214'}
                      fillOpacity={isActive ? 0.92 : 0.72}
                      stroke="#7ee7df"
                      strokeWidth={isActive ? 3 : 2.5}
                    />
                    <circle r={isActive ? 3.5 : 3} fill={isActive ? '#081214' : '#ffffff'} />
                  </g>
                );
              })}
            </svg>
          ) : null}

          {/* Floating corner magnifier loupe while dragging */}
          {activeCorner !== null ? (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute top-2 z-20 overflow-hidden rounded-full border-2 border-[#7ee7df] shadow-[0_12px_32px_rgba(0,0,0,0.65)] ${
                loupeRightSide ? 'right-2' : 'left-2'
              }`}
            >
              <canvas ref={loupeCanvasRef} width={96} height={96} className="block h-24 w-24" />
            </div>
          ) : null}

          {/* Inline feedback notice */}
          {notice ? (
            <div
              role="status"
              className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-3.5 py-1.5 text-[11.5px] font-medium whitespace-nowrap text-white backdrop-blur-md"
            >
              {notice}
            </div>
          ) : null}
        </div>
      </div>

      {/* Bottom controls */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-white/10 bg-[#0b1214]/95 px-4 pt-3 pb-[calc(0.9rem+var(--app-safe-bottom,0px))] sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoDetect}
            disabled={busy || !imageUrl}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-white/20 disabled:opacity-45"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#7ee7df]" aria-hidden="true" />
            <span>Auto-detect</span>
          </button>

          <button
            type="button"
            onClick={() => setQuad(FULL_IMAGE_QUAD)}
            disabled={busy || !imageUrl}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-white/20 disabled:opacity-45"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Full page</span>
          </button>

          {isCurrentlyCropped ? (
            <button
              type="button"
              onClick={onRevert}
              disabled={busy}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[12px] font-medium text-[#fca5a5] transition-colors hover:bg-[#f87171]/20 disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Revert</span>
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-9 cursor-pointer items-center rounded-full bg-white/10 px-4 text-[12.5px] font-medium text-white transition-colors hover:bg-white/20 disabled:opacity-45"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleApply()}
            disabled={busy || !imageUrl}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#7ee7df] px-5 text-[12.5px] font-semibold text-[#061517] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{busy ? 'Cropping…' : 'Apply Crop'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
