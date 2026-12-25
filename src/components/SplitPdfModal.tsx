import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PDFDocumentLoadingTask } from 'pdfjs-dist/types/src/display/api';
import { Download, ExternalLink, FilePlus2, Loader2, Scissors, X } from 'lucide-react';
import { buildOrganizedPdf, downloadPdfBytes } from '../lib/exportPdf';
import { OFFLINE_PDFJS_OPTIONS, pdfjsLib } from '../lib/pdf';
import { useModalTransition } from '../lib/useModalTransition';

interface SplitPdfModalProps {
  open: boolean;
  fileName: string;
  numPages: number;
  sourceBuffer: ArrayBuffer | null;
  onOpenCopy: (file: File) => Promise<void>;
  onClose: () => void;
}

type SplitMode = 'extract' | 'split';

function parsePageRanges(raw: string, maxPage: number): number[] {
  const result: number[] = [];
  const seen = new Set<number>();
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, Math.min(maxPage, Number(rangeMatch[1])));
      const end = Math.max(1, Math.min(maxPage, Number(rangeMatch[2])));
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (!seen.has(p)) {
          seen.add(p);
          result.push(p);
        }
      }
      continue;
    }
    const single = Number(part);
    if (Number.isInteger(single) && single >= 1 && single <= maxPage && !seen.has(single)) {
      seen.add(single);
      result.push(single);
    }
  }
  return result;
}

export function SplitPdfModal({
  open,
  fileName,
  numPages,
  sourceBuffer,
  onOpenCopy,
  onClose,
}: SplitPdfModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [pickedName, setPickedName] = useState('');
  const [pickedNumPages, setPickedNumPages] = useState(0);
  const [pickedBuffer, setPickedBuffer] = useState<ArrayBuffer | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const [mode, setMode] = useState<SplitMode>('extract');
  const [rangeInput, setRangeInput] = useState('');
  const [chunkSize, setChunkSize] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ownTaskRef = useRef<PDFDocumentLoadingTask | null>(null);

  const activeBuffer = pickedBuffer ?? sourceBuffer;
  const activeNumPages = pickedBuffer ? pickedNumPages : numPages;
  const activeName = pickedName || fileName || 'document.pdf';

  const destroyOwnTask = () => {
    if (ownTaskRef.current) {
      ownTaskRef.current.destroy().catch(() => {});
      ownTaskRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      destroyOwnTask();
      setPickedName('');
      setPickedNumPages(0);
      setPickedBuffer(null);
      setLoadingFile(false);
      setIsDragOver(false);
      setBusy(false);
      setError('');
      setStatusNote('');
      return;
    }
    if (numPages > 0) {
      setRangeInput(numPages >= 2 ? `1-${Math.min(3, numPages)}` : '1');
    } else {
      setRangeInput('');
    }
    setChunkSize(1);
    setError('');
    setStatusNote('');
  }, [numPages, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose, open]);

  const parsedPages = useMemo(
    () => parsePageRanges(rangeInput, activeNumPages),
    [activeNumPages, rangeInput]
  );
  const splitFileCount = useMemo(
    () => (activeNumPages > 0 ? Math.ceil(activeNumPages / Math.max(1, chunkSize)) : 0),
    [activeNumPages, chunkSize]
  );

  if (!mounted) return null;

  const loadPdfFile = async (file: File | null | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      setError('Select a valid PDF file.');
      return;
    }
    setLoadingFile(true);
    setError('');
    setStatusNote('');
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
      setPickedNumPages(proxy.numPages);
      setRangeInput(proxy.numPages >= 2 ? `1-${Math.min(3, proxy.numPages)}` : '1');
      setChunkSize(1);
    } catch {
      destroyOwnTask();
      setError('Could not read this PDF. Password-protected files must be unlocked first.');
    } finally {
      setLoadingFile(false);
    }
  };

  const stem = activeName.replace(/\.pdf$/i, '');

  const handleExtract = async (openInViewer: boolean) => {
    if (!activeBuffer) return;
    if (parsedPages.length === 0) {
      setError(`Enter valid page numbers between 1 and ${activeNumPages}.`);
      return;
    }
    setBusy(true);
    setError('');
    setStatusNote('');
    try {
      const items = parsedPages.map((p) => ({
        sourceIndex: 0,
        pageIndex: p - 1,
        rotationDelta: 0,
      }));
      const bytes = await buildOrganizedPdf([activeBuffer], items, undefined, {
        useObjectStreams: true,
        title: `${stem} (extracted)`,
      });
      const outName = `${stem}-extracted.pdf`;
      if (openInViewer) {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        await onOpenCopy(new File([copy], outName, { type: 'application/pdf' }));
        onClose();
      } else {
        downloadPdfBytes(bytes, outName);
        setStatusNote(`Saved ${parsedPages.length} ${parsedPages.length === 1 ? 'page' : 'pages'}.`);
      }
    } catch {
      setError('Could not extract those pages offline.');
    } finally {
      setBusy(false);
    }
  };

  const handleSplitAll = async () => {
    if (!activeBuffer) return;
    const safeChunk = Math.max(1, Math.min(activeNumPages, Math.floor(chunkSize)));
    setBusy(true);
    setError('');
    setStatusNote('');
    try {
      let exported = 0;
      for (let start = 1; start <= activeNumPages; start += safeChunk) {
        const end = Math.min(activeNumPages, start + safeChunk - 1);
        const items = [];
        for (let p = start; p <= end; p++) {
          items.push({ sourceIndex: 0, pageIndex: p - 1, rotationDelta: 0 });
        }
        const bytes = await buildOrganizedPdf([activeBuffer], items, undefined, {
          useObjectStreams: true,
          title: `${stem} p${start}-${end}`,
        });
        const label = start === end ? `p${start}` : `p${start}-${end}`;
        downloadPdfBytes(bytes, `${stem}-${label}.pdf`);
        exported += 1;
        if (end < activeNumPages) {
          await new Promise((resolve) => window.setTimeout(resolve, 140));
        }
      }
      setStatusNote(`Downloaded ${exported} PDF ${exported === 1 ? 'file' : 'files'}.`);
    } catch {
      setError('Could not split this PDF offline.');
    } finally {
      setBusy(false);
    }
  };

  const segBtn =
    'inline-flex h-9 flex-1 cursor-pointer items-center justify-center rounded-xl text-[12px] font-semibold transition-colors';
  const segActive = 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#f2f0eb] dark:text-[#141412]';
  const segIdle =
    'bg-transparent text-[#5c5c56] hover:bg-[#1a1a18]/[0.06] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.08] dark:hover:text-[#f2f0eb]';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="split-pdf-title"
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
              <Scissors className="h-4 w-4 opacity-80" aria-hidden="true" />
              <h2 id="split-pdf-title" className="text-[16px] font-semibold">
                Split &amp; Extract
              </h2>
            </div>
            {activeBuffer ? (
              <p className="mt-0.5 truncate text-[12px] text-[#5c5c56] dark:text-[#a3a199]">
                {activeName} · {activeNumPages} {activeNumPages === 1 ? 'page' : 'pages'}
              </p>
            ) : (
              <p className="mt-0.5 text-[12px] text-[#5c5c56] dark:text-[#a3a199]">
                Extract pages or split a PDF offline
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close split dialog"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!activeBuffer || activeNumPages === 0 ? (
          <div className="mt-5 space-y-3">
            <button
              type="button"
              disabled={loadingFile}
              onClick={() => fileInputRef.current?.click()}
              className={`flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors ${
                isDragOver
                  ? 'border-[#7c3aed] bg-[#7c3aed]/[0.08]'
                  : 'border-[#1a1a18]/[0.16] bg-[#1a1a18]/[0.03] hover:border-[#1a1a18]/[0.3] hover:bg-[#1a1a18]/[0.05] dark:border-[#f2f0eb]/[0.18] dark:bg-[#f2f0eb]/[0.04] dark:hover:border-[#a78bfa]/50'
              }`}
            >
              {loadingFile ? (
                <Loader2 className="h-6 w-6 animate-spin text-[#5c5c56] dark:text-[#a3a199]" aria-hidden="true" />
              ) : (
                <FilePlus2 className="h-6 w-6 text-[#5c5c56] dark:text-[#a3a199]" aria-hidden="true" />
              )}
              <span className="text-[13px] font-semibold">
                {loadingFile ? 'Loading PDF…' : 'Choose a PDF to split or extract'}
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
                  onClick={() => {
                    setMode('extract');
                    setError('');
                    setStatusNote('');
                  }}
                  className={`${segBtn} ${mode === 'extract' ? segActive : segIdle}`}
                >
                  Extract Range
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMode('split');
                    setError('');
                    setStatusNote('');
                  }}
                  className={`${segBtn} ${mode === 'split' ? segActive : segIdle}`}
                >
                  Split Into Files
                </button>
              </div>

              {mode === 'extract' ? (
                <div className="rounded-2xl bg-[#1a1a18]/[0.04] p-4 dark:bg-[#f2f0eb]/[0.05]">
                  <label className="block text-[12.5px] font-medium">
                    Pages to extract
                    <input
                      type="text"
                      value={rangeInput}
                      onChange={(e) => {
                        setRangeInput(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder={`e.g. 1-3, 5, ${activeNumPages}`}
                      className="font-mono-tabular mt-2 h-9 w-full rounded-xl bg-[#1a1a18]/[0.06] px-3 text-[12.5px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#f2f0eb]/30"
                    />
                  </label>
                  <p className="font-mono-tabular mt-2 text-[11px] text-[#5c5c56] dark:text-[#a3a199]">
                    {parsedPages.length > 0
                      ? `${parsedPages.length} ${parsedPages.length === 1 ? 'page' : 'pages'} selected (of ${activeNumPages})`
                      : `Enter pages from 1 to ${activeNumPages}`}
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#1a1a18]/[0.04] p-4 dark:bg-[#f2f0eb]/[0.05]">
                  <label className="flex items-center justify-between gap-3 text-[12.5px] font-medium">
                    <span>Pages per file</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, activeNumPages)}
                      value={chunkSize}
                      onChange={(e) =>
                        setChunkSize(
                          Math.max(1, Math.min(activeNumPages, Number(e.target.value) || 1))
                        )
                      }
                      className="font-mono-tabular h-9 w-20 rounded-xl bg-[#1a1a18]/[0.06] px-2.5 text-center text-[13px] font-semibold text-[#1a1a18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:focus-visible:ring-[#f2f0eb]/30"
                    />
                  </label>
                  <p className="font-mono-tabular mt-2 text-[11px] text-[#5c5c56] dark:text-[#a3a199]">
                    Creates {splitFileCount} separate PDF {splitFileCount === 1 ? 'file' : 'files'}.
                  </p>
                </div>
              )}

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl bg-[#b91c1c]/[0.09] px-3 py-2 text-[12px] font-medium text-[#b91c1c] dark:bg-[#f87171]/[0.14] dark:text-[#f87171]"
                >
                  {error}
                </p>
              ) : null}

              {statusNote ? (
                <p className="rounded-xl bg-[#047857]/[0.1] px-3 py-2 text-[12px] font-medium text-[#047857] dark:bg-[#6ee7b7]/[0.14] dark:text-[#6ee7b7]">
                  {statusNote}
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
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] disabled:opacity-45 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14]"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              </button>
              {mode === 'extract' ? (
                <>
                  <button
                    type="button"
                    disabled={busy || parsedPages.length === 0}
                    onClick={() => void handleExtract(true)}
                    aria-label="Open extracted PDF"
                    title="Open copy"
                    className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.06] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] disabled:opacity-45 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14]"
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={busy || parsedPages.length === 0}
                    onClick={() => void handleExtract(false)}
                    className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1a1a18] px-4 text-[13px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 disabled:opacity-45 dark:bg-[#f2f0eb] dark:text-[#141412]"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>Extract PDF</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSplitAll()}
                  className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#1a1a18] px-4 text-[13px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 disabled:opacity-45 dark:bg-[#f2f0eb] dark:text-[#141412]"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Scissors className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Split &amp; Download ({splitFileCount})</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
