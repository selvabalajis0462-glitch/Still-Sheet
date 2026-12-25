import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from 'pdfjs-dist/types/src/display/api';
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FilePlus2,
  Files,
  FileStack,
  LayoutGrid,
  Loader2,
  Lock,
  PlusSquare,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useModalTransition } from '../lib/useModalTransition';
import {
  buildCompactOrganizedPdf,
  buildOrganizedPdf,
  downloadPdfBytes,
  type PdfCompressionMode,
} from '../lib/exportPdf';
import { OFFLINE_PDFJS_OPTIONS, pdfjsLib } from '../lib/pdf';
import { formatFileSize } from '../lib/recentDocs';
import { sharePdfFile } from '../lib/sharePdf';

const SOURCE_ACCENTS = [
  '#0f766e',
  '#4f46e5',
  '#e11d48',
  '#d97706',
  '#0284c7',
  '#7c3aed',
  '#059669',
  '#be123c',
];

interface SourceDocEntry {
  id: string;
  name: string;
  buffer: ArrayBuffer;
  proxy: PDFDocumentProxy;
  loadingTask: PDFDocumentLoadingTask | null;
  color: string;
  importOrder: number;
}

interface EditablePageItem {
  uid: string;
  sourceId: string; // '__blank__' for blank divider pages
  pageIndex: number; // 0-based inside source (-1 for blank)
  sourceName: string;
  isBlank?: boolean;
}

type OrganizeViewMode = 'pages' | 'files';

interface OrganizeThumbProps {
  proxy: PDFDocumentProxy;
  pageNumber: number;
}

function OrganizeThumb({ proxy, pageNumber }: OrganizeThumbProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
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
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '220px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: RenderTask | null = null;

    void (async () => {
      try {
        const page = await proxy.getPage(pageNumber);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = 180;
        const scale = (targetW / Math.max(1, base.width)) * dpr;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        task = page.render({ canvas, canvasContext: ctx, viewport });
        await task.promise;
        if (!cancelled) setRendered(true);
      } catch {
        // Ignore cancelled render
      }
    })();

    return () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        // Ignore
      }
    };
  }, [pageNumber, proxy, visible]);

  return (
    <div
      ref={hostRef}
      className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-white shadow-[0_6px_18px_rgba(26,26,24,0.1)] dark:bg-[#232320] dark:shadow-[0_8px_22px_rgba(0,0,0,0.45)]"
    >
      <canvas
        ref={canvasRef}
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
    </div>
  );
}

interface PagePositionInputProps {
  index: number;
  total: number;
  onMoveTo: (targetIndex: number) => void;
}

function PagePositionInput({ index, total, onMoveTo }: PagePositionInputProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(index + 1));

  useEffect(() => {
    if (!editing) {
      setDraft(String(index + 1));
    }
  }, [editing, index]);

  const commit = () => {
    setEditing(false);
    const parsed = parseInt(draft, 10);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(1, Math.min(total, parsed));
      if (clamped - 1 !== index) {
        onMoveTo(clamped - 1);
      }
    }
    setDraft(String(index + 1));
  };

  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={total}
      value={draft}
      aria-label={`Position of page ${index + 1} (1 to ${total})`}
      title="Type a number to move this page"
      onFocus={(e) => {
        setEditing(true);
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setEditing(false);
          setDraft(String(index + 1));
          e.currentTarget.blur();
        }
      }}
      className="font-mono-tabular h-7 w-9 [appearance:textfield] rounded-lg bg-[#1a1a18]/[0.06] px-1 text-center text-[11px] font-semibold text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.1] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.13] dark:focus-visible:bg-[#1a2426] dark:focus-visible:ring-[#7ee7df]/50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}

interface OrganizePdfModalProps {
  open: boolean;
  fileName: string;
  sourceProxy: PDFDocumentProxy | null;
  sourceBuffer: ArrayBuffer | null;
  initialFiles?: File[] | null;
  onOpenOrganizedFile: (file: File) => Promise<void>;
  onClose: () => void;
}

export function OrganizePdfModal({
  open,
  fileName,
  sourceProxy,
  sourceBuffer,
  initialFiles,
  onOpenOrganizedFile,
  onClose,
}: OrganizePdfModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [sources, setSources] = useState<SourceDocEntry[]>([]);
  const [pages, setPages] = useState<EditablePageItem[]>([]);
  const [viewMode, setViewMode] = useState<OrganizeViewMode>('pages');
  const [outputName, setOutputName] = useState('');
  const [compression, setCompression] = useState<PdfCompressionMode>('lossless');
  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [addingFiles, setAddingFiles] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState('');
  const [sizeNote, setSizeNote] = useState('');
  const [protectOpen, setProtectOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [fileDragIndex, setFileDragIndex] = useState<number | null>(null);
  const [fileDragOverIndex, setFileDragOverIndex] = useState<number | null>(null);

  const mergeInputRef = useRef<HTMLInputElement | null>(null);
  const addedTasksRef = useRef<PDFDocumentLoadingTask[]>([]);
  const uidCounterRef = useRef(0);

  const nextUid = (prefix: string) => {
    uidCounterRef.current += 1;
    return `${prefix}-${Date.now()}-${uidCounterRef.current}`;
  };

  useEffect(() => {
    if (!open) {
      for (const task of addedTasksRef.current) {
        task.destroy().catch(() => {});
      }
      addedTasksRef.current = [];
      setSources([]);
      setPages([]);
      setViewMode('pages');
      setOutputName('');
      setCompression('lossless');
      setError('');
      setSizeNote('');
      setProgressLabel('');
      setProgressPct(0);
      setProtectOpen(false);
      setPassword('');
      setDragIndex(null);
      setDragOverIndex(null);
      setFileDragIndex(null);
      setFileDragOverIndex(null);
      setIsDragOver(false);
      return;
    }

    if (sourceProxy && sourceBuffer) {
      const baseSource: SourceDocEntry = {
        id: 'base',
        name: fileName || 'document.pdf',
        buffer: sourceBuffer,
        proxy: sourceProxy,
        loadingTask: null,
        color: SOURCE_ACCENTS[0],
        importOrder: 0,
      };
      setSources([baseSource]);
      // Automatically include all pages right away
      setPages(
        Array.from({ length: sourceProxy.numPages }, (_, i) => ({
          uid: `base-${i}`,
          sourceId: 'base',
          pageIndex: i,
          sourceName: baseSource.name,
        }))
      );
      setOutputName((fileName || 'document').replace(/\.pdf$/i, '') + '-merged');
    } else {
      setSources([]);
      setPages([]);
      setOutputName('merged');
    }
    setError('');
    setSizeNote('');

    if (initialFiles && initialFiles.length > 0) {
      void handleAddPdfFiles(initialFiles);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileName, initialFiles, open, sourceBuffer, sourceProxy]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [busy, onClose, open]);

  if (!mounted) return null;

  const sourceMap = new Map(sources.map((s) => [s.id, s]));
  const totalBytes = sources.reduce((sum, s) => sum + s.buffer.byteLength, 0);

  const handleAddPdfFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList) return;
    const incoming = Array.from(fileList).filter(
      (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
    );
    if (incoming.length === 0) {
      setError('Select one or more valid PDF files.');
      return;
    }

    setAddingFiles(true);
    setError('');
    try {
      const newSources: SourceDocEntry[] = [];
      const newPages: EditablePageItem[] = [];
      let colorIdx = sources.length;

      // Load all dropped/selected PDFs in parallel and auto-include every page
      const results = await Promise.all(
        incoming.map(async (file, i) => {
          const buffer = await file.arrayBuffer();
          const task = pdfjsLib.getDocument({
            data: buffer.slice(0),
            ...OFFLINE_PDFJS_OPTIONS,
          });
          addedTasksRef.current.push(task);
          const proxy = await task.promise;
          return { file, buffer, task, proxy, order: i };
        })
      );

      results.sort((a, b) => a.order - b.order);

      let nextImportOrder =
        sources.reduce((max, s) => Math.max(max, s.importOrder), -1) + 1;

      for (const res of results) {
        const sourceId = nextUid('src');
        const name = res.file.name || `document-${colorIdx + 1}.pdf`;
        newSources.push({
          id: sourceId,
          name,
          buffer: res.buffer,
          proxy: res.proxy,
          loadingTask: res.task,
          color: SOURCE_ACCENTS[colorIdx % SOURCE_ACCENTS.length],
          importOrder: nextImportOrder,
        });
        colorIdx += 1;
        nextImportOrder += 1;

        for (let p = 0; p < res.proxy.numPages; p++) {
          newPages.push({
            uid: `${sourceId}-p${p}`,
            sourceId,
            pageIndex: p,
            sourceName: name,
          });
        }
      }

      setSources((prev) => [...prev, ...newSources]);
      setPages((prev) => [...prev, ...newPages]);
      if (!outputName.trim() || outputName === 'merged') {
        const firstStem = (sources[0]?.name ?? newSources[0]?.name ?? 'merged').replace(
          /\.pdf$/i,
          ''
        );
        setOutputName(`${firstStem}-merged`);
      }
    } catch {
      setError(
        'Could not read one of the PDFs. Password-protected source files must be unlocked first.'
      );
    } finally {
      setAddingFiles(false);
    }
  };

  // --- File-level alignment (Files view) ---
  const rebuildPagesFromSourceOrder = (orderedSources: SourceDocEntry[]) => {
    setPages((prev) => {
      const grouped = new Map<string, EditablePageItem[]>();
      for (const p of prev) {
        if (p.isBlank) continue;
        const arr = grouped.get(p.sourceId) ?? [];
        arr.push(p);
        grouped.set(p.sourceId, arr);
      }
      const next: EditablePageItem[] = [];
      for (const s of orderedSources) {
        const items = grouped.get(s.id);
        if (items) next.push(...items);
      }
      return next;
    });
  };

  const moveSource = (from: number, to: number) => {
    if (to < 0 || to >= sources.length || from === to) return;
    const copy = [...sources];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    setSources(copy);
    rebuildPagesFromSourceOrder(copy);
  };

  const sortSourcesAlpha = () => {
    const copy = [...sources].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    setSources(copy);
    rebuildPagesFromSourceOrder(copy);
  };

  const alignByFileOrder = () => {
    rebuildPagesFromSourceOrder(sources);
  };

  // Resets only page order back to original import sequence (keeps files, removals, duplicates, blanks, and export settings)
  const sortKeyForPage = (item: EditablePageItem) => {
    if (item.isBlank) {
      return { sourceOrder: Number.MAX_SAFE_INTEGER, pageIndex: 0 };
    }
    const srcOrder = sourceMap.get(item.sourceId)?.importOrder ?? Number.MAX_SAFE_INTEGER - 1;
    return { sourceOrder: srcOrder, pageIndex: item.pageIndex };
  };

  const isAlignmentChanged = (() => {
    for (let i = 1; i < pages.length; i++) {
      const prev = sortKeyForPage(pages[i - 1]);
      const curr = sortKeyForPage(pages[i]);
      if (
        prev.sourceOrder > curr.sourceOrder ||
        (prev.sourceOrder === curr.sourceOrder && prev.pageIndex > curr.pageIndex)
      ) {
        return true;
      }
    }
    return false;
  })();

  const resetPageAlignment = () => {
    setPages((prev) =>
      prev
        .map((item, idx) => ({ item, idx, key: sortKeyForPage(item) }))
        .sort((a, b) => {
          if (a.key.sourceOrder !== b.key.sourceOrder) {
            return a.key.sourceOrder - b.key.sourceOrder;
          }
          if (a.key.pageIndex !== b.key.pageIndex) {
            return a.key.pageIndex - b.key.pageIndex;
          }
          return a.idx - b.idx;
        })
        .map((entry) => entry.item)
    );
  };

  const removeSource = (sourceId: string) => {
    const target = sources.find((s) => s.id === sourceId);
    if (target?.loadingTask) {
      target.loadingTask.destroy().catch(() => {});
      addedTasksRef.current = addedTasksRef.current.filter((t) => t !== target.loadingTask);
    }
    setSources((prev) => prev.filter((s) => s.id !== sourceId));
    setPages((prev) => prev.filter((p) => p.sourceId !== sourceId));
  };

  // --- Page-level alignment ---
  const movePage = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
  };

  const reverseAllPages = () => {
    setPages((prev) => [...prev].reverse());
  };

  const duplicatePage = (index: number) => {
    const target = pages[index];
    if (!target) return;
    const copyItem: EditablePageItem = {
      ...target,
      uid: nextUid('dup'),
    };
    setPages((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, copyItem);
      return next;
    });
  };

  const insertBlankPage = () => {
    const blank: EditablePageItem = {
      uid: nextUid('blank'),
      sourceId: '__blank__',
      pageIndex: -1,
      sourceName: 'Blank page',
      isBlank: true,
    };
    setPages((prev) => [...prev, blank]);
  };

  const deletePage = (index: number) => {
    if (pages.length <= 1) return;
    setPages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const resolveOutputFileName = (isProtected: boolean) => {
    const raw = outputName.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'merged';
    const stem = raw.replace(/\.pdf$/i, '');
    return isProtected && !/-protected$/i.test(stem)
      ? `${stem}-protected.pdf`
      : `${stem}.pdf`;
  };

  const handleExport = async (action: 'download' | 'open' | 'share') => {
    if (pages.length === 0) return;

    const wantsPassword =
      (action === 'download' || action === 'share') && protectOpen && password.length > 0;
    if (wantsPassword && password.length < 4) {
      setError('Password must be at least 4 characters (or turn off Password).');
      return;
    }

    setBusy(true);
    setProgressPct(5);
    setProgressLabel('Preparing…');
    setError('');
    setSizeNote('');

    try {
      const sourceIndexMap = new Map(sources.map((s, idx) => [s.id, idx]));
      const mappedItems = pages.map((p) => ({
        sourceIndex: p.isBlank ? -1 : sourceIndexMap.get(p.sourceId) ?? -1,
        pageIndex: p.pageIndex,
        rotationDelta: 0,
        isBlank: p.isBlank,
      }));
      const sourceBuffers = sources.map((s) => s.buffer);
      const sourceProxies = sources.map((s) => s.proxy);
      const outTitle = (outputName.trim() || 'Merged PDF').replace(/\.pdf$/i, '');
      const activePassword = wantsPassword ? password : undefined;

      let bytes: Uint8Array;
      const beforeBytes = totalBytes;

      if (compression === 'lossless') {
        bytes = await buildOrganizedPdf(sourceBuffers, mappedItems, activePassword, {
          useObjectStreams: true,
          title: outTitle,
          onProgress: (label, pct) => {
            setProgressLabel(label);
            setProgressPct(pct);
          },
        });
      } else {
        const result = await buildCompactOrganizedPdf(
          sourceBuffers,
          sourceProxies,
          mappedItems,
          activePassword,
          {
            level: compression,
            title: outTitle,
            onProgress: (label, pct) => {
              setProgressLabel(label);
              setProgressPct(pct);
            },
          }
        );
        bytes = result.bytes;
      }

      const afterLabel = formatFileSize(bytes.byteLength);
      if (beforeBytes > 0 && bytes.byteLength < beforeBytes) {
        const pct = Math.max(1, Math.round((1 - bytes.byteLength / beforeBytes) * 100));
        setSizeNote(
          `Optimized · Saved ${pct}% (${formatFileSize(beforeBytes)} → ${afterLabel})`
        );
      } else {
        setSizeNote(`Ready · ${afterLabel} (${pages.length} pages)`);
      }

      const outName = resolveOutputFileName(Boolean(activePassword));
      if (action === 'open') {
        const safe = new Uint8Array(bytes.byteLength);
        safe.set(bytes);
        const file = new File([safe], outName, { type: 'application/pdf' });
        await onOpenOrganizedFile(file);
        onClose();
      } else if (action === 'share') {
        const safe = new Uint8Array(bytes.byteLength);
        safe.set(bytes);
        const file = new File([safe], outName, { type: 'application/pdf' });
        const result = await sharePdfFile(file, outTitle);
        if (result.status === 'downloaded') {
          setError(result.message);
        }
      } else {
        downloadPdfBytes(bytes, outName);
      }
    } catch {
      setError('Could not build the merged PDF. Try removing any damaged pages.');
    } finally {
      setBusy(false);
      setProgressLabel('');
      setProgressPct(0);
    }
  };

  const miniBtn =
    'inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.09] hover:text-[#1a1a18] disabled:cursor-not-allowed disabled:opacity-25 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.12] dark:hover:text-[#f2f0eb]';

  const toolChip =
    'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#1a1a18]/[0.055] px-3 text-[11.5px] font-medium whitespace-nowrap text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] disabled:cursor-not-allowed disabled:opacity-35 dark:bg-[#f2f0eb]/[0.07] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.14]';

  const compBtn = (mode: PdfCompressionMode) =>
    `inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
      compression === mode
        ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
        : 'bg-transparent text-[#5c5c56] hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.09] dark:hover:text-[#f2f0eb]'
    }`;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Merge and align PDF pages"
      onDragOver={(e) => {
        if (dragIndex !== null || fileDragIndex !== null) return;
        e.preventDefault();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={(e) => {
        if (dragIndex !== null || fileDragIndex !== null) return;
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files?.length) {
          void handleAddPdfFiles(e.dataTransfer.files);
        }
      }}
      className={`fixed inset-0 z-[82] flex flex-col bg-[#f2f0eb]/97 backdrop-blur-xl dark:bg-[#0e1314]/97 ${
        closing ? 'modal-fullscreen-out' : 'modal-fullscreen-in'
      }`}
    >
      <input
        ref={mergeInputRef}
        type="file"
        multiple
        accept="application/pdf,application/x-pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          void handleAddPdfFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#1a1a18]/[0.08] pt-[calc(0.7rem+var(--app-safe-top,0px))] pr-[calc(1rem+var(--app-safe-right,0px))] pb-2.5 pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1.5rem+var(--app-safe-left,0px))] dark:border-[#f2f0eb]/[0.09]">
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
              {sourceProxy ? 'Organize & Merge' : 'Merge PDF'}
            </h2>
            <p className="font-mono-tabular truncate text-[11px] text-[#5c5c56] dark:text-[#a3a199]">
              {pages.length === 0
                ? 'Drop or add PDFs · All pages included automatically'
                : `All ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} ready · ${sources.length} ${sources.length === 1 ? 'file' : 'files'}${totalBytes > 0 ? ` · ${formatFileSize(totalBytes)}` : ''}`}
            </p>
          </div>

          {pages.length > 0 ? (
            <div
              role="tablist"
              aria-label="Merge workspace view"
              className="flex shrink-0 items-center gap-0.5 rounded-full bg-[#1a1a18]/[0.06] p-0.5 dark:bg-[#f2f0eb]/[0.08]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'pages'}
                onClick={() => setViewMode('pages')}
                className={`inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                  viewMode === 'pages'
                    ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
                    : 'text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pages</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'files'}
                onClick={() => setViewMode('files')}
                className={`inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                  viewMode === 'files'
                    ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
                    : 'text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
                }`}
              >
                <Files className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Files ({sources.length})</span>
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => mergeInputRef.current?.click()}
            disabled={addingFiles || busy}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#1a1a18]/[0.08] px-3.5 text-[12px] font-medium whitespace-nowrap text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] disabled:opacity-45 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
          >
            {addingFiles ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Add PDF</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close organizer"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.07] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.13] disabled:opacity-40 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.18]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Live Progress Bar */}
      {busy && progressLabel ? (
        <div className="relative shrink-0 overflow-hidden bg-[#0f766e]/[0.09] px-4 py-1.5 text-center dark:bg-[#7ee7df]/[0.1]">
          <div
            aria-hidden="true"
            style={{ transform: `scaleX(${Math.max(0.05, progressPct / 100)})` }}
            className="absolute inset-y-0 left-0 w-full origin-left bg-[#0f766e]/15 transition-transform duration-200 dark:bg-[#7ee7df]/18"
          />
          <p className="relative font-mono-tabular text-[11.5px] font-medium text-[#0f766e] dark:text-[#7ee7df]">
            {progressLabel} · {progressPct}%
          </p>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="shrink-0 bg-[#b91c1c]/[0.08] px-4 py-2 text-center text-[12px] font-medium text-[#b91c1c] dark:bg-[#f87171]/[0.12] dark:text-[#f87171]"
        >
          {error}
        </div>
      ) : sizeNote ? (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 bg-[#0f766e]/[0.08] px-4 py-1.5 text-center font-mono-tabular text-[11.5px] font-medium text-[#0f766e] dark:bg-[#7ee7df]/[0.12] dark:text-[#7ee7df]"
        >
          {sizeNote}
        </div>
      ) : null}

      {/* Clean Alignment Bar */}
      {pages.length > 0 && viewMode === 'pages' ? (
        <div className="flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[#1a1a18]/[0.06] py-2 pr-[calc(1rem+var(--app-safe-right,0px))] pl-[calc(1rem+var(--app-safe-left,0px))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:pr-[calc(1.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1.5rem+var(--app-safe-left,0px))] dark:border-[#f2f0eb]/[0.06]">
          <p className="shrink-0 text-[11.5px] font-medium whitespace-nowrap text-[#5c5c56] dark:text-[#a3a199]">
            Drag, use arrows, or type a page number to align order
          </p>

          <div className="flex shrink-0 items-center gap-1.5">
            {sources.length > 1 ? (
              <button
                type="button"
                onClick={alignByFileOrder}
                title="Group pages neatly in file order"
                className={toolChip}
              >
                <Files className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Align by file</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={reverseAllPages}
              title="Reverse page order"
              className={toolChip}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reverse</span>
            </button>
            <button
              type="button"
              onClick={resetPageAlignment}
              disabled={!isAlignmentChanged}
              title="Reset page alignment to original order"
              className={toolChip}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={insertBlankPage}
              title="Insert blank separator page"
              className={toolChip}
            >
              <PlusSquare className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#7ee7df]" aria-hidden="true" />
              <span>Blank</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Content Stage */}
      <div className="relative min-h-0 flex-1 overflow-y-auto py-5 pr-[calc(1rem+var(--app-safe-right,0px))] pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1.5rem+var(--app-safe-left,0px))]">
        {isDragOver ? (
          <div className="pointer-events-none absolute inset-4 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-[#0f766e] bg-[#0f766e]/[0.08] backdrop-blur-sm dark:border-[#7ee7df] dark:bg-[#7ee7df]/[0.1]">
            <div className="text-center">
              <FileStack className="mx-auto mb-2 h-8 w-8 text-[#0f766e] dark:text-[#7ee7df]" />
              <p className="text-[15px] font-semibold text-[#0f766e] dark:text-[#7ee7df]">
                Drop PDF files to merge
              </p>
            </div>
          </div>
        ) : null}

        {pages.length === 0 ? (
          <div className="mx-auto flex h-full min-h-[280px] max-w-md flex-col items-center justify-center rounded-3xl bg-[#1a1a18]/[0.035] px-6 py-12 text-center dark:bg-[#f2f0eb]/[0.04]">
            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f43f5e] to-[#be123c] text-white shadow-[0_8px_22px_rgba(225,29,72,0.3)]">
              <FileStack className="h-7 w-7" aria-hidden="true" />
            </span>
            <h3 className="text-[15.5px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
              Drop or select PDFs to merge
            </h3>
            <p className="mt-1.5 max-w-xs text-[12.5px] leading-relaxed text-[#5c5c56] dark:text-[#a3a199]">
              Every page is included automatically on import. Drag pages or type their position to align them, then merge 100% offline.
            </p>
            <button
              type="button"
              onClick={() => mergeInputRef.current?.click()}
              disabled={addingFiles}
              className="mt-5 inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#1a1a18] px-5 text-[13px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50 dark:bg-[#7ee7df] dark:text-[#041416]"
            >
              {addingFiles ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{addingFiles ? 'Loading PDFs…' : 'Choose PDF Files'}</span>
            </button>
          </div>
        ) : viewMode === 'files' ? (
          /* Fast File-Level Organizer View */
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-1">
              <p className="text-[12px] font-medium text-[#5c5c56] dark:text-[#a3a199]">
                Drag or move whole PDF files to align their order
              </p>
              {sources.length > 1 ? (
                <button type="button" onClick={sortSourcesAlpha} className={toolChip}>
                  <ArrowDownAZ className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sort A–Z</span>
                </button>
              ) : null}
            </div>

            {sources.map((src, idx) => {
              const pageCount = pages.filter((p) => p.sourceId === src.id).length;
              const isFileDropTarget = fileDragOverIndex === idx && fileDragIndex !== null && fileDragIndex !== idx;
              return (
                <div
                  key={src.id}
                  draggable
                  onDragStart={() => setFileDragIndex(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (fileDragIndex !== null && fileDragOverIndex !== idx) {
                      setFileDragOverIndex(idx);
                    }
                  }}
                  onDrop={() => {
                    if (fileDragIndex !== null && fileDragIndex !== idx) {
                      moveSource(fileDragIndex, idx);
                    }
                    setFileDragIndex(null);
                    setFileDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setFileDragIndex(null);
                    setFileDragOverIndex(null);
                  }}
                  className={`flex items-center justify-between gap-3 rounded-2xl bg-[#1a1a18]/[0.045] px-3.5 py-3 transition-all dark:bg-[#f2f0eb]/[0.055] ${
                    isFileDropTarget
                      ? 'ring-2 ring-[#0f766e] dark:ring-[#7ee7df]'
                      : ''
                  } ${fileDragIndex === idx ? 'opacity-50' : ''}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: src.color }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono-tabular text-[12px] font-semibold text-white"
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
                        {src.name}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-[#5c5c56] dark:text-[#a3a199]">
                        {pageCount} {pageCount === 1 ? 'page' : 'pages'} ·{' '}
                        {formatFileSize(src.buffer.byteLength)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveSource(idx, idx - 1)}
                      disabled={idx === 0}
                      aria-label={`Move ${src.name} up`}
                      className={miniBtn}
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSource(idx, idx + 1)}
                      disabled={idx === sources.length - 1}
                      aria-label={`Move ${src.name} down`}
                      className={miniBtn}
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSource(src.id)}
                      aria-label={`Remove ${src.name}`}
                      className={`${miniBtn} hover:bg-[#b91c1c]/[0.12] hover:text-[#b91c1c] dark:hover:bg-[#f87171]/[0.16] dark:hover:text-[#f87171]`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Visual Thumbnail Pages Grid — all pages included & ready to align */
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {pages.map((item, idx) => {
              const src = item.isBlank ? null : sourceMap.get(item.sourceId);
              if (!item.isBlank && !src) return null;
              const isDropTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

              return (
                <div
                  key={item.uid}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragIndex !== null && dragOverIndex !== idx) {
                      setDragOverIndex(idx);
                    }
                  }}
                  onDrop={() => {
                    if (dragIndex !== null && dragIndex !== idx) {
                      movePage(dragIndex, idx);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`relative flex flex-col gap-1.5 rounded-2xl bg-[#1a1a18]/[0.04] p-2 transition-all dark:bg-[#f2f0eb]/[0.05] ${
                    isDropTarget
                      ? 'ring-2 ring-[#0f766e] scale-[1.02] dark:ring-[#7ee7df]'
                      : ''
                  } ${dragIndex === idx ? 'scale-[0.96] opacity-50' : ''}`}
                >
                  <div className="relative cursor-grab rounded-xl active:cursor-grabbing">
                    {item.isBlank ? (
                      <div className="flex aspect-[3/4] w-full flex-col items-center justify-center rounded-xl border border-dashed border-[#1a1a18]/20 bg-white text-[#5c5c56] dark:border-white/20 dark:bg-[#1a2022] dark:text-[#a3a199]">
                        <PlusSquare className="mb-1 h-5 w-5 opacity-60" aria-hidden="true" />
                        <span className="text-[10.5px] font-medium">Blank</span>
                      </div>
                    ) : src ? (
                      <OrganizeThumb
                        proxy={src.proxy}
                        pageNumber={item.pageIndex + 1}
                      />
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-1 px-0.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      {src ? (
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: src.color }}
                          className="h-2 w-2 shrink-0 rounded-full"
                        />
                      ) : null}
                      <span className="truncate text-[10.5px] text-[#5c5c56] dark:text-[#a3a199]">
                        {item.isBlank
                          ? 'Blank divider'
                          : sources.length > 1
                            ? item.sourceName
                            : `Page ${item.pageIndex + 1}`}
                      </span>
                    </span>
                  </div>

                  {/* Page Alignment & Quick Actions */}
                  <div className="flex items-center justify-between gap-0.5 rounded-xl bg-[#1a1a18]/[0.045] px-0.5 py-0.5 dark:bg-[#f2f0eb]/[0.06]">
                    <button
                      type="button"
                      onClick={() => movePage(idx, idx - 1)}
                      disabled={idx === 0}
                      aria-label={`Move page ${idx + 1} earlier`}
                      title="Move left"
                      className={miniBtn}
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <PagePositionInput
                      index={idx}
                      total={pages.length}
                      onMoveTo={(target) => movePage(idx, target)}
                    />

                    <button
                      type="button"
                      onClick={() => movePage(idx, idx + 1)}
                      disabled={idx === pages.length - 1}
                      aria-label={`Move page ${idx + 1} later`}
                      title="Move right"
                      className={miniBtn}
                    >
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => duplicatePage(idx)}
                      aria-label={`Duplicate page ${idx + 1}`}
                      title="Duplicate page"
                      className={miniBtn}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => deletePage(idx)}
                      disabled={pages.length <= 1}
                      aria-label={`Remove page ${idx + 1}`}
                      title="Remove page"
                      className={`${miniBtn} hover:bg-[#b91c1c]/[0.12] hover:text-[#b91c1c] dark:hover:bg-[#f87171]/[0.16] dark:hover:text-[#f87171]`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Export & Compression Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-[#1a1a18]/[0.08] bg-[#fbfaf7]/96 pt-3 pr-[calc(1rem+var(--app-safe-right,0px))] pb-[calc(0.75rem+var(--app-safe-bottom,0px))] pl-[calc(1rem+var(--app-safe-left,0px))] backdrop-blur-xl sm:pr-[calc(1.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1.5rem+var(--app-safe-left,0px))] dark:border-[#f2f0eb]/[0.09] dark:bg-[#121719]/96">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={outputName}
            onChange={(e) => setOutputName(e.target.value)}
            placeholder="Output name"
            aria-label="Merged PDF file name"
            className="h-9 w-36 rounded-xl bg-[#1a1a18]/[0.06] px-3 text-[12px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 sm:w-44 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#7ee7df]/45"
          />

          <div
            role="group"
            aria-label="Compression efficiency"
            className="flex items-center gap-0.5 rounded-xl bg-[#1a1a18]/[0.05] p-0.5 dark:bg-[#f2f0eb]/[0.06]"
          >
            <button
              type="button"
              onClick={() => setCompression('lossless')}
              title="Batched lossless merge keeping sharp vector text"
              className={compBtn('lossless')}
            >
              Lossless
            </button>
            <button
              type="button"
              onClick={() => setCompression('balanced')}
              title="Smaller size (~140 DPI) with crisp readable text"
              className={compBtn('balanced')}
            >
              Balanced
            </button>
            <button
              type="button"
              onClick={() => setCompression('extreme')}
              title="Maximum size reduction (~100 DPI) for email & messaging"
              className={compBtn('extreme')}
            >
              Max
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setProtectOpen((prev) => !prev);
              setError('');
            }}
            aria-pressed={protectOpen}
            className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
              protectOpen
                ? 'bg-[#1a1a18]/[0.12] text-[#1a1a18] dark:bg-[#7ee7df]/20 dark:text-[#7ee7df]'
                : 'bg-[#1a1a18]/[0.05] text-[#5c5c56] hover:bg-[#1a1a18]/[0.09] hover:text-[#1a1a18] dark:bg-[#f2f0eb]/[0.07] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
            }`}
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Password</span>
          </button>

          {protectOpen ? (
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="AES-256 password (min 4)"
                aria-label="Password for merged PDF"
                className="h-9 w-44 rounded-xl bg-[#1a1a18]/[0.06] pr-8 pl-3 text-[12px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 sm:w-48 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#7ee7df]/45"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-1 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]"
              >
                {showPassword ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExport('share')}
            disabled={busy || pages.length === 0}
            aria-label="Share merged PDF to apps"
            title="Share to apps"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.08] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] disabled:opacity-45 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => void handleExport('open')}
            disabled={busy || pages.length === 0}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1a1a18]/[0.08] px-3.5 text-[12.5px] font-medium whitespace-nowrap text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] disabled:opacity-45 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Copy</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExport('download')}
            disabled={busy || pages.length === 0}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1a1a18] px-4 text-[12.5px] font-semibold whitespace-nowrap text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50 dark:bg-[#7ee7df] dark:text-[#041416]"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {busy
                ? `${progressPct || 0}%`
                : protectOpen && password.length >= 4
                  ? 'Download Locked'
                  : 'Download'}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
