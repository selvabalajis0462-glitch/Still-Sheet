import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, X } from 'lucide-react';
import { normalizePdfFileName } from '../lib/recentDocs';
import { useModalTransition } from '../lib/useModalTransition';

interface RenamePdfModalProps {
  open: boolean;
  currentName: string;
  existingNames?: string[];
  onConfirm: (nextFileName: string) => void;
  onCancel: () => void;
}

export function RenamePdfModal({
  open,
  currentName,
  existingNames = [],
  onConfirm,
  onCancel,
}: RenamePdfModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [stem, setStem] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setStem('');
      setError('');
      return;
    }
    const clean = (currentName || 'document.pdf').replace(/\.pdf$/i, '');
    setStem(clean);
    setError('');

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentName, onCancel, open]);

  if (!mounted) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = stem.replace(/[\\/:*?"<>|]/g, '').trim();
    if (!cleaned) {
      setError('Enter a valid file name.');
      return;
    }
    const nextFileName = normalizePdfFileName(cleaned);
    if (nextFileName === currentName) {
      onCancel();
      return;
    }
    const conflict = existingNames.some(
      (name) => name !== currentName && name.toLowerCase() === nextFileName.toLowerCase()
    );
    if (conflict) {
      setError('Another PDF in your recents already uses this name.');
      return;
    }
    setError('');
    onConfirm(nextFileName);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rename PDF"
      className={`fixed inset-0 z-[86] flex items-center justify-center bg-[#141412]/45 p-4 backdrop-blur-sm dark:bg-black/65 ${
        closing ? 'modal-backdrop-out' : 'modal-backdrop-in'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className={`w-full max-w-sm rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-5 shadow-[0_24px_64px_rgba(26,26,24,0.22)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:shadow-[0_28px_72px_rgba(0,0,0,0.65)] ${
          closing ? 'modal-dialog-out' : 'modal-dialog-in'
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#1a1a18]/[0.07] text-[#1a1a18] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb]"
            >
              <Pencil className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
                Rename PDF
              </h2>
              <p className="truncate text-[12px] text-[#5c5c56] dark:text-[#a3a199]">
                Updates tabs, recents, and offline copy
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.08] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center rounded-xl bg-[#1a1a18]/[0.06] pr-3 focus-within:bg-[#1a1a18]/[0.09] focus-within:ring-2 focus-within:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:focus-within:bg-[#f2f0eb]/[0.12] dark:focus-within:ring-[#f2f0eb]/30">
            <input
              type="text"
              autoFocus
              value={stem}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                setStem(e.target.value);
                if (error) setError('');
              }}
              placeholder="Document name"
              aria-label="New PDF file name"
              className="h-10 min-w-0 flex-1 bg-transparent pl-3.5 text-[13px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus:outline-none dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70"
            />
            <span
              aria-hidden="true"
              className="font-mono-tabular shrink-0 pl-1 text-[12px] font-medium text-[#5c5c56] dark:text-[#a3a199]"
            >
              .pdf
            </span>
          </div>

          {error ? (
            <p role="alert" className="px-1 text-[12px] font-medium text-[#b91c1c] dark:text-[#f87171]">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1.5">
            <button
              type="button"
              onClick={onCancel}
              className="h-9 cursor-pointer rounded-xl bg-transparent px-3.5 text-[12.5px] font-medium text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.06] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.08] dark:hover:text-[#f2f0eb]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1a1a18] px-4 text-[12.5px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] dark:bg-[#f2f0eb] dark:text-[#141412]"
            >
              Save Name
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
