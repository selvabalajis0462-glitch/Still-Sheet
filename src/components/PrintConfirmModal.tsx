import { useEffect, useRef } from 'react';
import { FileText, Printer, X } from 'lucide-react';
import { formatFileSize } from '../lib/recentDocs';
import { useModalTransition } from '../lib/useModalTransition';

interface PrintConfirmModalProps {
  open: boolean;
  fileName: string;
  numPages: number;
  fileSizeBytes: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function PrintConfirmModal({
  open,
  fileName,
  numPages,
  fileSizeBytes,
  onConfirm,
  onCancel,
}: PrintConfirmModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      confirmBtnRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onCancel]);

  if (!mounted) return null;

  const formattedSize = formatFileSize(fileSizeBytes);
  const estimatedSizeLabel = formattedSize ? `~${formattedSize}` : 'Unknown';

  return (
    <div
      onClick={onCancel}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#141412]/45 p-4 backdrop-blur-sm dark:bg-black/65 ${
        closing ? 'modal-backdrop-out' : 'modal-backdrop-in'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[400px] rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-6 text-[#1a1a18] shadow-[0_28px_72px_rgba(26,26,24,0.22)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:text-[#f2f0eb] dark:shadow-[0_28px_80px_rgba(0,0,0,0.7)] ${
          closing ? 'modal-dialog-out' : 'modal-dialog-in'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1a1a18]/[0.07] text-[#1a1a18] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb]">
              <Printer className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="print-modal-title"
                className="font-display text-[17px] font-bold leading-tight text-[#1a1a18] dark:text-[#f2f0eb]"
              >
                Print Summary
              </h2>
              <p className="text-[11.5px] text-[#5c5c56] dark:text-[#a3a199]">
                Review before printing
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close print summary"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16] dark:focus-visible:ring-[#f2f0eb]/30"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl bg-[#1a1a18]/[0.045] p-3.5 dark:bg-[#f2f0eb]/[0.05]">
          <div className="flex items-center gap-2">
            <FileText
              className="h-4 w-4 shrink-0 text-[#5c5c56] dark:text-[#a3a199]"
              aria-hidden="true"
            />
            <p
              title={fileName}
              className="truncate text-[13px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]"
            >
              {fileName}
            </p>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-4 pt-1">
            <div>
              <dt className="text-[10.5px] font-semibold tracking-[0.06em] uppercase text-[#5c5c56] dark:text-[#a3a199]">
                Pages
              </dt>
              <dd className="font-mono-tabular mt-0.5 text-[15px] font-bold text-[#1a1a18] dark:text-[#f2f0eb]">
                {numPages} {numPages === 1 ? 'page' : 'pages'}
              </dd>
            </div>

            <div>
              <dt className="text-[10.5px] font-semibold tracking-[0.06em] uppercase text-[#5c5c56] dark:text-[#a3a199]">
                Estimated Size
              </dt>
              <dd className="font-mono-tabular mt-0.5 text-[15px] font-bold text-[#1a1a18] dark:text-[#f2f0eb]">
                {estimatedSizeLabel}
              </dd>
            </div>
          </dl>
        </div>

        <p className="mt-3 text-[12.5px] leading-relaxed text-[#5c5c56] dark:text-[#a3a199]">
          Confirm to prepare {numPages === 1 ? 'this page' : `all ${numPages} pages`} and open your
          system print dialog.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] px-4 text-[12.5px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14] dark:focus-visible:ring-[#f2f0eb]/30"
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#1a1a18] px-4 text-[12.5px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/30 dark:bg-[#f2f0eb] dark:text-[#141412] dark:focus-visible:ring-[#f2f0eb]/30"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Confirm Print</span>
          </button>
        </div>
      </div>
    </div>
  );
}
