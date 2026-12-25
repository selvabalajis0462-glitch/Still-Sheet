import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, TextItem } from 'pdfjs-dist/types/src/display/api';
import { ChevronLeft, ChevronRight, Undo2, Upload, X } from 'lucide-react';
import { AnnotationPillBar } from './components/AnnotationPillBar';
import { AutoScrollPillBar } from './components/AutoScrollPillBar';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { CompressPdfModal } from './components/CompressPdfModal';
import { EmptyDropzone } from './components/EmptyDropzone';
import { ExportOptionsModal } from './components/ExportOptionsModal';
import { getHighlightOverlayColor } from './components/HighlightOptionsPopover';
import { ImagesToPdfModal, type ImagesToPdfMode } from './components/ImagesToPdfModal';
import { MobileBottomBar } from './components/MobileBottomBar';
import { OrganizePdfModal } from './components/OrganizePdfModal';
import { PageGridModal } from './components/PageGridModal';
import { PasswordModal } from './components/PasswordModal';
import { PdfStage } from './components/PdfStage';
import { PrintConfirmModal } from './components/PrintConfirmModal';
import { ProtectPdfModal } from './components/ProtectPdfModal';
import { ReadAloudPillBar } from './components/ReadAloudPillBar';
import { RenamePdfModal } from './components/RenamePdfModal';
import { Sidebar } from './components/Sidebar';
import { SignatureModal } from './components/SignatureModal';
import { SplitPdfModal } from './components/SplitPdfModal';
import { Toolbar } from './components/Toolbar';
import { UpdateAlertsButton } from './components/UpdateAlertsButton';
import { UpdatePromptBanner } from './components/UpdatePromptBanner';
import { useAppUpdate } from './hooks/useAppUpdate';
import {
  getInkColorHex,
  loadPageToneAdjustments,
  loadRecentProgressMap,
  loadSavedSignatures,
  persistPageToneAdjustments,
  persistSavedSignatures,
  rotateAnnotationSnapshot,
  wrapTextLines,
} from './lib/annotations';
import { loadAnnotatedDocKeys } from './lib/backup';
import { downloadNotesMarkdown } from './lib/exportMarkdown';
import { getFloatingGlassClasses } from './lib/chromeTheme';
import { buildExportedPdf, exportHighlightedPdf, type ExportStampOptions } from './lib/exportPdf';
import { OFFLINE_PDFJS_OPTIONS, pdfjsLib, resolveDestinationPage } from './lib/pdf';
import {
  cycleReadingGoalMinutes,
  formatReadingDuration,
  loadDailyReadingStats,
  recordPageVisited,
  recordReadingSeconds,
  type DailyReadingStats,
} from './lib/readingStats';
import { sharePdfFile } from './lib/sharePdf';
import {
  clearRecentDocuments,
  getCachedRecentFile,
  getCachedRecentNameSet,
  loadRecentDocuments,
  recordRecentDocument,
  removeRecentDocument,
  renameRecentDocument,
  togglePinRecentDocument,
} from './lib/recentDocs';
import {
  capturePdfCoverThumbnail,
  clearAllCoverThumbnails,
  loadAllCoverThumbnails,
  removeCoverThumbnail,
  renameCoverThumbnail,
} from './lib/thumbnails';
import { DESKTOP_BREAKPOINT, getZoomBounds } from './lib/zoom';
import type {
  DocAnnotationSnapshot,
  FitMode,
  InkColor,
  LaunchParams,
  OpenPdfTab,
  OutlineNode,
  PageLayoutMode,
  PageRotation,
  PageToneAdjustments,
  PdfBookmark,
  PdfInkPoint,
  PdfInkStroke,
  PdfShapeAnnotation,
  PdfSignaturePlacement,
  PdfStickyNote,
  PdfTextBox,
  PdfTextHighlight,
  PdfTextHighlightRect,
  ReadingFilter,
  RecentDocumentEntry,
  SavedReadingState,
  SavedSignature,
  SearchResult,
  ShapeKind,
  SidebarTab,
  TextCache,
  TextHighlightColor,
  TextHighlightStyle,
  ThemePreference,
  ViewerDocument,
} from './types/viewer';

const THEME_STORAGE_KEY = 'quiet-pdf-theme';
const READING_FILTER_STORAGE_KEY = 'quiet-pdf-reading-filter';
const LAYOUT_MODE_STORAGE_KEY = 'quiet-pdf-layout-mode-v2';
const HIGHLIGHTS_STORAGE_KEY = 'quiet-pdf-highlights-v1';
const INK_STORAGE_KEY = 'quiet-pdf-ink-v1';
const SIGNATURES_STORAGE_KEY = 'quiet-pdf-signatures-v1';
const TEXTBOXES_STORAGE_KEY = 'quiet-pdf-textboxes-v1';
const SHAPES_STORAGE_KEY = 'quiet-pdf-shapes-v1';
const STICKY_NOTES_STORAGE_KEY = 'quiet-pdf-stickynotes-v1';
const BOOKMARKS_STORAGE_KEY = 'quiet-pdf-bookmarks-v1';
const READING_STATE_STORAGE_KEY = 'quiet-pdf-reading-state-v1';
const SHARE_CACHE_NAME = 'quiet-pdf-share-target-v1';
const SHARE_CACHE_KEY = '/_shared_pdf_payload';
const PDF_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
  'application/acrobat',
  'application/vnd.pdf',
  'applications/vnd.pdf',
  'text/pdf',
  'text/x-pdf',
]);

function hasPdfMagicBytes(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024));
  for (let i = 0; i <= bytes.length - 4; i++) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46
    ) {
      return true;
    }
  }
  return false;
}

function getHighlightDocKey(fileName: string, numPages: number, fileSizeBytes: number): string {
  return `${fileName}::${numPages}::${fileSizeBytes}`;
}

function loadDocHighlights(
  fileName: string,
  numPages: number,
  fileSizeBytes: number
): PdfTextHighlight[] {
  try {
    const raw = localStorage.getItem(HIGHLIGHTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, PdfTextHighlight[]>;
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    const items = parsed?.[key];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function saveDocHighlights(
  fileName: string,
  numPages: number,
  fileSizeBytes: number,
  highlights: PdfTextHighlight[]
): void {
  try {
    const raw = localStorage.getItem(HIGHLIGHTS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PdfTextHighlight[]>) : {};
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    if (highlights.length === 0) {
      delete parsed[key];
    } else {
      parsed[key] = highlights;
    }
    localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage access or quota errors
  }
}

function loadDocInkStrokes(
  fileName: string,
  numPages: number,
  fileSizeBytes: number
): PdfInkStroke[] {
  try {
    const raw = localStorage.getItem(INK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, PdfInkStroke[]>;
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    const items = parsed?.[key];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function saveDocInkStrokes(
  fileName: string,
  numPages: number,
  fileSizeBytes: number,
  strokes: PdfInkStroke[]
): void {
  try {
    const raw = localStorage.getItem(INK_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PdfInkStroke[]>) : {};
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    if (strokes.length === 0) {
      delete parsed[key];
    } else {
      parsed[key] = strokes;
    }
    localStorage.setItem(INK_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage access or quota errors
  }
}

function loadDocSignatures(
  fileName: string,
  numPages: number,
  fileSizeBytes: number
): PdfSignaturePlacement[] {
  try {
    const raw = localStorage.getItem(SIGNATURES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, PdfSignaturePlacement[]>;
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    const items = parsed?.[key];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function saveDocSignatures(
  fileName: string,
  numPages: number,
  fileSizeBytes: number,
  signatures: PdfSignaturePlacement[]
): void {
  try {
    const raw = localStorage.getItem(SIGNATURES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PdfSignaturePlacement[]>) : {};
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    if (signatures.length === 0) {
      delete parsed[key];
    } else {
      parsed[key] = signatures;
    }
    localStorage.setItem(SIGNATURES_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage access or quota errors
  }
}

function loadDocTextBoxes(
  fileName: string,
  numPages: number,
  fileSizeBytes: number
): PdfTextBox[] {
  try {
    const raw = localStorage.getItem(TEXTBOXES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, PdfTextBox[]>;
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    const items = parsed?.[key];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function saveDocTextBoxes(
  fileName: string,
  numPages: number,
  fileSizeBytes: number,
  textBoxes: PdfTextBox[]
): void {
  try {
    const raw = localStorage.getItem(TEXTBOXES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PdfTextBox[]>) : {};
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    if (textBoxes.length === 0) {
      delete parsed[key];
    } else {
      parsed[key] = textBoxes;
    }
    localStorage.setItem(TEXTBOXES_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage access or quota errors
  }
}

function loadDocShapes(
  fileName: string,
  numPages: number,
  fileSizeBytes: number
): PdfShapeAnnotation[] {
  try {
    const raw = localStorage.getItem(SHAPES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, PdfShapeAnnotation[]>;
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    const items = parsed?.[key];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function saveDocShapes(
  fileName: string,
  numPages: number,
  fileSizeBytes: number,
  shapes: PdfShapeAnnotation[]
): void {
  try {
    const raw = localStorage.getItem(SHAPES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PdfShapeAnnotation[]>) : {};
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    if (shapes.length === 0) {
      delete parsed[key];
    } else {
      parsed[key] = shapes;
    }
    localStorage.setItem(SHAPES_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage access or quota errors
  }
}

function loadDocStickyNotes(
  fileName: string,
  numPages: number,
  fileSizeBytes: number
): PdfStickyNote[] {
  try {
    const raw = localStorage.getItem(STICKY_NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, PdfStickyNote[]>;
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    const items = parsed?.[key];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function saveDocStickyNotes(
  fileName: string,
  numPages: number,
  fileSizeBytes: number,
  notes: PdfStickyNote[]
): void {
  try {
    const raw = localStorage.getItem(STICKY_NOTES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PdfStickyNote[]>) : {};
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    if (notes.length === 0) {
      delete parsed[key];
    } else {
      parsed[key] = notes;
    }
    localStorage.setItem(STICKY_NOTES_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage access or quota errors
  }
}

function persistDocAnnotations(targetDoc: ViewerDocument, snap: DocAnnotationSnapshot): void {
  saveDocHighlights(targetDoc.fileName, targetDoc.numPages, targetDoc.fileSizeBytes, snap.highlights);
  saveDocInkStrokes(targetDoc.fileName, targetDoc.numPages, targetDoc.fileSizeBytes, snap.inkStrokes);
  saveDocSignatures(targetDoc.fileName, targetDoc.numPages, targetDoc.fileSizeBytes, snap.signatures);
  saveDocTextBoxes(targetDoc.fileName, targetDoc.numPages, targetDoc.fileSizeBytes, snap.textBoxes);
  saveDocShapes(targetDoc.fileName, targetDoc.numPages, targetDoc.fileSizeBytes, snap.shapes);
  saveDocStickyNotes(targetDoc.fileName, targetDoc.numPages, targetDoc.fileSizeBytes, snap.stickyNotes);
}

function getInitialThemePref(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

function getInitialReadingFilter(): ReadingFilter {
  try {
    const saved = localStorage.getItem(READING_FILTER_STORAGE_KEY);
    if (saved === 'original' || saved === 'sepia' || saved === 'night') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'original';
}

function getInitialLayoutMode(): PageLayoutMode {
  try {
    const saved = localStorage.getItem(LAYOUT_MODE_STORAGE_KEY);
    if (saved === 'continuous' || saved === 'single' || saved === 'spread') return saved;
    const legacy = localStorage.getItem('quiet-pdf-layout-mode');
    if (legacy === 'spread') return 'spread';
  } catch {
    // Ignore storage access errors
  }
  return 'continuous';
}

function loadDocBookmarks(
  fileName: string,
  numPages: number,
  fileSizeBytes: number
): PdfBookmark[] {
  try {
    const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, PdfBookmark[]>;
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    const items = parsed?.[key];
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

function saveDocBookmarks(
  fileName: string,
  numPages: number,
  fileSizeBytes: number,
  bookmarks: PdfBookmark[]
): void {
  try {
    const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PdfBookmark[]>) : {};
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    if (bookmarks.length === 0) {
      delete parsed[key];
    } else {
      parsed[key] = bookmarks;
    }
    localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage access or quota errors
  }
}

function loadDocReadingState(
  fileName: string,
  numPages: number,
  fileSizeBytes: number
): SavedReadingState | null {
  try {
    const raw = localStorage.getItem(READING_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, SavedReadingState>;
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    const entry = parsed?.[key];
    if (!entry || typeof entry.page !== 'number' || typeof entry.scrollRatio !== 'number') {
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

function saveDocReadingState(
  fileName: string,
  numPages: number,
  fileSizeBytes: number,
  state: SavedReadingState
): void {
  try {
    const raw = localStorage.getItem(READING_STATE_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, SavedReadingState>) : {};
    const key = getHighlightDocKey(fileName, numPages, fileSizeBytes);
    parsed[key] = state;
    localStorage.setItem(READING_STATE_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage access or quota errors
  }
}

function base64ToPdfFile(base64: string, fileName: string): File {
  const cleaned = base64
    .replace(/^data:[^;]*;base64,/, '')
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padLen = (4 - (cleaned.length % 4)) % 4;
  const padded = padLen > 0 ? cleaned + '='.repeat(padLen) : cleaned;
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const safeName = fileName.trim() || 'document.pdf';
  return new File([bytes], safeName, { type: 'application/pdf' });
}

export default function App() {
  const [themePref, setThemePref] = useState<ThemePreference>(getInitialThemePref);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const isDark = themePref === 'dark' || (themePref === 'system' && systemDark);
  const {
    updateAvailable,
    showBanner,
    isUpdating,
    permission,
    alertsEnabled,
    checkStatus,
    applyUpdate,
    dismissBanner,
    enableAlerts,
    toggleAlerts,
    sendPreviewAlert,
    checkNow,
  } = useAppUpdate();

  const [{ minScale, maxScale }, setZoomBounds] = useState(() => getZoomBounds());
  const [openTabs, setOpenTabs] = useState<OpenPdfTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [doc, setDoc] = useState<ViewerDocument | null>(null);
  const [outline, setOutline] = useState<OutlineNode[] | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(() => getZoomBounds().minScale);
  const [fitMode, setFitMode] = useState<FitMode>('width');
  const [layoutMode, setLayoutMode] = useState<PageLayoutMode>(getInitialLayoutMode);
  const [readingFilter, setReadingFilter] = useState<ReadingFilter>(getInitialReadingFilter);
  const [toneAdjustments, setToneAdjustments] = useState<PageToneAdjustments>(() =>
    loadPageToneAdjustments()
  );
  const [rotationOffset, setRotationOffset] = useState<PageRotation>(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<SidebarTab>('pages');
  const [scrollRequest, setScrollRequest] = useState<{
    page: number;
    scrollRatio?: number;
    scrollTop?: number;
    scrollScale?: number;
    nonce: number;
  } | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [bookmarks, setBookmarks] = useState<PdfBookmark[]>([]);
  const [annotationState, setAnnotationState] = useState<{
    present: DocAnnotationSnapshot;
    past: DocAnnotationSnapshot[];
  }>({
    present: {
      highlights: [],
      inkStrokes: [],
      signatures: [],
      textBoxes: [],
      shapes: [],
      stickyNotes: [],
    },
    past: [],
  });
  const [eraserMode, setEraserMode] = useState(false);
  const [drawMode, setDrawMode] = useState(false);
  const [textMode, setTextMode] = useState(false);
  const [shapeMode, setShapeMode] = useState(false);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('arrow');
  const [stickyNoteMode, setStickyNoteMode] = useState(false);
  const [stickyNoteColor, setStickyNoteColor] = useState<TextHighlightColor>('yellow');
  const [inkColor, setInkColor] = useState<InkColor>('black');
  const [inkWidthRatio, setInkWidthRatio] = useState(0.004);
  const [textColor, setTextColor] = useState<InkColor>('black');
  const [textSizeRatio, setTextSizeRatio] = useState(0.023);
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>(() =>
    loadSavedSignatures()
  );
  const [pendingSignature, setPendingSignature] = useState<SavedSignature | null>(null);
  const [focusedHighlightId, setFocusedHighlightId] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [formFieldCount, setFormFieldCount] = useState(0);
  const [formDirty, setFormDirty] = useState(false);
  const [formBannerDismissed, setFormBannerDismissed] = useState(false);

  const userHighlights = annotationState.present.highlights;
  const inkStrokes = annotationState.present.inkStrokes;
  const signatures = annotationState.present.signatures;
  const textBoxes = annotationState.present.textBoxes;
  const shapes = annotationState.present.shapes;
  const stickyNotes = annotationState.present.stickyNotes;
  const hasAnnotations =
    userHighlights.length > 0 ||
    inkStrokes.length > 0 ||
    signatures.length > 0 ||
    textBoxes.length > 0 ||
    shapes.length > 0 ||
    stickyNotes.length > 0;
  const canUndoAnnotation = annotationState.past.length > 0;
  const isCurrentPageBookmarked = bookmarks.some((b) => b.pageNumber === currentPage);

  const [errorMessage, setErrorMessage] = useState('');
  const [recentDocs, setRecentDocs] = useState<RecentDocumentEntry[]>(() =>
    loadRecentDocuments()
  );
  const [recentProgressMap, setRecentProgressMap] = useState<Record<string, number>>(() =>
    loadRecentProgressMap()
  );
  const [annotatedDocKeys, setAnnotatedDocKeys] = useState<Set<string>>(() =>
    loadAnnotatedDocKeys()
  );
  const [cachedRecentNames, setCachedRecentNames] = useState<Set<string>>(() => new Set());
  const [coverThumbnails, setCoverThumbnails] = useState<Map<string, string>>(() => new Map());
  const [pageGridOpen, setPageGridOpen] = useState(false);
  const [readAloudOpen, setReadAloudOpen] = useState(false);
  const [autoScrollOpen, setAutoScrollOpen] = useState(false);
  const [readingStats, setReadingStats] = useState<DailyReadingStats>(() =>
    loadDailyReadingStats()
  );
  const [organizeModalOpen, setOrganizeModalOpen] = useState(false);
  const [organizeInitialFiles, setOrganizeInitialFiles] = useState<File[] | null>(null);
  const [compressModalOpen, setCompressModalOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [protectModalOpen, setProtectModalOpen] = useState(false);
  const [imagesToPdfOpen, setImagesToPdfOpen] = useState(false);
  const [imagesToPdfMode, setImagesToPdfMode] = useState<ImagesToPdfMode>('images');
  const [exportOptionsOpen, setExportOptionsOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{
    name: string;
    numPages: number;
    sizeBytes?: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [printPages, setPrintPages] = useState<
    Array<{ pageNumber: number; url: string; width: number; height: number }>
  >([]);

  const [passwordState, setPasswordState] = useState<{
    open: boolean;
    incorrect: boolean;
  }>({ open: false, incorrect: false });
  const [printConfirmOpen, setPrintConfirmOpen] = useState(false);

  const [searchQueryInput, setSearchQueryInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [activeResultIndex, setActiveResultIndex] = useState(-1);
  const [searchStatus, setSearchStatus] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const printContainerRef = useRef<HTMLDivElement | null>(null);
  const pendingLoadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const passwordCallbackRef = useRef<((pw: string) => void) | null>(null);
  const textCacheRef = useRef<TextCache>(new Map());
  const sourceBufferRef = useRef<ArrayBuffer | null>(null);
  const stageScrollTopRef = useRef(0);
  const openTabsRef = useRef<OpenPdfTab[]>(openTabs);
  openTabsRef.current = openTabs;
  const activeTabIdRef = useRef<string | null>(activeTabId);
  activeTabIdRef.current = activeTabId;
  const searchTokenRef = useRef(0);
  const scrollNonceRef = useRef(0);
  const dragDepthRef = useRef(0);
  const printTokenRef = useRef(0);
  const pendingPrintTriggerRef = useRef(false);
  const printPagesRef = useRef<
    Array<{ pageNumber: number; url: string; width: number; height: number }>
  >([]);
  const fitModeRef = useRef<FitMode>(fitMode);
  fitModeRef.current = fitMode;
  const latestActiveStateRef = useRef({
    currentPage,
    scale,
    fitMode,
    layoutMode,
    readingFilter,
    rotationOffset,
    scrollProgress,
    bookmarks,
    annotationState,
    searchQueryInput,
    activeQuery,
    searchResults,
    activeResultIndex,
    searchStatus,
    activeSidebarTab: activeTab,
    eraserMode,
    drawMode,
    textMode,
    shapeMode,
    stickyNoteMode,
  });
  latestActiveStateRef.current = {
    currentPage,
    scale,
    fitMode,
    layoutMode,
    readingFilter,
    rotationOffset,
    scrollProgress,
    bookmarks,
    annotationState,
    searchQueryInput,
    activeQuery,
    searchResults,
    activeResultIndex,
    searchStatus,
    activeSidebarTab: activeTab,
    eraserMode,
    drawMode,
    textMode,
    shapeMode,
    stickyNoteMode,
  };
  const androidLoadInFlightRef = useRef(false);
  const androidLoadQueuedRef = useRef(false);
  const wasNativeFullscreenRef = useRef(false);

  const refreshOfflineStorage = useCallback(() => {
    void getCachedRecentNameSet().then(setCachedRecentNames);
  }, []);

  useEffect(() => {
    refreshOfflineStorage();
    void loadAllCoverThumbnails().then(setCoverThumbnails);
  }, [refreshOfflineStorage]);

  useEffect(() => {
    setAnnotatedDocKeys(loadAnnotatedDocKeys());
  }, [annotationState.present, doc]);

  useEffect(() => {
    if (!doc) {
      setPageGridOpen(false);
      setReadAloudOpen(false);
      setOrganizeModalOpen(false);
      setProtectModalOpen(false);
      setExportOptionsOpen(false);
    }
  }, [doc]);

  const clearPrintPages = useCallback(() => {
    for (const page of printPagesRef.current) {
      URL.revokeObjectURL(page.url);
    }
    printPagesRef.current = [];
    setPrintPages([]);
  }, []);

  // Sync OS color scheme listener
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Sync responsive zoom limits when crossing mobile/PC breakpoint
  useEffect(() => {
    const updateBounds = () => {
      const next = getZoomBounds(window.innerWidth);
      setZoomBounds((prev) =>
        prev.minScale === next.minScale && prev.maxScale === next.maxScale ? prev : next
      );
      const effectiveMin =
        fitModeRef.current === 'screen' ||
        (latestActiveStateRef.current.layoutMode === 'single' && window.innerWidth < 640)
          ? 0.25
          : next.minScale;
      setScale((prev) => Math.min(next.maxScale, Math.max(effectiveMin, prev)));
    };
    window.addEventListener('resize', updateBounds);
    return () => window.removeEventListener('resize', updateBounds);
  }, []);

  // Sync .dark class on root element
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Detect interactive fillable AcroForm fields when document changes
  useEffect(() => {
    setFormBannerDismissed(false);
    setFormDirty(false);
    if (!doc) {
      setFormFieldCount(0);
      return;
    }
    let cancelled = false;
    doc.proxy
      .getFieldObjects()
      .then((fields) => {
        if (cancelled) return;
        const count = fields ? Object.keys(fields).length : 0;
        setFormFieldCount(count);
        setFormDirty(doc.proxy.annotationStorage.size > 0);
      })
      .catch(() => {
        if (!cancelled) setFormFieldCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [doc]);

  const handleChangeToneAdjustments = useCallback((next: PageToneAdjustments) => {
    setToneAdjustments(next);
    persistPageToneAdjustments(next);
  }, []);

  // Sync browser native fullscreen exit back into focusMode state
  useEffect(() => {
    const onFullscreenChange = () => {
      const isNativeFs = Boolean(document.fullscreenElement);
      if (isNativeFs) {
        wasNativeFullscreenRef.current = true;
      } else if (wasNativeFullscreenRef.current) {
        wasNativeFullscreenRef.current = false;
        setFocusMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const enterFocusMode = useCallback(() => {
    setSidebarOpen(false);
    setMobileSearchOpen(false);
    setFocusMode(true);
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }, []);

  const exitFocusMode = useCallback(() => {
    wasNativeFullscreenRef.current = false;
    setFocusMode(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const toggleFocusMode = useCallback(() => {
    if (focusMode) {
      exitFocusMode();
    } else {
      enterFocusMode();
    }
  }, [enterFocusMode, exitFocusMode, focusMode]);

  // Cleanup active document tabs and print resources on unmount
  useEffect(() => {
    return () => {
      printTokenRef.current += 1;
      for (const page of printPagesRef.current) {
        URL.revokeObjectURL(page.url);
      }
      printPagesRef.current = [];
      pendingLoadingTaskRef.current?.destroy().catch(() => {});
      for (const tab of openTabsRef.current) {
        tab.loadingTask.destroy().catch(() => {});
      }
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setThemePref((prev) => {
      const next: ThemePreference =
        prev === 'light' ? 'dark' : prev === 'dark' ? 'system' : 'light';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleSelectReadingFilter = useCallback((next: ReadingFilter) => {
    setReadingFilter(next);
    try {
      localStorage.setItem(READING_FILTER_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSelectLayoutMode = useCallback((next: PageLayoutMode) => {
    setLayoutMode(next);
    try {
      localStorage.setItem(LAYOUT_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Persist current reading page, scroll ratio, zoom, color mode, and layout for resume memory
  useEffect(() => {
    if (!doc) return;
    const timer = window.setTimeout(() => {
      saveDocReadingState(doc.fileName, doc.numPages, doc.fileSizeBytes, {
        page: currentPage,
        scrollRatio: scrollProgress,
        scale,
        fitMode,
        readingFilter,
        layoutMode,
        rotationOffset,
        updatedAt: Date.now(),
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [doc, currentPage, scrollProgress, scale, fitMode, readingFilter, layoutMode, rotationOffset]);

  const goToPage = useCallback(
    (page: number) => {
      if (!doc) return;
      const clamped = Math.max(1, Math.min(doc.numPages, Math.trunc(page) || 1));
      setCurrentPage(clamped);
      scrollNonceRef.current += 1;
      setScrollRequest({ page: clamped, nonce: scrollNonceRef.current });
    },
    [doc]
  );

  const closeOverlaySidebar = useCallback(() => {
    if (window.innerWidth < DESKTOP_BREAKPOINT) {
      setSidebarOpen(false);
    }
  }, []);

  const snapshotActiveTabInList = useCallback((tabs: OpenPdfTab[]): OpenPdfTab[] => {
    const currentId = activeTabIdRef.current;
    if (!currentId) return tabs;
    const snap = latestActiveStateRef.current;
    return tabs.map((tab) =>
      tab.id === currentId
        ? {
            ...tab,
            currentPage: snap.currentPage,
            scale: snap.scale,
            fitMode: snap.fitMode,
            layoutMode: snap.layoutMode,
            readingFilter: snap.readingFilter,
            rotationOffset: snap.rotationOffset,
            scrollProgress: snap.scrollProgress,
            scrollTop: stageScrollTopRef.current,
            bookmarks: snap.bookmarks,
            highlightState: {
              present: snap.annotationState.present.highlights,
              past: snap.annotationState.past.map((p) => p.highlights),
            },
            inkStrokes: snap.annotationState.present.inkStrokes,
            signatures: snap.annotationState.present.signatures,
            textBoxes: snap.annotationState.present.textBoxes,
            shapes: snap.annotationState.present.shapes,
            stickyNotes: snap.annotationState.present.stickyNotes,
            annotationPast: snap.annotationState.past,
            textCache: textCacheRef.current,
            searchQueryInput: snap.searchQueryInput,
            activeQuery: snap.activeQuery,
            searchResults: snap.searchResults,
            activeResultIndex: snap.activeResultIndex,
            searchStatus: snap.searchStatus,
            activeSidebarTab: snap.activeSidebarTab,
            eraserMode: snap.eraserMode,
            drawMode: snap.drawMode,
            textMode: snap.textMode,
            shapeMode: snap.shapeMode,
            stickyNoteMode: snap.stickyNoteMode,
          }
        : tab
    );
  }, []);

  const applyTabToWorkspace = useCallback(
    (tab: OpenPdfTab, useRatioScroll = false) => {
      printTokenRef.current += 1;
      pendingPrintTriggerRef.current = false;
      setPrintConfirmOpen(false);
      setIsPrinting(false);
      clearPrintPages();

      searchTokenRef.current += 1;
      sourceBufferRef.current = tab.sourceBuffer;
      textCacheRef.current = tab.textCache;
      stageScrollTopRef.current = tab.scrollTop ?? 0;
      setDoc(tab.doc);
      setOutline(tab.outline);
      setActiveTab(tab.activeSidebarTab);
      setLayoutMode(tab.layoutMode);
      setReadingFilter(tab.readingFilter);
      setRotationOffset(tab.rotationOffset);
      setFitMode(tab.fitMode);
      setScale(tab.scale);
      setMobileSearchOpen(false);
      setCurrentPage(tab.currentPage);
      setScrollProgress(tab.scrollProgress);
      scrollNonceRef.current += 1;
      setScrollRequest({
        page: tab.currentPage,
        scrollRatio: useRatioScroll || tab.scrollProgress > 0 ? tab.scrollProgress : undefined,
        scrollTop: tab.scrollTop,
        scrollScale: tab.scale,
        nonce: scrollNonceRef.current,
      });
      setBookmarks(tab.bookmarks);
      setAnnotationState({
        present: {
          highlights: tab.highlightState.present,
          inkStrokes: tab.inkStrokes,
          signatures: tab.signatures,
          textBoxes: tab.textBoxes,
          shapes: tab.shapes,
          stickyNotes: tab.stickyNotes,
        },
        past: tab.annotationPast,
      });
      setFocusedHighlightId(null);
      setEraserMode(tab.eraserMode);
      setDrawMode(tab.drawMode);
      setTextMode(tab.textMode);
      setShapeMode(tab.shapeMode);
      setStickyNoteMode(tab.stickyNoteMode);
      setPendingSignature(null);
      setSignatureModalOpen(false);
      setSearchQueryInput(tab.searchQueryInput);
      setActiveQuery(tab.activeQuery);
      setSearchResults(tab.searchResults);
      setActiveResultIndex(tab.activeResultIndex);
      setSearchStatus(tab.searchStatus);
      setSidebarOpen(false);
      setErrorMessage('');
      document.title = tab.doc.fileName;
    },
    [clearPrintPages]
  );

  const openFile = useCallback(
    async (file: File | undefined): Promise<boolean> => {
      if (!file) return false;
      const normalizedType = file.type.split(';')[0].trim().toLowerCase();
      const isPdfMime = PDF_MIME_TYPES.has(normalizedType);
      const hasPdfExtension = /\.pdf$/i.test(file.name);

      setErrorMessage('');

      if (!isPdfMime && !hasPdfExtension) {
        let headerBuffer: ArrayBuffer;
        try {
          headerBuffer = await file.slice(0, 1024).arrayBuffer();
        } catch {
          setErrorMessage('Could not read that file from disk.');
          return false;
        }
        if (!hasPdfMagicBytes(headerBuffer)) {
          setErrorMessage('That file is not a PDF.');
          return false;
        }
      }

      let buffer: ArrayBuffer;
      try {
        buffer = await file.arrayBuffer();
      } catch {
        setErrorMessage('Could not read that file from disk.');
        return false;
      }

      if (!isPdfMime && !hasPdfExtension && !hasPdfMagicBytes(buffer)) {
        setErrorMessage('That file is not a PDF.');
        return false;
      }

      const fileSizeBytes = buffer.byteLength;
      const cacheBuffer = buffer.slice(0);

      if (pendingLoadingTaskRef.current) {
        try {
          await pendingLoadingTaskRef.current.destroy();
        } catch {
          // Ignore prior pending task cleanup errors
        }
        pendingLoadingTaskRef.current = null;
      }

      const task = pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        ...OFFLINE_PDFJS_OPTIONS,
      });
      pendingLoadingTaskRef.current = task;

      task.onPassword = (updatePassword: (pw: string) => void, reason: number) => {
        passwordCallbackRef.current = updatePassword;
        setPasswordState({
          open: true,
          incorrect: reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD,
        });
      };

      try {
        const proxy = await task.promise;
        if (pendingLoadingTaskRef.current === task) {
          pendingLoadingTaskRef.current = null;
        }
        setPasswordState({ open: false, incorrect: false });
        passwordCallbackRef.current = null;

        const firstPage = await proxy.getPage(1);
        const baseViewport = firstPage.getViewport({ scale: 1 });
        let rawOutline: OutlineNode[] | null = null;
        try {
          const loadedOutline = await proxy.getOutline();
          rawOutline = (loadedOutline as OutlineNode[] | null) ?? null;
        } catch {
          rawOutline = null;
        }

        const displayFileName = file.name?.trim() || 'document.pdf';
        const tabId = getHighlightDocKey(displayFileName, proxy.numPages, fileSizeBytes);

        void recordRecentDocument(
          {
            name: displayFileName,
            numPages: proxy.numPages,
            sizeBytes: fileSizeBytes,
            lastOpenedAt: Date.now(),
          },
          cacheBuffer
        ).then((nextRecents) => {
          setRecentDocs(nextRecents);
          refreshOfflineStorage();
        });

        void capturePdfCoverThumbnail(proxy, displayFileName).then((dataUrl) => {
          if (!dataUrl) return;
          setCoverThumbnails((prev) => {
            const next = new Map(prev);
            next.set(displayFileName, dataUrl);
            return next;
          });
        });

        const syncedTabs = snapshotActiveTabInList(openTabsRef.current);
        const existingTab = syncedTabs.find((tab) => tab.id === tabId);

        if (existingTab) {
          task.destroy().catch(() => {});
          setOpenTabs(syncedTabs);
          setActiveTabId(existingTab.id);
          applyTabToWorkspace(existingTab, true);
          return true;
        }

        const savedReading = loadDocReadingState(displayFileName, proxy.numPages, fileSizeBytes);
        const bounds = getZoomBounds(window.innerWidth);
        const restoredPage = savedReading
          ? Math.max(1, Math.min(proxy.numPages, Math.trunc(savedReading.page) || 1))
          : 1;
        const restoredRatio = savedReading
          ? Math.min(1, Math.max(0, savedReading.scrollRatio))
          : 0;
        const restoredFitMode: FitMode = savedReading ? savedReading.fitMode : 'width';
        const restoredLayoutMode: PageLayoutMode =
          savedReading?.layoutMode === 'continuous' ||
          savedReading?.layoutMode === 'single' ||
          savedReading?.layoutMode === 'spread'
            ? savedReading.layoutMode
            : latestActiveStateRef.current.layoutMode;
        const minBound =
          restoredFitMode === 'screen' ||
          (restoredLayoutMode === 'single' && window.innerWidth < 640)
            ? 0.25
            : bounds.minScale;
        const restoredScale =
          savedReading && typeof savedReading.scale === 'number' && !Number.isNaN(savedReading.scale)
            ? Math.min(bounds.maxScale, Math.max(minBound, savedReading.scale))
            : bounds.minScale;
        const restoredReadingFilter: ReadingFilter =
          savedReading?.readingFilter === 'original' ||
          savedReading?.readingFilter === 'sepia' ||
          savedReading?.readingFilter === 'night'
            ? savedReading.readingFilter
            : latestActiveStateRef.current.readingFilter;
        const restoredRotationOffset: PageRotation =
          savedReading?.rotationOffset === 90 ||
          savedReading?.rotationOffset === 180 ||
          savedReading?.rotationOffset === 270
            ? savedReading.rotationOffset
            : 0;

        const viewerDoc: ViewerDocument = {
          proxy,
          fileName: displayFileName,
          numPages: proxy.numPages,
          fileSizeBytes,
          baseWidth: Math.max(1, baseViewport.width),
          baseHeight: Math.max(1, baseViewport.height),
        };

        const loadedHighlights = loadDocHighlights(displayFileName, proxy.numPages, fileSizeBytes);
        const loadedInk = loadDocInkStrokes(displayFileName, proxy.numPages, fileSizeBytes);
        const loadedSignatures = loadDocSignatures(displayFileName, proxy.numPages, fileSizeBytes);
        const loadedTextBoxes = loadDocTextBoxes(displayFileName, proxy.numPages, fileSizeBytes);
        const loadedShapes = loadDocShapes(displayFileName, proxy.numPages, fileSizeBytes);
        const loadedStickyNotes = loadDocStickyNotes(displayFileName, proxy.numPages, fileSizeBytes);

        const newTab: OpenPdfTab = {
          id: tabId,
          doc: viewerDoc,
          loadingTask: task,
          sourceBuffer: cacheBuffer,
          outline: rawOutline,
          currentPage: restoredPage,
          scale: restoredScale,
          fitMode: restoredFitMode,
          layoutMode: restoredLayoutMode,
          readingFilter: restoredReadingFilter,
          rotationOffset: restoredRotationOffset,
          scrollProgress: restoredRatio,
          bookmarks: loadDocBookmarks(displayFileName, proxy.numPages, fileSizeBytes),
          highlightState: {
            present: loadedHighlights,
            past: [],
          },
          inkStrokes: loadedInk,
          signatures: loadedSignatures,
          textBoxes: loadedTextBoxes,
          shapes: loadedShapes,
          stickyNotes: loadedStickyNotes,
          annotationPast: [],
          textCache: new Map(),
          searchQueryInput: '',
          activeQuery: '',
          searchResults: [],
          activeResultIndex: -1,
          searchStatus: '',
          activeSidebarTab: 'pages',
          eraserMode: false,
          drawMode: false,
          textMode: false,
          shapeMode: false,
          stickyNoteMode: false,
        };

        setOpenTabs([...syncedTabs, newTab]);
        setActiveTabId(tabId);
        applyTabToWorkspace(newTab, Boolean(savedReading));
        return true;
      } catch (err) {
        if (pendingLoadingTaskRef.current === task) {
          pendingLoadingTaskRef.current = null;
        }
        setPasswordState({ open: false, incorrect: false });
        passwordCallbackRef.current = null;
        const msg = String(err instanceof Error ? err.message : err);
        if (!/destroy/i.test(msg)) {
          setErrorMessage(`This PDF could not be opened (${msg}).`);
        }
        return false;
      }
    },
    [applyTabToWorkspace, snapshotActiveTabInList]
  );

  // Consume PDF files shared via Android Web Share Target (supports multiple PDFs)
  const sharedLoadInFlightRef = useRef(false);
  const loadSharedPdfFromCache = useCallback(async (): Promise<'opened' | 'busy' | 'empty'> => {
    if (typeof caches === 'undefined') return 'empty';
    if (sharedLoadInFlightRef.current) return 'busy';
    sharedLoadInFlightRef.current = true;
    try {
      const cache = await caches.open(SHARE_CACHE_NAME);
      const manifestKey = new URL('/_shared_pdf_manifest', window.location.origin).href;
      const fullKey = new URL(SHARE_CACHE_KEY, window.location.origin).href;

      const manifestRes = await cache.match(manifestKey);
      if (manifestRes) {
        let items: Array<{ key: string; name?: string; type?: string }> = [];
        try {
          const parsed = (await manifestRes.json()) as unknown;
          if (Array.isArray(parsed)) {
            items = parsed.filter(
              (item): item is { key: string; name?: string; type?: string } =>
                Boolean(item && typeof (item as { key?: unknown }).key === 'string')
            );
          }
        } catch {
          items = [];
        }
        await cache.delete(manifestKey);

        const filesToOpen: File[] = [];
        for (let i = 0; i < items.length; i += 1) {
          const entry = items[i];
          const res = await cache.match(entry.key);
          if (!res) continue;
          const rawHeaderName = res.headers.get('X-Shared-Filename');
          const fileName =
            entry.name ||
            (rawHeaderName ? decodeURIComponent(rawHeaderName) : `shared-${i + 1}.pdf`);
          const contentType = entry.type || res.headers.get('Content-Type') || 'application/pdf';
          const blob = await res.blob();
          await cache.delete(entry.key);
          filesToOpen.push(new File([blob], fileName, { type: contentType }));
        }

        await cache.delete(fullKey);
        await cache.delete(SHARE_CACHE_KEY);

        if (filesToOpen.length > 0) {
          for (const file of filesToOpen) {
            await openFile(file);
          }
          return 'opened';
        }
      }

      const response = (await cache.match(fullKey)) ?? (await cache.match(SHARE_CACHE_KEY));
      if (!response) return 'empty';

      const rawName = response.headers.get('X-Shared-Filename');
      const fileName = rawName ? decodeURIComponent(rawName) : 'shared.pdf';
      const contentType = response.headers.get('Content-Type') || 'application/pdf';
      const blob = await response.blob();
      await cache.delete(fullKey);
      await cache.delete(SHARE_CACHE_KEY);

      const file = new File([blob], fileName, { type: contentType });
      await openFile(file);
      return 'opened';
    } catch {
      return 'empty';
    } finally {
      sharedLoadInFlightRef.current = false;
    }
  }, [openFile]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasSharedParam = params.has('shared');
    const hasShareError = params.has('share_error');

    if (hasSharedParam || hasShareError) {
      window.history.replaceState({}, '', '/');
    }

    const timers: number[] = [];
    if (hasShareError) {
      setErrorMessage('Could not load the shared PDF file.');
    } else {
      let resolved = false;
      void loadSharedPdfFromCache().then((status) => {
        if (status === 'opened' || status === 'busy') {
          resolved = true;
          return;
        }
        if (!hasSharedParam) return;
        // Brief retry window in case the SW cache write finishes right after redirect
        [200, 650, 1400].forEach((delay, idx, arr) => {
          timers.push(
            window.setTimeout(() => {
              if (resolved) return;
              void loadSharedPdfFromCache().then((nextStatus) => {
                if (nextStatus === 'opened' || nextStatus === 'busy') {
                  resolved = true;
                } else if (idx === arr.length - 1 && !resolved) {
                  setErrorMessage('Could not load the shared PDF file.');
                }
              });
            }, delay)
          );
        });
      });
    }

    if ('serviceWorker' in navigator) {
      const onSwMessage = (event: MessageEvent) => {
        if (event.data && (event.data as { type?: string }).type === 'SHARED_PDF_READY') {
          void loadSharedPdfFromCache();
        }
      };
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
        for (const id of timers) window.clearTimeout(id);
      };
    }

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [loadSharedPdfFromCache]);

  // Open PDFs handed over by a native Android WebView wrapper (window.QuietAndroid)
  const openFromQuietAndroid = useCallback(
    async (queueIfBusy = false) => {
      if (androidLoadInFlightRef.current) {
        if (queueIfBusy) {
          androidLoadQueuedRef.current = true;
        }
        return;
      }

      const bridge = window.QuietAndroid;
      try {
        if (!bridge?.hasPdf()) return;
      } catch (err) {
        console.error('window.QuietAndroid.hasPdf() failed:', err);
        return;
      }

      androidLoadInFlightRef.current = true;
      try {
        const name = String(bridge.getPdfName?.() ?? '').trim() || 'document.pdf';
        let file: File | null = null;
        let fetchError: unknown = null;

        try {
          const res = await fetch('https://quietpdf.local/pdf', { cache: 'no-store' });
          if (!res.ok) {
            throw new Error(`Fetch failed with status ${res.status} ${res.statusText}`.trim());
          }
          const blob = await res.blob();
          const headerBuffer = await blob.slice(0, 1024).arrayBuffer();
          if (!hasPdfMagicBytes(headerBuffer)) {
            throw new Error('Fetched blob does not contain a %PDF header');
          }
          file = new File([blob], name, { type: 'application/pdf' });
        } catch (err) {
          fetchError = err;
        }

        if (!file) {
          try {
            const base64 = bridge.getPdfBase64?.();
            if (!base64) {
              throw new Error('window.QuietAndroid.getPdfBase64() returned an empty string');
            }
            file = base64ToPdfFile(base64, name);
          } catch (fallbackErr) {
            console.error('Android PDF fetch failed:', fetchError);
            console.error('Android PDF getPdfBase64() fallback failed:', fallbackErr);
            setErrorMessage('Could not load the PDF from Android.');
            return;
          }
        }

        const opened = await openFile(file);
        if (opened) {
          try {
            bridge.clearPdf();
          } catch (clearErr) {
            console.error('window.QuietAndroid.clearPdf() failed:', clearErr);
          }
        }
      } catch (err) {
        console.error('Failed to open Android PDF:', err);
        setErrorMessage('Could not load the PDF from Android.');
      } finally {
        androidLoadInFlightRef.current = false;
        if (androidLoadQueuedRef.current) {
          androidLoadQueuedRef.current = false;
          void openFromQuietAndroid(false);
        }
      }
    },
    [openFile]
  );

  useEffect(() => {
    window.__quietAndroidEventQueued = false;
    void openFromQuietAndroid(false);

    const onQuietAndroidPdf = () => {
      window.__quietAndroidEventQueued = false;
      void openFromQuietAndroid(true);
    };
    const onResumeCheck = () => {
      if (document.visibilityState !== 'hidden') {
        void openFromQuietAndroid(false);
      }
    };

    window.addEventListener('quiet-android-pdf', onQuietAndroidPdf);
    document.addEventListener('quiet-android-pdf', onQuietAndroidPdf);
    window.addEventListener('focus', onResumeCheck);
    window.addEventListener('pageshow', onResumeCheck);
    document.addEventListener('visibilitychange', onResumeCheck);

    const timers: number[] = [];
    if (typeof window.QuietAndroid !== 'undefined') {
      for (const delay of [200, 600, 1500]) {
        timers.push(window.setTimeout(() => void openFromQuietAndroid(false), delay));
      }
    }

    return () => {
      window.removeEventListener('quiet-android-pdf', onQuietAndroidPdf);
      document.removeEventListener('quiet-android-pdf', onQuietAndroidPdf);
      window.removeEventListener('focus', onResumeCheck);
      window.removeEventListener('pageshow', onResumeCheck);
      document.removeEventListener('visibilitychange', onResumeCheck);
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [openFromQuietAndroid]);

  // Open PDFs launched via OS "Open with" on desktop (PWA File Handling API)
  const openFileRef = useRef(openFile);
  openFileRef.current = openFile;

  useEffect(() => {
    if (typeof window === 'undefined' || !('launchQueue' in window) || !window.launchQueue) return;

    const processLaunchParams = async (launchParams: LaunchParams) => {
      try {
        const handles = launchParams?.files;
        if (!handles || handles.length === 0) return;
        for (const handle of handles) {
          if (!handle || typeof handle.getFile !== 'function') continue;
          const file = await handle.getFile();
          if (file) {
            await openFileRef.current(file);
          }
        }
      } catch {
        // Ignore launchQueue errors silently
      }
    };

    window.__launchParamsHandler = processLaunchParams;

    const queued = window.__pendingLaunchParams?.splice(0) ?? [];
    for (const item of queued) {
      void processLaunchParams(item);
    }

    if (window.__pendingLaunchParams === undefined) {
      try {
        window.launchQueue.setConsumer(async (launchParams) => {
          await processLaunchParams(launchParams);
        });
      } catch {
        // Ignore unsupported launchQueue errors silently
      }
    }

    return () => {
      if (window.__launchParamsHandler === processLaunchParams) {
        window.__launchParamsHandler = undefined;
      }
    };
  }, []);

  // Global drag-and-drop listeners
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDragging(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        void openFile(file);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [openFile]);

  const handlePasswordSubmit = useCallback((password: string) => {
    setPasswordState({ open: false, incorrect: false });
    const cb = passwordCallbackRef.current;
    passwordCallbackRef.current = null;
    if (cb) cb(password);
  }, []);

  const handlePasswordCancel = useCallback(() => {
    setPasswordState({ open: false, incorrect: false });
    passwordCallbackRef.current = null;
    if (pendingLoadingTaskRef.current) {
      pendingLoadingTaskRef.current.destroy().catch(() => {});
      pendingLoadingTaskRef.current = null;
    }
    setErrorMessage('Opening cancelled.');
  }, []);

  const handleZoomIn = useCallback(() => {
    setFitMode(null);
    setScale((prev) => Math.min(maxScale, Math.max(minScale, prev * 1.2)));
  }, [maxScale, minScale]);

  const handleZoomOut = useCallback(() => {
    setFitMode(null);
    setScale((prev) => Math.min(maxScale, Math.max(minScale, prev / 1.2)));
  }, [maxScale, minScale]);

  const handleSelectFitMode = useCallback((mode: 'width' | 'screen') => {
    setFitMode(mode);
  }, []);

  const handlePinchScaleCommit = useCallback(
    (nextScale: number) => {
      setFitMode(null);
      setScale(Math.min(maxScale, Math.max(minScale, nextScale)));
    },
    [maxScale, minScale]
  );

  const handleDoubleTapZoom = useCallback(() => {
    if (fitMode !== null) {
      setFitMode(null);
      setScale((prev) => Math.min(maxScale, Math.max(minScale, prev * 1.5)));
    } else {
      setFitMode('width');
    }
  }, [fitMode, maxScale, minScale]);

  useEffect(() => {
    if (!hasAnnotations) {
      setEraserMode(false);
    }
  }, [hasAnnotations]);

  const handleAddHighlights = useCallback(
    (
      entries: Array<{ pageNumber: number; rects: PdfTextHighlightRect[]; text: string }>,
      color: TextHighlightColor,
      note?: string,
      style?: TextHighlightStyle
    ) => {
      if (!doc || entries.length === 0) return;
      const now = Date.now();
      const trimmedNote = note?.trim() || undefined;
      const created: PdfTextHighlight[] = entries.map((entry, idx) => ({
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${now}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
        pageNumber: entry.pageNumber,
        color,
        style: style && style !== 'highlight' ? style : undefined,
        rects: entry.rects,
        text: entry.text,
        note: idx === 0 ? trimmedNote : undefined,
        createdAt: now,
      }));
      setAnnotationState((prev) => {
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          highlights: [...prev.present.highlights, ...created],
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleUpdateHighlightNote = useCallback(
    (highlightId: string, note: string) => {
      if (!doc) return;
      const cleaned = note.trim() || undefined;
      setAnnotationState((prev) => {
        let changed = false;
        const nextHighlights = prev.present.highlights.map((h) => {
          if (h.id !== highlightId) return h;
          if ((h.note ?? undefined) === cleaned) return h;
          changed = true;
          return { ...h, note: cleaned };
        });
        if (!changed) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          highlights: nextHighlights,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleUpdateHighlightColor = useCallback(
    (highlightId: string, color: TextHighlightColor) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        let changed = false;
        const nextHighlights = prev.present.highlights.map((h) => {
          if (h.id !== highlightId || h.color === color) return h;
          changed = true;
          return { ...h, color };
        });
        if (!changed) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          highlights: nextHighlights,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleOpenHighlightNote = useCallback((highlightId: string) => {
    setFocusedHighlightId(highlightId);
    setActiveTab('highlights');
    setSidebarOpen(true);
  }, []);

  const handleRemoveHighlights = useCallback(
    (highlightIds: string[]) => {
      if (!doc || highlightIds.length === 0) return;
      const idSet = new Set(highlightIds);
      setAnnotationState((prev) => {
        const nextHighlights = prev.present.highlights.filter((h) => !idSet.has(h.id));
        if (nextHighlights.length === prev.present.highlights.length) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          highlights: nextHighlights,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleAddInkStroke = useCallback(
    (pageNumber: number, points: PdfInkPoint[]) => {
      if (!doc || points.length === 0) return;
      const now = Date.now();
      const created: PdfInkStroke = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `ink-${now}-${Math.random().toString(36).slice(2, 8)}`,
        pageNumber,
        color: inkColor,
        widthRatio: inkWidthRatio,
        points,
        createdAt: now,
      };
      setAnnotationState((prev) => {
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          inkStrokes: [...prev.present.inkStrokes, created],
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc, inkColor, inkWidthRatio]
  );

  const handleRemoveInkStroke = useCallback(
    (strokeId: string) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        const nextInk = prev.present.inkStrokes.filter((s) => s.id !== strokeId);
        if (nextInk.length === prev.present.inkStrokes.length) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          inkStrokes: nextInk,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handlePlaceSignature = useCallback(
    (pageNumber: number, centerXRatio: number, centerYRatio: number) => {
      if (!doc || !pendingSignature) return;
      const defaultWidthRatio = 0.24;
      const isQuarterTurn = rotationOffset === 90 || rotationOffset === 270;
      const effBaseW = isQuarterTurn ? doc.baseHeight : doc.baseWidth;
      const effBaseH = isQuarterTurn ? doc.baseWidth : doc.baseHeight;
      const pageAspect = effBaseW / Math.max(1, effBaseH);
      const rawHeightRatio =
        (defaultWidthRatio * pageAspect) / Math.max(0.5, pendingSignature.aspectRatio);
      const heightRatio = Math.max(0.04, Math.min(0.45, rawHeightRatio));
      const xRatio = Math.max(0.01, Math.min(1 - defaultWidthRatio - 0.01, centerXRatio - defaultWidthRatio / 2));
      const yRatio = Math.max(0.01, Math.min(1 - heightRatio - 0.01, centerYRatio - heightRatio / 2));
      const now = Date.now();
      const placed: PdfSignaturePlacement = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `sigp-${now}-${Math.random().toString(36).slice(2, 8)}`,
        pageNumber,
        xRatio,
        yRatio,
        widthRatio: defaultWidthRatio,
        heightRatio,
        color: pendingSignature.color,
        strokes: pendingSignature.strokes,
        createdAt: now,
      };
      setAnnotationState((prev) => {
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          signatures: [...prev.present.signatures, placed],
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
      setPendingSignature(null);
    },
    [doc, pendingSignature, rotationOffset]
  );

  const handleUpdateSignaturePlacement = useCallback(
    (
      id: string,
      next: { xRatio: number; yRatio: number; widthRatio: number; heightRatio: number }
    ) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        let changed = false;
        const nextSigs = prev.present.signatures.map((s) => {
          if (s.id !== id) return s;
          changed = true;
          return { ...s, ...next };
        });
        if (!changed) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          signatures: nextSigs,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleRemoveSignaturePlacement = useCallback(
    (id: string) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        const nextSigs = prev.present.signatures.filter((s) => s.id !== id);
        if (nextSigs.length === prev.present.signatures.length) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          signatures: nextSigs,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleAddTextBox = useCallback(
    (pageNumber: number, xRatio: number, yRatio: number): string | null => {
      if (!doc) return null;
      const now = Date.now();
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `txt-${now}-${Math.random().toString(36).slice(2, 8)}`;
      const defaultWidthRatio = 0.28;
      const clampedX = Math.max(0.01, Math.min(1 - defaultWidthRatio, xRatio));
      const clampedY = Math.max(0.01, Math.min(0.92, yRatio));
      const created: PdfTextBox = {
        id,
        pageNumber,
        xRatio: clampedX,
        yRatio: clampedY,
        widthRatio: defaultWidthRatio,
        text: '',
        color: textColor,
        fontSizeRatio: textSizeRatio,
        createdAt: now,
      };
      setAnnotationState((prev) => {
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          textBoxes: [...prev.present.textBoxes, created],
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
      setTextMode(false);
      return id;
    },
    [doc, textColor, textSizeRatio]
  );

  const handleUpdateTextBox = useCallback(
    (id: string, patch: Partial<Pick<PdfTextBox, 'xRatio' | 'yRatio' | 'widthRatio' | 'text'>>) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        let changed = false;
        const nextBoxes = prev.present.textBoxes.map((tb) => {
          if (tb.id !== id) return tb;
          changed = true;
          return { ...tb, ...patch };
        });
        if (!changed) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          textBoxes: nextBoxes,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleRemoveTextBox = useCallback(
    (id: string) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        const nextBoxes = prev.present.textBoxes.filter((tb) => tb.id !== id);
        if (nextBoxes.length === prev.present.textBoxes.length) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          textBoxes: nextBoxes,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleAddShape = useCallback(
    (
      pageNumber: number,
      startXRatio: number,
      startYRatio: number,
      endXRatio: number,
      endYRatio: number
    ) => {
      if (!doc) return;
      const now = Date.now();
      const created: PdfShapeAnnotation = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `sh-${now}-${Math.random().toString(36).slice(2, 8)}`,
        pageNumber,
        kind: shapeKind,
        color: inkColor,
        widthRatio: inkWidthRatio,
        startXRatio,
        startYRatio,
        endXRatio,
        endYRatio,
        createdAt: now,
      };
      setAnnotationState((prev) => {
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          shapes: [...prev.present.shapes, created],
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc, inkColor, inkWidthRatio, shapeKind]
  );

  const handleRemoveShape = useCallback(
    (shapeId: string) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        const nextShapes = prev.present.shapes.filter((s) => s.id !== shapeId);
        if (nextShapes.length === prev.present.shapes.length) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          shapes: nextShapes,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleAddStickyNote = useCallback(
    (pageNumber: number, xRatio: number, yRatio: number): string | null => {
      if (!doc) return null;
      const now = Date.now();
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `sn-${now}-${Math.random().toString(36).slice(2, 8)}`;
      const created: PdfStickyNote = {
        id,
        pageNumber,
        xRatio: Math.max(0.03, Math.min(0.97, xRatio)),
        yRatio: Math.max(0.03, Math.min(0.97, yRatio)),
        color: stickyNoteColor,
        text: '',
        createdAt: now,
        updatedAt: now,
      };
      setAnnotationState((prev) => {
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          stickyNotes: [...prev.present.stickyNotes, created],
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
      setStickyNoteMode(false);
      return id;
    },
    [doc, stickyNoteColor]
  );

  const handleUpdateStickyNote = useCallback(
    (
      id: string,
      patch: Partial<Pick<PdfStickyNote, 'text' | 'color' | 'xRatio' | 'yRatio'>>
    ) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        let changed = false;
        const nextNotes = prev.present.stickyNotes.map((sn) => {
          if (sn.id !== id) return sn;
          changed = true;
          return { ...sn, ...patch, updatedAt: Date.now() };
        });
        if (!changed) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          stickyNotes: nextNotes,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleRemoveStickyNote = useCallback(
    (id: string) => {
      if (!doc) return;
      setAnnotationState((prev) => {
        const nextNotes = prev.present.stickyNotes.filter((sn) => sn.id !== id);
        if (nextNotes.length === prev.present.stickyNotes.length) return prev;
        const nextPresent: DocAnnotationSnapshot = {
          ...prev.present,
          stickyNotes: nextNotes,
        };
        persistDocAnnotations(doc, nextPresent);
        return {
          present: nextPresent,
          past: [...prev.past.slice(-99), prev.present],
        };
      });
    },
    [doc]
  );

  const handleRotatePages = useCallback(
    (direction: 'cw' | 'ccw') => {
      if (!doc) return;
      const delta = direction === 'cw' ? 90 : 270;
      setRotationOffset((prev) => (((prev + delta) % 360) as PageRotation));
      setAnnotationState((prev) => {
        const hasAnyInPresent =
          prev.present.highlights.length > 0 ||
          prev.present.inkStrokes.length > 0 ||
          prev.present.signatures.length > 0 ||
          prev.present.textBoxes.length > 0 ||
          prev.present.shapes.length > 0 ||
          prev.present.stickyNotes.length > 0;
        if (!hasAnyInPresent && prev.past.length === 0) return prev;
        const rotatedPresent = rotateAnnotationSnapshot(prev.present, direction);
        const rotatedPast = prev.past.map((snap) => rotateAnnotationSnapshot(snap, direction));
        persistDocAnnotations(doc, rotatedPresent);
        return {
          present: rotatedPresent,
          past: rotatedPast,
        };
      });
    },
    [doc]
  );

  const handleSaveAndPlaceSignature = useCallback((sig: SavedSignature) => {
    setSavedSignatures((prev) => {
      const next = [sig, ...prev].slice(0, 8);
      persistSavedSignatures(next);
      return next;
    });
    setDrawMode(false);
    setShapeMode(false);
    setStickyNoteMode(false);
    setTextMode(false);
    setEraserMode(false);
    setPendingSignature(sig);
    setSignatureModalOpen(false);
  }, []);

  const handlePlaceExistingSignature = useCallback((sig: SavedSignature) => {
    setDrawMode(false);
    setShapeMode(false);
    setStickyNoteMode(false);
    setTextMode(false);
    setEraserMode(false);
    setPendingSignature(sig);
    setSignatureModalOpen(false);
  }, []);

  const handleDeleteSavedSignature = useCallback((sigId: string) => {
    setSavedSignatures((prev) => {
      const next = prev.filter((s) => s.id !== sigId);
      persistSavedSignatures(next);
      return next;
    });
  }, []);

  const handleToggleBookmarkPage = useCallback(
    (pageNumber: number) => {
      if (!doc) return;
      const targetPage = Math.max(1, Math.min(doc.numPages, Math.trunc(pageNumber) || 1));
      setBookmarks((prev) => {
        const existing = prev.find((b) => b.pageNumber === targetPage);
        const next = existing
          ? prev.filter((b) => b.pageNumber !== targetPage)
          : (() => {
              const items = textCacheRef.current.get(targetPage) ?? [];
              const snippet = items
                .map((item) => item.str)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 72);
              const now = Date.now();
              return [
                ...prev,
                {
                  id:
                    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                      ? crypto.randomUUID()
                      : `bm-${targetPage}-${now}`,
                  pageNumber: targetPage,
                  label: snippet,
                  createdAt: now,
                },
              ];
            })();
        saveDocBookmarks(doc.fileName, doc.numPages, doc.fileSizeBytes, next);
        return next;
      });
    },
    [doc]
  );

  const handleRemoveBookmark = useCallback(
    (bookmarkId: string) => {
      if (!doc) return;
      setBookmarks((prev) => {
        const next = prev.filter((b) => b.id !== bookmarkId);
        if (next.length !== prev.length) {
          saveDocBookmarks(doc.fileName, doc.numPages, doc.fileSizeBytes, next);
        }
        return next;
      });
    },
    [doc]
  );

  const handleUndoAnnotation = useCallback(() => {
    if (!doc) return;
    setAnnotationState((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      persistDocAnnotations(doc, previous);
      return {
        present: previous,
        past: prev.past.slice(0, -1),
      };
    });
  }, [doc]);

  const pickSearchResult = useCallback(
    (index: number, list: SearchResult[] = searchResults) => {
      if (!list.length) return;
      const wrapped = ((index % list.length) + list.length) % list.length;
      setActiveResultIndex(wrapped);
      goToPage(list[wrapped].pageNumber);
      setSearchStatus(`${wrapped + 1} of ${list.length}`);
    },
    [goToPage, searchResults]
  );

  const handleSearchSubmit = useCallback(async (overrideQuery?: string) => {
    if (!doc) return;
    const raw = (overrideQuery ?? searchQueryInput).trim();
    if (overrideQuery !== undefined) {
      setSearchQueryInput(raw);
    }
    const q = raw.toLowerCase();
    const token = ++searchTokenRef.current;

    setActiveQuery(q);
    setSearchResults([]);
    setActiveResultIndex(-1);

    if (!q) {
      setSearchStatus('');
      return;
    }

    const found: SearchResult[] = [];
    let totalChars = 0;

    for (let n = 1; n <= doc.numPages; n++) {
      if (token !== searchTokenRef.current) return;
      setSearchStatus(`Searching ${n}/${doc.numPages}`);

      let items = textCacheRef.current.get(n);
      if (!items) {
        const page = await doc.proxy.getPage(n);
        if (token !== searchTokenRef.current) return;
        const content = await page.getTextContent();
        items = content.items.filter(
          (item): item is TextItem => 'str' in item && typeof item.str === 'string'
        );
        textCacheRef.current.set(n, items);
      }

      const line = items.map((item) => item.str).join(' ');
      const lower = line.toLowerCase();
      totalChars += line.replace(/\s/g, '').length;

      let at = 0;
      let idx: number;
      let pageHits = 0;
      while ((idx = lower.indexOf(q, at)) > -1 && found.length < 1000) {
        found.push({
          id: `${n}-${idx}-${found.length}`,
          pageNumber: n,
          before: line.slice(Math.max(0, idx - 30), idx),
          match: line.slice(idx, idx + q.length),
          after: line.slice(idx + q.length, idx + q.length + 40),
        });
        at = idx + q.length;
        pageHits += 1;
        if (pageHits >= 50) break;
      }
    }

    if (token !== searchTokenRef.current) return;

    setSearchResults(found);
    if (found.length > 0) {
      setSearchStatus(`1 of ${found.length}`);
      setActiveResultIndex(0);
      goToPage(found[0].pageNumber);
    } else if (totalChars > 0) {
      setSearchStatus('No matches');
    } else {
      setSearchStatus('No text found');
    }
  }, [doc, goToPage, searchQueryInput]);

  const [jumpBackStack, setJumpBackStack] = useState<number[]>([]);

  useEffect(() => {
    setJumpBackStack([]);
  }, [activeTabId, doc]);

  const handleLinkNavigate = useCallback((fromPage: number, toPage: number) => {
    if (fromPage >= 1 && toPage >= 1 && fromPage !== toPage) {
      setJumpBackStack((prev) => {
        const next = prev[prev.length - 1] === fromPage ? prev : [...prev.slice(-9), fromPage];
        return next;
      });
    }
  }, []);

  const handleJumpBack = useCallback(() => {
    setJumpBackStack((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      goToPage(target);
      return prev.slice(0, -1);
    });
  }, [goToPage]);

  const handleOutlineSelect = useCallback(
    async (item: OutlineNode) => {
      if (!doc) return;
      const targetPage = await resolveDestinationPage(doc.proxy, item.dest);
      if (targetPage > 0) {
        if (targetPage !== currentPage) {
          handleLinkNavigate(currentPage, targetPage);
        }
        goToPage(targetPage);
        closeOverlaySidebar();
      }
    },
    [closeOverlaySidebar, currentPage, doc, goToPage, handleLinkNavigate]
  );

  const handlePrint = useCallback(async () => {
    if (!doc || isPrinting) return;
    const token = ++printTokenRef.current;
    clearPrintPages();
    setIsPrinting(true);
    setErrorMessage('');

    const renderedPages: Array<{
      pageNumber: number;
      url: string;
      width: number;
      height: number;
    }> = [];

    try {
      const printScale = doc.numPages > 30 ? 1.75 : 2.25;
      const canvas = document.createElement('canvas');

      for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
        if (token !== printTokenRef.current) {
          for (const p of renderedPages) URL.revokeObjectURL(p.url);
          return;
        }
        const page = await doc.proxy.getPage(pageNumber);
        if (token !== printTokenRef.current) {
          for (const p of renderedPages) URL.revokeObjectURL(p.url);
          return;
        }

        const viewport = page.getViewport({
          scale: printScale,
          rotation: (page.rotate + rotationOffset) % 360,
        });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

        const renderTask = page.render({
          canvas,
          viewport,
          annotationMode: pdfjsLib.AnnotationMode.ENABLE_STORAGE,
          printAnnotationStorage: doc.proxy.annotationStorage.print,
        });
        await renderTask.promise;

        const pageHighlights = userHighlights.filter((h) => h.pageNumber === pageNumber);
        const pageInk = inkStrokes.filter((s) => s.pageNumber === pageNumber);
        const pageSignatures = signatures.filter((s) => s.pageNumber === pageNumber);
        const pageTextBoxes = textBoxes.filter(
          (t) => t.pageNumber === pageNumber && t.text.trim().length > 0
        );

        if (
          pageHighlights.length > 0 ||
          pageInk.length > 0 ||
          pageSignatures.length > 0 ||
          pageTextBoxes.length > 0
        ) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            if (pageHighlights.length > 0) {
              ctx.save();
              ctx.globalCompositeOperation = 'multiply';
              for (const highlight of pageHighlights) {
                ctx.fillStyle = getHighlightOverlayColor(highlight.color);
                for (const rect of highlight.rects) {
                  ctx.fillRect(
                    rect.leftRatio * canvas.width,
                    rect.topRatio * canvas.height,
                    rect.widthRatio * canvas.width,
                    rect.heightRatio * canvas.height
                  );
                }
              }
              ctx.restore();
            }

            if (pageInk.length > 0) {
              ctx.save();
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              for (const stroke of pageInk) {
                if (stroke.points.length === 0) continue;
                ctx.strokeStyle = getInkColorHex(stroke.color);
                ctx.lineWidth = Math.max(1.5, stroke.widthRatio * canvas.width);
                ctx.beginPath();
                ctx.moveTo(
                  stroke.points[0].xRatio * canvas.width,
                  stroke.points[0].yRatio * canvas.height
                );
                if (stroke.points.length === 1) {
                  ctx.lineTo(
                    stroke.points[0].xRatio * canvas.width + 0.1,
                    stroke.points[0].yRatio * canvas.height
                  );
                } else {
                  for (let i = 1; i < stroke.points.length; i++) {
                    const p0 = stroke.points[i - 1];
                    const p1 = stroke.points[i];
                    const midX = ((p0.xRatio + p1.xRatio) / 2) * canvas.width;
                    const midY = ((p0.yRatio + p1.yRatio) / 2) * canvas.height;
                    ctx.quadraticCurveTo(
                      p0.xRatio * canvas.width,
                      p0.yRatio * canvas.height,
                      midX,
                      midY
                    );
                  }
                  const last = stroke.points[stroke.points.length - 1];
                  ctx.lineTo(last.xRatio * canvas.width, last.yRatio * canvas.height);
                }
                ctx.stroke();
              }
              ctx.restore();
            }

            if (pageSignatures.length > 0) {
              ctx.save();
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.lineWidth = Math.max(2, 0.003 * canvas.width);
              for (const sig of pageSignatures) {
                ctx.strokeStyle = getInkColorHex(sig.color);
                for (const stroke of sig.strokes) {
                  if (stroke.length === 0) continue;
                  ctx.beginPath();
                  ctx.moveTo(
                    (sig.xRatio + stroke[0].xRatio * sig.widthRatio) * canvas.width,
                    (sig.yRatio + stroke[0].yRatio * sig.heightRatio) * canvas.height
                  );
                  if (stroke.length === 1) {
                    ctx.lineTo(
                      (sig.xRatio + stroke[0].xRatio * sig.widthRatio) * canvas.width + 0.1,
                      (sig.yRatio + stroke[0].yRatio * sig.heightRatio) * canvas.height
                    );
                  } else {
                    for (let i = 1; i < stroke.length; i++) {
                      const p0 = stroke[i - 1];
                      const p1 = stroke[i];
                      const midX =
                        (sig.xRatio + ((p0.xRatio + p1.xRatio) / 2) * sig.widthRatio) * canvas.width;
                      const midY =
                        (sig.yRatio + ((p0.yRatio + p1.yRatio) / 2) * sig.heightRatio) *
                        canvas.height;
                      ctx.quadraticCurveTo(
                        (sig.xRatio + p0.xRatio * sig.widthRatio) * canvas.width,
                        (sig.yRatio + p0.yRatio * sig.heightRatio) * canvas.height,
                        midX,
                        midY
                      );
                    }
                    const last = stroke[stroke.length - 1];
                    ctx.lineTo(
                      (sig.xRatio + last.xRatio * sig.widthRatio) * canvas.width,
                      (sig.yRatio + last.yRatio * sig.heightRatio) * canvas.height
                    );
                  }
                  ctx.stroke();
                }
              }
              ctx.restore();
            }

            if (pageTextBoxes.length > 0) {
              ctx.save();
              ctx.textBaseline = 'top';
              for (const tb of pageTextBoxes) {
                const fontSizePx = Math.max(10, tb.fontSizeRatio * canvas.width);
                const lineHeightPx = fontSizePx * 1.28;
                ctx.font = `${fontSizePx}px Helvetica, Arial, sans-serif`;
                ctx.fillStyle = getInkColorHex(tb.color);
                const lines = wrapTextLines(tb.text, tb.widthRatio * canvas.width, (line) =>
                  ctx.measureText(line).width
                );
                const startX = tb.xRatio * canvas.width;
                const startY = tb.yRatio * canvas.height;
                lines.forEach((line, idx) => {
                  ctx.fillText(line, startX, startY + idx * lineHeightPx);
                });
              }
              ctx.restore();
            }
          }
        }

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((result) => resolve(result), 'image/png')
        );
        if (!blob) {
          throw new Error('Could not prepare print page.');
        }

        renderedPages.push({
          pageNumber,
          url: URL.createObjectURL(blob),
          width: canvas.width,
          height: canvas.height,
        });
      }

      canvas.width = 0;
      canvas.height = 0;

      if (token !== printTokenRef.current) {
        for (const p of renderedPages) URL.revokeObjectURL(p.url);
        return;
      }

      printPagesRef.current = renderedPages;
      pendingPrintTriggerRef.current = true;
      setPrintPages(renderedPages);
    } catch {
      for (const p of renderedPages) URL.revokeObjectURL(p.url);
      if (token === printTokenRef.current) {
        setIsPrinting(false);
        setErrorMessage('Could not prepare this PDF for printing.');
      }
    }
  }, [clearPrintPages, doc, inkStrokes, isPrinting, rotationOffset, signatures, textBoxes, userHighlights]);

  useEffect(() => {
    if (!pendingPrintTriggerRef.current || printPages.length === 0) return;
    pendingPrintTriggerRef.current = false;

    let cancelled = false;
    const container = printContainerRef.current;

    const triggerPrintDialog = async () => {
      if (container) {
        const imgs = Array.from(container.querySelectorAll('img'));
        await Promise.all(
          imgs.map((img) =>
            img.complete ? Promise.resolve() : img.decode().catch(() => undefined)
          )
        );
      }
      if (cancelled) return;
      requestAnimationFrame(() => {
        if (cancelled) return;
        setIsPrinting(false);
        window.print();
      });
    };

    void triggerPrintDialog();
    return () => {
      cancelled = true;
    };
  }, [printPages]);

  useEffect(() => {
    const onAfterPrint = () => {
      clearPrintPages();
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, [clearPrintPages]);

  const requestPrint = useCallback(() => {
    if (!doc || isPrinting) return;
    setPrintConfirmOpen(true);
  }, [doc, isPrinting]);

  const handleConfirmPrint = useCallback(() => {
    setPrintConfirmOpen(false);
    void handlePrint();
  }, [handlePrint]);

  const handleLookupText = useCallback(
    (phrase: string) => {
      const cleaned = phrase.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      if (window.innerWidth < 1024) {
        setMobileSearchOpen(true);
      }
      void handleSearchSubmit(cleaned);
    },
    [handleSearchSubmit]
  );

  const handleExportMarkdown = useCallback(() => {
    if (!doc) return;
    downloadNotesMarkdown(doc.fileName, doc.numPages, userHighlights, bookmarks, stickyNotes);
  }, [bookmarks, doc, stickyNotes, userHighlights]);

  const handleBackupRestored = useCallback(() => {
    setThemePref(getInitialThemePref());
    setReadingFilter(getInitialReadingFilter());
    setToneAdjustments(loadPageToneAdjustments());
    setLayoutMode(getInitialLayoutMode());
    setSavedSignatures(loadSavedSignatures());
    setRecentDocs(loadRecentDocuments());
    setRecentProgressMap(loadRecentProgressMap());
    setAnnotatedDocKeys(loadAnnotatedDocKeys());
    if (doc) {
      const loadedHighlights = loadDocHighlights(doc.fileName, doc.numPages, doc.fileSizeBytes);
      const loadedInk = loadDocInkStrokes(doc.fileName, doc.numPages, doc.fileSizeBytes);
      const loadedSignatures = loadDocSignatures(doc.fileName, doc.numPages, doc.fileSizeBytes);
      const loadedTextBoxes = loadDocTextBoxes(doc.fileName, doc.numPages, doc.fileSizeBytes);
      const loadedShapes = loadDocShapes(doc.fileName, doc.numPages, doc.fileSizeBytes);
      const loadedStickyNotes = loadDocStickyNotes(doc.fileName, doc.numPages, doc.fileSizeBytes);
      setBookmarks(loadDocBookmarks(doc.fileName, doc.numPages, doc.fileSizeBytes));
      setAnnotationState({
        present: {
          highlights: loadedHighlights,
          inkStrokes: loadedInk,
          signatures: loadedSignatures,
          textBoxes: loadedTextBoxes,
          shapes: loadedShapes,
          stickyNotes: loadedStickyNotes,
        },
        past: [],
      });
    }
  }, [doc]);

  const handleExportPdf = useCallback(
    async (password?: string, stamps?: ExportStampOptions) => {
      if (!doc || isExporting) return;
      setIsExporting(true);
      setErrorMessage('');
      try {
        const hasFormEdits = formDirty || doc.proxy.annotationStorage.size > 0;
        let buffer = sourceBufferRef.current;

        if (hasFormEdits) {
          const savedBytes = await doc.proxy.saveDocument();
          const copy = new Uint8Array(savedBytes.byteLength);
          copy.set(savedBytes);
          buffer = copy.buffer;
        } else if (!buffer) {
          const cachedFile = await getCachedRecentFile(doc.fileName);
          if (cachedFile) {
            buffer = await cachedFile.arrayBuffer();
            sourceBufferRef.current = buffer;
          }
        }

        if (!buffer) {
          throw new Error('Source PDF bytes are unavailable.');
        }
        await exportHighlightedPdf(
          buffer,
          userHighlights,
          doc.fileName,
          hasFormEdits,
          inkStrokes,
          signatures,
          textBoxes,
          rotationOffset,
          password,
          stamps,
          shapes,
          stickyNotes
        );
        if (password) {
          setProtectModalOpen(false);
        }
        if (stamps) {
          setExportOptionsOpen(false);
        }
      } catch {
        setErrorMessage('Could not export this PDF.');
      } finally {
        setIsExporting(false);
      }
    },
    [doc, formDirty, inkStrokes, isExporting, rotationOffset, shapes, signatures, stickyNotes, textBoxes, userHighlights]
  );

  const handleSharePdf = useCallback(async () => {
    if (!doc || isExporting) return;
    setIsExporting(true);
    setErrorMessage('');
    try {
      const hasFormEdits = formDirty || doc.proxy.annotationStorage.size > 0;
      let buffer = sourceBufferRef.current;

      if (hasFormEdits) {
        const savedBytes = await doc.proxy.saveDocument();
        const copy = new Uint8Array(savedBytes.byteLength);
        copy.set(savedBytes);
        buffer = copy.buffer;
      } else if (!buffer) {
        const cachedFile = await getCachedRecentFile(doc.fileName);
        if (cachedFile) {
          buffer = await cachedFile.arrayBuffer();
          sourceBufferRef.current = buffer;
        }
      }

      if (!buffer) {
        throw new Error('Source PDF bytes are unavailable.');
      }
      const { bytes, fileName } = await buildExportedPdf(
        buffer,
        userHighlights,
        doc.fileName,
        hasFormEdits,
        inkStrokes,
        signatures,
        textBoxes,
        rotationOffset,
        undefined,
        undefined,
        shapes,
        stickyNotes
      );
      const safe = new Uint8Array(bytes.byteLength);
      safe.set(bytes);
      const file = new File([safe], fileName, { type: 'application/pdf' });
      const result = await sharePdfFile(file, fileName.replace(/\.pdf$/i, ''));
      if (result.status === 'downloaded') {
        setErrorMessage(result.message);
      }
    } catch {
      setErrorMessage('Could not share this PDF.');
    } finally {
      setIsExporting(false);
    }
  }, [doc, formDirty, inkStrokes, isExporting, rotationOffset, shapes, signatures, stickyNotes, textBoxes, userHighlights]);

  const handleShareRecent = useCallback(async (entry: RecentDocumentEntry) => {
    setErrorMessage('');
    try {
      const cachedFile = await getCachedRecentFile(entry.name);
      if (!cachedFile) {
        setErrorMessage(`“${entry.name}” isn’t cached on this device. Open it first to share.`);
        return;
      }
      const result = await sharePdfFile(cachedFile, entry.name.replace(/\.pdf$/i, ''));
      if (result.status === 'downloaded') {
        setErrorMessage(result.message);
      }
    } catch {
      setErrorMessage('Could not share this PDF.');
    }
  }, []);

  // Track daily reading time & unique pages visited offline
  useEffect(() => {
    if (!doc) return;
    const nextStats = recordPageVisited(doc.fileName, currentPage);
    setReadingStats(nextStats);
  }, [currentPage, doc]);

  useEffect(() => {
    if (!doc) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setReadingStats(recordReadingSeconds(5));
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [doc]);

  // Turn off auto-scroll when entering focus mode or closing document
  useEffect(() => {
    if (!doc || focusMode) {
      setAutoScrollOpen(false);
    }
  }, [doc, focusMode]);

  const readingStatsSummary =
    readingStats.secondsRead >= 10 || readingStats.pagesReadCount > 0
      ? `Today · ${formatReadingDuration(readingStats.secondsRead)} · ${readingStats.pagesReadCount} ${readingStats.pagesReadCount === 1 ? 'page' : 'pages'}`
      : undefined;

  const handleCycleReadingGoal = useCallback(() => {
    setReadingStats((prev) => cycleReadingGoalMinutes(prev.goalMinutes));
  }, []);

  const handleMergeSelectedRecents = useCallback(async (entries: RecentDocumentEntry[]) => {
    setErrorMessage('');
    const files: File[] = [];
    const missing: string[] = [];
    for (const entry of entries) {
      const f = await getCachedRecentFile(entry.name);
      if (f) {
        files.push(f);
      } else {
        missing.push(entry.name);
      }
    }
    if (files.length === 0) {
      setErrorMessage('Selected PDFs are not cached offline yet. Open them first to merge.');
      return;
    }
    if (missing.length > 0) {
      setErrorMessage(`Skipped uncached file${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`);
    }
    setOrganizeInitialFiles(files);
    setOrganizeModalOpen(true);
  }, []);

  const handleShareSelectedRecents = useCallback(async (entries: RecentDocumentEntry[]) => {
    setErrorMessage('');
    const files: File[] = [];
    for (const entry of entries) {
      const f = await getCachedRecentFile(entry.name);
      if (f) files.push(f);
    }
    if (files.length === 0) {
      setErrorMessage('Selected PDFs are not cached offline yet. Open them first to share.');
      return;
    }
    try {
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files })
      ) {
        await navigator.share({ files, title: `${files.length} PDFs` });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    if (files.length === 1) {
      await sharePdfFile(files[0], files[0].name.replace(/\.pdf$/i, ''));
      return;
    }
    setErrorMessage('Multi-file sharing is unavailable on this browser. Try merging or sharing one at a time.');
  }, []);

  const handleRemoveSelectedRecents = useCallback(
    (entries: RecentDocumentEntry[]) => {
      if (entries.length === 0) return;
      const names = new Set(entries.map((e) => e.name));
      for (const entry of entries) {
        void removeCoverThumbnail(entry.name);
      }
      setCoverThumbnails((prev) => {
        const next = new Map(prev);
        for (const name of names) next.delete(name);
        return next;
      });
      void (async () => {
        let latest = recentDocs;
        for (const entry of entries) {
          latest = await removeRecentDocument(entry.name);
        }
        setRecentDocs(latest);
        setCachedRecentNames((prev) => {
          const updated = new Set(prev);
          for (const name of names) updated.delete(name);
          return updated;
        });
        refreshOfflineStorage();
      })();
    },
    [recentDocs, refreshOfflineStorage]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!doc) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        requestPrint();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (focusMode) {
          exitFocusMode();
        }
        if (window.innerWidth < DESKTOP_BREAKPOINT) {
          setMobileSearchOpen(true);
          requestAnimationFrame(() => {
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
          });
        } else {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'z'
      ) {
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
        if (passwordState.open || printConfirmOpen || signatureModalOpen) return;
        if (canUndoAnnotation) {
          e.preventDefault();
          handleUndoAnnotation();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (signatureModalOpen) {
          setSignatureModalOpen(false);
          return;
        }
        if (pendingSignature) {
          setPendingSignature(null);
          return;
        }
        if (drawMode) {
          setDrawMode(false);
          return;
        }
        if (shapeMode) {
          setShapeMode(false);
          return;
        }
        if (stickyNoteMode) {
          setStickyNoteMode(false);
          return;
        }
        if (textMode) {
          setTextMode(false);
          return;
        }
        if (eraserMode) {
          setEraserMode(false);
          return;
        }
        if (sidebarOpen) {
          setSidebarOpen(false);
          return;
        }
        if (mobileSearchOpen) {
          setMobileSearchOpen(false);
          return;
        }
        if (focusMode) {
          exitFocusMode();
          return;
        }
      }

      if (passwordState.open || printConfirmOpen || signatureModalOpen) return;
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        goToPage(currentPage + 1);
      } else if (e.key === 'ArrowLeft') {
        goToPage(currentPage - 1);
      } else if (e.key === '+' || e.key === '=') {
        handleZoomIn();
      } else if (e.key === '-') {
        handleZoomOut();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleToggleBookmarkPage(currentPage);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFocusMode();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canUndoAnnotation,
    currentPage,
    doc,
    drawMode,
    eraserMode,
    exitFocusMode,
    focusMode,
    goToPage,
    handleToggleBookmarkPage,
    handleUndoAnnotation,
    handleZoomIn,
    handleZoomOut,
    mobileSearchOpen,
    passwordState.open,
    pendingSignature,
    printConfirmOpen,
    requestPrint,
    shapeMode,
    sidebarOpen,
    signatureModalOpen,
    stickyNoteMode,
    textMode,
    toggleFocusMode,
  ]);

  const triggerFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleGoHome = useCallback(() => {
    if (doc) {
      const snap = latestActiveStateRef.current;
      saveDocReadingState(doc.fileName, doc.numPages, doc.fileSizeBytes, {
        page: snap.currentPage,
        scrollRatio: snap.scrollProgress,
        scale: snap.scale,
        fitMode: snap.fitMode,
        readingFilter: snap.readingFilter,
        layoutMode: snap.layoutMode,
        rotationOffset: snap.rotationOffset,
        updatedAt: Date.now(),
      });
    }
    if (pendingLoadingTaskRef.current) {
      pendingLoadingTaskRef.current.destroy().catch(() => {});
      pendingLoadingTaskRef.current = null;
    }
    for (const tab of openTabsRef.current) {
      tab.loadingTask.destroy().catch(() => {});
    }
    setOpenTabs([]);
    setActiveTabId(null);
    sourceBufferRef.current = null;
    stageScrollTopRef.current = 0;
    passwordCallbackRef.current = null;
    setPasswordState({ open: false, incorrect: false });

    printTokenRef.current += 1;
    pendingPrintTriggerRef.current = false;
    setPrintConfirmOpen(false);
    setIsPrinting(false);
    setIsExporting(false);
    clearPrintPages();

    searchTokenRef.current += 1;
    textCacheRef.current = new Map();
    setSearchQueryInput('');
    setActiveQuery('');
    setSearchResults([]);
    setActiveResultIndex(-1);
    setSearchStatus('');

    setErrorMessage('');
    setMobileSearchOpen(false);
    setSidebarOpen(false);
    setOutline(null);
    setCurrentPage(1);
    setScrollProgress(0);
    setScrollRequest(null);
    setBookmarks([]);
    setAnnotationState({
      present: {
        highlights: [],
        inkStrokes: [],
        signatures: [],
        textBoxes: [],
        shapes: [],
        stickyNotes: [],
      },
      past: [],
    });
    setFocusedHighlightId(null);
    setEraserMode(false);
    setDrawMode(false);
    setShapeMode(false);
    setStickyNoteMode(false);
    setTextMode(false);
    setAutoScrollOpen(false);
    setReadAloudOpen(false);
    setRotationOffset(0);
    setPendingSignature(null);
    setSignatureModalOpen(false);
    setRecentProgressMap(loadRecentProgressMap());
    exitFocusMode();
    setDoc(null);
    document.title = 'Still Sheet';
  }, [clearPrintPages, doc, exitFocusMode]);

  const isGuardHistoryState = useCallback((): boolean => {
    try {
      return Boolean(
        (window.history.state as { stillSheetGuard?: boolean } | null)?.stillSheetGuard
      );
    } catch {
      return false;
    }
  }, []);

  const backGuardActiveRef = useRef(
    typeof window !== 'undefined' ? isGuardHistoryState() : false
  );
  const backIgnorePopRef = useRef(0);
  const [backReArmTick, setBackReArmTick] = useState(0);

  const hasBackLayer = Boolean(
    doc ||
      passwordState.open ||
      printConfirmOpen ||
      renameTarget ||
      signatureModalOpen ||
      exportOptionsOpen ||
      protectModalOpen ||
      backupModalOpen ||
      organizeModalOpen ||
      compressModalOpen ||
      splitModalOpen ||
      imagesToPdfOpen ||
      pageGridOpen ||
      pendingSignature ||
      drawMode ||
      shapeMode ||
      stickyNoteMode ||
      textMode ||
      eraserMode ||
      autoScrollOpen ||
      readAloudOpen ||
      sidebarOpen ||
      mobileSearchOpen ||
      focusMode
  );

  const hasBackLayerRef = useRef(hasBackLayer);
  hasBackLayerRef.current = hasBackLayer;

  const handleBackNavigation = useCallback(() => {
    if (passwordState.open) {
      handlePasswordCancel();
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (printConfirmOpen) {
      setPrintConfirmOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (renameTarget) {
      setRenameTarget(null);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (signatureModalOpen) {
      setSignatureModalOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (exportOptionsOpen) {
      setExportOptionsOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (protectModalOpen) {
      setProtectModalOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (backupModalOpen) {
      setBackupModalOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (organizeModalOpen) {
      setOrganizeModalOpen(false);
      setOrganizeInitialFiles(null);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (compressModalOpen) {
      setCompressModalOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (splitModalOpen) {
      setSplitModalOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (imagesToPdfOpen) {
      setImagesToPdfOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (pageGridOpen) {
      setPageGridOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (pendingSignature) {
      setPendingSignature(null);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (drawMode) {
      setDrawMode(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (shapeMode) {
      setShapeMode(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (stickyNoteMode) {
      setStickyNoteMode(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (textMode) {
      setTextMode(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (eraserMode) {
      setEraserMode(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (autoScrollOpen) {
      setAutoScrollOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (readAloudOpen) {
      setReadAloudOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (sidebarOpen) {
      setSidebarOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (mobileSearchOpen) {
      setMobileSearchOpen(false);
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (focusMode) {
      exitFocusMode();
      setBackReArmTick((n) => n + 1);
      return;
    }
    if (doc) {
      handleGoHome();
    }
  }, [
    autoScrollOpen,
    backupModalOpen,
    compressModalOpen,
    doc,
    drawMode,
    eraserMode,
    exitFocusMode,
    exportOptionsOpen,
    focusMode,
    handleGoHome,
    handlePasswordCancel,
    imagesToPdfOpen,
    mobileSearchOpen,
    organizeModalOpen,
    pageGridOpen,
    passwordState.open,
    pendingSignature,
    printConfirmOpen,
    protectModalOpen,
    readAloudOpen,
    renameTarget,
    shapeMode,
    sidebarOpen,
    signatureModalOpen,
    splitModalOpen,
    stickyNoteMode,
    textMode,
  ]);

  const handleBackNavigationRef = useRef(handleBackNavigation);
  handleBackNavigationRef.current = handleBackNavigation;

  useEffect(() => {
    const onPopState = () => {
      if (backIgnorePopRef.current > 0) {
        backIgnorePopRef.current -= 1;
        if (hasBackLayerRef.current && !isGuardHistoryState()) {
          try {
            window.history.pushState(
              { ...(window.history.state as Record<string, unknown> | null), stillSheetGuard: true },
              ''
            );
            backGuardActiveRef.current = true;
          } catch {
            // Ignore sandboxed history errors
          }
        }
        return;
      }

      backGuardActiveRef.current = isGuardHistoryState();
      if (hasBackLayerRef.current) {
        handleBackNavigationRef.current();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [isGuardHistoryState]);

  useEffect(() => {
    if (hasBackLayer) {
      if (!backGuardActiveRef.current && !isGuardHistoryState()) {
        try {
          window.history.pushState(
            { ...(window.history.state as Record<string, unknown> | null), stillSheetGuard: true },
            ''
          );
          backGuardActiveRef.current = true;
        } catch {
          // Ignore sandboxed history errors
        }
      } else if (isGuardHistoryState()) {
        backGuardActiveRef.current = true;
      }
    } else if (backGuardActiveRef.current && isGuardHistoryState()) {
      backIgnorePopRef.current += 1;
      backGuardActiveRef.current = false;
      try {
        window.history.back();
      } catch {
        backIgnorePopRef.current = Math.max(0, backIgnorePopRef.current - 1);
      }
    } else {
      backGuardActiveRef.current = false;
    }
  }, [backReArmTick, hasBackLayer, isGuardHistoryState]);

  const handleSelectOpenTab = useCallback(
    (tabId: string) => {
      if (tabId === activeTabIdRef.current) return;
      const syncedTabs = snapshotActiveTabInList(openTabsRef.current);
      const nextTab = syncedTabs.find((tab) => tab.id === tabId);
      if (!nextTab) return;
      setOpenTabs(syncedTabs);
      setActiveTabId(tabId);
      applyTabToWorkspace(nextTab, true);
    },
    [applyTabToWorkspace, snapshotActiveTabInList]
  );

  const handleCloseOpenTab = useCallback(
    (tabId: string) => {
      const currentTabs = openTabsRef.current;
      const closedIndex = currentTabs.findIndex((tab) => tab.id === tabId);
      if (closedIndex === -1) return;

      const closingActive = tabId === activeTabIdRef.current;
      const syncedTabs = snapshotActiveTabInList(currentTabs);
      const targetTab = syncedTabs[closedIndex];
      saveDocReadingState(
        targetTab.doc.fileName,
        targetTab.doc.numPages,
        targetTab.doc.fileSizeBytes,
        {
          page: targetTab.currentPage,
          scrollRatio: targetTab.scrollProgress,
          scale: targetTab.scale,
          fitMode: targetTab.fitMode,
          readingFilter: targetTab.readingFilter,
          layoutMode: targetTab.layoutMode,
          rotationOffset: targetTab.rotationOffset,
          updatedAt: Date.now(),
        }
      );
      targetTab.loadingTask.destroy().catch(() => {});

      const remaining = syncedTabs.filter((tab) => tab.id !== tabId);
      if (remaining.length === 0) {
        openTabsRef.current = [];
        handleGoHome();
        return;
      }

      setOpenTabs(remaining);
      if (closingActive) {
        const nextTab = remaining[Math.min(closedIndex, remaining.length - 1)];
        setActiveTabId(nextTab.id);
        applyTabToWorkspace(nextTab, true);
      }
    },
    [applyTabToWorkspace, handleGoHome, snapshotActiveTabInList]
  );

  const handleOpenRecent = useCallback(
    async (entry: RecentDocumentEntry) => {
      const cachedFile = await getCachedRecentFile(entry.name);
      if (cachedFile) {
        await openFile(cachedFile);
        return;
      }
      setErrorMessage(
        `Could not find an offline copy of \u201c${entry.name}\u201d. Tap + to reopen and cache it.`
      );
    },
    [openFile]
  );

  const handleTogglePinRecent = useCallback((entry: RecentDocumentEntry) => {
    setRecentDocs(togglePinRecentDocument(entry.name));
  }, []);

  const handleRemoveRecent = useCallback(
    (entry: RecentDocumentEntry) => {
      void removeCoverThumbnail(entry.name);
      setCoverThumbnails((prev) => {
        const next = new Map(prev);
        next.delete(entry.name);
        return next;
      });
      void removeRecentDocument(entry.name).then((next) => {
        setRecentDocs(next);
        setCachedRecentNames((prev) => {
          const updated = new Set(prev);
          updated.delete(entry.name);
          return updated;
        });
        refreshOfflineStorage();
      });
    },
    [refreshOfflineStorage]
  );

  const handleClearRecent = useCallback(() => {
    void clearAllCoverThumbnails();
    setCoverThumbnails(new Map());
    void clearRecentDocuments().then(() => {
      setRecentDocs([]);
      setCachedRecentNames(new Set());
      refreshOfflineStorage();
    });
  }, [refreshOfflineStorage]);

  const handleConfirmRename = useCallback(
    async (nextFileName: string) => {
      const target = renameTarget;
      setRenameTarget(null);
      if (!target || target.name === nextFileName) return;

      const oldName = target.name;
      const { entries, newName } = await renameRecentDocument(oldName, nextFileName);
      setRecentDocs(entries);

      const migratedThumb = await renameCoverThumbnail(oldName, newName);
      setCoverThumbnails((prev) => {
        const next = new Map(prev);
        next.delete(oldName);
        if (migratedThumb) next.set(newName, migratedThumb);
        return next;
      });

      // Migrate per-document localStorage keys so annotations, bookmarks & reading state stay intact
      const storageKeys = [
        HIGHLIGHTS_STORAGE_KEY,
        INK_STORAGE_KEY,
        SIGNATURES_STORAGE_KEY,
        TEXTBOXES_STORAGE_KEY,
        SHAPES_STORAGE_KEY,
        STICKY_NOTES_STORAGE_KEY,
        BOOKMARKS_STORAGE_KEY,
        READING_STATE_STORAGE_KEY,
      ];
      const oldPrefix = `${oldName}::`;
      for (const storeKey of storageKeys) {
        try {
          const raw = localStorage.getItem(storeKey);
          if (!raw) continue;
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          if (!parsed || typeof parsed !== 'object') continue;
          let changed = false;
          for (const key of Object.keys(parsed)) {
            if (key.startsWith(oldPrefix)) {
              const suffix = key.slice(oldPrefix.length);
              parsed[`${newName}::${suffix}`] = parsed[key];
              delete parsed[key];
              changed = true;
            }
          }
          if (changed) {
            localStorage.setItem(storeKey, JSON.stringify(parsed));
          }
        } catch {
          // Ignore storage migration errors
        }
      }
      setRecentProgressMap(loadRecentProgressMap());
      refreshOfflineStorage();

      // Update active document & open tab if this PDF is currently open
      setOpenTabs((prev) => {
        let updatedActiveId: string | null = null;
        const nextTabs = prev.map((tab) => {
          if (tab.doc.fileName !== oldName) return tab;
          const nextTabId = getHighlightDocKey(newName, tab.doc.numPages, tab.doc.fileSizeBytes);
          if (tab.id === activeTabIdRef.current) {
            updatedActiveId = nextTabId;
          }
          return {
            ...tab,
            id: nextTabId,
            doc: { ...tab.doc, fileName: newName },
          };
        });
        if (updatedActiveId) {
          setActiveTabId(updatedActiveId);
        }
        return nextTabs;
      });

      setDoc((prev) => (prev && prev.fileName === oldName ? { ...prev, fileName: newName } : prev));
    },
    [refreshOfflineStorage, renameTarget]
  );

  const [toolbarAutoHidden, setToolbarAutoHidden] = useState(false);
  const toolbarAutoHiddenRef = useRef(false);
  toolbarAutoHiddenRef.current = toolbarAutoHidden;
  const ignoreToolbarScrollUntilRef = useRef(0);

  const anyToolOrPanelActive =
    sidebarOpen ||
    mobileSearchOpen ||
    drawMode ||
    textMode ||
    shapeMode ||
    stickyNoteMode ||
    eraserMode ||
    Boolean(pendingSignature) ||
    readAloudOpen ||
    autoScrollOpen ||
    pageGridOpen ||
    signatureModalOpen ||
    exportOptionsOpen ||
    imagesToPdfOpen ||
    organizeModalOpen ||
    compressModalOpen ||
    splitModalOpen ||
    protectModalOpen ||
    backupModalOpen ||
    printConfirmOpen ||
    Boolean(renameTarget) ||
    Boolean(passwordState);

  useEffect(() => {
    if (!doc || focusMode || layoutMode === 'single' || anyToolOrPanelActive) {
      setToolbarAutoHidden(false);
      return;
    }
    const stage = document.querySelector<HTMLElement>('.pdf-scroll-stage');
    if (!stage) return;

    let lastTop = stage.scrollTop;
    let deltaAccum = 0;
    let lastDir: 'up' | 'down' | null = null;

    const onScroll = () => {
      const now = performance.now();
      const top = stage.scrollTop;
      if (now < ignoreToolbarScrollUntilRef.current) {
        lastTop = top;
        deltaAccum = 0;
        return;
      }
      const dy = top - lastTop;
      lastTop = top;
      if (Math.abs(dy) < 1) return;

      if (top < 72) {
        if (toolbarAutoHiddenRef.current) {
          ignoreToolbarScrollUntilRef.current = now + 380;
          setToolbarAutoHidden(false);
        }
        deltaAccum = 0;
        lastDir = null;
        return;
      }

      const dir = dy > 0 ? 'down' : 'up';
      if (dir !== lastDir) {
        lastDir = dir;
        deltaAccum = 0;
      }
      deltaAccum += Math.abs(dy);

      if (dir === 'down' && !toolbarAutoHiddenRef.current && top > 180 && deltaAccum >= 64) {
        ignoreToolbarScrollUntilRef.current = now + 380;
        setToolbarAutoHidden(true);
        deltaAccum = 0;
      } else if (dir === 'up' && toolbarAutoHiddenRef.current && deltaAccum >= 32) {
        ignoreToolbarScrollUntilRef.current = now + 380;
        setToolbarAutoHidden(false);
        deltaAccum = 0;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !toolbarAutoHiddenRef.current) return;
      if (e.clientY <= 40) {
        ignoreToolbarScrollUntilRef.current = performance.now() + 380;
        setToolbarAutoHidden(false);
      }
    };

    stage.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      stage.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [anyToolOrPanelActive, doc, focusMode, layoutMode, activeTabId]);

  const toolbarVisible = !focusMode && !toolbarAutoHidden;
  const [toolbarMounted, setToolbarMounted] = useState(toolbarVisible);
  const [toolbarClosing, setToolbarClosing] = useState(false);

  useEffect(() => {
    if (!doc) {
      setToolbarMounted(toolbarVisible);
      setToolbarClosing(false);
      return;
    }
    if (toolbarVisible) {
      setToolbarMounted(true);
      setToolbarClosing(false);
      return;
    }
    if (!toolbarMounted) return;
    setToolbarClosing(true);
    const timer = window.setTimeout(() => {
      setToolbarMounted(false);
      setToolbarClosing(false);
    }, 270);
    return () => window.clearTimeout(timer);
  }, [doc, toolbarMounted, toolbarVisible]);

  const floatingGlass = getFloatingGlassClasses(readingFilter, isDark);
  const bottomPillOpen =
    drawMode ||
    textMode ||
    shapeMode ||
    stickyNoteMode ||
    eraserMode ||
    Boolean(pendingSignature) ||
    readAloudOpen ||
    autoScrollOpen;

  return (
    <>
      <div className="no-print relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#f2f0eb] text-[#1a1a18] dark:bg-[#141412] dark:text-[#f2f0eb]">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,application/x-pdf,application/acrobat,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) {
            void openFile(file);
          }
        }}
      />

      {doc ? (
        <>
          {toolbarMounted ? (
            <Toolbar
              className={
                toolbarClosing
                  ? 'pointer-events-none absolute inset-x-0 top-0 toolbar-slide-out'
                  : 'relative toolbar-slide-in'
              }
              fileName={doc.fileName}
              currentPage={currentPage}
              numPages={doc.numPages}
              scrollProgress={scrollProgress}
              fitMode={fitMode}
              layoutMode={layoutMode}
              sidebarOpen={sidebarOpen}
              mobileSearchOpen={mobileSearchOpen}
              searchQueryInput={searchQueryInput}
              searchStatus={searchStatus}
              hasSearchResults={searchResults.length > 0}
              isDark={isDark}
              themePref={themePref}
              isPrinting={isPrinting}
              isExporting={isExporting}
              hasHighlights={userHighlights.length > 0}
              hasAnnotations={hasAnnotations}
              hasBookmarksOrHighlights={
                userHighlights.length > 0 || bookmarks.length > 0 || stickyNotes.length > 0
              }
              canUndoAnnotation={canUndoAnnotation}
              eraserMode={eraserMode}
              drawMode={drawMode}
              textMode={textMode}
              shapeMode={shapeMode}
              stickyNoteMode={stickyNoteMode}
              placingSignature={Boolean(pendingSignature)}
              readAloudOpen={readAloudOpen}
              autoScrollOpen={autoScrollOpen}
              readingStats={readingStats}
              readingStatsSummary={readingStatsSummary}
              onCycleReadingGoal={handleCycleReadingGoal}
              isCurrentPageBookmarked={isCurrentPageBookmarked}
              readingFilter={readingFilter}
              toneAdjustments={toneAdjustments}
              focusMode={focusMode}
              openTabs={openTabs.map((tab) => ({
                id: tab.id,
                fileName: tab.doc.fileName,
                currentPage: tab.id === activeTabId ? currentPage : tab.currentPage,
                numPages: tab.doc.numPages,
              }))}
              activeTabId={activeTabId}
              searchInputRef={searchInputRef}
              onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
              onToggleMobileSearch={() => setMobileSearchOpen((prev) => !prev)}
              onChooseFile={triggerFilePicker}
              onGoToPage={goToPage}
              onSelectFitMode={handleSelectFitMode}
              onSelectLayoutMode={handleSelectLayoutMode}
              onOpenPageGrid={() => setPageGridOpen(true)}
              onToggleReadAloud={() => {
                setReadAloudOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    setAutoScrollOpen(false);
                    setDrawMode(false);
                    setShapeMode(false);
                    setStickyNoteMode(false);
                    setTextMode(false);
                    setEraserMode(false);
                    setPendingSignature(null);
                  }
                  return next;
                });
              }}
              onToggleAutoScroll={() => {
                setAutoScrollOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    setReadAloudOpen(false);
                    setDrawMode(false);
                    setShapeMode(false);
                    setStickyNoteMode(false);
                    setTextMode(false);
                    setEraserMode(false);
                    setPendingSignature(null);
                  }
                  return next;
                });
              }}
              onOpenProtectPdf={() => setProtectModalOpen(true)}
              onOpenImagesToPdf={() => {
                setImagesToPdfMode('images');
                setImagesToPdfOpen(true);
              }}
              onOpenScanDocument={() => {
                setImagesToPdfMode('scan');
                setImagesToPdfOpen(true);
              }}
              onOpenExportOptions={() => setExportOptionsOpen(true)}
              onExportMarkdown={handleExportMarkdown}
              onRenamePdf={() =>
                setRenameTarget({
                  name: doc.fileName,
                  numPages: doc.numPages,
                  sizeBytes: doc.fileSizeBytes,
                })
              }
              onSearchInputChange={setSearchQueryInput}
              onSearchSubmit={() => void handleSearchSubmit()}
              onPrevMatch={() => pickSearchResult(activeResultIndex - 1)}
              onNextMatch={() => pickSearchResult(activeResultIndex + 1)}
              onPrint={requestPrint}
              onSharePdf={() => void handleSharePdf()}
              onExportPdf={() => void handleExportPdf()}
              onToggleTheme={toggleTheme}
              onToggleFocusMode={toggleFocusMode}
              onGoHome={handleGoHome}
              onToggleEraserMode={() => {
                setEraserMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setDrawMode(false);
                    setShapeMode(false);
                    setStickyNoteMode(false);
                    setTextMode(false);
                    setPendingSignature(null);
                    setReadAloudOpen(false);
                  }
                  return next;
                });
              }}
              onToggleDrawMode={() => {
                setDrawMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setShapeMode(false);
                    setStickyNoteMode(false);
                    setTextMode(false);
                    setEraserMode(false);
                    setPendingSignature(null);
                    setReadAloudOpen(false);
                  }
                  return next;
                });
              }}
              onToggleShapeMode={() => {
                setShapeMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setDrawMode(false);
                    setStickyNoteMode(false);
                    setTextMode(false);
                    setEraserMode(false);
                    setPendingSignature(null);
                    setReadAloudOpen(false);
                  }
                  return next;
                });
              }}
              onToggleStickyNoteMode={() => {
                setStickyNoteMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setDrawMode(false);
                    setShapeMode(false);
                    setTextMode(false);
                    setEraserMode(false);
                    setPendingSignature(null);
                    setReadAloudOpen(false);
                  }
                  return next;
                });
              }}
              onToggleTextMode={() => {
                setTextMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setDrawMode(false);
                    setShapeMode(false);
                    setStickyNoteMode(false);
                    setEraserMode(false);
                    setPendingSignature(null);
                    setReadAloudOpen(false);
                  }
                  return next;
                });
              }}
              onChangeToneAdjustments={handleChangeToneAdjustments}
              onRotateLeft={() => handleRotatePages('ccw')}
              onRotateRight={() => handleRotatePages('cw')}
              onOpenSignatureModal={() => {
                setDrawMode(false);
                setShapeMode(false);
                setStickyNoteMode(false);
                setTextMode(false);
                setEraserMode(false);
                setReadAloudOpen(false);
                setSignatureModalOpen(true);
              }}
              onUndoAnnotation={handleUndoAnnotation}
              onToggleBookmark={() => handleToggleBookmarkPage(currentPage)}
              onSelectReadingFilter={handleSelectReadingFilter}
              onSelectOpenTab={handleSelectOpenTab}
              onCloseOpenTab={handleCloseOpenTab}
            />
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 border-b border-[#1a1a18]/20 bg-[#ffffff] px-4 py-2 text-sm text-[#b91c1c] dark:border-[#2e2e2a] dark:bg-[#1e1e1b] dark:text-[#f87171]"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage('')}
                aria-label="Dismiss message"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] bg-transparent hover:bg-[#1a1a18]/8 active:opacity-70 dark:hover:bg-[#f2f0eb]/10"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <div
            className={`relative flex min-h-0 flex-1 overflow-hidden ${
              !focusMode && !mobileSearchOpen && !errorMessage ? '-mt-[41px]' : ''
            }`}
          >
            <Sidebar
              key={activeTabId ?? 'sidebar'}
              open={sidebarOpen}
              activeTab={activeTab}
              doc={doc}
              currentPage={currentPage}
              outline={outline}
              bookmarks={bookmarks}
              userHighlights={userHighlights}
              stickyNotes={stickyNotes}
              focusedHighlightId={focusedHighlightId}
              topInset={!focusMode && !toolbarAutoHidden && !mobileSearchOpen && !errorMessage}
              onSelectTab={(tab) => {
                setFocusedHighlightId(null);
                setActiveTab(tab);
              }}
              onSelectPage={(page) => {
                goToPage(page);
                closeOverlaySidebar();
              }}
              onSelectOutlineItem={(item) => void handleOutlineSelect(item)}
              onToggleBookmarkPage={handleToggleBookmarkPage}
              onRemoveBookmark={handleRemoveBookmark}
              onUpdateHighlightNote={handleUpdateHighlightNote}
              onUpdateHighlightColor={handleUpdateHighlightColor}
              onRemoveHighlight={(id) => handleRemoveHighlights([id])}
              onUpdateStickyNote={handleUpdateStickyNote}
              onRemoveStickyNote={handleRemoveStickyNote}
              onExportMarkdown={handleExportMarkdown}
              onCloseDrawer={() => {
                setFocusedHighlightId(null);
                setSidebarOpen(false);
              }}
            />

            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <PdfStage
                key={activeTabId ?? 'stage'}
                doc={doc}
                scale={scale}
                minScale={minScale}
                maxScale={maxScale}
                currentPage={currentPage}
                fitMode={fitMode}
                layoutMode={layoutMode}
                readingFilter={readingFilter}
                toneAdjustments={toneAdjustments}
                rotationOffset={rotationOffset}
                focusMode={focusMode}
                topOverlayInset={!focusMode && !toolbarAutoHidden && !mobileSearchOpen && !errorMessage}
                sidebarOpen={sidebarOpen}
                activeQuery={activeQuery}
                scrollRequest={scrollRequest}
                scrollTopRef={stageScrollTopRef}
                textCacheRef={textCacheRef}
                userHighlights={userHighlights}
                inkStrokes={inkStrokes}
                shapes={shapes}
                stickyNotes={stickyNotes}
                signatures={signatures}
                textBoxes={textBoxes}
                eraserMode={eraserMode}
                drawMode={drawMode}
                textMode={textMode}
                shapeMode={shapeMode}
                shapeKind={shapeKind}
                stickyNoteMode={stickyNoteMode}
                inkColor={inkColor}
                inkWidthRatio={inkWidthRatio}
                pendingSignature={pendingSignature}
                onAddHighlights={handleAddHighlights}
                onRemoveHighlights={handleRemoveHighlights}
                onAddInkStroke={handleAddInkStroke}
                onRemoveInkStroke={handleRemoveInkStroke}
                onAddShape={handleAddShape}
                onRemoveShape={handleRemoveShape}
                onAddStickyNote={handleAddStickyNote}
                onUpdateStickyNote={handleUpdateStickyNote}
                onRemoveStickyNote={handleRemoveStickyNote}
                onPlaceSignature={handlePlaceSignature}
                onUpdateSignaturePlacement={handleUpdateSignaturePlacement}
                onRemoveSignaturePlacement={handleRemoveSignaturePlacement}
                onAddTextBox={handleAddTextBox}
                onUpdateTextBox={handleUpdateTextBox}
                onRemoveTextBox={handleRemoveTextBox}
                onFormFieldActivity={() => setFormDirty(true)}
                onOpenHighlightNote={handleOpenHighlightNote}
                onLookupText={handleLookupText}
                isDark={isDark}
                onLinkNavigate={handleLinkNavigate}
                onNavigatePage={goToPage}
                onFitScaleComputed={setScale}
                onPinchScaleCommit={handlePinchScaleCommit}
                onDoubleTapZoom={handleDoubleTapZoom}
                onVisiblePageChange={setCurrentPage}
                onScrollProgressChange={setScrollProgress}
              />

              {!focusMode && formFieldCount > 0 && !formBannerDismissed ? (
                <div className="pointer-events-none absolute top-[calc(41px+0.6rem)] right-0 left-0 z-20 flex justify-center px-3">
                  <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-[#fbfaf7]/94 px-3 py-1.5 text-[11.5px] font-medium text-[#1a1a18] shadow-[0_10px_28px_rgba(26,26,24,0.16)] backdrop-blur-xl dark:bg-[#1e1e1b]/94 dark:text-[#f2f0eb] dark:shadow-[0_12px_32px_rgba(0,0,0,0.55)]">
                    <span className="h-2 w-2 rounded-full bg-[#2563eb] dark:bg-[#60a5fa]" aria-hidden="true" />
                    <span>
                      {formDirty
                        ? 'Form edited offline'
                        : `${formFieldCount} fillable ${formFieldCount === 1 ? 'field' : 'fields'}`}
                    </span>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => void handleExportPdf()}
                      className="cursor-pointer rounded-full bg-[#1a1a18] px-2.5 py-0.5 text-[11px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 disabled:opacity-40 dark:bg-[#f2f0eb] dark:text-[#141412]"
                    >
                      Save Filled PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormBannerDismissed(true)}
                      aria-label="Dismiss fillable form banner"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#5c5c56] hover:bg-[#1a1a18]/[0.08] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.12] dark:hover:text-[#f2f0eb]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : null}

              {focusMode ? (
                <div className="absolute top-[calc(0.75rem+var(--app-safe-top,0px))] right-[calc(0.75rem+var(--app-safe-right,0px))] z-30 flex items-center gap-0.5 rounded-full bg-[#f2f0eb]/90 p-1 shadow-[0_8px_22px_rgba(26,26,24,0.16)] backdrop-blur-md sm:right-[calc(1.25rem+var(--app-safe-right,0px))] dark:bg-[#0d1617]/90 dark:shadow-[0_10px_26px_rgba(0,0,0,0.55)]">
                  <button
                    type="button"
                    onClick={() => goToPage(currentPage - 1)}
                    disabled={currentPage <= 1}
                    aria-label="Previous page"
                    title="Previous page"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-transparent text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.1] disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#f2f0eb] dark:hover:bg-[#7ee7df]/[0.16] dark:focus-visible:ring-[#7ee7df]/40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="font-mono-tabular px-1.5 text-[11px] font-semibold whitespace-nowrap text-[#1a1a18]/85 dark:text-[#7ee7df]">
                    {currentPage} / {doc.numPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => goToPage(currentPage + 1)}
                    disabled={currentPage >= doc.numPages}
                    aria-label="Next page"
                    title="Next page"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-transparent text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.1] disabled:cursor-not-allowed disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#f2f0eb] dark:hover:bg-[#7ee7df]/[0.16] dark:focus-visible:ring-[#7ee7df]/40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span
                    aria-hidden="true"
                    className="mx-0.5 h-3.5 w-px bg-[#1a1a18]/[0.14] dark:bg-[#f2f0eb]/[0.16]"
                  />
                  <button
                    type="button"
                    onClick={exitFocusMode}
                    aria-label="Exit distraction-free fullscreen mode"
                    title="Exit fullscreen mode (Esc)"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18]/[0.08] text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.16] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:bg-[#7ee7df]/[0.16] dark:text-[#7ee7df] dark:hover:bg-[#7ee7df]/[0.26] dark:focus-visible:ring-[#7ee7df]/40"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : doc.numPages <= 1 ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-[calc(1rem+var(--app-safe-right,0px))] bottom-[calc(1rem+var(--app-safe-bottom,0px))] z-20 px-1 py-0.5 select-none md:right-[calc(2rem+var(--app-safe-right,0px))] md:bottom-[calc(2rem+var(--app-safe-bottom,0px))]"
                >
                  <span className="font-mono-tabular text-[11px] font-bold tracking-[0.08em] uppercase whitespace-nowrap text-[#1a1a18]/75 dark:text-[#f2f0eb]/75">
                    PAGE {String(currentPage).padStart(2, '0')} // {String(doc.numPages).padStart(2, '0')}
                  </span>
                </div>
              ) : null}
            </div>

            {isDragging ? (
              <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#f2f0eb]/85 p-6 backdrop-blur-[2px] dark:bg-[#141412]/85">
                <div className="flex flex-col items-center gap-3 px-10 py-8 text-center">
                  <Upload className="h-8 w-8 text-[#1a1a18] dark:text-[#f2f0eb]" aria-hidden="true" />
                  <p className="font-display text-base font-extrabold text-[#1a1a18] dark:text-[#f2f0eb]">
                    Drop PDF to open
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          {jumpBackStack.length > 0 ? (
            <div
              className={`pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3 transition-[bottom] duration-200 ${
                focusMode
                  ? 'bottom-[calc(1.25rem+var(--app-safe-bottom,0px))]'
                  : bottomPillOpen
                    ? 'bottom-[calc(7.35rem+var(--app-safe-bottom,0px))] md:bottom-[calc(4.75rem+var(--app-safe-bottom,0px))]'
                    : 'bottom-[calc(4.1rem+var(--app-safe-bottom,0px))] md:bottom-[calc(1.25rem+var(--app-safe-bottom,0px))]'
              }`}
            >
              <div
                className={`pointer-events-auto inline-flex items-center gap-0.5 rounded-full py-1 pr-1 pl-1.5 popover-panel-in ${floatingGlass.surface}`}
              >
                <button
                  type="button"
                  onClick={handleJumpBack}
                  aria-label={`Jump back to page ${jumpBackStack[jumpBackStack.length - 1]}`}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 ${floatingGlass.iconBtnHover}`}
                >
                  <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="font-mono-tabular whitespace-nowrap">
                    Back to p. {jumpBackStack[jumpBackStack.length - 1]}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setJumpBackStack([])}
                  aria-label="Dismiss jump back button"
                  title="Dismiss"
                  className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 ${floatingGlass.iconBtnHover}`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {!focusMode ? (
            <>
              <AnnotationPillBar
                drawMode={drawMode}
                textMode={textMode}
                shapeMode={shapeMode}
                stickyNoteMode={stickyNoteMode}
                eraserMode={eraserMode}
                placingSignature={Boolean(pendingSignature)}
                shapeKind={shapeKind}
                stickyNoteColor={stickyNoteColor}
                inkColor={inkColor}
                inkWidthRatio={inkWidthRatio}
                textColor={textColor}
                textSizeRatio={textSizeRatio}
                canUndo={canUndoAnnotation}
                readingFilter={readingFilter}
                isDark={isDark}
                onSelectShapeKind={setShapeKind}
                onSelectStickyNoteColor={setStickyNoteColor}
                onSelectInkColor={setInkColor}
                onSelectInkWidthRatio={setInkWidthRatio}
                onSelectTextColor={setTextColor}
                onSelectTextSizeRatio={setTextSizeRatio}
                onToggleEraser={() => {
                  setDrawMode(false);
                  setShapeMode(false);
                  setStickyNoteMode(false);
                  setTextMode(false);
                  setPendingSignature(null);
                  setEraserMode(true);
                }}
                onUndo={handleUndoAnnotation}
                onDone={() => {
                  setDrawMode(false);
                  setShapeMode(false);
                  setStickyNoteMode(false);
                  setTextMode(false);
                  setEraserMode(false);
                  setPendingSignature(null);
                }}
              />
              <ReadAloudPillBar
                open={readAloudOpen}
                doc={doc.proxy}
                currentPage={currentPage}
                numPages={doc.numPages}
                readingFilter={readingFilter}
                isDark={isDark}
                textCacheRef={textCacheRef}
                onNavigatePage={goToPage}
                onClose={() => setReadAloudOpen(false)}
              />
              <AutoScrollPillBar
                open={autoScrollOpen}
                layoutMode={layoutMode}
                readingFilter={readingFilter}
                isDark={isDark}
                onClose={() => setAutoScrollOpen(false)}
              />
              <MobileBottomBar
                currentPage={currentPage}
                numPages={doc.numPages}
                readingFilter={readingFilter}
                isDark={isDark}
                onGoToPage={goToPage}
                onOpenPageGrid={() => setPageGridOpen(true)}
              />
            </>
          ) : null}
        </>
      ) : (
        <EmptyDropzone
          isDragging={isDragging}
          errorMessage={errorMessage}
          isDark={isDark}
          themePref={themePref}
          recentDocs={recentDocs}
          cachedRecentNames={cachedRecentNames}
          recentProgressMap={recentProgressMap}
          annotatedDocKeys={annotatedDocKeys}
          coverThumbnails={coverThumbnails}
          onChooseFile={triggerFilePicker}
          onOpenRecent={(entry) => void handleOpenRecent(entry)}
          onTogglePinRecent={handleTogglePinRecent}
          onShareRecent={(entry) => void handleShareRecent(entry)}
          onRenameRecent={(entry) =>
            setRenameTarget({
              name: entry.name,
              numPages: entry.numPages,
              sizeBytes: entry.sizeBytes,
            })
          }
          onRemoveRecent={handleRemoveRecent}
          onMergeSelectedRecents={(entries) => void handleMergeSelectedRecents(entries)}
          onShareSelectedRecents={(entries) => void handleShareSelectedRecents(entries)}
          onRemoveSelectedRecents={handleRemoveSelectedRecents}
          onClearRecent={handleClearRecent}
          onOpenImagesToPdf={() => {
            setImagesToPdfMode('images');
            setImagesToPdfOpen(true);
          }}
          onOpenScanDocument={() => {
            setImagesToPdfMode('scan');
            setImagesToPdfOpen(true);
          }}
          onOpenMergePdf={() => {
            setOrganizeInitialFiles(null);
            setOrganizeModalOpen(true);
          }}
          onOpenCompressPdf={() => setCompressModalOpen(true)}
          onOpenSplitPdf={() => setSplitModalOpen(true)}
          onOpenBackup={() => setBackupModalOpen(true)}
          onToggleTheme={toggleTheme}
          readingStatsSummary={readingStatsSummary}
          headerAction={
            <UpdateAlertsButton
              updateAvailable={updateAvailable}
              permission={permission}
              alertsEnabled={alertsEnabled}
              checkStatus={checkStatus}
              onToggleAlerts={toggleAlerts}
              onSendPreview={sendPreviewAlert}
              onCheckNow={checkNow}
              onUpdateNow={() => void applyUpdate()}
            />
          }
        />
      )}

      <RenamePdfModal
        open={Boolean(renameTarget)}
        currentName={renameTarget?.name ?? ''}
        existingNames={recentDocs.map((entry) => entry.name)}
        onConfirm={(nextName) => void handleConfirmRename(nextName)}
        onCancel={() => setRenameTarget(null)}
      />

      {doc ? (
        <>
          <PageGridModal
            open={pageGridOpen}
            doc={doc.proxy}
            currentPage={currentPage}
            bookmarks={bookmarks.map((b) => b.pageNumber)}
            readingFilter={readingFilter}
            onSelectPage={goToPage}
            onClose={() => setPageGridOpen(false)}
          />
          <ProtectPdfModal
            open={protectModalOpen}
            fileName={doc.fileName}
            isExporting={isExporting}
            onConfirm={(pw) => void handleExportPdf(pw)}
            onCancel={() => setProtectModalOpen(false)}
          />
          <ExportOptionsModal
            open={exportOptionsOpen}
            fileName={doc.fileName}
            isExporting={isExporting}
            onConfirm={(stamps, pw) => void handleExportPdf(pw, stamps)}
            onCancel={() => setExportOptionsOpen(false)}
          />
        </>
      ) : null}

      <CompressPdfModal
        open={compressModalOpen}
        fileName={doc?.fileName ?? 'document.pdf'}
        sourceProxy={doc?.proxy ?? null}
        sourceBuffer={doc ? sourceBufferRef.current : null}
        onOpenCopy={async (file) => {
          await openFile(file);
        }}
        onClose={() => setCompressModalOpen(false)}
      />

      <SplitPdfModal
        open={splitModalOpen}
        fileName={doc?.fileName ?? 'document.pdf'}
        numPages={doc?.numPages ?? 0}
        sourceBuffer={doc ? sourceBufferRef.current : null}
        onOpenCopy={async (file) => {
          await openFile(file);
        }}
        onClose={() => setSplitModalOpen(false)}
      />

      <OrganizePdfModal
        open={organizeModalOpen}
        fileName={doc?.fileName ?? 'merged-document.pdf'}
        sourceProxy={doc?.proxy ?? null}
        sourceBuffer={doc ? sourceBufferRef.current : null}
        initialFiles={organizeInitialFiles}
        onOpenOrganizedFile={async (file) => {
          await openFile(file);
        }}
        onClose={() => {
          setOrganizeModalOpen(false);
          setOrganizeInitialFiles(null);
        }}
      />

      <ImagesToPdfModal
        open={imagesToPdfOpen}
        initialMode={imagesToPdfMode}
        onOpenGeneratedPdf={async (file) => {
          await openFile(file);
        }}
        onClose={() => setImagesToPdfOpen(false)}
      />

      <BackupRestoreModal
        open={backupModalOpen}
        onRestored={handleBackupRestored}
        onClose={() => setBackupModalOpen(false)}
      />

      <SignatureModal
        open={signatureModalOpen}
        savedSignatures={savedSignatures}
        defaultColor={inkColor}
        onSaveAndPlace={handleSaveAndPlaceSignature}
        onPlaceExisting={handlePlaceExistingSignature}
        onDeleteSaved={handleDeleteSavedSignature}
        onClose={() => setSignatureModalOpen(false)}
      />

      <PasswordModal
        open={passwordState.open}
        incorrect={passwordState.incorrect}
        onSubmit={handlePasswordSubmit}
        onCancel={handlePasswordCancel}
      />

      <PrintConfirmModal
        open={printConfirmOpen && Boolean(doc)}
        fileName={doc?.fileName ?? ''}
        numPages={doc?.numPages ?? 0}
        fileSizeBytes={doc?.fileSizeBytes ?? 0}
        onConfirm={handleConfirmPrint}
        onCancel={() => setPrintConfirmOpen(false)}
      />

      <UpdatePromptBanner
        visible={showBanner}
        isUpdating={isUpdating}
        hasOpenDoc={Boolean(doc)}
        permission={permission}
        onUpdate={() => void applyUpdate()}
        onDismiss={dismissBanner}
        onEnableAlerts={() => void enableAlerts()}
      />
      </div>

      {printPages.length > 0 ? (
        <div ref={printContainerRef} className="print-only hidden bg-white">
          {printPages.map((page) => (
            <div key={page.pageNumber} className="print-page">
              <img
                src={page.url}
                alt={`Page ${page.pageNumber}`}
                width={page.width}
                height={page.height}
              />
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
