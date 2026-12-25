import { downloadPdfBytes } from './exportPdf';

export type SharePdfResult =
  | { status: 'shared' }
  | { status: 'cancelled' }
  | { status: 'downloaded'; message: string };

export function canSharePdfFiles(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function sharePdfFile(file: File, title?: string): Promise<SharePdfResult> {
  const shareTitle = title?.trim() || file.name;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const canShareWithFiles =
      typeof navigator.canShare !== 'function' ||
      (() => {
        try {
          return navigator.canShare({ files: [file] });
        } catch {
          return false;
        }
      })();

    if (canShareWithFiles) {
      try {
        await navigator.share({
          files: [file],
          title: shareTitle,
        });
        return { status: 'shared' };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { status: 'cancelled' };
        }
        // Fall through to local download when OS/browser blocks direct file sharing
      }
    }
  }

  const buffer = await file.arrayBuffer();
  downloadPdfBytes(new Uint8Array(buffer), file.name);
  return {
    status: 'downloaded',
    message: 'Direct app sharing is not supported in this browser — saved a copy instead.',
  };
}
