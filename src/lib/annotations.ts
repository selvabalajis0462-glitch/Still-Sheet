import type {
  DocAnnotationSnapshot,
  InkColor,
  PageToneAdjustments,
  PdfInkPoint,
  RecentDocumentEntry,
  SavedReadingState,
  SavedSignature,
} from '../types/viewer';

export const DEFAULT_PAGE_TONE: PageToneAdjustments = {
  brightness: 100,
  warmth: 0,
};

const TONE_ADJUSTMENTS_STORAGE_KEY = 'quiet-pdf-tone-adjustments-v1';

export function loadPageToneAdjustments(): PageToneAdjustments {
  try {
    const raw = localStorage.getItem(TONE_ADJUSTMENTS_STORAGE_KEY);
    if (!raw) return DEFAULT_PAGE_TONE;
    const parsed = JSON.parse(raw) as Partial<PageToneAdjustments>;
    const brightness =
      typeof parsed?.brightness === 'number' && Number.isFinite(parsed.brightness)
        ? Math.max(60, Math.min(125, Math.round(parsed.brightness)))
        : 100;
    const warmth =
      typeof parsed?.warmth === 'number' && Number.isFinite(parsed.warmth)
        ? Math.max(0, Math.min(100, Math.round(parsed.warmth)))
        : 0;
    return { brightness, warmth };
  } catch {
    return DEFAULT_PAGE_TONE;
  }
}

export function persistPageToneAdjustments(next: PageToneAdjustments): void {
  try {
    localStorage.setItem(TONE_ADJUSTMENTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export const INK_COLOR_OPTIONS: ReadonlyArray<{
  id: InkColor;
  label: string;
  hex: string;
}> = [
  { id: 'black', label: 'Black ink', hex: '#1a1a18' },
  { id: 'blue', label: 'Blue ink', hex: '#1d4ed8' },
  { id: 'red', label: 'Red ink', hex: '#dc2626' },
  { id: 'green', label: 'Green ink', hex: '#15803d' },
];

export const TEXT_SIZE_OPTIONS: ReadonlyArray<{
  id: 'sm' | 'md' | 'lg';
  label: string;
  shortLabel: string;
  ratio: number;
}> = [
  { id: 'sm', label: 'Small text', shortLabel: 'S', ratio: 0.017 },
  { id: 'md', label: 'Medium text', shortLabel: 'M', ratio: 0.023 },
  { id: 'lg', label: 'Large text', shortLabel: 'L', ratio: 0.032 },
];

export function getInkColorHex(color: InkColor): string {
  return INK_COLOR_OPTIONS.find((opt) => opt.id === color)?.hex ?? '#1a1a18';
}

const SAVED_SIGNATURES_STORAGE_KEY = 'quiet-pdf-saved-signatures-v1';
const READING_STATE_STORAGE_KEY = 'quiet-pdf-reading-state-v1';

export function loadSavedSignatures(): SavedSignature[] {
  try {
    const raw = localStorage.getItem(SAVED_SIGNATURES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedSignature =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SavedSignature).id === 'string' &&
        Array.isArray((item as SavedSignature).strokes) &&
        (item as SavedSignature).strokes.length > 0
    );
  } catch {
    return [];
  }
}

export function persistSavedSignatures(list: SavedSignature[]): void {
  try {
    localStorage.setItem(SAVED_SIGNATURES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function pointsToSvgPath(
  points: PdfInkPoint[],
  width: number,
  height: number
): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const x = (points[0].xRatio * width).toFixed(2);
    const y = (points[0].yRatio * height).toFixed(2);
    return `M ${x} ${y} L ${(Number(x) + 0.01).toFixed(2)} ${y}`;
  }
  let d = `M ${(points[0].xRatio * width).toFixed(2)} ${(points[0].yRatio * height).toFixed(2)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = (((prev.xRatio + curr.xRatio) / 2) * width).toFixed(2);
    const midY = (((prev.yRatio + curr.yRatio) / 2) * height).toFixed(2);
    d += ` Q ${(prev.xRatio * width).toFixed(2)} ${(prev.yRatio * height).toFixed(2)} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${(last.xRatio * width).toFixed(2)} ${(last.yRatio * height).toFixed(2)}`;
  return d;
}

function rotatePoint(pt: PdfInkPoint, direction: 'cw' | 'ccw'): PdfInkPoint {
  return direction === 'cw'
    ? { xRatio: 1 - pt.yRatio, yRatio: pt.xRatio }
    : { xRatio: pt.yRatio, yRatio: 1 - pt.xRatio };
}

export function rotateAnnotationSnapshot(
  snap: DocAnnotationSnapshot,
  direction: 'cw' | 'ccw'
): DocAnnotationSnapshot {
  const highlights = snap.highlights.map((h) => ({
    ...h,
    rects: h.rects.map((r) =>
      direction === 'cw'
        ? {
            leftRatio: Math.max(0, 1 - (r.topRatio + r.heightRatio)),
            topRatio: Math.max(0, r.leftRatio),
            widthRatio: r.heightRatio,
            heightRatio: r.widthRatio,
          }
        : {
            leftRatio: Math.max(0, r.topRatio),
            topRatio: Math.max(0, 1 - (r.leftRatio + r.widthRatio)),
            widthRatio: r.heightRatio,
            heightRatio: r.widthRatio,
          }
    ),
  }));

  const inkStrokes = snap.inkStrokes.map((s) => ({
    ...s,
    points: s.points.map((pt) => rotatePoint(pt, direction)),
  }));

  const signatures = snap.signatures.map((sig) => ({
    ...sig,
    ...(direction === 'cw'
      ? {
          xRatio: Math.max(0, 1 - (sig.yRatio + sig.heightRatio)),
          yRatio: Math.max(0, sig.xRatio),
          widthRatio: sig.heightRatio,
          heightRatio: sig.widthRatio,
        }
      : {
          xRatio: Math.max(0, sig.yRatio),
          yRatio: Math.max(0, 1 - (sig.xRatio + sig.widthRatio)),
          widthRatio: sig.heightRatio,
          heightRatio: sig.widthRatio,
        }),
    strokes: sig.strokes.map((stroke) => stroke.map((pt) => rotatePoint(pt, direction))),
  }));

  const textBoxes = snap.textBoxes.map((tb) => {
    const nextPt = rotatePoint({ xRatio: tb.xRatio, yRatio: tb.yRatio }, direction);
    return {
      ...tb,
      xRatio: Math.max(0, Math.min(1 - Math.min(tb.widthRatio, 0.25), nextPt.xRatio)),
      yRatio: Math.max(0, Math.min(0.95, nextPt.yRatio)),
    };
  });

  const shapes = snap.shapes.map((sh) => {
    const nextStart = rotatePoint({ xRatio: sh.startXRatio, yRatio: sh.startYRatio }, direction);
    const nextEnd = rotatePoint({ xRatio: sh.endXRatio, yRatio: sh.endYRatio }, direction);
    return {
      ...sh,
      startXRatio: nextStart.xRatio,
      startYRatio: nextStart.yRatio,
      endXRatio: nextEnd.xRatio,
      endYRatio: nextEnd.yRatio,
    };
  });

  const stickyNotes = snap.stickyNotes.map((sn) => {
    const nextPt = rotatePoint({ xRatio: sn.xRatio, yRatio: sn.yRatio }, direction);
    return {
      ...sn,
      xRatio: Math.max(0.02, Math.min(0.98, nextPt.xRatio)),
      yRatio: Math.max(0.02, Math.min(0.98, nextPt.yRatio)),
    };
  });

  return { highlights, inkStrokes, signatures, textBoxes, shapes, stickyNotes };
}

export function wrapTextLines(
  text: string,
  maxWidth: number,
  measureWidth: (line: string) => number
): string[] {
  const safeMax = Math.max(12, maxWidth);
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';

    for (const part of words) {
      if (!part) continue;
      const candidate = current + part;
      if (measureWidth(candidate) <= safeMax || current === '') {
        current = candidate;
      } else {
        if (current.trimEnd()) {
          lines.push(current.trimEnd());
        }
        current = part.trimStart();
      }
    }

    if (current || lines.length === 0) {
      lines.push(current);
    }
  }

  return lines;
}

export function loadRecentProgressMap(): Record<string, number> {
  const map: Record<string, number> = {};
  try {
    const raw = localStorage.getItem(READING_STATE_STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, SavedReadingState>;
    if (!parsed || typeof parsed !== 'object') return map;

    for (const [key, state] of Object.entries(parsed)) {
      if (!state || typeof state !== 'object') continue;
      const parts = key.split('::');
      const numPages = parts.length >= 2 ? Number(parts[parts.length - 2]) : 0;
      const ratio =
        typeof state.scrollRatio === 'number' && Number.isFinite(state.scrollRatio)
          ? Math.max(0, Math.min(1, state.scrollRatio))
          : 0;
      let percent = Math.round(ratio * 100);
      if (percent === 0 && typeof state.page === 'number' && numPages > 1 && state.page > 1) {
        percent = Math.round(Math.max(0, Math.min(1, state.page / numPages)) * 100);
      }
      if (percent > 0) {
        map[key] = Math.min(100, percent);
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return map;
}

export function getRecentProgressPercent(
  entry: RecentDocumentEntry,
  progressMap: Record<string, number>
): number {
  if (typeof entry.sizeBytes === 'number') {
    const exact = progressMap[`${entry.name}::${entry.numPages}::${entry.sizeBytes}`];
    if (typeof exact === 'number') return exact;
  }
  const prefix = `${entry.name}::${entry.numPages}::`;
  for (const [key, percent] of Object.entries(progressMap)) {
    if (key.startsWith(prefix)) {
      return percent;
    }
  }
  return 0;
}

