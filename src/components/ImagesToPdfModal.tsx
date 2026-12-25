import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Crop,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Lock,
  Maximize2,
  RotateCw,
  ScanLine,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { autoCropImageFile, type DocumentQuad } from '../lib/autoCrop';
import {
  buildImagesToPdf,
  downloadPdfBytes,
  type ExportStampOptions,
  type ImagePageSize,
  type PageNumberFormat,
  type PageNumberPosition,
} from '../lib/exportPdf';
import { sharePdfFile } from '../lib/sharePdf';
import {
  DEFAULT_SCAN_ADJUSTMENTS,
  getNextScanFilter,
  getScanFilterCss,
  getScanFilterLabel,
  hasScanAdjustments,
  processImageWithScanFilter,
  SCAN_FILTER_OPTIONS,
  type ScanAdjustments,
  type ScanFilter,
} from '../lib/scanFilters';
import { useModalTransition } from '../lib/useModalTransition';
import { DocumentScannerPane } from './DocumentScannerPane';
import { ManualCropModal } from './ManualCropModal';

export type ImagesToPdfMode = 'images' | 'scan';

interface ImageEntry {
  id: string;
  file: File;
  originalFile: File;
  previewUrl: string;
  originalPreviewUrl?: string;
  rotationDelta: number;
  filter: ScanFilter;
  adjustments: ScanAdjustments;
  cropped: boolean;
  cropQuad?: DocumentQuad | null;
  cropping?: boolean;
}

interface ImagesToPdfModalProps {
  open: boolean;
  initialMode?: ImagesToPdfMode;
  onOpenGeneratedPdf: (file: File) => Promise<void>;
  onClose: () => void;
}

const MARGIN_OPTIONS = [
  { label: 'None', value: 0 },
  { label: 'Small', value: 24 },
  { label: 'Wide', value: 48 },
] as const;

const SIZE_OPTIONS: ReadonlyArray<{ id: ImagePageSize; label: string }> = [
  { id: 'auto', label: 'Auto fit' },
  { id: 'a4', label: 'A4' },
  { id: 'letter', label: 'Letter' },
];

type ExportQuality = 'high' | 'compact';

const SCAN_FILTER_PREF_KEY = 'still-sheet-scanner-filter-v1';
const SCAN_AUTOCROP_PREF_KEY = 'still-sheet-scanner-autocrop-v1';
const QUICK_WATERMARK_PRESETS = ['CONFIDENTIAL', 'DRAFT', 'COPY', 'FINAL'] as const;

function readStoredScanFilter(fallback: ScanFilter): ScanFilter {
  try {
    const raw = window.localStorage.getItem(SCAN_FILTER_PREF_KEY) as ScanFilter | null;
    if (raw && SCAN_FILTER_OPTIONS.some((opt) => opt.id === raw)) return raw;
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

function readStoredAutoCrop(): boolean {
  try {
    const raw = window.localStorage.getItem(SCAN_AUTOCROP_PREF_KEY);
    return raw === '0' ? false : true;
  } catch {
    return true;
  }
}

export function ImagesToPdfModal({
  open,
  initialMode = 'images',
  onOpenGeneratedPdf,
  onClose,
}: ImagesToPdfModalProps) {
  const { mounted, closing } = useModalTransition(open);
  const [mode, setMode] = useState<ImagesToPdfMode>(initialMode);
  const [scanFilter, setScanFilter] = useState<ScanFilter>(() =>
    readStoredScanFilter(initialMode === 'scan' ? 'magic' : 'original')
  );
  const [autoCrop, setAutoCrop] = useState<boolean>(() => readStoredAutoCrop());
  const [images, setImages] = useState<ImageEntry[]>([]);
  const [pageSize, setPageSize] = useState<ImagePageSize>('auto');
  const [margin, setMargin] = useState<number>(24);
  const [quality, setQuality] = useState<ExportQuality>('high');
  const [outputName, setOutputName] = useState(initialMode === 'scan' ? 'scan' : 'images');
  const [protectOpen, setProtectOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [stampOpen, setStampOpen] = useState(false);
  const [stampPageNumbers, setStampPageNumbers] = useState(false);
  const [stampPosition, setStampPosition] = useState<PageNumberPosition>('bottom-center');
  const [stampFormat, setStampFormat] = useState<PageNumberFormat>('label-page-of-total');
  const [stampSkipCover, setStampSkipCover] = useState(false);
  const [stampWatermark, setStampWatermark] = useState('');
  const [stampDiagonal, setStampDiagonal] = useState(true);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [batchLabel, setBatchLabel] = useState('');
  const [error, setError] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [comparingOriginal, setComparingOriginal] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const imagesRef = useRef<ImageEntry[]>(images);
  const swipeStartXRef = useRef<number | null>(null);
  const confirmClearTimerRef = useRef<number | null>(null);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const stampPopoverRef = useRef<HTMLDivElement | null>(null);
  imagesRef.current = images;

  const revokeEntryUrls = (entry: ImageEntry) => {
    URL.revokeObjectURL(entry.previewUrl);
    if (entry.originalPreviewUrl) {
      URL.revokeObjectURL(entry.originalPreviewUrl);
    }
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(SCAN_FILTER_PREF_KEY, scanFilter);
    } catch {
      // Ignore storage errors
    }
  }, [scanFilter]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SCAN_AUTOCROP_PREF_KEY, autoCrop ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [autoCrop]);

  useEffect(() => {
    if (!filterMenuOpen && !stampOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (filterMenuOpen && filterMenuRef.current && !filterMenuRef.current.contains(target)) {
        setFilterMenuOpen(false);
      }
      if (stampOpen && stampPopoverRef.current && !stampPopoverRef.current.contains(target)) {
        setStampOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [filterMenuOpen, stampOpen]);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setOutputName(initialMode === 'scan' ? 'scan' : 'images');
      if (initialMode === 'scan') {
        setScanFilter(readStoredScanFilter('magic'));
      }
      setAutoCrop(readStoredAutoCrop());
      setQuality('high');
      setError('');
      setBusy(false);
      setBatchLabel('');
      setDragIndex(null);
      setDragOverIndex(null);
      setConfirmClear(false);
      setSelectMode(false);
      setSelectedIds(new Set());
      setFilterMenuOpen(false);
      setStampOpen(false);
    } else if (!mounted) {
      for (const item of imagesRef.current) {
        revokeEntryUrls(item);
      }
      setImages([]);
      setProtectOpen(false);
      setPassword('');
      setShowPassword(false);
      setStampOpen(false);
      setStampPageNumbers(false);
      setStampWatermark('');
      setStampSkipCover(false);
      setFilterMenuOpen(false);
      setSelectMode(false);
      setSelectedIds(new Set());
      setError('');
      setBusy(false);
      setBatchLabel('');
      setDragIndex(null);
      setDragOverIndex(null);
      setPreviewIndex(null);
      setCropIndex(null);
      setAdjustOpen(false);
      setComparingOriginal(false);
      setConfirmClear(false);
      setOutputName('images');
    }
  }, [initialMode, mounted, open]);

  useEffect(() => {
    return () => {
      for (const item of imagesRef.current) {
        revokeEntryUrls(item);
      }
      if (confirmClearTimerRef.current !== null) {
        window.clearTimeout(confirmClearTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setComparingOriginal(false);
  }, [previewIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (cropIndex !== null) return;
      if (previewIndex !== null) {
        if (e.key === 'Escape') {
          e.stopPropagation();
          if (adjustOpen) {
            setAdjustOpen(false);
          } else {
            setPreviewIndex(null);
          }
        } else if (e.key === 'ArrowLeft') {
          setPreviewIndex((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
        } else if (e.key === 'ArrowRight') {
          setPreviewIndex((prev) =>
            prev !== null ? Math.min(imagesRef.current.length - 1, prev + 1) : null
          );
        }
        return;
      }
      if (e.key === 'Escape' && !busy) {
        if (filterMenuOpen) {
          setFilterMenuOpen(false);
        } else if (stampOpen) {
          setStampOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adjustOpen, busy, cropIndex, filterMenuOpen, onClose, open, previewIndex, stampOpen]);

  const handleAddImages = useCallback(
    async (
      fileList: FileList | null,
      filter: ScanFilter = 'original',
      shouldAutoCrop = false
    ) => {
      if (!fileList || fileList.length === 0) return;
      setError('');
      const validFiles = Array.from(fileList).filter(
        (file) =>
          file.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)
      );
      if (validFiles.length === 0) {
        setError('Select PNG, JPG, or WebP image files.');
        return;
      }

      if (shouldAutoCrop) {
        setBusy(true);
        setBatchLabel(`Preparing ${validFiles.length}…`);
      }
      try {
        const next: ImageEntry[] = [];
        for (const originalFile of validFiles) {
          let activeFile = originalFile;
          let didCrop = false;
          let cropQuad: DocumentQuad | null = null;
          if (shouldAutoCrop) {
            try {
              const result = await autoCropImageFile(originalFile);
              activeFile = result.file;
              didCrop = result.cropped;
              cropQuad = result.quad;
            } catch {
              // Keep original image on unexpected crop failure
            }
          }
          next.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file: activeFile,
            originalFile,
            previewUrl: URL.createObjectURL(activeFile),
            rotationDelta: 0,
            filter,
            adjustments: { ...DEFAULT_SCAN_ADJUSTMENTS },
            cropped: didCrop,
            cropQuad,
          });
        }
        setImages((prev) => [...prev, ...next]);
      } finally {
        if (shouldAutoCrop) {
          setBusy(false);
          setBatchLabel('');
        }
      }
    },
    []
  );

  const handleCaptureFile = useCallback(
    (
      file: File,
      filter: ScanFilter,
      originalFile?: File,
      cropped = false,
      cropQuad: DocumentQuad | null = null
    ) => {
      setError('');
      setImages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          originalFile: originalFile ?? file,
          previewUrl: URL.createObjectURL(file),
          rotationDelta: 0,
          filter,
          adjustments: { ...DEFAULT_SCAN_ADJUSTMENTS },
          cropped,
          cropQuad,
        },
      ]);
    },
    []
  );

  if (!mounted) return null;

  const hasSelectedTargets = selectMode && selectedIds.size > 0;
  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === images.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(images.map((item) => item.id)));
    }
  };

  const moveImage = (from: number, to: number) => {
    if (to < 0 || to >= images.length || from === to) return;
    setImages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
  };

  const rotateImage = (index: number) => {
    setImages((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, rotationDelta: (item.rotationDelta + 90) % 360 } : item
      )
    );
  };

  const rotateTargetImages = () => {
    setImages((prev) =>
      prev.map((item) =>
        !hasSelectedTargets || selectedIds.has(item.id)
          ? { ...item, rotationDelta: (item.rotationDelta + 90) % 360 }
          : item
      )
    );
  };

  const deleteSelectedImages = () => {
    if (!hasSelectedTargets) return;
    setImages((prev) => {
      const kept: ImageEntry[] = [];
      for (const item of prev) {
        if (selectedIds.has(item.id)) {
          revokeEntryUrls(item);
        } else {
          kept.push(item);
        }
      }
      return kept;
    });
    setSelectedIds(new Set());
    setSelectMode(false);
    setPreviewIndex(null);
    setCropIndex(null);
  };

  const reverseAllImages = () => {
    setImages((prev) => [...prev].reverse());
  };

  const cycleImageFilter = (index: number) => {
    setImages((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, filter: getNextScanFilter(item.filter) } : item
      )
    );
  };

  const applyFilterToTargets = (filter: ScanFilter) => {
    setImages((prev) =>
      prev.map((item) =>
        !hasSelectedTargets || selectedIds.has(item.id) ? { ...item, filter } : item
      )
    );
    setFilterMenuOpen(false);
  };

  const updateAdjustments = (index: number, patch: Partial<ScanAdjustments>) => {
    setImages((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? { ...item, adjustments: { ...item.adjustments, ...patch } }
          : item
      )
    );
  };

  const applyAdjustmentsToAll = (adj: ScanAdjustments) => {
    setImages((prev) => prev.map((item) => ({ ...item, adjustments: { ...adj } })));
  };

  const revertCropForImage = (id: string) => {
    setImages((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextUrl = URL.createObjectURL(item.originalFile);
        URL.revokeObjectURL(item.previewUrl);
        return {
          ...item,
          file: item.originalFile,
          previewUrl: nextUrl,
          cropped: false,
          cropQuad: null,
          cropping: false,
        };
      })
    );
  };

  const applyManualCropForImage = (id: string, croppedFile: File, quad: DocumentQuad) => {
    setError('');
    setImages((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextUrl = URL.createObjectURL(croppedFile);
        URL.revokeObjectURL(item.previewUrl);
        return {
          ...item,
          file: croppedFile,
          previewUrl: nextUrl,
          cropped: true,
          cropQuad: quad,
          cropping: false,
        };
      })
    );
  };

  const toggleAutoCropForImage = async (index: number) => {
    const target = images[index];
    if (!target || target.cropping) return;
    setError('');

    if (target.cropped) {
      revertCropForImage(target.id);
      return;
    }

    setImages((prev) =>
      prev.map((item) => (item.id === target.id ? { ...item, cropping: true } : item))
    );

    try {
      const result = await autoCropImageFile(target.originalFile);
      if (!result.cropped) {
        setError('Could not find clear paper edges on that page.');
        setImages((prev) =>
          prev.map((item) => (item.id === target.id ? { ...item, cropping: false } : item))
        );
        return;
      }
      const nextUrl = URL.createObjectURL(result.file);
      setImages((prev) =>
        prev.map((item) => {
          if (item.id !== target.id) return item;
          URL.revokeObjectURL(item.previewUrl);
          return {
            ...item,
            file: result.file,
            previewUrl: nextUrl,
            cropped: true,
            cropQuad: result.quad,
            cropping: false,
          };
        })
      );
    } catch {
      setError('Auto-crop failed on that image.');
      setImages((prev) =>
        prev.map((item) => (item.id === target.id ? { ...item, cropping: false } : item))
      );
    }
  };

  const handleBatchAutoCrop = async () => {
    const targets = images.filter((item) => !item.cropped);
    if (targets.length === 0 || busy) return;
    setBusy(true);
    setError('');
    let croppedCount = 0;
    try {
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        setBatchLabel(`Cropping ${i + 1}/${targets.length}…`);
        try {
          const result = await autoCropImageFile(target.originalFile);
          if (result.cropped) {
            croppedCount += 1;
            const nextUrl = URL.createObjectURL(result.file);
            setImages((prev) =>
              prev.map((item) => {
                if (item.id !== target.id) return item;
                URL.revokeObjectURL(item.previewUrl);
                return {
                  ...item,
                  file: result.file,
                  previewUrl: nextUrl,
                  cropped: true,
                  cropQuad: result.quad,
                };
              })
            );
          }
        } catch {
          // Skip failing page and continue batch
        }
      }
      if (croppedCount === 0) {
        setError('No clear paper edges detected on the uncropped pages.');
      }
    } finally {
      setBusy(false);
      setBatchLabel('');
    }
  };

  const removeImage = (index: number) => {
    setImages((prev) => {
      const target = prev[index];
      if (target) {
        revokeEntryUrls(target);
        setSelectedIds((sel) => {
          if (!sel.has(target.id)) return sel;
          const nextSel = new Set(sel);
          nextSel.delete(target.id);
          return nextSel;
        });
      }
      const next = prev.filter((_, idx) => idx !== index);
      setPreviewIndex((current) => {
        if (current === null) return null;
        if (next.length === 0) return null;
        if (current >= next.length) return next.length - 1;
        return current;
      });
      setCropIndex((current) => {
        if (current === null) return null;
        if (current === index) return null;
        if (current > index) return current - 1;
        return current;
      });
      return next;
    });
  };

  const handleClearAll = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (confirmClearTimerRef.current !== null) {
        window.clearTimeout(confirmClearTimerRef.current);
      }
      confirmClearTimerRef.current = window.setTimeout(() => {
        setConfirmClear(false);
        confirmClearTimerRef.current = null;
      }, 3000);
      return;
    }
    for (const item of images) {
      revokeEntryUrls(item);
    }
    setImages([]);
    setPreviewIndex(null);
    setCropIndex(null);
    setAdjustOpen(false);
    setConfirmClear(false);
  };

  const ensureOriginalPreviewUrl = (entry: ImageEntry): string => {
    if (entry.originalPreviewUrl) return entry.originalPreviewUrl;
    const url = URL.createObjectURL(entry.originalFile);
    setImages((prev) =>
      prev.map((item) => (item.id === entry.id ? { ...item, originalPreviewUrl: url } : item))
    );
    return url;
  };

  const resolveFileName = (isProtected = false) => {
    const fallback = mode === 'scan' ? 'scan' : 'images';
    const raw = outputName.trim().replace(/[\\/:*?"<>|]+/g, '-') || fallback;
    const base = raw.replace(/\.pdf$/i, '');
    return isProtected && !/-protected$/i.test(base)
      ? `${base}-protected.pdf`
      : `${base}.pdf`;
  };

  const handleBuild = async (action: 'open' | 'download' | 'share') => {
    if (images.length === 0) return;
    const wantsPassword = protectOpen && password.length > 0;
    if (wantsPassword && password.length < 4) {
      setError('Password must be at least 4 characters (or turn off Password).');
      return;
    }
    setBusy(true);
    setBatchLabel('Building PDF…');
    setError('');
    try {
      const exportOpts =
        quality === 'compact'
          ? { maxDim: 1400, jpegQuality: 0.72 }
          : { maxDim: 2200, jpegQuality: 0.9 };

      const preparedItems = await Promise.all(
        images.map(async (item) => ({
          file: await processImageWithScanFilter(item.file, item.filter, {
            adjustments: item.adjustments,
            ...exportOpts,
          }),
          rotationDelta: item.rotationDelta,
        }))
      );
      const activePassword =
        (action === 'download' || action === 'share') && wantsPassword ? password : undefined;
      const trimmedWm = stampWatermark.trim();
      const activeStamps: ExportStampOptions | undefined =
        stampPageNumbers || trimmedWm
          ? {
              pageNumbers: stampPageNumbers
                ? {
                    enabled: true,
                    position: stampPosition,
                    format: stampFormat,
                    skipFirstPage: stampSkipCover,
                  }
                : undefined,
              watermark: trimmedWm
                ? {
                    text: trimmedWm,
                    opacity: 0.16,
                    diagonal: stampDiagonal,
                  }
                : undefined,
            }
          : undefined;
      const bytes = await buildImagesToPdf(preparedItems, {
        pageSize,
        margin,
        password: activePassword,
        stamps: activeStamps,
      });
      const outName = resolveFileName(Boolean(activePassword));
      if (action === 'open') {
        const safe = new Uint8Array(bytes.byteLength);
        safe.set(bytes);
        const file = new File([safe], outName, { type: 'application/pdf' });
        await onOpenGeneratedPdf(file);
        onClose();
      } else if (action === 'share') {
        const safe = new Uint8Array(bytes.byteLength);
        safe.set(bytes);
        const file = new File([safe], outName, { type: 'application/pdf' });
        const result = await sharePdfFile(file, outName.replace(/\.pdf$/i, ''));
        if (result.status === 'downloaded') {
          setError(result.message);
        }
      } else {
        downloadPdfBytes(bytes, outName);
      }
    } catch {
      setError('Could not convert one of the images. Try PNG or JPG files.');
    } finally {
      setBusy(false);
      setBatchLabel('');
    }
  };

  const isScanMode = mode === 'scan';
  const lastImage = images.length > 0 ? images[images.length - 1] : null;
  const prevImage = images.length > 1 ? images[images.length - 2] : null;
  const uncroppedCount = images.filter((i) => !i.cropped).length;

  const miniBtn =
    'inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.09] hover:text-[#1a1a18] disabled:cursor-not-allowed disabled:opacity-25 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.12] dark:hover:text-[#f2f0eb]';

  const pillBtnBase =
    'inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors';

  const pillActive =
    'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#051517]';

  const pillIdle =
    'bg-transparent text-[#5c5c56] hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.09] dark:hover:text-[#f2f0eb]';

  const batchBtn =
    'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#1a1a18]/[0.06] px-3 text-[11.5px] font-medium whitespace-nowrap text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.12] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.15]';

  const hasActiveStamp = stampPageNumbers || stampWatermark.trim().length > 0;
  const totalMb = images.reduce((sum, item) => sum + item.file.size, 0) / (1024 * 1024);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isScanMode ? 'Scan document to PDF' : 'Convert images to PDF'}
      className={`fixed inset-0 z-[84] flex flex-col backdrop-blur-xl transition-colors duration-200 ${
        closing ? 'modal-fullscreen-out' : 'modal-fullscreen-in'
      } ${
        isScanMode
          ? 'bg-[#060a0b] text-[#f2f0eb]'
          : 'bg-[#f2f0eb]/97 text-[#1a1a18] dark:bg-[#0e1314]/97 dark:text-[#f2f0eb]'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          void handleAddImages(e.target.files, 'original', false);
          e.target.value = '';
        }}
      />

      {/* Header */}
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b px-4 pt-[calc(0.65rem+var(--app-safe-top,0px))] pb-2.5 sm:px-6 ${
          isScanMode
            ? 'border-white/[0.08] bg-[#0b1113]'
            : 'border-[#1a1a18]/[0.08] dark:border-[#f2f0eb]/[0.08]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-[15.5px] font-semibold">
              {isScanMode ? 'Scanner' : 'Review Pages'}
            </h2>
            <p
              className={`font-mono-tabular hidden truncate text-[11px] sm:block ${
                isScanMode ? 'text-white/60' : 'text-[#5c5c56] dark:text-[#a3a199]'
              }`}
            >
              {images.length === 0
                ? isScanMode
                  ? 'Edge detection · ID stitching · 100% offline'
                  : 'Combine JPG, PNG, or WebP images offline'
                : `${images.length} ${images.length === 1 ? 'page' : 'pages'} ready · Drag to reorder`}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Create PDF mode"
            className={`flex shrink-0 items-center gap-0.5 rounded-full p-0.5 ${
              isScanMode
                ? 'bg-white/[0.08]'
                : 'bg-[#1a1a18]/[0.06] dark:bg-[#f2f0eb]/[0.08]'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'scan'}
              onClick={() => setMode('scan')}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                mode === 'scan'
                  ? 'bg-[#7ee7df] text-[#051517]'
                  : isScanMode
                    ? 'text-white/75 hover:text-white'
                    : 'text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
              }`}
            >
              <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Scan</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'images'}
              onClick={() => setMode('images')}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                mode === 'images'
                  ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#051517]'
                  : isScanMode
                    ? 'text-white/75 hover:text-white'
                    : 'text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
              }`}
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Review{images.length > 0 ? ` (${images.length})` : ''}</span>
            </button>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!isScanMode ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#1a1a18]/[0.08] px-3.5 text-[12px] font-medium whitespace-nowrap text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] disabled:opacity-45 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Add Pages</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors disabled:opacity-40 ${
              isScanMode
                ? 'bg-white/[0.1] text-white hover:bg-white/[0.18]'
                : 'bg-[#1a1a18]/[0.07] text-[#1a1a18] hover:bg-[#1a1a18]/[0.13] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.18]'
            }`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="shrink-0 bg-[#b91c1c]/[0.12] px-4 py-2 text-center text-[12px] font-medium text-[#fca5a5] dark:bg-[#f87171]/[0.14] dark:text-[#fca5a5]"
        >
          <span className={isScanMode ? 'text-[#fca5a5]' : 'text-[#b91c1c] dark:text-[#fca5a5]'}>
            {error}
          </span>
        </div>
      ) : null}

      {/* Main Content */}
      {isScanMode ? (
        <DocumentScannerPane
          capturedCount={images.length}
          lastPreviewUrl={lastImage?.previewUrl ?? null}
          prevPreviewUrl={prevImage?.previewUrl ?? null}
          lastPreviewFilter={lastImage?.filter ?? 'original'}
          batchItems={images}
          filter={scanFilter}
          autoCrop={autoCrop}
          onChangeFilter={setScanFilter}
          onToggleAutoCrop={() => setAutoCrop((prev) => !prev)}
          onCaptureFile={handleCaptureFile}
          onPickFallbackFiles={(files, activeFilter, shouldCrop) => {
            void handleAddImages(files, activeFilter, shouldCrop).then(() => {
              if (files && files.length > 0) {
                setMode('images');
              }
            });
          }}
          onReviewPages={() => setMode('images')}
          onRemovePage={removeImage}
          onPreviewPage={(idx) => {
            setMode('images');
            setPreviewIndex(idx);
          }}
          onUndoLast={() => {
            if (images.length > 0) {
              removeImage(images.length - 1);
            }
          }}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Batch Tools Strip */}
          {images.length > 0 ? (
            <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#1a1a18]/[0.06] px-4 py-2.5 sm:px-6 dark:border-[#f2f0eb]/[0.06]">
              <div className="flex flex-wrap items-center gap-1.5">
                {images.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode((prev) => {
                        if (prev) setSelectedIds(new Set());
                        return !prev;
                      });
                    }}
                    aria-pressed={selectMode}
                    className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                      selectMode
                        ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#051517]'
                        : 'bg-[#1a1a18]/[0.06] text-[#1a1a18] hover:bg-[#1a1a18]/[0.12] dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.15]'
                    }`}
                  >
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{selectMode ? `Selected (${selectedIds.size})` : 'Select'}</span>
                  </button>
                ) : null}

                {selectMode ? (
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className={batchBtn}
                  >
                    <span>{selectedIds.size === images.length ? 'None' : 'Select all'}</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => void handleBatchAutoCrop()}
                  disabled={busy || uncroppedCount === 0}
                  className={batchBtn}
                >
                  {busy && batchLabel.startsWith('Cropping') ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7ee7df]" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#7ee7df]" aria-hidden="true" />
                  )}
                  <span>
                    {batchLabel.startsWith('Cropping')
                      ? batchLabel
                      : uncroppedCount > 0
                        ? `Auto-crop (${uncroppedCount})`
                        : 'All cropped'}
                  </span>
                </button>

                {/* Apply any filter to all or selected pages */}
                <div ref={filterMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setFilterMenuOpen((prev) => !prev)}
                    disabled={busy}
                    aria-expanded={filterMenuOpen}
                    title="Apply a scan filter to multiple pages"
                    className={batchBtn}
                  >
                    <Wand2 className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#7ee7df]" aria-hidden="true" />
                    <span>{hasSelectedTargets ? `Filter (${selectedIds.size})` : 'Filter all'}</span>
                  </button>
                  {filterMenuOpen ? (
                    <div className="popover-panel-in absolute top-full left-0 z-30 mt-1.5 flex w-40 flex-col gap-0.5 rounded-2xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 p-1.5 shadow-[0_16px_40px_rgba(26,26,24,0.18)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#192022]/96 dark:shadow-[0_18px_44px_rgba(0,0,0,0.62)]">
                      {SCAN_FILTER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => applyFilterToTargets(opt.id)}
                          className="flex h-8 w-full cursor-pointer items-center justify-between rounded-xl px-2.5 text-left text-[12px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.07] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.1]"
                        >
                          <span>{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={rotateTargetImages}
                  disabled={busy}
                  className={batchBtn}
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{hasSelectedTargets ? `Rotate (${selectedIds.size})` : 'Rotate all'}</span>
                </button>

                {images.length > 1 && !selectMode ? (
                  <button
                    type="button"
                    onClick={reverseAllImages}
                    disabled={busy}
                    className={batchBtn}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reverse</span>
                  </button>
                ) : null}

                {hasSelectedTargets ? (
                  <button
                    type="button"
                    onClick={deleteSelectedImages}
                    disabled={busy}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#b91c1c]/[0.12] px-3 text-[11.5px] font-medium whitespace-nowrap text-[#b91c1c] transition-colors hover:bg-[#b91c1c]/[0.2] dark:bg-[#f87171]/[0.18] dark:text-[#fca5a5] dark:hover:bg-[#f87171]/[0.28]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete ({selectedIds.size})</span>
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                {totalMb > 0.05 ? (
                  <span className="font-mono-tabular hidden text-[11px] text-[#5c5c56] sm:inline dark:text-[#a3a199]">
                    ~{totalMb.toFixed(1)} MB raw
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={busy}
                  className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                    confirmClear
                      ? 'bg-[#b91c1c] text-white dark:bg-[#ef4444]'
                      : 'bg-transparent text-[#5c5c56] hover:bg-[#b91c1c]/[0.1] hover:text-[#b91c1c] dark:text-[#a3a199] dark:hover:bg-[#f87171]/[0.14] dark:hover:text-[#fca5a5]'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{confirmClear ? 'Confirm clear' : 'Clear'}</span>
                </button>
              </div>
            </div>
          ) : null}

          {/* Scrollable Review Grid */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            {images.length === 0 ? (
              <div className="mx-auto flex h-full min-h-[280px] max-w-md flex-col items-center justify-center text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1a1a18]/[0.06] text-[#0f766e] dark:bg-[#7ee7df]/[0.12] dark:text-[#7ee7df]">
                  <ScanLine className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="text-[15px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
                  Scan or import your first page
                </p>
                <p className="mt-1 text-[12.5px] text-[#5c5c56] dark:text-[#a3a199]">
                  Capture with auto-edge detection, ID card stitching, and Magic shadow removal — all offline.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMode('scan')}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#1a1a18] px-5 text-[13px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] dark:bg-[#7ee7df] dark:text-[#051517]"
                  >
                    <ScanLine className="h-4 w-4" aria-hidden="true" />
                    <span>Open Scanner</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#1a1a18]/[0.08] px-4 text-[13px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] active:scale-[0.98] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.18]"
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>Choose Images</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {images.map((item, idx) => {
                  const cssFilter = getScanFilterCss(item.filter, item.adjustments);
                  const isSelected = selectMode && selectedIds.has(item.id);
                  const isDropTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;
                  return (
                    <div
                      key={item.id}
                      draggable={!selectMode}
                      onDragStart={() => {
                        setDragIndex(idx);
                        setDragOverIndex(idx);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverIndex !== idx) setDragOverIndex(idx);
                      }}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== idx) {
                          moveImage(dragIndex, idx);
                        }
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={`flex flex-col gap-1.5 rounded-2xl border p-2 transition-all ${
                        isSelected
                          ? 'border-[#1a1a18]/50 bg-[#1a1a18]/[0.08] ring-2 ring-[#1a1a18]/25 dark:border-[#7ee7df]/70 dark:bg-[#7ee7df]/[0.1] dark:ring-[#7ee7df]/30'
                          : isDropTarget
                            ? 'border-[#0f766e]/60 bg-[#0f766e]/[0.06] ring-2 ring-[#0f766e]/35 dark:border-[#7ee7df]/70 dark:bg-[#7ee7df]/[0.08] dark:ring-[#7ee7df]/35'
                            : 'border-transparent bg-[#1a1a18]/[0.04] dark:bg-[#f2f0eb]/[0.05]'
                      } ${dragIndex === idx ? 'scale-[0.97] opacity-55' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (selectMode) {
                            toggleSelectId(item.id);
                          } else {
                            setPreviewIndex(idx);
                          }
                        }}
                        aria-label={
                          selectMode
                            ? `${isSelected ? 'Deselect' : 'Select'} page ${idx + 1}`
                            : `View page ${idx + 1} full size`
                        }
                        title={selectMode ? 'Tap to select' : 'Tap to view & fine-tune'}
                        className="group/preview relative aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-xl bg-white shadow-[0_6px_18px_rgba(26,26,24,0.1)] transition-transform duration-150 hover:scale-[1.015] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/35 dark:bg-[#1e2426] dark:shadow-[0_8px_22px_rgba(0,0,0,0.5)] dark:focus-visible:ring-[#7ee7df]/55"
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          style={{
                            transform:
                              item.rotationDelta % 360 !== 0
                                ? `rotate(${item.rotationDelta}deg)`
                                : undefined,
                            filter: cssFilter !== 'none' ? cssFilter : undefined,
                          }}
                          className="h-full w-full object-contain transition-transform duration-200"
                        />
                        {selectMode ? (
                          <span
                            aria-hidden="true"
                            className={`absolute top-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full shadow-sm transition-colors ${
                              isSelected
                                ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#051517]'
                                : 'bg-black/45 text-transparent ring-1 ring-white/75'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5 stroke-[2.8]" />
                          </span>
                        ) : null}
                        {item.cropped ? (
                          <span
                            title="Cropped"
                            aria-hidden="true"
                            className="absolute top-1.5 left-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#059669]/90 text-white shadow-sm dark:bg-[#7ee7df]/90 dark:text-[#051517]"
                          >
                            <Check className="h-3 w-3 stroke-[2.8]" />
                          </span>
                        ) : null}
                        {!selectMode ? (
                          <span
                            aria-hidden="true"
                            className="absolute right-1.5 bottom-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-white opacity-80 backdrop-blur-sm transition-opacity group-hover/preview:opacity-100"
                          >
                            <Maximize2 className="h-3 w-3" />
                          </span>
                        ) : null}
                      </button>

                      <div className="flex items-center justify-between gap-1 px-0.5">
                        <span className="font-mono-tabular text-[11px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
                          Page {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => cycleImageFilter(idx)}
                          title="Tap to cycle scan filter"
                          className="cursor-pointer rounded-md bg-[#1a1a18]/[0.07] px-1.5 py-0.5 text-[10px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.18]"
                        >
                          {getScanFilterLabel(item.filter)}
                        </button>
                      </div>

                      <div className="flex items-center justify-between rounded-xl bg-[#1a1a18]/[0.045] px-0.5 py-0.5 dark:bg-[#f2f0eb]/[0.06]">
                        <button
                          type="button"
                          onClick={() => moveImage(idx, idx - 1)}
                          disabled={idx === 0}
                          aria-label={`Move page ${idx + 1} earlier`}
                          className={miniBtn}
                        >
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveImage(idx, idx + 1)}
                          disabled={idx === images.length - 1}
                          aria-label={`Move page ${idx + 1} later`}
                          className={miniBtn}
                        >
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCropIndex(idx)}
                          disabled={item.cropping}
                          aria-pressed={item.cropped}
                          aria-label={`Crop page ${idx + 1} manually`}
                          title={item.cropped ? 'Edit crop' : 'Crop page'}
                          className={`${miniBtn} ${
                            item.cropped
                              ? 'bg-[#059669]/[0.15] text-[#047857] hover:bg-[#059669]/[0.24] dark:bg-[#7ee7df]/[0.18] dark:text-[#7ee7df]'
                              : ''
                          }`}
                        >
                          {item.cropping ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => rotateImage(idx)}
                          aria-label={`Rotate page ${idx + 1}`}
                          className={miniBtn}
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          aria-label={`Remove page ${idx + 1}`}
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
        </div>
      )}

      {/* Footer Export Controls (shown in Review mode for max camera space in Scan mode) */}
      {!isScanMode ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-[#1a1a18]/[0.08] bg-[#fbfaf7]/96 px-4 pt-3 pb-[calc(0.75rem+var(--app-safe-bottom,0px))] backdrop-blur-xl sm:px-6 dark:border-[#f2f0eb]/[0.09] dark:bg-[#121719]/96">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={outputName}
              onChange={(e) => setOutputName(e.target.value)}
              placeholder="File name"
              aria-label="Output PDF file name"
              className="h-9 w-36 rounded-xl bg-[#1a1a18]/[0.06] px-3 text-[12px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 sm:w-44 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#7ee7df]/45"
            />

            <div
              role="group"
              aria-label="Page size"
              className="flex items-center gap-0.5 rounded-xl bg-[#1a1a18]/[0.05] p-0.5 dark:bg-[#f2f0eb]/[0.06]"
            >
              {SIZE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPageSize(opt.id)}
                  className={`${pillBtnBase} ${pageSize === opt.id ? pillActive : pillIdle}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Margins"
              className="flex items-center gap-0.5 rounded-xl bg-[#1a1a18]/[0.05] p-0.5 dark:bg-[#f2f0eb]/[0.06]"
            >
              {MARGIN_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMargin(opt.value)}
                  className={`${pillBtnBase} ${margin === opt.value ? pillActive : pillIdle}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Export quality"
              className="flex items-center gap-0.5 rounded-xl bg-[#1a1a18]/[0.05] p-0.5 dark:bg-[#f2f0eb]/[0.06]"
            >
              <button
                type="button"
                onClick={() => setQuality('high')}
                className={`${pillBtnBase} ${quality === 'high' ? pillActive : pillIdle}`}
              >
                High
              </button>
              <button
                type="button"
                onClick={() => setQuality('compact')}
                title="Smaller file size for quick sharing"
                className={`${pillBtnBase} ${quality === 'compact' ? pillActive : pillIdle}`}
              >
                Compact
              </button>
            </div>

            <div ref={stampPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setStampOpen((prev) => !prev)}
                aria-expanded={stampOpen}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                  hasActiveStamp || stampOpen
                    ? 'bg-[#0f766e]/[0.14] text-[#0f766e] dark:bg-[#7ee7df]/[0.18] dark:text-[#7ee7df]'
                    : 'bg-[#1a1a18]/[0.05] text-[#5c5c56] hover:bg-[#1a1a18]/[0.09] hover:text-[#1a1a18] dark:bg-[#f2f0eb]/[0.07] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
                }`}
              >
                <Stamp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stamp</span>
                {hasActiveStamp ? (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[#0f766e] dark:bg-[#7ee7df]"
                  />
                ) : null}
              </button>

              {stampOpen ? (
                <div className="popover-panel-in absolute bottom-full left-0 z-40 mb-2.5 w-[276px] rounded-2xl border border-[#1a1a18]/[0.12] bg-[#fbfaf7]/96 p-3.5 text-[#1a1a18] shadow-[0_20px_50px_rgba(26,26,24,0.22)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.14] dark:bg-[#192022]/96 dark:text-[#f2f0eb] dark:shadow-[0_22px_54px_rgba(0,0,0,0.68)]">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold">Page Numbers &amp; Watermark</span>
                    <button
                      type="button"
                      onClick={() => setStampOpen(false)}
                      aria-label="Close stamp options"
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:bg-[#1a1a18]/[0.08] dark:hover:bg-[#f2f0eb]/[0.12]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <label className="flex cursor-pointer items-center justify-between rounded-xl bg-[#1a1a18]/[0.045] px-2.5 py-2 text-[12px] font-medium dark:bg-[#f2f0eb]/[0.06]">
                      <span>Page numbers</span>
                      <input
                        type="checkbox"
                        checked={stampPageNumbers}
                        onChange={(e) => setStampPageNumbers(e.target.checked)}
                        className="h-4 w-4 accent-[#1a1a18] dark:accent-[#7ee7df]"
                      />
                    </label>

                    {stampPageNumbers ? (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#1a1a18]/[0.045] p-0.5 dark:bg-[#f2f0eb]/[0.06]">
                          {(
                            [
                              { id: 'bottom-left', label: 'Left' },
                              { id: 'bottom-center', label: 'Center' },
                              { id: 'bottom-right', label: 'Right' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setStampPosition(opt.id)}
                              className={`h-7 cursor-pointer rounded-lg text-[10.5px] font-medium transition-colors ${
                                stampPosition === opt.id ? pillActive : pillIdle
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#1a1a18]/[0.045] p-0.5 dark:bg-[#f2f0eb]/[0.06]">
                          {(
                            [
                              { id: 'number', label: '1, 2' },
                              { id: 'page-of-total', label: '1 / N' },
                              { id: 'label-page-of-total', label: 'Page 1' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setStampFormat(opt.id)}
                              className={`h-7 cursor-pointer rounded-lg text-[10.5px] font-medium transition-colors ${
                                stampFormat === opt.id ? pillActive : pillIdle
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        <label className="flex cursor-pointer items-center gap-2 px-1 text-[11px] text-[#5c5c56] dark:text-[#a3a199]">
                          <input
                            type="checkbox"
                            checked={stampSkipCover}
                            onChange={(e) => setStampSkipCover(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#1a1a18] dark:accent-[#7ee7df]"
                          />
                          <span>Skip cover page</span>
                        </label>
                      </div>
                    ) : null}

                    <div className="space-y-1.5 border-t border-[#1a1a18]/[0.08] pt-2.5 dark:border-[#f2f0eb]/[0.09]">
                      <div className="flex flex-wrap gap-1">
                        {QUICK_WATERMARK_PRESETS.map((preset) => {
                          const active = stampWatermark.trim().toUpperCase() === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setStampWatermark(active ? '' : preset)}
                              className={`cursor-pointer rounded-full px-2 py-0.5 text-[9.5px] font-semibold tracking-wide transition-colors ${
                                active
                                  ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#051517]'
                                  : 'bg-[#1a1a18]/[0.06] text-[#5c5c56] hover:text-[#1a1a18] dark:bg-[#f2f0eb]/[0.08] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
                              }`}
                            >
                              {preset}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={stampWatermark}
                          onChange={(e) => setStampWatermark(e.target.value)}
                          placeholder="Watermark text (optional)"
                          aria-label="Watermark text for exported PDF"
                          className="h-8 min-w-0 flex-1 rounded-xl bg-[#1a1a18]/[0.06] px-2.5 text-[11.5px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#7ee7df]/45"
                        />
                        {stampWatermark.trim() ? (
                          <button
                            type="button"
                            onClick={() => setStampDiagonal((prev) => !prev)}
                            className={`h-8 shrink-0 cursor-pointer rounded-xl px-2 text-[10.5px] font-medium transition-colors ${
                              stampDiagonal ? pillActive : pillIdle
                            }`}
                          >
                            Diag
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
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
                  ? 'bg-[#4f46e5]/[0.14] text-[#3730a3] dark:bg-[#818cf8]/[0.2] dark:text-[#e0e7ff]'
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
                  aria-label="Password for exported PDF"
                  className="h-9 w-44 rounded-xl bg-[#1a1a18]/[0.06] pr-8 pl-3 text-[12px] text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4f46e5]/35 sm:w-48 dark:bg-[#f2f0eb]/[0.08] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:ring-[#818cf8]/40"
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

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleBuild('share')}
              disabled={busy || images.length === 0}
              aria-label="Share PDF to apps"
              title="Share to apps"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-[#1a1a18]/[0.08] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] disabled:opacity-45 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => void handleBuild('open')}
              disabled={busy || images.length === 0}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1a1a18]/[0.08] px-3.5 text-[12.5px] font-medium whitespace-nowrap text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.14] disabled:opacity-45 dark:bg-[#f2f0eb]/[0.1] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.16]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void handleBuild('download')}
              disabled={busy || images.length === 0}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1a1a18] px-4 text-[12.5px] font-semibold whitespace-nowrap text-[#f7f6f2] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50 dark:bg-[#7ee7df] dark:text-[#051517]"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : protectOpen && password.length >= 4 ? (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {busy
                  ? batchLabel || 'Creating…'
                  : protectOpen && password.length >= 4
                    ? 'Download Locked'
                    : 'Download'}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Full-size tap-to-review picture lightbox with swipe + compare + fine-tune */}
      {previewIndex !== null && images[previewIndex] ? (() => {
        const current = images[previewIndex];
        const showOriginal = comparingOriginal;
        const previewSrc = showOriginal
          ? current.originalPreviewUrl ?? current.previewUrl
          : current.previewUrl;
        const previewCssFilter = showOriginal
          ? 'none'
          : getScanFilterCss(current.filter, current.adjustments);
        const adjActive = hasScanAdjustments(current.adjustments);

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Full preview of page ${previewIndex + 1}`}
            className="fixed inset-0 z-[95] flex flex-col bg-[#060a0b]/97 text-[#f2f0eb] backdrop-blur-md"
          >
            {/* Lightbox top bar */}
            <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-[calc(0.75rem+var(--app-safe-top,0px))] pb-2.5 sm:px-6">
              <div className="min-w-0">
                <p className="font-mono-tabular text-[12px] font-semibold text-[#7ee7df]">
                  Page {previewIndex + 1} of {images.length}
                  {showOriginal ? ' · Original' : ''}
                </p>
                <p className="truncate text-[12px] text-[#f2f0eb]/68">{current.file.name}</p>
              </div>
              <div className="flex items-center gap-2">
                {current.cropped || current.filter !== 'original' || adjActive ? (
                  <button
                    type="button"
                    onPointerDown={() => {
                      ensureOriginalPreviewUrl(current);
                      setComparingOriginal(true);
                    }}
                    onPointerUp={() => setComparingOriginal(false)}
                    onPointerLeave={() => setComparingOriginal(false)}
                    onPointerCancel={() => setComparingOriginal(false)}
                    title="Hold to compare with original photo"
                    className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-medium whitespace-nowrap transition-colors select-none ${
                      showOriginal
                        ? 'bg-[#7ee7df] text-[#051517]'
                        : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Hold Original</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setAdjustOpen(false);
                    setPreviewIndex(null);
                  }}
                  aria-label="Close full preview"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                >
                  <X className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Lightbox image stage (supports touch swipe left/right) */}
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setAdjustOpen(false);
                  setPreviewIndex(null);
                }
              }}
              onTouchStart={(e) => {
                swipeStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const startX = swipeStartXRef.current;
                const endX = e.changedTouches[0]?.clientX ?? null;
                swipeStartXRef.current = null;
                if (startX === null || endX === null) return;
                const dx = endX - startX;
                if (Math.abs(dx) > 55) {
                  if (dx < 0 && previewIndex < images.length - 1) {
                    setPreviewIndex(previewIndex + 1);
                  } else if (dx > 0 && previewIndex > 0) {
                    setPreviewIndex(previewIndex - 1);
                  }
                }
              }}
              className="relative flex min-h-0 flex-1 items-center justify-center px-4 py-2 sm:px-14"
            >
              {previewIndex > 0 ? (
                <button
                  type="button"
                  onClick={() => setPreviewIndex(previewIndex - 1)}
                  aria-label="Previous scanned page"
                  className="absolute left-2.5 z-10 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/80 sm:left-4"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
              ) : null}

              <img
                src={previewSrc}
                alt={`Scanned page ${previewIndex + 1}`}
                style={{
                  transform:
                    current.rotationDelta % 360 !== 0
                      ? `rotate(${current.rotationDelta}deg)`
                      : undefined,
                  filter: previewCssFilter !== 'none' ? previewCssFilter : undefined,
                }}
                className="max-h-full max-w-full rounded-xl object-contain shadow-[0_20px_60px_rgba(0,0,0,0.6)] transition-transform duration-200"
              />

              {previewIndex < images.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setPreviewIndex(previewIndex + 1)}
                  aria-label="Next scanned page"
                  className="absolute right-2.5 z-10 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition-colors hover:bg-black/80 sm:right-4"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {/* Inline Adjustments Drawer */}
            {adjustOpen ? (
              <div className="mx-auto w-full max-w-lg shrink-0 px-4 pt-2 pb-1">
                <div className="flex flex-col gap-2.5 rounded-2xl bg-[#11181a] px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-[#7ee7df]">
                      Fine-tune image
                    </span>
                    <div className="flex items-center gap-2">
                      {images.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => applyAdjustmentsToAll(current.adjustments)}
                          className="cursor-pointer text-[11px] font-medium text-white/75 hover:text-[#7ee7df]"
                        >
                          Apply to all
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          updateAdjustments(previewIndex, { ...DEFAULT_SCAN_ADJUSTMENTS })
                        }
                        className="cursor-pointer text-[11px] font-medium text-white/60 hover:text-white"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                  <label className="flex items-center gap-3 text-[11.5px] text-white/80">
                    <span className="w-20 shrink-0">Brightness</span>
                    <input
                      type="range"
                      min={-50}
                      max={50}
                      value={current.adjustments.brightness}
                      onChange={(e) =>
                        updateAdjustments(previewIndex, {
                          brightness: Number(e.target.value),
                        })
                      }
                      className="flex-1 accent-[#7ee7df]"
                    />
                    <span className="font-mono-tabular w-8 text-right text-[11px] text-white/60">
                      {current.adjustments.brightness}
                    </span>
                  </label>
                  <label className="flex items-center gap-3 text-[11.5px] text-white/80">
                    <span className="w-20 shrink-0">Contrast</span>
                    <input
                      type="range"
                      min={-50}
                      max={50}
                      value={current.adjustments.contrast}
                      onChange={(e) =>
                        updateAdjustments(previewIndex, {
                          contrast: Number(e.target.value),
                        })
                      }
                      className="flex-1 accent-[#7ee7df]"
                    />
                    <span className="font-mono-tabular w-8 text-right text-[11px] text-white/60">
                      {current.adjustments.contrast}
                    </span>
                  </label>
                  <label className="flex items-center gap-3 text-[11.5px] text-white/80">
                    <span className="w-20 shrink-0">Sharpness</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={current.adjustments.sharpness}
                      onChange={(e) =>
                        updateAdjustments(previewIndex, {
                          sharpness: Number(e.target.value),
                        })
                      }
                      className="flex-1 accent-[#7ee7df]"
                    />
                    <span className="font-mono-tabular w-8 text-right text-[11px] text-white/60">
                      {current.adjustments.sharpness}
                    </span>
                  </label>
                </div>
              </div>
            ) : null}

            {/* Lightbox quick actions bar */}
            <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 px-4 pt-3 pb-[calc(1rem+var(--app-safe-bottom,0px))]">
              <button
                type="button"
                onClick={() => cycleImageFilter(previewIndex)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-4 text-[12px] font-medium whitespace-nowrap text-white transition-colors hover:bg-white/20"
              >
                <Wand2 className="h-3.5 w-3.5 text-[#7ee7df]" aria-hidden="true" />
                <span>{getScanFilterLabel(current.filter)}</span>
              </button>
              <button
                type="button"
                onClick={() => setCropIndex(previewIndex)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#7ee7df]/18 px-4 text-[12px] font-medium whitespace-nowrap text-[#7ee7df] transition-colors hover:bg-[#7ee7df]/28"
              >
                <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Crop</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleAutoCropForImage(previewIndex)}
                disabled={current.cropping}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[12px] font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${
                  current.cropped
                    ? 'bg-[#10b981]/25 text-[#6ee7b7] hover:bg-[#10b981]/35'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {current.cropping ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{current.cropped ? 'Revert crop' : 'Auto-crop'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAdjustOpen((prev) => !prev)}
                aria-pressed={adjustOpen}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[12px] font-medium whitespace-nowrap transition-colors ${
                  adjustOpen || adjActive
                    ? 'bg-[#7ee7df]/20 text-[#7ee7df]'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Adjust</span>
              </button>
              <button
                type="button"
                onClick={() => rotateImage(previewIndex)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-4 text-[12px] font-medium whitespace-nowrap text-white transition-colors hover:bg-white/20"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Rotate</span>
              </button>
              <button
                type="button"
                onClick={() => removeImage(previewIndex)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#f87171]/20 px-4 text-[12px] font-medium whitespace-nowrap text-[#fca5a5] transition-colors hover:bg-[#f87171]/30"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        );
      })() : null}

      {/* Manual 4-corner perspective crop editor */}
      {cropIndex !== null && images[cropIndex] ? (
        <ManualCropModal
          file={images[cropIndex].originalFile}
          pageNumber={cropIndex + 1}
          rotationDelta={images[cropIndex].rotationDelta}
          filter={images[cropIndex].filter}
          initialQuad={images[cropIndex].cropQuad ?? null}
          isCurrentlyCropped={images[cropIndex].cropped}
          onApply={(croppedFile, quad) => {
            applyManualCropForImage(images[cropIndex].id, croppedFile, quad);
            setCropIndex(null);
          }}
          onRevert={() => {
            revertCropForImage(images[cropIndex].id);
            setCropIndex(null);
          }}
          onClose={() => setCropIndex(null)}
        />
      ) : null}
    </div>,
    document.body
  );
}
