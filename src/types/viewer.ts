import type { PDFDocumentLoadingTask, PDFDocumentProxy, TextItem } from 'pdfjs-dist/types/src/display/api';

export type SidebarTab = 'pages' | 'contents' | 'bookmarks' | 'highlights';

export type ThemePreference = 'light' | 'dark' | 'system';

export type ReadingFilter = 'original' | 'sepia' | 'night';

export type PageLayoutMode = 'continuous' | 'single' | 'spread';

export type FitMode = 'width' | 'screen' | null;

export type TextHighlightColor = 'red' | 'green' | 'blue' | 'pink' | 'yellow';

export type TextHighlightStyle = 'highlight' | 'underline' | 'strikethrough';

export type ShapeKind = 'rect' | 'ellipse' | 'arrow' | 'line';

export type InkColor = 'black' | 'blue' | 'red' | 'green';

export type PageRotation = 0 | 90 | 180 | 270;

export interface PageToneAdjustments {
  brightness: number; // 60..125 (percent)
  warmth: number; // 0..100 (percent)
}

export interface PdfBookmark {
  id: string;
  pageNumber: number;
  label: string;
  createdAt: number;
}

export interface SavedReadingState {
  page: number;
  scrollRatio: number;
  scale: number;
  fitMode: FitMode;
  readingFilter?: ReadingFilter;
  layoutMode?: PageLayoutMode;
  rotationOffset?: PageRotation;
  updatedAt: number;
}

export interface PdfTextHighlightRect {
  leftRatio: number;
  topRatio: number;
  widthRatio: number;
  heightRatio: number;
}

export interface PdfTextHighlight {
  id: string;
  pageNumber: number;
  color: TextHighlightColor;
  style?: TextHighlightStyle;
  rects: PdfTextHighlightRect[];
  text: string;
  note?: string;
  createdAt: number;
}

export interface PdfInkPoint {
  xRatio: number;
  yRatio: number;
}

export interface PdfInkStroke {
  id: string;
  pageNumber: number;
  color: InkColor;
  widthRatio: number;
  points: PdfInkPoint[];
  createdAt: number;
}

export interface SavedSignature {
  id: string;
  label: string;
  color: InkColor;
  aspectRatio: number;
  strokes: PdfInkPoint[][];
  createdAt: number;
}

export interface PdfSignaturePlacement {
  id: string;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  heightRatio: number;
  color: InkColor;
  strokes: PdfInkPoint[][];
  createdAt: number;
}

export interface PdfTextBox {
  id: string;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  widthRatio: number;
  text: string;
  color: InkColor;
  fontSizeRatio: number;
  createdAt: number;
}

export interface PdfShapeAnnotation {
  id: string;
  pageNumber: number;
  kind: ShapeKind;
  color: InkColor;
  widthRatio: number;
  startXRatio: number;
  startYRatio: number;
  endXRatio: number;
  endYRatio: number;
  createdAt: number;
}

export interface PdfStickyNote {
  id: string;
  pageNumber: number;
  xRatio: number;
  yRatio: number;
  color: TextHighlightColor;
  text: string;
  createdAt: number;
  updatedAt: number;
}

export interface DocAnnotationSnapshot {
  highlights: PdfTextHighlight[];
  inkStrokes: PdfInkStroke[];
  signatures: PdfSignaturePlacement[];
  textBoxes: PdfTextBox[];
  shapes: PdfShapeAnnotation[];
  stickyNotes: PdfStickyNote[];
}

export interface SearchResult {
  id: string;
  pageNumber: number;
  before: string;
  match: string;
  after: string;
}

export interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items: OutlineNode[];
}

export interface HighlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type TextCache = Map<number, TextItem[]>;

export interface ViewerDocument {
  proxy: PDFDocumentProxy;
  fileName: string;
  numPages: number;
  fileSizeBytes: number;
  baseWidth: number;
  baseHeight: number;
}

export interface OpenPdfTab {
  id: string;
  doc: ViewerDocument;
  loadingTask: PDFDocumentLoadingTask;
  sourceBuffer: ArrayBuffer;
  outline: OutlineNode[] | null;
  currentPage: number;
  scale: number;
  fitMode: FitMode;
  layoutMode: PageLayoutMode;
  readingFilter: ReadingFilter;
  rotationOffset: PageRotation;
  scrollProgress: number;
  scrollTop?: number;
  bookmarks: PdfBookmark[];
  highlightState: {
    present: PdfTextHighlight[];
    past: PdfTextHighlight[][];
  };
  inkStrokes: PdfInkStroke[];
  signatures: PdfSignaturePlacement[];
  textBoxes: PdfTextBox[];
  shapes: PdfShapeAnnotation[];
  stickyNotes: PdfStickyNote[];
  annotationPast: DocAnnotationSnapshot[];
  textCache: TextCache;
  searchQueryInput: string;
  activeQuery: string;
  searchResults: SearchResult[];
  activeResultIndex: number;
  searchStatus: string;
  activeSidebarTab: SidebarTab;
  eraserMode: boolean;
  drawMode: boolean;
  textMode: boolean;
  shapeMode: boolean;
  stickyNoteMode: boolean;
}

export interface RecentDocumentEntry {
  name: string;
  numPages: number;
  sizeBytes?: number;
  lastOpenedAt: number;
  pinned?: boolean;
  cachedOffline?: boolean;
}

export interface QuietAndroidBridge {
  hasPdf: () => boolean;
  getPdfName: () => string;
  getPdfBase64?: () => string;
  clearPdf: () => void;
}

export interface LaunchParams {
  targetURL?: string;
  files?: ReadonlyArray<FileSystemFileHandle>;
}

export interface LaunchQueue {
  setConsumer: (consumer: (launchParams: LaunchParams) => void | Promise<void>) => void;
}

declare global {
  const __APP_BUILD_ID__: string;
  interface Window {
    QuietAndroid?: QuietAndroidBridge;
    launchQueue?: LaunchQueue;
    __quietAndroidEventQueued?: boolean;
    __pendingLaunchParams?: LaunchParams[];
    __launchParamsHandler?: (launchParams: LaunchParams) => void | Promise<void>;
  }
}
