import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import {
  Download,
  ExternalLink,
  FilePlus2,
  Loader2,
  Minimize2,
  Share2,
  X,
} from 'lucide-react';
import { buildCompactOrganizedPdf, downloadPdfBytes } from '../lib/exportPdf';
import { OFFLINE_PDFJS_OPTIONS, pdfjsLib } from '../lib/pdf';
import { formatFileSize } from '../lib/recentDocs';
import { sharePdfFile } from '../lib/sharePdf';
import { useModalTransition } from '../lib/useModalTransition';

interface CompressPdfModalProps {
  open: boolean;
  fileName: string;
  sourceProxy: PDFDocumentProxy | null;
  sourceBuffer: ArrayBuffer | null;
  onOpenCopy: (file: File) => Promise<void>;
  onClose: () => void;
}

type CompressLevel = 'balanced' | 'extreme';

export function CompressPdfModal({
  open,
  fileName,
  sourceProxy,
  sourceBuffer,
  onOpenCopy,
  onClose,
}: CompressPdfModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [pickedName, setPickedName] = useState('');
  const [pickedProxy, setPickedProxy] = useState<PDFDocumentProxy | null>(null);
  const [pickedBuffer, setPickedBuffer] = useState<ArrayBuffer | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const [level, setLevel] = useState<CompressLevel>('balanced');
  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewLevel, setPreviewLevel] = useState<CompressLevel | null>(null);
  const [error, setError] = useState('');

  const runIdRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ownTaskRef = useRef<PDFDocumentLoadingTask | null>(null);

  const activeProxy = pickedProxy ?? sourceProxy;
  const activeBuffer = pickedBuffer ?? sourceBuffer;
  const activeName = pickedName || fileName || 'document.pdf';

  const destroyOwnTask = () => {
    if (ownTaskRef.current) {
      ownTaskRef.current.destroy().catch(() => {});
      ownTaskRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      runIdRef.current += 1;
      destroyOwnTask();
      setPickedName('');
      setPickedProxy(null);
      setPickedBuffer(null);
      setLoadingFile(false);
      setIsDragOver(false);
      setBusy(false);
      setProgressLabel('');
      setProgressPct(0);
      setPreviewBytes(null);
      setPreviewLevel(null);
      setError('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose, open]);

  if (!mounted) return null;

  const loadPdfFile = async (file: File | null | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      setError('Select a valid PDF file.');
      return;
    }
    setLoadingFile(true);
    setError('');
    runIdRef.current += 1;
    setPreviewBytes(null);
    setPreviewLevel(null);
    destroyOwnTask();
    try {
      const buffer = await file.arrayBuffer();
      const task = pdfjsLib.getDocument({
        data: buffer.slice(0),
        ...OFFLINE_PDFJS_OPTIONS,
      });
      ownTaskRef.current = task;
      const proxy = await task.promise;
      setPickedName(file.name || 'document.pdf');
      setPickedBuffer(buffer);
      setPickedProxy(proxy);
    } catch {
      destroyOwnTask();
      setError('Could not read this PDF. Password-protected files must be unlocked first.');
    } finally {
      setLoadingFile(false);
    }
  };

  const originalBytes = activeBuffer?.byteLength ?? 0;
  const stem = activeName.replace(/\.pdf$/i, '');
  const outName = `${stem}-compressed.pdf`;

  const ensureCompressed = async (targetLevel: CompressLevel): Promise<Uint8Array | null> => {
    if (!activeProxy || !activeBuffer) return null;
    if (previewBytes && previewLevel === targetLevel) {
      return previewBytes;
    }
    const myRun = ++runIdRef.current;
    setBusy(true);
    setError('');
    setProgressLabel('Preparing…');
    setProgressPct(5);
    try {
      const items = Array.from({ length: activeProxy.numPages }, (_, i) => ({
        sourceIndex: 0,
        pageIndex: i,
        rotationDelta: 0,
      }));
      const result = await buildCompactOrganizedPdf(
        [activeBuffer],
        [activeProxy],
        items,
        undefined,
        {
          level: targetLevel,
          title: stem,
          onProgress: (label, pct) => {
            if (runIdRef.current === myRun) {
              setProgressLabel(label);
              setProgressPct(pct);
            }
          },
        }
      );
      if (runIdRef.current !== myRun) return null;
      setPreviewBytes(result.bytes);
      setPreviewLevel(targetLevel);
      return result.bytes;
    } catch {
      if (runIdRef.current === myRun) {
        setError('Could not compress this PDF offline.');
      }
      return null;
    } finally {
      if (runIdRef.current === myRun) {
        setBusy(false);
        setProgressLabel('');
        setProgressPct(0);
      }
    }
  };

  const handlePreview = () => {
    void ensureCompressed(level);
  };

  const handleDownload = async () => {
    const bytes = await ensureCompressed(level);
    if (!bytes) return;
    downloadPdfBytes(bytes, outName);
  };

  const handleShare = async () => {
    const bytes = await ensureCompressed(level);
    if (!bytes) return;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const file = new File([copy], outName, { type: 'application/pdf' });
    await sharePdfFile(file, outName);
  };

  const handleOpenCopy = async () => {
    const bytes = await ensureCompressed(level);
    if (!bytes) return;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const file = new File([copy], outName, { type: 'application/pdf' });
    await onOpenCopy(file);
    onClose();
  };

  const hasCurrentPreview = Boolean(previewBytes && previewLevel === level);
  const compressedSize = hasCurrentPreview ? previewBytes!.byteLength : null;
  const savedPct =
    compressedSize !== null && originalBytes > 0
      ? Math.max(0, Math.round(((originalBytes - compressedSize) / originalBytes) * 100))
      : null;

  const segBtn =
    'inline-flex h-9 flex-1 cursor-pointer items-center justify-center rounded-xl text-[12px] font-semibold transition-colors';
  const segActive = 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#f2f0eb] dark:text-[#141412]';
  const segIdle =
    'bg-transparent text-[#5c5c56] hover:bg-[#1a1a18]/[0.06] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.08] dark:hover:text-[#f2f0eb]';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compress-pdf-title"
      className={`fixed inset-0 z-[86] flex items-center justify-center bg-[#141412]/45 p-4 backdrop-blur-sm dark:bg-black/65 ${
        closing ? 'modal-backdrop-out' : 'modal-backdrop-in'
      }`}
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void loadPdfFile(file);
        }}
      />
      <div
        className={`w-full max-w-[390px] rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-6 text-[#1a1a18] shadow-[0_28px_72px_rgba(26,26,24,0.24)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#1c1c19]/96 dark:text-[#f2f0eb] dark:shadow-[0_28px_80px_rgba(0,0,0,0.7)] ${
          closing ? 'modal-dialog-out' : 'modal-dialog-in'
        }`}
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          void loadPdfFile(e.dataTransfer?.files?.[0]);
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Minimize2 className="h-4 w-4 opacity-80" aria-hidden="true" />
              <h2 id="compress-pdf-title" className="text-[16px] font-semibold">
                Compress PDF
              </h2>
            </div>
            {activeProxy ? (
              <p className="mt-0.5 truncate text-[12px] text-[#5c5c56] dark:text-[#a3a199]">
                {activeName} · {activeProxy.numPages} {activeProxy.numPages === 1 ? 'page' : 'pages'}
              </p>
            ) : (
              <p className="mt-0.5 text-[12px] text-[#5c5c56] dark:text-[#a3a199]">
                Shrink PDF size offline with live preview
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close compress dialog"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!activeProxy || !activeBuffer ? (
          <div className="mt-5 space-y-3">
            <button
              type="button"
              disabled={loadingFile}
              onClick={() => fileInputRef.current?.click()}
              className={`flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors ${
                isDragOver
                  ? 'border-[#0891b2] bg-[#0891b2]/[0.08]'
                  : 'border-[#1a1a18]/[0.16] bg-[#1a1a18]/[0.03] hover:border-[#1a1a18]/[0.3] hover:bg-[#1a1a18]/[0.05] dark:border-[#f2f0eb]/[0.18] dark:bg-[#f2f0eb]/[0.04] dark:hover:border-[#7ee7df]/50'
              }`}
            >
              {loadingFile ? (
                <Loader2 className="h-6 w-6 animate-spin text-[#5c5c56] dark:text-[#a3a199]" aria-hidden="true" />
              ) : (
                <FilePlus2 className="h-6 w-6 text-[#5c5c56] dark:text-[#a3a199]" aria-hidden="true" />
              )}
              <span className="text-[13px] font-semibold">
                {loadingFile ? 'Loading PDF…' : 'Choose a PDF to compress'}
              </span>
              <span className="text-[11px] text-[#5c5c56] dark:text-[#a3a199]">
                Tap to browse or drop a file here
              </span>
            </button>
            {error ? (
              <p
                role="alert"
                className="rounded-xl bg-[#b91c1c]/[0.09] px-3 py-2 text-[12px] font-medium text-[#b91c1c] dark:bg-[#f87171]/[0.14] dark:text-[#f87171]"
              >
                {error}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <div className="mt-5 space-y-4">
              <div className="flex gap-1 rounded-2xl bg-[#1a1a18]/[0.05] p-1 dark:bg-[#f2f0eb]/[0.06]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setLevel('balanced')}
                  className={`${segBtn} ${level === 'balanced' ? segActive : segIdle}`}
                >
                  Balanced
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setLevel('extreme')}
                  className={`${segBtn} ${level === 'extreme' ? segActive : segIdle}`}
                >
                  Max Compression
                </button>
              </div>

              <div className="rounded-2xl bg-[#1a1a18]/[0.04] p-4 dark:bg-[#f2f0eb]/[0.05]">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <div>
                    <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#5c5c56] dark:text-[#a3a199]">
                      Original
                    </p>
                    <p className="font-mono-tabular mt-0.5 text-[15px] font-semibold">
                      {formatFileSize(originalBytes) || '—'}
                    </p>
                  </div>

                  <span className="text-[#5c5c56]/60 dark:text-[#a3a199]/60">→</span>

                  <div className="text-right">
                    <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#5c5c56] dark:text-[#a3a199]">
                      Compressed
                    </p>
                    <p className="font-mono-tabular mt-0.5 text-[15px] font-semibold">
                      {compressedSize !== null ? formatFileSize(compressedSize) : 'Tap preview'}
                    </p>
                  </div>
                </div>

                {savedPct !== null ? (
                  <p className="mt-2.5 text-center text-[11.5px] font-medium text-[#047857] dark:text-[#6ee7b7]">
                    {savedPct > 0
                      ? `Saves ${savedPct}% (${formatFileSize(Math.max(0, originalBytes - (compressedSize ?? 0)))})`
                      : 'Already well optimized — smallest copy kept.'}
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePreview}
                    className="mt-3 inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#1a1a18]/[0.07] text-[12px] font-semibold text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] disabled:opacity-50 dark:bg-[#f2f0eb]/[0.09] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.15]"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>{progressLabel || 'Compressing…'}</span>
                      </>
                    ) : (
                      <span>Preview New Size</span>
                    )}
                  </button>
                )}

                {busy && progressPct > 0 ? (
                  <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[#1a1a18]/[0.08] dark:bg-[#f2f0eb]/[0.1]">
                    <div
                      style={{ width: `${Math.min(100, progressPct)}%` }}
                      className="h-full rounded-full bg-[#1a1a18] transition-all duration-150 dark:bg-[#7ee7df]"
                    />
                  </div>
                ) : null}
              </div>

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl bg-[#b91c1c]/[0.09] px-3 py-2 text-[12px] font-medium text-[#b91c1c] dark:bg-[#f87171]/[0.14] dark:text-[#f87171]"
                >
                  {error}
                </p>
              ) : null}
            </div>

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Choose a different PDF"
                title="Change PDF"
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] disabled:opacity-50 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14]"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleShare()}
                aria-label="Share compressed PDF"
                title="Share"
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] disabled:opacity-50 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14]"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleOpenCopy()}
                aria-label="Open compressed copy"
                title="Open copy"
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] disabled:opacity-50 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDownload()}
                className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1a1a18] px-4 text-[13px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-[#f2f0eb] dark:text-[#141412]"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Download</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
