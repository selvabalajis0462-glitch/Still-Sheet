import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import {
  BlendMode,
  LineCapStyle,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt';
import { wrapTextLines } from './annotations';
import type {
  InkColor,
  PageRotation,
  PdfInkStroke,
  PdfShapeAnnotation,
  PdfSignaturePlacement,
  PdfStickyNote,
  PdfTextBox,
  PdfTextHighlight,
  TextHighlightColor,
} from '../types/viewer';

export type PageNumberPosition =
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'top-left'
  | 'top-center'
  | 'top-right';
export type PageNumberFormat = 'number' | 'page-of-total' | 'label-page-of-total';

export type WatermarkColor = 'charcoal' | 'slate' | 'red' | 'blue';
export type WatermarkSize = 'small' | 'medium' | 'large';

export interface PageNumberOptions {
  enabled: boolean;
  position: PageNumberPosition;
  format: PageNumberFormat;
  skipFirstPage?: boolean;
  startNumber?: number;
}

export interface HeaderFooterOptions {
  headerText?: string;
  footerText?: string;
  align?: 'left' | 'center' | 'right';
}

export interface WatermarkOptions {
  text: string;
  opacity: number; // 0.05..0.5
  diagonal: boolean;
  color?: WatermarkColor;
  size?: WatermarkSize;
}

export interface ExportStampOptions {
  pageNumbers?: PageNumberOptions;
  watermark?: WatermarkOptions;
  headerFooter?: HeaderFooterOptions;
}

export type ImagePageSize = 'auto' | 'a4' | 'letter';

export interface ImageToPdfItem {
  file: File;
  rotationDelta: number; // 0, 90, 180, 270
}

export interface ImagesToPdfOptions {
  pageSize: ImagePageSize;
  margin: number; // points (e.g. 0, 24, 48)
  password?: string;
  stamps?: ExportStampOptions;
}

function getWatermarkRgb(color?: WatermarkColor): ReturnType<typeof rgb> {
  switch (color) {
    case 'red':
      return rgb(0.72, 0.14, 0.14);
    case 'blue':
      return rgb(0.14, 0.31, 0.68);
    case 'slate':
      return rgb(0.32, 0.38, 0.46);
    case 'charcoal':
    default:
      return rgb(0.28, 0.28, 0.26);
  }
}

async function drawStampsOnPdfDocument(
  pdfDoc: PDFDocument,
  stamps: ExportStampOptions | undefined,
  existingFont?: Awaited<ReturnType<PDFDocument['embedFont']>>
): Promise<boolean> {
  if (!stamps) return false;
  const watermarkText = sanitizeWinAnsiText(stamps.watermark?.text?.trim() ?? '');
  const headerTextRaw = sanitizeWinAnsiText(stamps.headerFooter?.headerText?.trim() ?? '');
  const footerTextRaw = sanitizeWinAnsiText(stamps.headerFooter?.footerText?.trim() ?? '');
  const enablePageNumbers = Boolean(stamps.pageNumbers?.enabled);

  if (!watermarkText && !headerTextRaw && !footerTextRaw && !enablePageNumbers) {
    return false;
  }

  const pages = pdfDoc.getPages();
  if (pages.length === 0) return false;
  const font = existingFont ?? (await pdfDoc.embedFont(StandardFonts.Helvetica));

  // Optional Watermark
  if (watermarkText) {
    const wmBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const opacity = Math.max(0.05, Math.min(0.5, stamps.watermark?.opacity ?? 0.16));
    const diagonal = stamps.watermark?.diagonal !== false;
    const wmColor = getWatermarkRgb(stamps.watermark?.color);
    const sizeFactor =
      stamps.watermark?.size === 'small'
        ? 0.075
        : stamps.watermark?.size === 'large'
          ? 0.15
          : 0.11;

    for (const page of pages) {
      const box = page.getCropBox();
      const angle = ((page.getRotation().angle % 360) + 360) % 360;
      const visualW = angle === 90 || angle === 270 ? box.height : box.width;
      const visualH = angle === 90 || angle === 270 ? box.width : box.height;
      const minSide = Math.min(visualW, visualH);
      const maxTextWidth = Math.max(80, visualW * (diagonal ? 0.94 : 0.82));
      let fontSize = Math.max(18, Math.min(92, minSide * sizeFactor));
      const measured = wmBold.widthOfTextAtSize(watermarkText, fontSize);
      if (measured > maxTextWidth && measured > 0) {
        fontSize = Math.max(12, (fontSize * maxTextWidth) / measured);
      }
      const finalWidth = wmBold.widthOfTextAtSize(watermarkText, fontSize);
      const rotDeg = diagonal ? angle + 35 : angle;
      const rad = (rotDeg * Math.PI) / 180;
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;

      page.drawText(watermarkText, {
        x: centerX - (Math.cos(rad) * finalWidth) / 2 + (Math.sin(rad) * fontSize) / 3,
        y: centerY - (Math.sin(rad) * finalWidth) / 2 - (Math.cos(rad) * fontSize) / 3,
        size: fontSize,
        font: wmBold,
        color: wmColor,
        opacity,
        rotate: degrees(rotDeg),
      });
    }
  }

  // Optional Page Numbers
  if (enablePageNumbers && stamps.pageNumbers) {
    const { position, format, skipFirstPage, startNumber } = stamps.pageNumbers;
    const totalPages = pages.length;
    const startIdx = Math.max(1, Math.floor(startNumber ?? 1));
    const displayTotal = skipFirstPage
      ? Math.max(1, totalPages - 1) + startIdx - 1
      : totalPages + startIdx - 1;

    pages.forEach((page, idx) => {
      if (skipFirstPage && idx === 0) return;
      const displayPage = skipFirstPage ? idx + startIdx - 1 : idx + startIdx;
      const box = page.getCropBox();
      const angle = ((page.getRotation().angle % 360) + 360) % 360;
      const visualW = angle === 90 || angle === 270 ? box.height : box.width;
      const fontSize = Math.max(8.5, Math.min(11, visualW * 0.017));
      const label =
        format === 'label-page-of-total'
          ? `Page ${displayPage} of ${displayTotal}`
          : format === 'page-of-total'
            ? `${displayPage} / ${displayTotal}`
            : `${displayPage}`;
      const labelWidth = font.widthOfTextAtSize(label, fontSize);
      const widthRatioOffset = labelWidth / Math.max(1, visualW);

      let xRatio = 0.5 - widthRatioOffset / 2;
      const yRatio = position.startsWith('top-') ? 0.042 : 0.968;
      if (position.endsWith('-left')) {
        xRatio = 0.045;
      } else if (position.endsWith('-right')) {
        xRatio = Math.max(0.045, 0.955 - widthRatioOffset);
      }

      const pt = toPdfPoint(xRatio, yRatio, box, angle);
      page.drawText(label, {
        x: pt.x,
        y: pt.y,
        size: fontSize,
        font,
        color: rgb(0.32, 0.32, 0.3),
        opacity: 0.85,
        rotate: angle !== 0 ? degrees(angle) : undefined,
      });
    });
  }

  // Optional Custom Header & Footer Text
  if (headerTextRaw || footerTextRaw) {
    const total = pages.length;
    const align = stamps.headerFooter?.align ?? 'left';

    pages.forEach((page, idx) => {
      const box = page.getCropBox();
      const angle = ((page.getRotation().angle % 360) + 360) % 360;
      const visualW = angle === 90 || angle === 270 ? box.height : box.width;
      const fontSize = Math.max(8, Math.min(10.5, visualW * 0.0155));

      const drawBand = (template: string, yRatio: number) => {
        const text = template
          .replace(/\{page\}/gi, String(idx + 1))
          .replace(/\{total\}/gi, String(total));
        if (!text.trim()) return;
        const maxW = visualW * 0.88;
        let drawnSize = fontSize;
        const rawW = font.widthOfTextAtSize(text, drawnSize);
        if (rawW > maxW && rawW > 0) {
          drawnSize = Math.max(6.5, (drawnSize * maxW) / rawW);
        }
        const finalW = font.widthOfTextAtSize(text, drawnSize);
        const widthRatioOffset = finalW / Math.max(1, visualW);
        let xRatio = 0.045;
        if (align === 'center') {
          xRatio = Math.max(0.045, 0.5 - widthRatioOffset / 2);
        } else if (align === 'right') {
          xRatio = Math.max(0.045, 0.955 - widthRatioOffset);
        }
        const pt = toPdfPoint(xRatio, yRatio, box, angle);
        page.drawText(text, {
          x: pt.x,
          y: pt.y,
          size: drawnSize,
          font,
          color: rgb(0.32, 0.32, 0.3),
          opacity: 0.82,
          rotate: angle !== 0 ? degrees(angle) : undefined,
        });
      };

      if (headerTextRaw) {
        const avoidCollision =
          enablePageNumbers && stamps.pageNumbers?.position === 'top-left' && align === 'left';
        drawBand(headerTextRaw, avoidCollision ? 0.068 : 0.042);
      }
      if (footerTextRaw) {
        const avoidCollision =
          enablePageNumbers &&
          stamps.pageNumbers?.position === 'bottom-center' &&
          align === 'center';
        drawBand(footerTextRaw, avoidCollision ? 0.942 : 0.968);
      }
    });
  }

  return true;
}

function getHighlightPdfColor(color: TextHighlightColor): {
  rgbColor: ReturnType<typeof rgb>;
  opacity: number;
} {
  switch (color) {
    case 'red':
      return { rgbColor: rgb(239 / 255, 68 / 255, 68 / 255), opacity: 0.36 };
    case 'green':
      return { rgbColor: rgb(34 / 255, 197 / 255, 94 / 255), opacity: 0.36 };
    case 'blue':
      return { rgbColor: rgb(59 / 255, 130 / 255, 246 / 255), opacity: 0.36 };
    case 'pink':
      return { rgbColor: rgb(236 / 255, 72 / 255, 153 / 255), opacity: 0.36 };
    case 'yellow':
    default:
      return { rgbColor: rgb(250 / 255, 204 / 255, 21 / 255), opacity: 0.45 };
  }
}

function getInkPdfColor(color: InkColor): ReturnType<typeof rgb> {
  switch (color) {
    case 'blue':
      return rgb(29 / 255, 78 / 255, 216 / 255);
    case 'red':
      return rgb(220 / 255, 38 / 255, 38 / 255);
    case 'green':
      return rgb(21 / 255, 128 / 255, 61 / 255);
    case 'black':
    default:
      return rgb(26 / 255, 26 / 255, 24 / 255);
  }
}

function sanitizeWinAnsiText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

function toPdfPoint(
  xRatio: number,
  yRatio: number,
  box: { x: number; y: number; width: number; height: number },
  angle: number
): { x: number; y: number } {
  const L = Math.max(0, Math.min(1, xRatio));
  const T = Math.max(0, Math.min(1, yRatio));

  if (angle === 90) {
    return { x: box.x + T * box.width, y: box.y + L * box.height };
  }
  if (angle === 180) {
    return { x: box.x + (1 - L) * box.width, y: box.y + T * box.height };
  }
  if (angle === 270) {
    return { x: box.x + (1 - T) * box.width, y: box.y + (1 - L) * box.height };
  }
  return { x: box.x + L * box.width, y: box.y + (1 - T) * box.height };
}

function getExportFileName(
  fileName: string,
  hasAnnotations: boolean,
  hasFormEdits = false,
  hasRotation = false,
  isProtected = false,
  hasStamps = false
): string {
  const clean = fileName.trim() || 'document.pdf';
  const stem = clean.replace(/\.pdf$/i, '');
  let base = stem;
  if (hasAnnotations) {
    base = `${stem}-annotated`;
  } else if (hasFormEdits) {
    base = `${stem}-filled`;
  } else if (hasRotation) {
    base = `${stem}-rotated`;
  } else if (hasStamps) {
    base = `${stem}-stamped`;
  }
  if (isProtected) {
    return `${base}-protected.pdf`;
  }
  if (hasAnnotations || hasFormEdits || hasRotation || hasStamps) {
    return `${base}.pdf`;
  }
  return /\.pdf$/i.test(clean) ? clean : `${clean}.pdf`;
}

export function downloadPdfBytes(bytes: Uint8Array, fileName: string): void {
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 5000);
}

export type PdfCompressionMode = 'lossless' | 'balanced' | 'extreme';

export interface OrganizedPageItem {
  sourceIndex: number;
  pageIndex: number; // 0-based inside that source (-1 for blank separator page)
  rotationDelta: number; // 0, 90, 180, 270
  isBlank?: boolean;
  blankWidth?: number;
  blankHeight?: number;
}

export interface OrganizedPdfResult {
  bytes: Uint8Array;
  originalBytes: number;
  usedCompact: boolean;
}

export interface OrganizedPdfOptions {
  useObjectStreams?: boolean;
  title?: string;
  onProgress?: (label: string, percent: number) => void;
}

/**
 * High-efficiency PDF merge/organize engine:
 * - Loads all referenced source PDFs in parallel.
 * - Batches `copyPages` once per source PDF so shared fonts & images are deduplicated
 *   instead of cloned per page (dramatically faster & smaller output!).
 * - Supports blank separator pages & duplicate page occurrences safely.
 */
export async function buildOrganizedPdf(
  sources: ArrayBuffer[],
  items: OrganizedPageItem[],
  password?: string,
  options?: OrganizedPdfOptions
): Promise<Uint8Array> {
  const onProgress = options?.onProgress;
  onProgress?.('Loading PDFs…', 10);

  const merged = await PDFDocument.create();
  if (options?.title) {
    merged.setTitle(options.title);
  }
  merged.setProducer('Still Sheet');
  merged.setCreator('Still Sheet');

  // Identify only the source PDFs actually referenced by `items`
  const usedSourceIndices = Array.from(
    new Set(items.filter((it) => !it.isBlank && it.sourceIndex >= 0).map((it) => it.sourceIndex))
  );

  const loadedMap = new Map<number, PDFDocument>();
  await Promise.all(
    usedSourceIndices.map(async (srcIdx) => {
      const buf = sources[srcIdx];
      if (!buf) return;
      try {
        loadedMap.set(srcIdx, await PDFDocument.load(buf));
      } catch {
        loadedMap.set(srcIdx, await PDFDocument.load(buf, { ignoreEncryption: true }));
      }
    })
  );

  onProgress?.('Optimizing shared resources…', 35);

  // Batch copy unique pages ONCE per source PDF to preserve shared fonts & images
  const copiedCache = new Map<string, ReturnType<PDFDocument['getPages']>[number]>();
  const usedKeyCount = new Map<string, number>();

  const uniqueIndicesBySource = new Map<number, number[]>();
  for (const item of items) {
    if (item.isBlank) continue;
    const srcDoc = loadedMap.get(item.sourceIndex);
    if (!srcDoc || item.pageIndex < 0 || item.pageIndex >= srcDoc.getPageCount()) continue;
    const list = uniqueIndicesBySource.get(item.sourceIndex) ?? [];
    if (!list.includes(item.pageIndex)) {
      list.push(item.pageIndex);
    }
    uniqueIndicesBySource.set(item.sourceIndex, list);
  }

  let copiedSources = 0;
  const totalSources = Math.max(1, uniqueIndicesBySource.size);
  for (const [srcIdx, pageIndices] of uniqueIndicesBySource.entries()) {
    const srcDoc = loadedMap.get(srcIdx);
    if (!srcDoc || pageIndices.length === 0) continue;
    const copiedPages = await merged.copyPages(srcDoc, pageIndices);
    for (let i = 0; i < pageIndices.length; i++) {
      copiedCache.set(`${srcIdx}:${pageIndices[i]}`, copiedPages[i]);
    }
    copiedSources += 1;
    onProgress?.(
      `Merging file ${copiedSources} of ${totalSources}…`,
      35 + Math.round((copiedSources / totalSources) * 40)
    );
  }

  // Assemble pages in exact requested order (re-copy only if user explicitly duplicated a page)
  for (const item of items) {
    if (item.isBlank) {
      merged.addPage([item.blankWidth ?? 595.28, item.blankHeight ?? 841.89]);
      continue;
    }

    const key = `${item.sourceIndex}:${item.pageIndex}`;
    const seen = usedKeyCount.get(key) ?? 0;
    usedKeyCount.set(key, seen + 1);

    let targetPage = seen === 0 ? copiedCache.get(key) : undefined;
    if (!targetPage) {
      const srcDoc = loadedMap.get(item.sourceIndex);
      if (!srcDoc || item.pageIndex < 0 || item.pageIndex >= srcDoc.getPageCount()) continue;
      const [dup] = await merged.copyPages(srcDoc, [item.pageIndex]);
      targetPage = dup;
    }

    if (item.rotationDelta % 360 !== 0) {
      const current = targetPage.getRotation().angle;
      const nextAngle = (((current + item.rotationDelta) % 360) + 360) % 360;
      targetPage.setRotation(degrees(nextAngle));
    }
    merged.addPage(targetPage);
  }

  onProgress?.('Writing PDF…', 85);
  const rawBytes = await merged.save({
    useObjectStreams: options?.useObjectStreams ?? true,
  });

  if (password && password.length > 0) {
    onProgress?.('Encrypting (AES-256)…', 95);
    return encryptPDF(rawBytes, password, { algorithm: 'AES-256' });
  }
  onProgress?.('Done', 100);
  return rawBytes;
}

/**
 * Offline PDF compaction: builds a batched lossless object-stream PDF and a
 * compressed JPEG PDF ('balanced' or 'extreme'), returning whichever is genuinely smaller.
 */
export async function buildCompactOrganizedPdf(
  sources: ArrayBuffer[],
  sourceProxies: PDFDocumentProxy[],
  items: OrganizedPageItem[],
  password?: string,
  options?: {
    level?: 'balanced' | 'extreme';
    title?: string;
    onProgress?: (label: string, percent: number) => void;
  }
): Promise<OrganizedPdfResult> {
  const level = options?.level ?? 'balanced';
  const onProgress = options?.onProgress;

  // Measure original bytes only for sources actually referenced
  const referencedSources = new Set(
    items.filter((it) => !it.isBlank && it.sourceIndex >= 0).map((it) => it.sourceIndex)
  );
  let originalBytes = 0;
  for (const idx of referencedSources) {
    originalBytes += sources[idx]?.byteLength ?? 0;
  }

  const losslessBytes = await buildOrganizedPdf(sources, items, undefined, {
    useObjectStreams: true,
    title: options?.title,
    onProgress: (label, pct) => onProgress?.(label, Math.round(pct * 0.3)),
  });

  let bestBytes = losslessBytes;
  let usedCompact = false;

  const targetMaxDim = level === 'extreme' ? 1240 : 1650;
  const targetMaxScale = level === 'extreme' ? 1.35 : 1.85;
  const jpegQuality = level === 'extreme' ? 0.56 : 0.72;

  try {
    const compactDoc = await PDFDocument.create();
    if (options?.title) {
      compactDoc.setTitle(options.title);
    }
    compactDoc.setProducer('Still Sheet');
    compactDoc.setCreator('Still Sheet');

    const totalPages = Math.max(1, items.length);
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      onProgress?.(
        `Compressing page ${i + 1} of ${totalPages}…`,
        30 + Math.round(((i + 1) / totalPages) * 60)
      );

      if (item.isBlank) {
        compactDoc.addPage([item.blankWidth ?? 595.28, item.blankHeight ?? 841.89]);
        continue;
      }

      const proxy = sourceProxies[item.sourceIndex];
      if (!proxy) continue;
      const page = await proxy.getPage(item.pageIndex + 1);
      const base = page.getViewport({ scale: 1, rotation: item.rotationDelta });
      const maxDim = Math.max(base.width, base.height, 1);
      const scale = Math.min(targetMaxScale, targetMaxDim / maxDim);
      const viewport = page.getViewport({ scale, rotation: item.rotationDelta });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const jpegBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', jpegQuality)
      );
      canvas.width = 0;
      canvas.height = 0;
      if (!jpegBlob) continue;

      const jpegBytes = await jpegBlob.arrayBuffer();
      const embedded = await compactDoc.embedJpg(jpegBytes);
      const pdfPage = compactDoc.addPage([base.width, base.height]);
      pdfPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: base.width,
        height: base.height,
      });
    }

    if (compactDoc.getPageCount() > 0) {
      const compactBytes = await compactDoc.save({ useObjectStreams: true });
      if (compactBytes.byteLength < losslessBytes.byteLength * 0.96) {
        bestBytes = compactBytes;
        usedCompact = true;
      }
    }
  } catch {
    // Fall back safely to lossless object-stream copy
  }

  const finalBytes =
    password && password.length > 0
      ? await (async () => {
          onProgress?.('Encrypting (AES-256)…', 96);
          return encryptPDF(bestBytes, password, { algorithm: 'AES-256' });
        })()
      : bestBytes;

  onProgress?.('Done', 100);
  return {
    bytes: finalBytes,
    originalBytes,
    usedCompact: usedCompact || finalBytes.byteLength < originalBytes,
  };
}

async function normalizeImageToEmbeddable(
  file: File
): Promise<{ bytes: ArrayBuffer; format: 'png' | 'jpg'; width: number; height: number }> {
  const mime = (file.type || '').toLowerCase();
  const isNativeJpg = mime === 'image/jpeg' || mime === 'image/jpg' || /\.jpe?g$/i.test(file.name);
  const isNativePng = mime === 'image/png' || /\.png$/i.test(file.name);

  if (isNativeJpg || isNativePng) {
    const raw = await file.arrayBuffer();
    const blobUrl = URL.createObjectURL(file);
    try {
      const img = await loadHtmlImage(blobUrl);
      return {
        bytes: raw,
        format: isNativePng ? 'png' : 'jpg',
        width: img.naturalWidth || 1,
        height: img.naturalHeight || 1,
      };
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  // Convert WebP / GIF / BMP / etc. to JPEG via offscreen canvas for pdf-lib compatibility
  const blobUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(blobUrl);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, img.naturalWidth);
    canvas.height = Math.max(1, img.naturalHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const jpegBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
    );
    if (!jpegBlob) throw new Error('Could not convert image');
    return {
      bytes: await jpegBlob.arrayBuffer(),
      format: 'jpg',
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = src;
  });
}

async function rotateImageBytesIfNeeded(
  file: File,
  rotationDelta: number
): Promise<{ bytes: ArrayBuffer; format: 'png' | 'jpg'; width: number; height: number }> {
  const normAngle = (((rotationDelta % 360) + 360) % 360);
  if (normAngle === 0) {
    return normalizeImageToEmbeddable(file);
  }

  const blobUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(blobUrl);
    const swap = normAngle === 90 || normAngle === 270;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, swap ? img.naturalHeight : img.naturalWidth);
    canvas.height = Math.max(1, swap ? img.naturalWidth : img.naturalHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((normAngle * Math.PI) / 180);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

    const isPng = (file.type || '').toLowerCase() === 'image/png' || /\.png$/i.test(file.name);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), isPng ? 'image/png' : 'image/jpeg', 0.92)
    );
    if (!blob) throw new Error('Could not encode rotated image');
    return {
      bytes: await blob.arrayBuffer(),
      format: isPng ? 'png' : 'jpg',
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export async function buildImagesToPdf(
  items: ImageToPdfItem[],
  options: ImagesToPdfOptions
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const safeMargin = Math.max(0, Math.min(96, options.margin));

  for (const item of items) {
    const prepared = await rotateImageBytesIfNeeded(item.file, item.rotationDelta);
    const embedded =
      prepared.format === 'png'
        ? await pdfDoc.embedPng(prepared.bytes)
        : await pdfDoc.embedJpg(prepared.bytes);

    let pageWidth: number;
    let pageHeight: number;
    const landscape = prepared.width > prepared.height;

    if (options.pageSize === 'a4') {
      pageWidth = landscape ? 841.89 : 595.28;
      pageHeight = landscape ? 595.28 : 841.89;
    } else if (options.pageSize === 'letter') {
      pageWidth = landscape ? 792 : 612;
      pageHeight = landscape ? 612 : 792;
    } else {
      // Auto-fit keeps proportional PDF points capped cleanly at reasonable print scale
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(prepared.width, prepared.height));
      pageWidth = Math.max(100, prepared.width * scale + safeMargin * 2);
      pageHeight = Math.max(100, prepared.height * scale + safeMargin * 2);
    }

    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    const availW = Math.max(20, pageWidth - safeMargin * 2);
    const availH = Math.max(20, pageHeight - safeMargin * 2);
    const fitScale = Math.min(availW / prepared.width, availH / prepared.height);
    const drawW = prepared.width * fitScale;
    const drawH = prepared.height * fitScale;

    page.drawImage(embedded, {
      x: (pageWidth - drawW) / 2,
      y: (pageHeight - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  if (options.stamps) {
    await drawStampsOnPdfDocument(pdfDoc, options.stamps);
  }

  const rawBytes = await pdfDoc.save();
  if (options.password && options.password.length > 0) {
    return encryptPDF(rawBytes, options.password, { algorithm: 'AES-256' });
  }
  return rawBytes;
}

export async function buildExportedPdf(
  sourceBuffer: ArrayBuffer,
  highlights: PdfTextHighlight[],
  fileName: string,
  hasFormEdits = false,
  inkStrokes: PdfInkStroke[] = [],
  signatures: PdfSignaturePlacement[] = [],
  textBoxes: PdfTextBox[] = [],
  rotationOffset: PageRotation = 0,
  password?: string,
  stamps?: ExportStampOptions,
  shapes: PdfShapeAnnotation[] = [],
  stickyNotes: PdfStickyNote[] = []
): Promise<{ bytes: Uint8Array; fileName: string }> {
  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(sourceBuffer);
  } catch {
    pdfDoc = await PDFDocument.load(sourceBuffer, { ignoreEncryption: true });
  }

  const pages = pdfDoc.getPages();

  // 0. Apply document rotation offset cleanly before drawing annotations
  if (rotationOffset !== 0) {
    for (const page of pages) {
      const effectiveAngle = (((page.getRotation().angle + rotationOffset) % 360) + 360) % 360;
      page.setRotation(degrees(effectiveAngle));
    }
  }

  // 1. Embed Text Highlights
  for (const highlight of highlights) {
    const pageIndex = highlight.pageNumber - 1;
    if (pageIndex < 0 || pageIndex >= pages.length) continue;

    const page = pages[pageIndex];
    const box = page.getCropBox();
    const angle = ((page.getRotation().angle % 360) + 360) % 360;
    const { rgbColor, opacity } = getHighlightPdfColor(highlight.color);

    for (const rect of highlight.rects) {
      const L = Math.max(0, Math.min(1, rect.leftRatio));
      const T = Math.max(0, Math.min(1, rect.topRatio));
      const W = Math.max(0, Math.min(1 - L, rect.widthRatio));
      const H = Math.max(0, Math.min(1 - T, rect.heightRatio));
      if (W <= 0 || H <= 0) continue;

      const R = L + W;
      const B = T + H;

      let x = 0;
      let y = 0;
      let width = 0;
      let height = 0;

      if (angle === 90) {
        x = box.x + T * box.width;
        y = box.y + L * box.height;
        width = H * box.width;
        height = W * box.height;
      } else if (angle === 180) {
        x = box.x + (1 - R) * box.width;
        y = box.y + T * box.height;
        width = W * box.width;
        height = H * box.height;
      } else if (angle === 270) {
        x = box.x + (1 - B) * box.width;
        y = box.y + (1 - R) * box.height;
        width = H * box.width;
        height = W * box.height;
      } else {
        x = box.x + L * box.width;
        y = box.y + (1 - B) * box.height;
        width = W * box.width;
        height = H * box.height;
      }

      const style = highlight.style ?? 'highlight';
      if (style === 'underline' || style === 'strikethrough') {
        const startPt = toPdfPoint(
          L,
          style === 'underline' ? Math.min(1, B - H * 0.08) : T + H * 0.5,
          box,
          angle
        );
        const endPt = toPdfPoint(
          R,
          style === 'underline' ? Math.min(1, B - H * 0.08) : T + H * 0.5,
          box,
          angle
        );
        const visualH = angle === 90 || angle === 270 ? W * box.width : H * box.height;
        page.drawLine({
          start: startPt,
          end: endPt,
          thickness: Math.max(1, visualH * 0.13),
          color: rgbColor,
          opacity: 0.92,
          lineCap: LineCapStyle.Round,
        });
      } else {
        page.drawRectangle({
          x,
          y,
          width,
          height,
          color: rgbColor,
          opacity,
          blendMode: BlendMode.Multiply,
        });
      }
    }
  }

  // 2. Embed Freehand Pen Ink Strokes
  for (const stroke of inkStrokes) {
    const pageIndex = stroke.pageNumber - 1;
    if (pageIndex < 0 || pageIndex >= pages.length || stroke.points.length === 0) continue;

    const page = pages[pageIndex];
    const box = page.getCropBox();
    const angle = ((page.getRotation().angle % 360) + 360) % 360;
    const visualPageWidth = angle === 90 || angle === 270 ? box.height : box.width;
    const thickness = Math.max(0.75, stroke.widthRatio * visualPageWidth);
    const color = getInkPdfColor(stroke.color);

    if (stroke.points.length === 1) {
      const pt = toPdfPoint(stroke.points[0].xRatio, stroke.points[0].yRatio, box, angle);
      page.drawCircle({
        x: pt.x,
        y: pt.y,
        size: thickness * 0.5,
        color,
      });
      continue;
    }

    for (let i = 1; i < stroke.points.length; i++) {
      const start = toPdfPoint(stroke.points[i - 1].xRatio, stroke.points[i - 1].yRatio, box, angle);
      const end = toPdfPoint(stroke.points[i].xRatio, stroke.points[i].yRatio, box, angle);
      page.drawLine({
        start,
        end,
        thickness,
        color,
        lineCap: LineCapStyle.Round,
      });
    }
  }

  // 2b. Embed Geometric Shapes (rect, ellipse, line, arrow)
  for (const shape of shapes) {
    const pageIndex = shape.pageNumber - 1;
    if (pageIndex < 0 || pageIndex >= pages.length) continue;

    const page = pages[pageIndex];
    const box = page.getCropBox();
    const angle = ((page.getRotation().angle % 360) + 360) % 360;
    const visualPageWidth = angle === 90 || angle === 270 ? box.height : box.width;
    const thickness = Math.max(1, shape.widthRatio * visualPageWidth);
    const color = getInkPdfColor(shape.color);

    const pStart = toPdfPoint(shape.startXRatio, shape.startYRatio, box, angle);
    const pEnd = toPdfPoint(shape.endXRatio, shape.endYRatio, box, angle);

    if (shape.kind === 'line' || shape.kind === 'arrow') {
      page.drawLine({
        start: pStart,
        end: pEnd,
        thickness,
        color,
        lineCap: LineCapStyle.Round,
      });
      if (shape.kind === 'arrow') {
        const dx = pEnd.x - pStart.x;
        const dy = pEnd.y - pStart.y;
        const len = Math.hypot(dx, dy);
        if (len > 2) {
          const headLen = Math.max(7, Math.min(20, thickness * 4.5));
          const ux = dx / len;
          const uy = dy / len;
          const spread = headLen * 0.55;
          const leftWing = {
            x: pEnd.x - ux * headLen - uy * spread,
            y: pEnd.y - uy * headLen + ux * spread,
          };
          const rightWing = {
            x: pEnd.x - ux * headLen + uy * spread,
            y: pEnd.y - uy * headLen - ux * spread,
          };
          page.drawLine({ start: pEnd, end: leftWing, thickness, color, lineCap: LineCapStyle.Round });
          page.drawLine({ start: pEnd, end: rightWing, thickness, color, lineCap: LineCapStyle.Round });
        }
      }
    } else if (shape.kind === 'rect') {
      const x = Math.min(pStart.x, pEnd.x);
      const y = Math.min(pStart.y, pEnd.y);
      const width = Math.abs(pEnd.x - pStart.x);
      const height = Math.abs(pEnd.y - pStart.y);
      if (width > 1 && height > 1) {
        page.drawRectangle({
          x,
          y,
          width,
          height,
          borderColor: color,
          borderWidth: thickness,
        });
      }
    } else if (shape.kind === 'ellipse') {
      const cx = (pStart.x + pEnd.x) / 2;
      const cy = (pStart.y + pEnd.y) / 2;
      const xScale = Math.abs(pEnd.x - pStart.x) / 2;
      const yScale = Math.abs(pEnd.y - pStart.y) / 2;
      if (xScale > 1 && yScale > 1) {
        page.drawEllipse({
          x: cx,
          y: cy,
          xScale,
          yScale,
          borderColor: color,
          borderWidth: thickness,
        });
      }
    }
  }

  // 2c. Embed Floating Sticky Note Pins & Native PDF Text Annotations
  for (const sn of stickyNotes) {
    const pageIndex = sn.pageNumber - 1;
    if (pageIndex < 0 || pageIndex >= pages.length) continue;

    const page = pages[pageIndex];
    const box = page.getCropBox();
    const angle = ((page.getRotation().angle % 360) + 360) % 360;
    const pt = toPdfPoint(sn.xRatio, sn.yRatio, box, angle);
    const { rgbColor } = getHighlightPdfColor(sn.color);

    // Draw a subtle visual pin badge directly on the page
    page.drawCircle({
      x: pt.x,
      y: pt.y,
      size: 7.5,
      color: rgbColor,
      borderColor: rgb(0.1, 0.1, 0.09),
      borderWidth: 0.9,
      opacity: 0.95,
    });

    // Attach a native PDF popup note annotation so Preview/Acrobat/Chrome show the full text
    const noteContent = sanitizeWinAnsiText(sn.text.trim());
    if (noteContent) {
      try {
        const annotDict = pdfDoc.context.obj({
          Type: PDFName.of('Annot'),
          Subtype: PDFName.of('Text'),
          Rect: [pt.x - 10, pt.y - 10, pt.x + 10, pt.y + 10],
          Contents: PDFString.of(noteContent),
          Name: PDFName.of('Note'),
          Open: false,
          F: 4,
        });
        const annotRef = pdfDoc.context.register(annotDict);
        const existingAnnots = page.node.lookup(PDFName.of('Annots'));
        if (existingAnnots instanceof PDFArray) {
          existingAnnots.push(annotRef);
        } else {
          page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([annotRef]));
        }
      } catch {
        // Skip native annotation if page structure rejects custom Annots
      }
    }
  }

  // 3. Embed Placed Signatures
  for (const sig of signatures) {
    const pageIndex = sig.pageNumber - 1;
    if (pageIndex < 0 || pageIndex >= pages.length) continue;

    const page = pages[pageIndex];
    const box = page.getCropBox();
    const angle = ((page.getRotation().angle % 360) + 360) % 360;
    const visualPageWidth = angle === 90 || angle === 270 ? box.height : box.width;
    const thickness = Math.max(1, 0.003 * visualPageWidth);
    const color = getInkPdfColor(sig.color);

    for (const stroke of sig.strokes) {
      if (stroke.length === 0) continue;
      if (stroke.length === 1) {
        const pt = toPdfPoint(
          sig.xRatio + stroke[0].xRatio * sig.widthRatio,
          sig.yRatio + stroke[0].yRatio * sig.heightRatio,
          box,
          angle
        );
        page.drawCircle({ x: pt.x, y: pt.y, size: thickness * 0.5, color });
        continue;
      }

      for (let i = 1; i < stroke.length; i++) {
        const p0 = stroke[i - 1];
        const p1 = stroke[i];
        const start = toPdfPoint(
          sig.xRatio + p0.xRatio * sig.widthRatio,
          sig.yRatio + p0.yRatio * sig.heightRatio,
          box,
          angle
        );
        const end = toPdfPoint(
          sig.xRatio + p1.xRatio * sig.widthRatio,
          sig.yRatio + p1.yRatio * sig.heightRatio,
          box,
          angle
        );
        page.drawLine({
          start,
          end,
          thickness,
          color,
          lineCap: LineCapStyle.Round,
        });
      }
    }
  }

  // 4. Embed Typed Text Boxes + Optional Page Numbers / Watermark
  const nonEmptyTextBoxes = textBoxes.filter((tb) => tb.text.trim().length > 0);
  const watermarkText = sanitizeWinAnsiText(stamps?.watermark?.text?.trim() ?? '');
  const headerTextRaw = sanitizeWinAnsiText(stamps?.headerFooter?.headerText?.trim() ?? '');
  const footerTextRaw = sanitizeWinAnsiText(stamps?.headerFooter?.footerText?.trim() ?? '');
  const enablePageNumbers = Boolean(stamps?.pageNumbers?.enabled);
  const hasStamps = Boolean(
    watermarkText || headerTextRaw || footerTextRaw || enablePageNumbers
  );

  if (nonEmptyTextBoxes.length > 0 || hasStamps) {
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

    for (const tb of nonEmptyTextBoxes) {
      const pageIndex = tb.pageNumber - 1;
      if (pageIndex < 0 || pageIndex >= pages.length) continue;

      const page = pages[pageIndex];
      const box = page.getCropBox();
      const angle = ((page.getRotation().angle % 360) + 360) % 360;
      const visualPageWidth = angle === 90 || angle === 270 ? box.height : box.width;
      const visualPageHeight = angle === 90 || angle === 270 ? box.width : box.height;

      const fontSize = Math.max(6, tb.fontSizeRatio * visualPageWidth);
      const lineHeight = fontSize * 1.28;
      const maxWidth = Math.max(24, tb.widthRatio * visualPageWidth);
      const safeText = sanitizeWinAnsiText(tb.text);
      const lines = wrapTextLines(safeText, maxWidth, (line) => {
        try {
          return font.widthOfTextAtSize(line, fontSize);
        } catch {
          return line.length * fontSize * 0.55;
        }
      });
      const color = getInkPdfColor(tb.color);

      lines.forEach((line, lineIdx) => {
        if (!line) return;
        const yOffsetRatio =
          (lineIdx * lineHeight + fontSize * 0.92) / Math.max(1, visualPageHeight);
        const targetYRatio = tb.yRatio + yOffsetRatio;
        if (targetYRatio > 0.995) return;
        const pt = toPdfPoint(tb.xRatio, targetYRatio, box, angle);
        try {
          page.drawText(line, {
            x: pt.x,
            y: pt.y,
            size: fontSize,
            font,
            color,
            rotate: angle !== 0 ? degrees(angle) : undefined,
          });
        } catch {
          // Skip lines with unsupported glyphs safely
        }
      });
    }

    await drawStampsOnPdfDocument(pdfDoc, stamps, font);
  }

  const hasAnnotations =
    highlights.length > 0 ||
    inkStrokes.length > 0 ||
    signatures.length > 0 ||
    nonEmptyTextBoxes.length > 0 ||
    shapes.length > 0 ||
    stickyNotes.length > 0;
  const rawBytes = await pdfDoc.save();
  const isProtected = Boolean(password && password.length > 0);
  const finalBytes = isProtected
    ? await encryptPDF(rawBytes, password!, { algorithm: 'AES-256' })
    : rawBytes;
  return {
    bytes: finalBytes,
    fileName: getExportFileName(
      fileName,
      hasAnnotations,
      hasFormEdits,
      rotationOffset !== 0,
      isProtected,
      hasStamps
    ),
  };
}

export async function exportHighlightedPdf(
  sourceBuffer: ArrayBuffer,
  highlights: PdfTextHighlight[],
  fileName: string,
  hasFormEdits = false,
  inkStrokes: PdfInkStroke[] = [],
  signatures: PdfSignaturePlacement[] = [],
  textBoxes: PdfTextBox[] = [],
  rotationOffset: PageRotation = 0,
  password?: string,
  stamps?: ExportStampOptions,
  shapes: PdfShapeAnnotation[] = [],
  stickyNotes: PdfStickyNote[] = []
): Promise<void> {
  const result = await buildExportedPdf(
    sourceBuffer,
    highlights,
    fileName,
    hasFormEdits,
    inkStrokes,
    signatures,
    textBoxes,
    rotationOffset,
    password,
    stamps,
    shapes,
    stickyNotes
  );
  downloadPdfBytes(result.bytes, result.fileName);
}
