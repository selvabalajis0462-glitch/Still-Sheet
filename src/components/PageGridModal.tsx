import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import { Bookmark, X } from 'lucide-react';
import type { ReadingFilter } from '../types/viewer';
import { useModalTransition } from '../lib/useModalTransition';

interface PageGridModalProps {
  open: boolean;
  doc: PDFDocumentProxy;
  currentPage: number;
  bookmarks: number[];
  readingFilter: ReadingFilter;
  onSelectPage: (page: number) => void;
  onClose: () => void;
}

interface GridThumbnailProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  isCurrent: boolean;
  isBookmarked: boolean;
  readingFilter: ReadingFilter;
  onSelect: () => void;
}

function GridThumbnail({
  doc,
  pageNumber,
  isCurrent,
  isBookmarked,
  readingFilter,
  onSelect,
}: GridThumbnailProps) {
  const hostRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    void (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const targetWidth = 220;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const scale = (targetWidth / base.width) * dpr;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        });
        await renderTask.promise;
        if (!cancelled) {
          setRendered(true);
        }
      } catch {
        // Ignore cancelled render errors
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // Ignore cancel errors
      }
    };
  }, [doc, pageNumber, visible]);

  const canvasFilter =
    readingFilter === 'night'
      ? 'invert(0.92) hue-rotate(180deg)'
      : readingFilter === 'sepia'
        ? 'sepia(0.32) contrast(0.96) brightness(0.96)'
        : 'none';

  return (
    <button
      ref={hostRef}
      type="button"
      onClick={onSelect}
      aria-label={`Jump to page ${pageNumber}${isCurrent ? ' (current page)' : ''}${isBookmarked ? ' (bookmarked)' : ''}`}
      aria-current={isCurrent ? 'page' : undefined}
      className={`group flex cursor-pointer flex-col items-center gap-2 rounded-2xl p-2 transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/30 dark:focus-visible:ring-[#f2f0eb]/35 ${
        isCurrent
          ? 'bg-[#1a1a18]/[0.09] dark:bg-[#f2f0eb]/[0.12]'
          : 'bg-transparent hover:bg-[#1a1a18]/[0.05] dark:hover:bg-[#f2f0eb]/[0.07]'
      }`}
    >
      <div
        className={`relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-white shadow-[0_6px_18px_rgba(26,26,24,0.1)] transition-transform duration-150 group-hover:-translate-y-0.5 dark:bg-[#232320] dark:shadow-[0_8px_22px_rgba(0,0,0,0.45)] ${
          isCurrent ? 'ring-2 ring-[#1a1a18] dark:ring-[#5de8e0]' : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          style={{ filter: canvasFilter }}
          className={`h-full w-full object-contain transition-opacity duration-200 ${
            rendered ? 'opacity-100' : 'opacity-0'
          }`}
        />
        {!rendered ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#1a1a18]/[0.04] dark:bg-[#f2f0eb]/[0.05]">
            <span className="font-mono-tabular text-[11px] text-[#5c5c56]/70 dark:text-[#a3a199]/70">
              {pageNumber}
            </span>
          </div>
        ) : null}

        {isBookmarked ? (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1a1a18]/80 text-[#f2f0eb] shadow-sm dark:bg-[#5de8e0] dark:text-[#0d1516]"
          >
            <Bookmark className="h-2.5 w-2.5 fill-current" />
          </span>
        ) : null}
      </div>

      <span
        className={`font-mono-tabular rounded-full px-2 py-0.5 text-[11px] font-semibold ${
          isCurrent
            ? 'bg-[#1a1a18] text-[#f2f0eb] dark:bg-[#5de8e0] dark:text-[#0d1516]'
            : 'text-[#5c5c56] dark:text-[#a3a199]'
        }`}
      >
        {pageNumber}
      </span>
    </button>
  );
}

export function PageGridModal({
  open,
  doc,
  currentPage,
  bookmarks,
  readingFilter,
  onSelectPage,
  onClose,
}: PageGridModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);
  const pages = useMemo(
    () => Array.from({ length: doc.numPages }, (_, idx) => idx + 1),
    [doc.numPages]
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  if (!mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="All pages quick jump"
      className={`fixed inset-0 z-[80] flex flex-col bg-[#f2f0eb]/94 backdrop-blur-xl dark:bg-[#141412]/94 ${
        closing ? 'modal-fullscreen-out' : 'modal-fullscreen-in'
      }`}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#1a1a18]/[0.08] px-4 pt-[calc(0.75rem+var(--app-safe-top,0px))] pb-3 sm:px-6 dark:border-[#f2f0eb]/[0.09]">
        <div>
          <h2 className="text-[16px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
            All Pages
          </h2>
          <p className="font-mono-tabular text-[11px] text-[#5c5c56] dark:text-[#a3a199]">
            {doc.numPages} {doc.numPages === 1 ? 'page' : 'pages'} · Page {currentPage} active
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close page grid"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.07] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.13] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.18] dark:focus-visible:ring-[#f2f0eb]/30"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-[calc(2rem+var(--app-safe-bottom,0px))] sm:px-6">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {pages.map((pageNumber) => (
            <GridThumbnail
              key={pageNumber}
              doc={doc}
              pageNumber={pageNumber}
              isCurrent={pageNumber === currentPage}
              isBookmarked={bookmarkSet.has(pageNumber)}
              readingFilter={readingFilter}
              onSelect={() => {
                onSelectPage(pageNumber);
                onClose();
              }}
            />
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
