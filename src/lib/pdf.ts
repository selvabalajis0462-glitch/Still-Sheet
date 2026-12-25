import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const baseUrl = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

export const OFFLINE_PDFJS_OPTIONS = {
  cMapUrl: `${baseUrl}pdfjs/cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${baseUrl}pdfjs/standard_fonts/`,
  wasmUrl: `${baseUrl}pdfjs/wasm/`,
  iccUrl: `${baseUrl}pdfjs/iccs/`,
} as const;

export { pdfjsLib };

export async function resolveDestinationPage(
  doc: PDFDocumentProxy,
  dest: string | unknown[] | null
): Promise<number> {
  try {
    let resolved = dest;
    if (typeof resolved === 'string') {
      resolved = await doc.getDestination(resolved);
    }
    if (!Array.isArray(resolved) || resolved.length === 0) {
      return 0;
    }
    const ref = resolved[0];
    if (typeof ref === 'number') {
      return ref + 1;
    }
    if (ref && typeof ref === 'object') {
      const index = await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      return index + 1;
    }
    return 0;
  } catch {
    return 0;
  }
}
