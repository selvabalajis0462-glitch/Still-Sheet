import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Download, HardDriveDownload, Upload, X } from 'lucide-react';
import {
  countBackupItems,
  exportLocalBackup,
  restoreLocalBackup,
} from '../lib/backup';
import { useModalTransition } from '../lib/useModalTransition';

interface BackupRestoreModalProps {
  open: boolean;
  onRestored: () => void;
  onClose: () => void;
}

export function BackupRestoreModal({
  open,
  onRestored,
  onClose,
}: BackupRestoreModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null);
  const [counts, setCounts] = useState(() => countBackupItems());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setCounts(countBackupItems());
      setStatus(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!mounted) return null;

  const handleDownloadBackup = () => {
    exportLocalBackup();
    setStatus({
      kind: 'ok',
      message: 'Backup downloaded to your device.',
    });
  };

  const handleRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    setStatus(null);
    try {
      const { restoredKeys } = await restoreLocalBackup(file, restoreMode);
      setCounts(countBackupItems());
      onRestored();
      setStatus({
        kind: 'ok',
        message: `Restored ${restoredKeys} data ${restoredKeys === 1 ? 'section' : 'sections'}.`,
      });
    } catch (err) {
      setStatus({
        kind: 'err',
        message: err instanceof Error ? err.message : 'Could not restore that backup file.',
      });
    }
  };

  const modeBtn =
    'inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg px-2.5 text-[11.5px] font-medium transition-colors';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      className={`fixed inset-0 z-[86] flex items-center justify-center bg-[#141412]/45 p-4 backdrop-blur-sm dark:bg-black/65 ${
        closing ? 'modal-backdrop-out' : 'modal-backdrop-in'
      }`}
      onClick={onClose}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void handleRestoreFile(file);
        }}
      />

      <div
        className={`w-full max-w-[380px] rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-6 text-[#1a1a18] shadow-[0_28px_72px_rgba(26,26,24,0.24)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:text-[#f2f0eb] dark:shadow-[0_28px_80px_rgba(0,0,0,0.7)] ${
          closing ? 'modal-dialog-out' : 'modal-dialog-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <HardDriveDownload className="h-4 w-4 opacity-80" aria-hidden="true" />
            <h2 id="backup-modal-title" className="text-[16px] font-semibold">
              Backup &amp; Restore
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup dialog"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 text-[12.5px] leading-relaxed text-[#5c5c56] dark:text-[#a3a199]">
          Save your highlights, notes, bookmarks, reading positions, and signatures to a single local file.
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-[#1a1a18]/[0.04] p-3 text-center dark:bg-[#f2f0eb]/[0.05]">
          <div>
            <p className="font-mono-tabular text-[16px] font-semibold">{counts.highlights}</p>
            <p className="text-[10.5px] text-[#5c5c56] dark:text-[#a3a199]">Highlights</p>
          </div>
          <div>
            <p className="font-mono-tabular text-[16px] font-semibold">{counts.bookmarks}</p>
            <p className="text-[10.5px] text-[#5c5c56] dark:text-[#a3a199]">Bookmarks</p>
          </div>
          <div>
            <p className="font-mono-tabular text-[16px] font-semibold">{counts.signatures}</p>
            <p className="text-[10.5px] text-[#5c5c56] dark:text-[#a3a199]">Signatures</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadBackup}
          className="mt-4 flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1a1a18] px-4 text-[13px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] dark:bg-[#f2f0eb] dark:text-[#141412]"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download Backup (.json)</span>
        </button>

        <div className="mx-1 my-4 h-px bg-[#1a1a18]/[0.08] dark:bg-[#f2f0eb]/[0.09]" />

        <div className="flex items-center justify-between gap-3">
          <span className="text-[12px] font-medium text-[#5c5c56] dark:text-[#a3a199]">
            Restore mode
          </span>
          <div className="flex w-44 gap-0.5 rounded-xl bg-[#1a1a18]/[0.05] p-0.5 dark:bg-[#f2f0eb]/[0.06]">
            <button
              type="button"
              onClick={() => setRestoreMode('merge')}
              className={`${modeBtn} ${
                restoreMode === 'merge'
                  ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#f2f0eb] dark:text-[#141412]'
                  : 'text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
              }`}
            >
              Merge
            </button>
            <button
              type="button"
              onClick={() => setRestoreMode('replace')}
              className={`${modeBtn} ${
                restoreMode === 'replace'
                  ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#f2f0eb] dark:text-[#141412]'
                  : 'text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
              }`}
            >
              Replace
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-3 flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1a1a18]/[0.07] px-4 text-[13px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.13] dark:bg-[#f2f0eb]/[0.09] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Restore from Backup File</span>
        </button>

        {status ? (
          <div
            role="status"
            aria-live="polite"
            className={`mt-3.5 flex items-center gap-2 rounded-xl px-3 py-2 text-[12px] font-medium ${
              status.kind === 'ok'
                ? 'bg-[#15803d]/[0.1] text-[#15803d] dark:bg-[#4ade80]/[0.12] dark:text-[#4ade80]'
                : 'bg-[#b91c1c]/[0.1] text-[#b91c1c] dark:bg-[#f87171]/[0.14] dark:text-[#f87171]'
            }`}
          >
            {status.kind === 'ok' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : null}
            <span>{status.message}</span>
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
