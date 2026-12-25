export type ScanFilter =
  | 'original'
  | 'color'
  | 'magic'
  | 'whiteboard'
  | 'grayscale'
  | 'bw';

export interface ScanAdjustments {
  brightness: number; // -50..50
  contrast: number; // -50..50
  sharpness: number; // 0..100
}

export const DEFAULT_SCAN_ADJUSTMENTS: ScanAdjustments = {
  brightness: 0,
  contrast: 0,
  sharpness: 0,
};

export function hasScanAdjustments(adj?: ScanAdjustments | null): boolean {
  if (!adj) return false;
  return adj.brightness !== 0 || adj.contrast !== 0 || adj.sharpness > 0;
}

export const SCAN_FILTER_OPTIONS: ReadonlyArray<{
  id: ScanFilter;
  label: string;
}> = [
  { id: 'original', label: 'Original' },
  { id: 'color', label: 'Enhance' },
  { id: 'magic', label: 'Magic' },
  { id: 'whiteboard', label: 'Clean' },
  { id: 'grayscale', label: 'Gray' },
  { id: 'bw', label: 'B&W' },
];

export function getNextScanFilter(current: ScanFilter): ScanFilter {
  const idx = SCAN_FILTER_OPTIONS.findIndex((opt) => opt.id === current);
  return SCAN_FILTER_OPTIONS[(idx + 1) % SCAN_FILTER_OPTIONS.length].id;
}

export function getScanFilterLabel(filter: ScanFilter): string {
  return SCAN_FILTER_OPTIONS.find((opt) => opt.id === filter)?.label ?? 'Original';
}

export function getScanFilterCss(
  filter: ScanFilter,
  adjustments?: ScanAdjustments | null
): string {
  const parts: string[] = [];

  switch (filter) {
    case 'color':
      parts.push('contrast(1.26) brightness(1.08) saturate(1.14)');
      break;
    case 'magic':
      parts.push('contrast(1.38) brightness(1.16) saturate(1.22)');
      break;
    case 'whiteboard':
      parts.push('contrast(1.55) brightness(1.2) saturate(0.95)');
      break;
    case 'grayscale':
      parts.push('grayscale(1) contrast(1.32) brightness(1.08)');
      break;
    case 'bw':
      parts.push('grayscale(1) contrast(2.4) brightness(1.24)');
      break;
    default:
      break;
  }

  if (adjustments) {
    if (adjustments.brightness !== 0) {
      const b = Math.max(0.4, 1 + adjustments.brightness / 100);
      parts.push(`brightness(${b.toFixed(2)})`);
    }
    if (adjustments.contrast !== 0) {
      const c = Math.max(0.4, 1 + adjustments.contrast / 100);
      parts.push(`contrast(${c.toFixed(2)})`);
    }
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return value | 0;
}

/** Applies a fast 3x3 unsharp mask to sharpen text edges when sharpness > 0 */
function applyUnsharpMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number
): void {
  if (amount <= 0 || width < 3 || height < 3) return;
  const copy = new Uint8ClampedArray(data);
  const strength = Math.min(1.8, (amount / 100) * 1.45);
  const rowBytes = width * 4;

  for (let y = 1; y < height - 1; y++) {
    let idx = (y * width + 1) * 4;
    for (let x = 1; x < width - 1; x++, idx += 4) {
      for (let c = 0; c < 3; c++) {
        const center = copy[idx + c];
        const avg =
          (copy[idx - 4 + c] +
            copy[idx + 4 + c] +
            copy[idx - rowBytes + c] +
            copy[idx + rowBytes + c]) *
          0.25;
        data[idx + c] = clampByte(center + (center - avg) * strength);
      }
    }
  }
}

/** Applies brightness/contrast user tweaks directly onto RGBA pixels */
function applyAdjustmentsToPixels(
  data: Uint8ClampedArray,
  adjustments: ScanAdjustments
): void {
  if (adjustments.brightness === 0 && adjustments.contrast === 0) return;
  const brightShift = adjustments.brightness * 1.8;
  const contrastFactor = Math.max(0.4, 1 + adjustments.contrast / 75);

  for (let i = 0; i < data.length; i += 4) {
    data[i] = clampByte((data[i] - 128) * contrastFactor + 128 + brightShift);
    data[i + 1] = clampByte((data[i + 1] - 128) * contrastFactor + 128 + brightShift);
    data[i + 2] = clampByte((data[i + 2] - 128) * contrastFactor + 128 + brightShift);
  }
}

/** Builds a fast summed-area table (integral image) of pixel luminance */
function buildGrayIntegral(
  data: Uint8ClampedArray,
  width: number,
  height: number
): { integral: Uint32Array; gray: Uint8Array; stride: number } {
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  const gray = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOff = y * width;
    const intRowOff = (y + 1) * stride;
    const prevIntRowOff = y * stride;
    for (let x = 0; x < width; x++) {
      const px = (rowOff + x) * 4;
      const luma = (data[px] * 77 + data[px + 1] * 150 + data[px + 2] * 29) >> 8;
      gray[rowOff + x] = luma;
      rowSum += luma;
      integral[intRowOff + x + 1] = integral[prevIntRowOff + x + 1] + rowSum;
    }
  }
  return { integral, gray, stride };
}

/**
 * Applies an offline document scan enhancement directly to canvas pixels.
 * - `color`: paper brightening & ink contrast
 * - `magic`: illumination/shadow normalization keeping colored ink & stamps vivid
 * - `whiteboard`: strong glare-flattening clarity enhancer for whiteboards & faint pencil
 * - `grayscale`: balanced archival monochrome
 * - `bw`: adaptive local integral-image thresholding for shadowed pages
 */
export function applyScanFilterToCanvas(
  canvas: HTMLCanvasElement,
  filter: ScanFilter,
  adjustments?: ScanAdjustments | null
): void {
  const needsAdjust = hasScanAdjustments(adjustments);
  if (filter === 'original' && !needsAdjust) return;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;
  if (width === 0 || height === 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  if (filter === 'color') {
    const contrast = 1.26;
    const brightness = 16;
    const sat = 1.14;
    for (let i = 0; i < data.length; i += 4) {
      let r = (data[i] - 128) * contrast + 128 + brightness;
      let g = (data[i + 1] - 128) * contrast + 128 + brightness;
      let b = (data[i + 2] - 128) * contrast + 128 + brightness;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      data[i] = clampByte(luma + (r - luma) * sat);
      data[i + 1] = clampByte(luma + (g - luma) * sat);
      data[i + 2] = clampByte(luma + (b - luma) * sat);
    }
  } else if (filter === 'magic') {
    // Shadow-removing illumination normalization using large local mean window
    const { integral, stride } = buildGrayIntegral(data, width, height);
    const radius = Math.max(18, Math.min(72, Math.round(Math.min(width, height) / 14)));
    const targetPaper = 248;
    const sat = 1.22;

    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height, y + radius + 1);
      const rowOff = y * width;
      const intY0 = y0 * stride;
      const intY1 = y1 * stride;

      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(width, x + radius + 1);
        const count = (x1 - x0) * (y1 - y0);
        const localMean =
          (integral[intY1 + x1] -
            integral[intY0 + x1] -
            integral[intY1 + x0] +
            integral[intY0 + x0]) /
          count;

        const gain = targetPaper / Math.max(68, localMean);
        const px = (rowOff + x) * 4;
        let r = data[px] * gain;
        let g = data[px + 1] * gain;
        let b = data[px + 2] * gain;

        // Gentle white-clipping + ink pop
        r = (r - 200) * 1.18 + 204;
        g = (g - 200) * 1.18 + 204;
        b = (b - 200) * 1.18 + 204;

        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        data[px] = clampByte(luma + (r - luma) * sat);
        data[px + 1] = clampByte(luma + (g - luma) * sat);
        data[px + 2] = clampByte(luma + (b - luma) * sat);
      }
    }
  } else if (filter === 'whiteboard') {
    const { integral, stride } = buildGrayIntegral(data, width, height);
    const radius = Math.max(14, Math.min(54, Math.round(Math.min(width, height) / 18)));

    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height, y + radius + 1);
      const rowOff = y * width;
      const intY0 = y0 * stride;
      const intY1 = y1 * stride;

      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(width, x + radius + 1);
        const count = (x1 - x0) * (y1 - y0);
        const localMean =
          (integral[intY1 + x1] -
            integral[intY0 + x1] -
            integral[intY1 + x0] +
            integral[intY0 + x0]) /
          count;

        const gain = 252 / Math.max(60, localMean);
        const px = (rowOff + x) * 4;
        let r = data[px] * gain;
        let g = data[px + 1] * gain;
        let b = data[px + 2] * gain;

        // Soft paper whitening for glare-free whiteboards and receipts
        const maxC = Math.max(r, g, b);
        if (maxC > 220) {
          const lift = Math.min(1, (maxC - 220) / 30);
          r = r + (255 - r) * lift;
          g = g + (255 - g) * lift;
          b = b + (255 - b) * lift;
        } else {
          r = (r - 128) * 1.42 + 122;
          g = (g - 128) * 1.42 + 122;
          b = (b - 128) * 1.42 + 122;
        }
        data[px] = clampByte(r);
        data[px + 1] = clampByte(g);
        data[px + 2] = clampByte(b);
      }
    }
  } else if (filter === 'grayscale') {
    const contrast = 1.32;
    const brightness = 16;
    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const v = clampByte((luma - 128) * contrast + 128 + brightness);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
  } else if (filter === 'bw') {
    const { integral, gray, stride } = buildGrayIntegral(data, width, height);
    const radius = Math.max(8, Math.min(34, Math.round(Math.min(width, height) / 26)));
    const thresholdFactor = 0.87;

    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height, y + radius + 1);
      const rowOff = y * width;
      const intY0 = y0 * stride;
      const intY1 = y1 * stride;

      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(width, x + radius + 1);
        const count = (x1 - x0) * (y1 - y0);
        const localMean =
          (integral[intY1 + x1] -
            integral[intY0 + x1] -
            integral[intY1 + x0] +
            integral[intY0 + x0]) /
          count;
        const val = gray[rowOff + x] < localMean * thresholdFactor ? 16 : 255;
        const px = (rowOff + x) * 4;
        data[px] = val;
        data[px + 1] = val;
        data[px + 2] = val;
      }
    }
  }

  if (adjustments) {
    applyAdjustmentsToPixels(data, adjustments);
    if (adjustments.sharpness > 0 && filter !== 'bw') {
      applyUnsharpMask(data, width, height, adjustments.sharpness);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function loadHtmlImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image for scan filter.'));
    img.src = url;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode scanned image.'));
        }
      },
      'image/jpeg',
      quality
    );
  });
}

export interface ProcessScanOptions {
  adjustments?: ScanAdjustments | null;
  maxDim?: number;
  jpegQuality?: number;
}

export async function processImageWithScanFilter(
  file: File,
  filter: ScanFilter,
  options?: ProcessScanOptions
): Promise<File> {
  const adjustments = options?.adjustments ?? null;
  const maxDim = options?.maxDim ?? 2200;
  const compactRequested = maxDim < 2200 || (options?.jpegQuality !== undefined && options.jpegQuality < 0.88);
  if (filter === 'original' && !hasScanAdjustments(adjustments) && !compactRequested) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImageFromUrl(objectUrl);
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    applyScanFilterToCanvas(canvas, filter, adjustments);

    const quality = options?.jpegQuality ?? (filter === 'bw' ? 0.92 : 0.88);
    const blob = await canvasToJpegBlob(canvas, quality);
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'scan';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
