export interface NormalizedPoint {
  x: number; // 0..1 relative to image width
  y: number; // 0..1 relative to image height
}

/** Ordered clockwise: top-left, top-right, bottom-right, bottom-left */
export type DocumentQuad = [
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
];

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function dist(a: NormalizedPoint, b: NormalizedPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function polygonArea(pts: NormalizedPoint[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    sum += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(sum) * 0.5;
}

function cross(o: NormalizedPoint, a: NormalizedPoint, b: NormalizedPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Andrew's monotone chain convex hull */
function convexHull(points: NormalizedPoint[]): NormalizedPoint[] {
  if (points.length <= 3) return points.slice();
  const sorted = points.slice().sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const lower: NormalizedPoint[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: NormalizedPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Extracts the 4 dominant corners (tl, tr, br, bl) from a convex hull */
function extractQuadFromHull(hull: NormalizedPoint[]): DocumentQuad | null {
  if (hull.length < 4) return null;

  let tl = hull[0];
  let tr = hull[0];
  let br = hull[0];
  let bl = hull[0];

  let minSum = Infinity;
  let maxSum = -Infinity;
  let minDiff = Infinity;
  let maxDiff = -Infinity;

  for (const p of hull) {
    const s = p.x + p.y;
    const d = p.x - p.y;
    if (s < minSum) {
      minSum = s;
      tl = p;
    }
    if (s > maxSum) {
      maxSum = s;
      br = p;
    }
    if (d > maxDiff) {
      maxDiff = d;
      tr = p;
    }
    if (d < minDiff) {
      minDiff = d;
      bl = p;
    }
  }

  return [tl, tr, br, bl];
}

/** Checks whether 4 clockwise points form a valid non-self-intersecting convex quad */
export function isConvexQuad(quad: DocumentQuad): boolean {
  const [tl, tr, br, bl] = quad;
  const c1 = cross(tl, tr, br);
  const c2 = cross(tr, br, bl);
  const c3 = cross(br, bl, tl);
  const c4 = cross(bl, tl, tr);
  return c1 > 0 && c2 > 0 && c3 > 0 && c4 > 0;
}

export const FULL_IMAGE_QUAD: DocumentQuad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

function isValidDocumentQuad(quad: DocumentQuad): boolean {
  const [tl, tr, br, bl] = quad;
  const area = polygonArea(quad);
  if (area < 0.16 || area > 0.97) return false;

  const top = dist(tl, tr);
  const bottom = dist(bl, br);
  const left = dist(tl, bl);
  const right = dist(tr, br);
  const minSide = Math.min(top, bottom, left, right);
  if (minSide < 0.18) return false;

  const avgW = (top + bottom) * 0.5;
  const avgH = (left + right) * 0.5;
  const aspect = avgW / Math.max(avgH, 0.001);
  if (aspect < 0.3 || aspect > 3.2) return false;

  // Verify consistent clockwise winding (convexity)
  return isConvexQuad(quad);
}

/**
 * Computes a normalized document quad directly from an ImageData buffer
 * (best used on a downscaled ~220-300px image for fast offline detection).
 */
export function detectDocumentQuadFromImageData(imageData: ImageData): DocumentQuad | null {
  const { width, height, data } = imageData;
  if (width < 24 || height < 24) return null;

  // Sample outer border strips to estimate the background color
  const borderR: number[] = [];
  const borderG: number[] = [];
  const borderB: number[] = [];
  const padX = Math.max(2, Math.floor(width * 0.04));
  const padY = Math.max(2, Math.floor(height * 0.04));
  const step = Math.max(1, Math.floor(Math.min(width, height) / 48));

  for (let x = 0; x < width; x += step) {
    for (const y of [padY, height - 1 - padY]) {
      const idx = (y * width + x) * 4;
      borderR.push(data[idx]);
      borderG.push(data[idx + 1]);
      borderB.push(data[idx + 2]);
    }
  }
  for (let y = 0; y < height; y += step) {
    for (const x of [padX, width - 1 - padX]) {
      const idx = (y * width + x) * 4;
      borderR.push(data[idx]);
      borderG.push(data[idx + 1]);
      borderB.push(data[idx + 2]);
    }
  }

  const bgR = median(borderR);
  const bgG = median(borderG);
  const bgB = median(borderB);
  const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;

  // Sample center patch to measure document separation from background
  const centerLumas: number[] = [];
  const centerDistsSq: number[] = [];
  const cx0 = Math.floor(width * 0.28);
  const cx1 = Math.floor(width * 0.72);
  const cy0 = Math.floor(height * 0.28);
  const cy1 = Math.floor(height * 0.72);

  for (let y = cy0; y < cy1; y += step) {
    for (let x = cx0; x < cx1; x += step) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      centerLumas.push(0.299 * r + 0.587 * g + 0.114 * b);
      centerDistsSq.push(dr * dr + dg * dg + db * db);
    }
  }

  const centerLuma = median(centerLumas);
  const centerDist = Math.sqrt(median(centerDistsSq));

  // Slightly more responsive separation thresholds so pages lock faster under varied lighting
  const useColorSeparation = centerDist >= 20;
  const useBrightnessSeparation = Math.abs(centerLuma - bgLuma) >= 14;
  if (!useColorSeparation && !useBrightnessSeparation) {
    return null;
  }

  const distThresh = Math.max(18, centerDist * 0.38);
  const distThreshSq = distThresh * distThresh;
  const lumaDiff = centerLuma - bgLuma;
  const brightPage = lumaDiff >= 0;
  const lumaThresh = brightPage
    ? bgLuma + Math.max(11, lumaDiff * 0.38)
    : bgLuma - Math.max(11, -lumaDiff * 0.38);

  // Build binary foreground mask using squared Euclidean color distance (no sqrt in hot loop)
  const rawMask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const idx = (rowOff + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      let isFg = false;
      if (useColorSeparation) {
        const dr = r - bgR;
        const dg = g - bgG;
        const db = b - bgB;
        if (dr * dr + dg * dg + db * db >= distThreshSq) isFg = true;
      }
      if (!isFg && useBrightnessSeparation) {
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (brightPage ? luma >= lumaThresh : luma <= lumaThresh) isFg = true;
      }
      rawMask[rowOff + x] = isFg ? 1 : 0;
    }
  }

  // Light 3x3 morphological open (remove isolated noise) via majority vote
  const mask = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * width;
    for (let x = 1; x < width - 1; x++) {
      const neighbors =
        rawMask[rowOff - width + x - 1] +
        rawMask[rowOff - width + x] +
        rawMask[rowOff - width + x + 1] +
        rawMask[rowOff + x - 1] +
        rawMask[rowOff + x] +
        rawMask[rowOff + x + 1] +
        rawMask[rowOff + width + x - 1] +
        rawMask[rowOff + width + x] +
        rawMask[rowOff + width + x + 1];
      mask[rowOff + x] = neighbors >= 5 ? 1 : 0;
    }
  }

  // Find the largest connected foreground component using flood fill
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  let bestPixels: number[] | null = null;
  let bestScore = 0;

  const centerX = width * 0.5;
  const centerY = height * 0.5;
  const diagLen = Math.hypot(width, height);
  const minAreaPixels = width * height * 0.08;

  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      const start = y * width + x;
      if (!mask[start] || visited[start]) continue;

      let sp = 0;
      stack[sp++] = start;
      visited[start] = 1;
      const pixels: number[] = [];
      let sumX = 0;
      let sumY = 0;

      while (sp > 0) {
        const curr = stack[--sp];
        pixels.push(curr);
        const py = (curr / width) | 0;
        const px = curr - py * width;
        sumX += px;
        sumY += py;

        if (px > 1) {
          const left = curr - 1;
          if (mask[left] && !visited[left]) {
            visited[left] = 1;
            stack[sp++] = left;
          }
        }
        if (px < width - 2) {
          const right = curr + 1;
          if (mask[right] && !visited[right]) {
            visited[right] = 1;
            stack[sp++] = right;
          }
        }
        if (py > 1) {
          const up = curr - width;
          if (mask[up] && !visited[up]) {
            visited[up] = 1;
            stack[sp++] = up;
          }
        }
        if (py < height - 2) {
          const down = curr + width;
          if (mask[down] && !visited[down]) {
            visited[down] = 1;
            stack[sp++] = down;
          }
        }
      }

      if (pixels.length < minAreaPixels) continue;

      const avgX = sumX / pixels.length;
      const avgY = sumY / pixels.length;
      const centerDistNorm = Math.hypot(avgX - centerX, avgY - centerY) / diagLen;
      const score = pixels.length * Math.max(0.25, 1 - centerDistNorm * 1.25);
      if (score > bestScore) {
        bestScore = score;
        bestPixels = pixels;
      }
    }
  }

  if (!bestPixels) return null;

  // Collect boundary points of the winning component
  const member = new Uint8Array(width * height);
  for (const idx of bestPixels) {
    member[idx] = 1;
  }

  const boundary: NormalizedPoint[] = [];
  for (const idx of bestPixels) {
    const y = (idx / width) | 0;
    const x = idx - y * width;
    if (
      x <= 1 ||
      x >= width - 2 ||
      y <= 1 ||
      y >= height - 2 ||
      !member[idx - 1] ||
      !member[idx + 1] ||
      !member[idx - width] ||
      !member[idx + width]
    ) {
      boundary.push({ x: x / width, y: y / height });
    }
  }

  if (boundary.length < 12) return null;

  const hull = convexHull(boundary);
  const quad = extractQuadFromHull(hull);
  if (!quad || !isValidDocumentQuad(quad)) return null;

  return quad;
}

/** Max corner movement (0..sqrt(2)) between two quads — used for steady auto-capture lock */
export function quadMaxDistance(a: DocumentQuad, b: DocumentQuad): number {
  let maxD = 0;
  for (let i = 0; i < 4; i++) {
    const d = Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y);
    if (d > maxD) maxD = d;
  }
  return maxD;
}

/** Smoothly interpolates a live overlay quad toward the newly detected corners */
export function smoothQuad(prev: DocumentQuad | null, next: DocumentQuad, alpha = 0.55): DocumentQuad {
  if (!prev) return next;
  const inv = 1 - alpha;
  return [
    { x: prev[0].x * inv + next[0].x * alpha, y: prev[0].y * inv + next[0].y * alpha },
    { x: prev[1].x * inv + next[1].x * alpha, y: prev[1].y * inv + next[1].y * alpha },
    { x: prev[2].x * inv + next[2].x * alpha, y: prev[2].y * inv + next[2].y * alpha },
    { x: prev[3].x * inv + next[3].x * alpha, y: prev[3].y * inv + next[3].y * alpha },
  ];
}

/** Detects a document quad from a live video frame or image element (optionally reusing a canvas) */
export function detectDocumentQuad(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  analysisMaxDim = 180,
  reusableCanvas?: HTMLCanvasElement | null
): DocumentQuad | null {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;

  if (!srcW || !srcH) return null;

  const scale = Math.min(1, analysisMaxDim / Math.max(srcW, srcH));
  const w = Math.max(24, Math.round(srcW * scale));
  const h = Math.max(24, Math.round(srcH * scale));

  const canvas = reusableCanvas ?? document.createElement('canvas');
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  return detectDocumentQuadFromImageData(imageData);
}

/** Solves an 8x8 linear system Ax = b via Gaussian elimination with partial pivoting */
function solveLinear8(matrix: number[][], rhs: number[]): number[] | null {
  const n = 8;
  const aug = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) {
        pivotRow = r;
      }
    }
    if (Math.abs(aug[pivotRow][col]) < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    for (let j = col; j <= n; j++) {
      aug[col][j] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row[n]);
}

/** Computes a projective homography mapping (u, v) in dest rectangle to (x, y) in source */
function computeHomography(
  src: ReadonlyArray<{ x: number; y: number }>,
  dst: ReadonlyArray<{ x: number; y: number }>
): number[] | null {
  const a: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dst[i].x;
    const v = dst[i].y;
    const x = src[i].x;
    const y = src[i].y;
    a.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    a.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  const h = solveLinear8(a, b);
  return h ? [...h, 1] : null;
}

/**
 * Perspective-warps and crops the detected document quad into a straight
 * rectangular HTMLCanvasElement using bilinear sampling.
 */
export function warpDocumentQuadToCanvas(
  source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement,
  quad: DocumentQuad,
  maxOutputDim = 1800
): HTMLCanvasElement {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;

  const srcPts = quad.map((p) => ({ x: p.x * srcW, y: p.y * srcH }));
  const [tl, tr, br, bl] = srcPts;

  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

  let outW = Math.max(100, Math.round(Math.max(topW, botW)));
  let outH = Math.max(100, Math.round(Math.max(leftH, rightH)));

  const scale = Math.min(1, maxOutputDim / Math.max(outW, outH));
  outW = Math.max(100, Math.round(outW * scale));
  outH = Math.max(100, Math.round(outH * scale));

  // Read source pixels
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) {
    return srcCanvas;
  }
  srcCtx.drawImage(source, 0, 0, srcW, srcH);
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const dstPts = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];
  const h = computeHomography(srcPts, dstPts);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx || !h) {
    return srcCanvas;
  }

  const outImage = outCtx.createImageData(outW, outH);
  const dstData = outImage.data;

  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = h;
  const maxX = srcW - 2;
  const maxY = srcH - 2;

  for (let y = 0; y < outH; y++) {
    const h1y = h1 * y + h2;
    const h4y = h4 * y + h5;
    const h7y = h7 * y + h8;
    const rowOff = y * outW;

    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + h7y;
      const sx = (h0 * x + h1y) / denom;
      const sy = (h3 * x + h4y) / denom;

      const dIdx = (rowOff + x) * 4;
      if (sx < 0 || sy < 0 || sx > maxX || sy > maxY) {
        dstData[dIdx] = 255;
        dstData[dIdx + 1] = 255;
        dstData[dIdx + 2] = 255;
        dstData[dIdx + 3] = 255;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const invFx = 1 - fx;
      const invFy = 1 - fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + srcW * 4;
      const i11 = i01 + 4;

      const w00 = invFx * invFy;
      const w10 = fx * invFy;
      const w01 = invFx * fy;
      const w11 = fx * fy;

      dstData[dIdx] =
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      dstData[dIdx + 1] =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      dstData[dIdx + 2] =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;
      dstData[dIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImage, 0, 0);
  return outCanvas;
}

/**
 * Attempts to auto-detect and perspective-crop a document photo.
 * Returns { file, cropped, quad } so callers can reuse or refine the detected corners.
 */
export async function autoCropImageFile(
  file: File
): Promise<{ file: File; cropped: boolean; quad: DocumentQuad | null }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image for auto-crop.'));
      el.src = objectUrl;
    });

    const quad = detectDocumentQuad(img, 260);
    if (!quad) {
      return { file, cropped: false, quad: null };
    }

    const warpedCanvas = warpDocumentQuadToCanvas(img, quad, 1800);
    const blob = await new Promise<Blob | null>((resolve) => {
      warpedCanvas.toBlob((res) => resolve(res), 'image/jpeg', 0.92);
    });
    if (!blob) {
      return { file, cropped: false, quad: null };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'scan';
    return {
      file: new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }),
      cropped: true,
      quad,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Perspective-crops an image file using an explicit normalized 4-corner quad.
 */
export async function cropImageFileWithQuad(
  file: File,
  quad: DocumentQuad
): Promise<{ file: File; cropped: boolean }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image for cropping.'));
      el.src = objectUrl;
    });

    const warpedCanvas = warpDocumentQuadToCanvas(img, quad, 1800);
    const blob = await new Promise<Blob | null>((resolve) => {
      warpedCanvas.toBlob((res) => resolve(res), 'image/jpeg', 0.92);
    });
    if (!blob) {
      return { file, cropped: false };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'scan';
    return {
      file: new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }),
      cropped: true,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
