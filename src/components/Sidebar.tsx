import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  MessageSquarePlus,
  Pencil,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type { RenderTask } from 'pdfjs-dist/types/src/display/api';
import { resolveDestinationPage } from '../lib/pdf';
import type {
  OutlineNode,
  PdfBookmark,
  PdfStickyNote,
  PdfTextHighlight,
  SidebarTab,
  TextHighlightColor,
  ViewerDocument,
} from '../types/viewer';
import { HIGHLIGHT_COLOR_OPTIONS } from './HighlightOptionsPopover';

interface SidebarProps {
  open: boolean;
  activeTab: SidebarTab;
  doc: ViewerDocument;
  currentPage: number;
  outline: OutlineNode[] | null;
  bookmarks: PdfBookmark[];
  userHighlights: PdfTextHighlight[];
  stickyNotes?: PdfStickyNote[];
  focusedHighlightId?: string | null;
  topInset?: boolean;
  onSelectTab: (tab: SidebarTab) => void;
  onSelectPage: (page: number) => void;
  onSelectOutlineItem: (item: OutlineNode) => void;
  onToggleBookmarkPage: (page: number) => void;
  onRemoveBookmark: (bookmarkId: string) => void;
  onUpdateHighlightNote: (highlightId: string, note: string) => void;
  onUpdateHighlightColor?: (highlightId: string, color: TextHighlightColor) => void;
  onRemoveHighlight: (highlightId: string) => void;
  onUpdateStickyNote?: (noteId: string, patch: Partial<Pick<PdfStickyNote, 'text' | 'color'>>) => void;
  onRemoveStickyNote?: (noteId: string) => void;
  onExportMarkdown?: () => void;
  onCloseDrawer: () => void;
}

interface ThumbnailTileProps {
  doc: ViewerDocument;
  pageNumber: number;
  active: boolean;
  placeholderHeight: number;
  observer: IntersectionObserver | null;
  onSelect: (page: number) => void;
  registerNode: (pageNumber: number, el: HTMLButtonElement | null) => void;
}

function ThumbnailTile({
  doc,
  pageNumber,
  active,
  placeholderHeight,
  observer,
  onSelect,
  registerNode,
}: ThumbnailTileProps) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setRendered(false);
    setVisible(false);
  }, [doc, pageNumber]);

  useEffect(() => {
    const el = buttonRef.current;
    registerNode(pageNumber, el);
    if (!el || !observer) return;

    const handleIntersect = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (custom.detail) {
        setVisible(true);
      }
    };

    el.addEventListener('pdf-thumb-visible', handleIntersect);
    observer.observe(el);

    return () => {
      el.removeEventListener('pdf-thumb-visible', handleIntersect);
      observer.unobserve(el);
      registerNode(pageNumber, null);
    };
  }, [observer, pageNumber, registerNode]);

  useEffect(() => {
    if (!visible || rendered) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    (async () => {
      try {
        const page = await doc.proxy.getPage(pageNumber);
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const thumbScale = 280 / Math.max(1, baseViewport.width);
        const viewport = page.getViewport({ scale: thumbScale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

        renderTask = page.render({
          canvas,
          viewport,
        });
        await renderTask.promise;
        if (!cancelled) {
          setRendered(true);
        }
      } catch {
        // Ignore cancelled thumbnail render tasks
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancellation errors
        }
      }
    };
  }, [doc, pageNumber, rendered, visible]);

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={() => onSelect(pageNumber)}
      aria-label={`Page ${pageNumber}`}
      aria-current={active ? 'page' : undefined}
      className="group mx-auto mb-3.5 flex w-[144px] cursor-pointer flex-col items-center gap-1.5 text-center active:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a18] dark:focus-visible:outline-[#f2f0eb]"
    >
      <div
        style={{ height: rendered ? 'auto' : `${placeholderHeight}px` }}
        className={`flex w-full items-center justify-center overflow-hidden rounded-[2px] bg-white transition-colors ${
          active
            ? 'border-2 border-[#1a1a18] dark:border-[#f2f0eb]'
            : 'border border-[#1a1a18]/20 group-hover:border-[#1a1a18] dark:border-[#2e2e2a] dark:group-hover:border-[#f2f0eb]'
        }`}
      >
        <canvas
          ref={canvasRef}
          className={`block w-full ${rendered ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
      <span
        className={`font-mono-tabular px-1 py-0.5 text-xs ${
          active
            ? 'font-bold underline underline-offset-4 text-[#1a1a18] dark:text-[#f2f0eb]'
            : 'text-[#5c5c56] dark:text-[#a3a199]'
        }`}
      >
        {String(pageNumber).padStart(2, '0')}
      </span>
    </button>
  );
}

interface FlatOutlineEntry {
  path: string;
  item: OutlineNode;
  depth: number;
  hasChildren: boolean;
}

function flattenOutline(items: OutlineNode[], parentPath = '', depth = 0): FlatOutlineEntry[] {
  const result: FlatOutlineEntry[] = [];
  items.forEach((item, idx) => {
    const path = parentPath ? `${parentPath}-${idx}` : String(idx);
    const hasChildren = Boolean(item.items && item.items.length > 0);
    result.push({ path, item, depth, hasChildren });
    if (hasChildren) {
      result.push(...flattenOutline(item.items, path, depth + 1));
    }
  });
  return result;
}

function collectMatchingPaths(items: OutlineNode[], query: string, parentPath = ''): Set<string> {
  const matches = new Set<string>();
  const q = query.trim().toLowerCase();
  if (!q) return matches;

  const walk = (nodes: OutlineNode[], prefix: string): boolean => {
    let anyMatched = false;
    nodes.forEach((node, idx) => {
      const path = prefix ? `${prefix}-${idx}` : String(idx);
      const selfMatches = (node.title || 'Untitled').toLowerCase().includes(q);
      const childMatched = node.items && node.items.length > 0 ? walk(node.items, path) : false;
      if (selfMatches || childMatched) {
        matches.add(path);
        anyMatched = true;
      }
    });
    return anyMatched;
  };

  walk(items, parentPath);
  return matches;
}

interface OutlineTreeProps {
  items: OutlineNode[];
  parentPath?: string;
  depth?: number;
  collapsedPaths: Set<string>;
  visiblePaths: Set<string> | null;
  pageNumbers: Map<string, number>;
  activePath: string | null;
  isFiltering: boolean;
  onToggleCollapse: (path: string) => void;
  onSelect: (item: OutlineNode) => void;
}

function OutlineTree({
  items,
  parentPath = '',
  depth = 0,
  collapsedPaths,
  visiblePaths,
  pageNumbers,
  activePath,
  isFiltering,
  onToggleCollapse,
  onSelect,
}: OutlineTreeProps) {
  return (
    <ul
      className={
        depth === 0
          ? 'space-y-0.5'
          : 'mt-0.5 ml-3.5 space-y-0.5 border-l border-[#1a1a18]/12 pl-1.5 dark:border-[#f2f0eb]/12'
      }
    >
      {items.map((item, idx) => {
        const path = parentPath ? `${parentPath}-${idx}` : String(idx);
        if (visiblePaths && !visiblePaths.has(path)) {
          return null;
        }
        const hasChildren = Boolean(item.items && item.items.length > 0);
        const isCollapsed = !isFiltering && collapsedPaths.has(path);
        const isActive = activePath === path;
        const resolvedPage = pageNumbers.get(path);
        const title = item.title || 'Untitled';

        return (
          <li key={path}>
            <div
              className={`group flex items-start rounded-[2px] transition-colors ${
                isActive
                  ? 'border-l-2 border-[#1a1a18] bg-[#1a1a18]/6 dark:border-[#f2f0eb] dark:bg-[#f2f0eb]/8'
                  : 'border-l-2 border-transparent hover:bg-[#1a1a18]/5 dark:hover:bg-[#f2f0eb]/6'
              }`}
            >
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => onToggleCollapse(path)}
                  aria-expanded={!isCollapsed}
                  aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${title}`}
                  className="mt-0.5 inline-flex h-7 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[2px] bg-transparent text-[#5c5c56] transition-colors hover:text-[#1a1a18] active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb] dark:focus-visible:outline-[#f2f0eb]"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <span aria-hidden="true" className="w-2 shrink-0" />
              )}

              <button
                type="button"
                onClick={() => onSelect(item)}
                aria-current={isActive ? 'location' : undefined}
                className="flex min-h-[30px] min-w-0 flex-1 cursor-pointer items-baseline justify-between gap-2 bg-transparent py-1 pr-2 pl-0.5 text-left text-xs leading-snug active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1a1a18] dark:focus-visible:outline-[#f2f0eb]"
              >
                <span
                  className={`min-w-0 flex-1 break-words ${
                    isActive
                      ? 'font-bold text-[#1a1a18] dark:text-[#f2f0eb]'
                      : depth === 0
                        ? 'font-semibold text-[#1a1a18] dark:text-[#f2f0eb]'
                        : 'text-[#1a1a18]/85 dark:text-[#f2f0eb]/85'
                  }`}
                >
                  {title}
                </span>
                {resolvedPage && resolvedPage > 0 ? (
                  <span
                    className={`font-mono-tabular shrink-0 text-[10px] ${
                      isActive
                        ? 'font-bold text-[#1a1a18] dark:text-[#f2f0eb]'
                        : 'text-[#5c5c56] dark:text-[#a3a199]'
                    }`}
                  >
                    {String(resolvedPage).padStart(2, '0')}
                  </span>
                ) : null}
              </button>
            </div>

            {hasChildren && !isCollapsed ? (
              <OutlineTree
                items={item.items}
                parentPath={path}
                depth={depth + 1}
                collapsedPaths={collapsedPaths}
                visiblePaths={visiblePaths}
                pageNumbers={pageNumbers}
                activePath={activePath}
                isFiltering={isFiltering}
                onToggleCollapse={onToggleCollapse}
                onSelect={onSelect}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function Sidebar({
  open,
  activeTab,
  doc,
  currentPage,
  outline,
  bookmarks,
  userHighlights,
  stickyNotes = [],
  focusedHighlightId,
  topInset,
  onSelectTab,
  onSelectPage,
  onSelectOutlineItem,
  onToggleBookmarkPage,
  onRemoveBookmark,
  onUpdateHighlightNote,
  onUpdateHighlightColor,
  onRemoveHighlight,
  onUpdateStickyNote,
  onRemoveStickyNote,
  onExportMarkdown,
  onCloseDrawer,
}: SidebarProps) {
  const thumbScrollRef = useRef<HTMLDivElement | null>(null);
  const thumbNodesRef = useRef<Map<number, HTMLButtonElement>>(new Map());
  const [thumbObserver, setThumbObserver] = useState<IntersectionObserver | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingStickyId, setEditingStickyId] = useState<string | null>(null);
  const [stickyDraft, setStickyDraft] = useState('');
  const [notesQuery, setNotesQuery] = useState('');
  const [notesColorFilter, setNotesColorFilter] = useState<TextHighlightColor | 'all'>('all');
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [outlineQuery, setOutlineQuery] = useState('');
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(() => new Set());
  const [outlinePageNumbers, setOutlinePageNumbers] = useState<Map<string, number>>(
    () => new Map()
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const flatOutline = useMemo(
    () => (outline && outline.length > 0 ? flattenOutline(outline) : []),
    [outline]
  );

  const expandablePaths = useMemo(
    () => flatOutline.filter((entry) => entry.hasChildren).map((entry) => entry.path),
    [flatOutline]
  );

  const resolvedOutlineDocRef = useRef<ViewerDocument | null>(null);

  // Reset outline search, collapse state (collapse deep trees for large PDFs), and resolved page map per doc
  useEffect(() => {
    setOutlineQuery('');
    setOutlinePageNumbers(new Map());
    resolvedOutlineDocRef.current = null;
    if (expandablePaths.length > 12) {
      setCollapsedPaths(new Set(expandablePaths));
    } else {
      setCollapsedPaths(new Set());
    }
  }, [doc, expandablePaths]);

  // Lazily resolve chapter destination page numbers when the Outline tab is opened
  useEffect(() => {
    if (!open || activeTab !== 'contents' || flatOutline.length === 0) return;
    if (resolvedOutlineDocRef.current === doc) return;

    let cancelled = false;
    (async () => {
      const nextMap = new Map<string, number>();
      const batchSize = 24;
      for (let i = 0; i < flatOutline.length; i += batchSize) {
        if (cancelled) return;
        const batch = flatOutline.slice(i, i + batchSize);
        const resolved = await Promise.all(
          batch.map(async (entry) => ({
            path: entry.path,
            page: await resolveDestinationPage(doc.proxy, entry.item.dest),
          }))
        );
        if (cancelled) return;
        for (const row of resolved) {
          if (row.page > 0) {
            nextMap.set(row.path, row.page);
          }
        }
      }
      if (!cancelled) {
        resolvedOutlineDocRef.current = doc;
        setOutlinePageNumbers(nextMap);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTab, doc, flatOutline, open]);

  const isFilteringOutline = outlineQuery.trim().length > 0;
  const visibleOutlinePaths = useMemo(() => {
    if (!isFilteringOutline || !outline || outline.length === 0) return null;
    return collectMatchingPaths(outline, outlineQuery);
  }, [isFilteringOutline, outline, outlineQuery]);

  const activeOutlinePath = useMemo(() => {
    if (outlinePageNumbers.size === 0) return null;
    let bestPath: string | null = null;
    let bestPage = -1;
    let bestDepth = -1;
    for (const entry of flatOutline) {
      const page = outlinePageNumbers.get(entry.path);
      if (!page || page > currentPage) continue;
      if (page > bestPage || (page === bestPage && entry.depth >= bestDepth)) {
        bestPath = entry.path;
        bestPage = page;
        bestDepth = entry.depth;
      }
    }
    return bestPath;
  }, [currentPage, flatOutline, outlinePageNumbers]);

  const allExpanded =
    expandablePaths.length > 0 && expandablePaths.every((p) => !collapsedPaths.has(p));

  const handleToggleCollapse = (path: string) => {
    setCollapsedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleToggleExpandAll = () => {
    if (allExpanded) {
      setCollapsedPaths(new Set(expandablePaths));
    } else {
      setCollapsedPaths(new Set());
    }
  };

  useEffect(() => {
    if (open && activeTab === 'highlights' && focusedHighlightId) {
      const target = userHighlights.find((h) => h.id === focusedHighlightId);
      if (target) {
        setEditingNoteId(target.id);
        setNoteDraft(target.note ?? '');
      }
    }
  }, [activeTab, focusedHighlightId, open, userHighlights]);

  const registerThumbNode = (pageNumber: number, el: HTMLButtonElement | null) => {
    if (el) {
      thumbNodesRef.current.set(pageNumber, el);
    } else {
      thumbNodesRef.current.delete(pageNumber);
    }
  };

  useEffect(() => {
    const root = thumbScrollRef.current;
    if (!root || !open) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.dispatchEvent(new CustomEvent('pdf-thumb-visible', { detail: true }));
          }
        }
      },
      { root, rootMargin: '300px 0px' }
    );

    setThumbObserver(io);
    return () => {
      io.disconnect();
      setThumbObserver(null);
    };
  }, [doc, open]);

  useEffect(() => {
    if (!open || activeTab !== 'pages') return;
    const container = thumbScrollRef.current;
    const activeEl = thumbNodesRef.current.get(currentPage);
    if (!container || !activeEl) return;

    const top = activeEl.offsetTop;
    if (top < container.scrollTop || top > container.scrollTop + container.clientHeight - 120) {
      container.scrollTop = Math.max(0, top - 20);
    }
  }, [currentPage, activeTab, open]);

  const sortedBookmarks = useMemo(
    () => [...bookmarks].sort((a, b) => a.pageNumber - b.pageNumber),
    [bookmarks]
  );

  const sortedHighlights = useMemo(
    () =>
      [...userHighlights].sort((a, b) => {
        if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
        const aTop = a.rects[0]?.topRatio ?? 0;
        const bTop = b.rects[0]?.topRatio ?? 0;
        return aTop - bTop;
      }),
    [userHighlights]
  );

  const sortedStickyNotes = useMemo(
    () =>
      [...stickyNotes].sort((a, b) => {
        if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
        return a.yRatio - b.yRatio;
      }),
    [stickyNotes]
  );

  const availableNoteColors = useMemo(() => {
    const present = new Set<TextHighlightColor>();
    for (const h of userHighlights) present.add(h.color);
    for (const sn of stickyNotes) present.add(sn.color);
    return HIGHLIGHT_COLOR_OPTIONS.filter((opt) => present.has(opt.id));
  }, [stickyNotes, userHighlights]);

  const trimmedNotesQuery = notesQuery.trim().toLowerCase();

  const filteredHighlights = useMemo(
    () =>
      sortedHighlights.filter((h) => {
        if (notesColorFilter !== 'all' && h.color !== notesColorFilter) return false;
        if (onlyWithNotes && !(h.note && h.note.trim())) return false;
        if (trimmedNotesQuery) {
          const inText = h.text.toLowerCase().includes(trimmedNotesQuery);
          const inNote = (h.note ?? '').toLowerCase().includes(trimmedNotesQuery);
          if (!inText && !inNote) return false;
        }
        return true;
      }),
    [notesColorFilter, onlyWithNotes, sortedHighlights, trimmedNotesQuery]
  );

  const filteredStickyNotes = useMemo(
    () =>
      sortedStickyNotes.filter((sn) => {
        if (notesColorFilter !== 'all' && sn.color !== notesColorFilter) return false;
        if (trimmedNotesQuery && !sn.text.toLowerCase().includes(trimmedNotesQuery)) return false;
        return true;
      }),
    [notesColorFilter, sortedStickyNotes, trimmedNotesQuery]
  );

  const handleCopyQuote = (id: string, text: string) => {
    const clean = text.trim();
    if (!clean || !navigator.clipboard) return;
    void navigator.clipboard
      .writeText(clean)
      .then(() => {
        setCopiedId(id);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1400);
      })
      .catch(() => {});
  };

  const isCurrentPageBookmarked = bookmarks.some((b) => b.pageNumber === currentPage);

  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setRendered(true);
      let raf1 = 0;
      let raf2 = 0;
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setVisible(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }
    setVisible(false);
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!rendered) return null;

  const placeholderHeight = Math.max(80, Math.round((140 * doc.baseHeight) / doc.baseWidth));
  const pagesArray = Array.from({ length: doc.numPages }, (_, i) => i + 1);

  const tabs: { id: SidebarTab; label: string }[] = [
    { id: 'pages', label: 'Pages' },
    { id: 'contents', label: 'Outline' },
    { id: 'bookmarks', label: 'Marks' },
    { id: 'highlights', label: 'Notes' },
  ];

  const swatchMap = new Map(HIGHLIGHT_COLOR_OPTIONS.map((opt) => [opt.id, opt.swatchHex]));

  return (
    <>
      {/* Click-away backdrop over the PDF stage */}
      <div
        onClick={onCloseDrawer}
        aria-hidden="true"
        className={`absolute inset-0 z-30 bg-black/25 backdrop-blur-[1px] transition-opacity duration-200 ease-out motion-reduce:transition-none sm:bg-transparent sm:backdrop-blur-none ${
          visible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Vertical column popup */}
      <div
        role="dialog"
        aria-label="Document navigation menu"
        className={`absolute left-2 z-40 flex max-h-[min(72vh,560px)] w-[min(312px,calc(100%-16px))] flex-col overflow-hidden rounded-2xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/96 shadow-[0_18px_48px_rgba(26,26,24,0.16),0_4px_14px_rgba(26,26,24,0.08)] backdrop-blur-xl transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:left-5 dark:border-[#f2f0eb]/[0.12] dark:bg-[#1b1b18]/96 dark:shadow-[0_22px_54px_rgba(0,0,0,0.6),0_4px_16px_rgba(0,0,0,0.35)] ${
          topInset ? 'top-[48px]' : 'top-2'
        } ${
          visible
            ? 'translate-x-0 opacity-100'
            : 'pointer-events-none -translate-x-6 opacity-0'
        }`}
      >
        {/* Tabs & Close header */}
        <div className="flex shrink-0 items-center gap-1 border-b border-[#1a1a18]/[0.08] px-2 pt-2 pb-1.5 dark:border-[#f2f0eb]/[0.09]">
          <div role="tablist" aria-label="Menu sections" className="flex min-w-0 flex-1 items-center gap-0.5 rounded-xl bg-[#1a1a18]/[0.045] p-0.5 dark:bg-[#f2f0eb]/[0.05]">
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onSelectTab(tab.id)}
                  className={`font-mono-tabular h-7 flex-1 cursor-pointer rounded-lg px-1.5 text-[10.5px] tracking-[0.03em] uppercase whitespace-nowrap transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:focus-visible:ring-[#f2f0eb]/25 ${
                    isSelected
                      ? 'bg-white font-bold text-[#1a1a18] shadow-[0_1px_4px_rgba(26,26,24,0.1)] dark:bg-[#f2f0eb]/[0.14] dark:text-[#f2f0eb] dark:shadow-[0_1px_6px_rgba(0,0,0,0.35)]'
                      : 'bg-transparent font-semibold text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Close menu"
            title="Close menu"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb] dark:focus-visible:ring-[#f2f0eb]/25"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Pages vertical column */}
        <div
          ref={thumbScrollRef}
          role="tabpanel"
          hidden={activeTab !== 'pages'}
          className={`min-h-0 flex-1 overflow-y-auto p-3.5 ${activeTab !== 'pages' ? 'hidden' : ''}`}
        >
          {pagesArray.map((pageNumber) => (
            <ThumbnailTile
              key={pageNumber}
              doc={doc}
              pageNumber={pageNumber}
              active={pageNumber === currentPage}
              placeholderHeight={placeholderHeight}
              observer={thumbObserver}
              onSelect={onSelectPage}
              registerNode={registerThumbNode}
            />
          ))}
        </div>

        {/* Collapsible Outline / Table of Contents */}
        <div
          role="tabpanel"
          aria-label="Table of contents and outline"
          hidden={activeTab !== 'contents'}
          className={`flex min-h-0 flex-1 flex-col overflow-hidden ${activeTab !== 'contents' ? 'hidden' : ''}`}
        >
          {outline && outline.length > 0 ? (
            <>
              {flatOutline.length > 6 || expandablePaths.length > 0 ? (
                <div className="flex shrink-0 items-center gap-1.5 border-b border-[#1a1a18]/12 px-2.5 py-2 dark:border-[#2e2e2a]">
                  {flatOutline.length > 6 ? (
                    <div className="relative min-w-0 flex-1">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-1.5 h-3.5 w-3.5 -translate-y-1/2 text-[#5c5c56] dark:text-[#a3a199]"
                      />
                      <input
                        type="search"
                        value={outlineQuery}
                        onChange={(e) => setOutlineQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape' && outlineQuery) {
                            e.stopPropagation();
                            setOutlineQuery('');
                          }
                        }}
                        placeholder="Filter chapters..."
                        aria-label="Filter table of contents"
                        className="h-7 w-full rounded-[2px] border-b border-[#1a1a18]/20 bg-transparent pr-6 pl-6 text-xs text-[#1a1a18] placeholder:text-[#5c5c56]/75 focus-visible:border-[#1a1a18] focus-visible:outline-none dark:border-[#f2f0eb]/20 dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/75 dark:focus-visible:border-[#f2f0eb] [&::-webkit-search-cancel-button]:hidden"
                      />
                      {outlineQuery ? (
                        <button
                          type="button"
                          onClick={() => setOutlineQuery('')}
                          aria-label="Clear filter"
                          className="absolute top-1/2 right-0.5 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[2px] bg-transparent text-[#5c5c56] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:text-[#f2f0eb]"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <span className="font-mono-tabular flex-1 text-[10px] font-bold tracking-[0.06em] uppercase text-[#5c5c56] dark:text-[#a3a199]">
                      {flatOutline.length} {flatOutline.length === 1 ? 'entry' : 'entries'}
                    </span>
                  )}

                  {expandablePaths.length > 0 ? (
                    <button
                      type="button"
                      onClick={handleToggleExpandAll}
                      disabled={isFilteringOutline}
                      aria-label={allExpanded ? 'Collapse all chapters' : 'Expand all chapters'}
                      title={allExpanded ? 'Collapse all' : 'Expand all'}
                      className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[2px] bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/8 hover:text-[#1a1a18] active:opacity-70 disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/10 dark:hover:text-[#f2f0eb] dark:focus-visible:outline-[#f2f0eb]"
                    >
                      {allExpanded ? (
                        <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                {visibleOutlinePaths && visibleOutlinePaths.size === 0 ? (
                  <p className="p-2 text-xs text-[#5c5c56] dark:text-[#a3a199]">
                    No chapters match &ldquo;{outlineQuery.trim()}&rdquo;.
                  </p>
                ) : (
                  <OutlineTree
                    items={outline}
                    collapsedPaths={collapsedPaths}
                    visiblePaths={visibleOutlinePaths}
                    pageNumbers={outlinePageNumbers}
                    activePath={activeOutlinePath}
                    isFiltering={isFilteringOutline}
                    onToggleCollapse={handleToggleCollapse}
                    onSelect={onSelectOutlineItem}
                  />
                )}
              </div>
            </>
          ) : (
            <p className="p-3.5 text-sm text-[#5c5c56] dark:text-[#a3a199]">
              This PDF has no table of contents.
            </p>
          )}
        </div>

        {/* Bookmarks vertical column */}
        <div
          role="tabpanel"
          hidden={activeTab !== 'bookmarks'}
          className={`min-h-0 flex-1 overflow-y-auto p-2.5 ${activeTab !== 'bookmarks' ? 'hidden' : ''}`}
        >
          <button
            type="button"
            onClick={() => onToggleBookmarkPage(currentPage)}
            className="font-mono-tabular mb-2 flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 border-b border-[#1a1a18]/15 bg-transparent px-2 text-[11px] font-bold tracking-[0.05em] uppercase text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/6 active:opacity-70 dark:border-[#2e2e2a] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/10"
          >
            <Bookmark
              className={`h-3.5 w-3.5 shrink-0 ${isCurrentPageBookmarked ? 'fill-current' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isCurrentPageBookmarked
                ? `Remove Page ${currentPage}`
                : `Bookmark Page ${currentPage}`}
            </span>
          </button>

          {sortedBookmarks.length > 0 ? (
            <ul className="divide-y divide-[#1a1a18]/12 dark:divide-[#2e2e2a]">
              {sortedBookmarks.map((bm) => {
                const active = bm.pageNumber === currentPage;
                return (
                  <li
                    key={bm.id}
                    className="flex items-center gap-1 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPage(bm.pageNumber)}
                      className={`flex min-h-[34px] min-w-0 flex-1 cursor-pointer items-center gap-2 bg-transparent px-1.5 py-1.5 text-left hover:bg-[#1a1a18]/6 active:opacity-70 dark:hover:bg-[#f2f0eb]/8 ${
                        active ? 'underline decoration-2 underline-offset-4' : ''
                      }`}
                    >
                      <Bookmark
                        className="h-3 w-3 shrink-0 fill-current text-[#1a1a18] dark:text-[#f2f0eb]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="font-mono-tabular block text-[10px] font-bold tracking-[0.06em] uppercase text-[#1a1a18] dark:text-[#f2f0eb]">
                          Page {String(bm.pageNumber).padStart(2, '0')}
                        </span>
                        {bm.label ? (
                          <span className="mt-0.5 block truncate text-[11px] text-[#5c5c56] dark:text-[#a3a199]">
                            {bm.label}
                          </span>
                        ) : null}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(bm.id)}
                      aria-label={`Delete bookmark on page ${bm.pageNumber}`}
                      title="Delete bookmark"
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center bg-transparent text-[#5c5c56] transition-colors hover:text-[#b91c1c] active:opacity-70 dark:text-[#a3a199] dark:hover:text-[#f87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="p-2 text-sm text-[#5c5c56] dark:text-[#a3a199]">
              No bookmarks yet. Tap Bookmark above or in the toolbar to save a page.
            </p>
          )}
        </div>

        {/* Saved Highlights & Sticky Notes list */}
        <div
          role="tabpanel"
          hidden={activeTab !== 'highlights'}
          className={`min-h-0 flex-1 overflow-y-auto p-2.5 ${activeTab !== 'highlights' ? 'hidden' : ''}`}
        >
          {onExportMarkdown && (sortedHighlights.length > 0 || sortedBookmarks.length > 0 || sortedStickyNotes.length > 0) ? (
            <button
              type="button"
              onClick={onExportMarkdown}
              className="mb-2.5 flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#1a1a18]/[0.08] bg-[#1a1a18]/[0.05] px-2.5 text-[11.5px] font-semibold text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.1] dark:border-[#f2f0eb]/[0.1] dark:bg-[#f2f0eb]/[0.07] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.13]"
            >
              <Download className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
              <span>Export Notes (.md)</span>
            </button>
          ) : null}

          {sortedHighlights.length > 0 || sortedStickyNotes.length > 0 ? (
            <div className="mb-2.5 space-y-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6e6d66] dark:text-[#9c9a92]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={notesQuery}
                  onChange={(e) => setNotesQuery(e.target.value)}
                  placeholder="Search highlights & notes…"
                  aria-label="Filter highlights and notes"
                  className="h-8 w-full rounded-xl bg-[#1a1a18]/[0.05] pr-7 pl-8 text-[12px] text-[#1a1a18] placeholder:text-[#6e6d66]/75 transition-colors focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.07] dark:text-[#f2f0eb] dark:placeholder:text-[#9c9a92]/75 dark:focus-visible:bg-[#242420] dark:focus-visible:ring-[#7ee7df]/35 [&::-webkit-search-cancel-button]:hidden"
                />
                {notesQuery ? (
                  <button
                    type="button"
                    onClick={() => setNotesQuery('')}
                    aria-label="Clear notes search"
                    className="absolute top-1/2 right-1 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#5c5c56] hover:bg-[#1a1a18]/[0.08] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={!onlyWithNotes && notesColorFilter === 'all'}
                    onClick={() => {
                      setOnlyWithNotes(false);
                      setNotesColorFilter('all');
                    }}
                    className={`cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                      !onlyWithNotes && notesColorFilter === 'all'
                        ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
                        : 'bg-[#1a1a18]/[0.06] text-[#5c5c56] hover:bg-[#1a1a18]/[0.1] dark:bg-[#f2f0eb]/[0.08] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.14]'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    aria-pressed={onlyWithNotes}
                    onClick={() => setOnlyWithNotes((prev) => !prev)}
                    className={`cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                      onlyWithNotes
                        ? 'bg-[#1a1a18] text-[#f7f6f2] dark:bg-[#7ee7df] dark:text-[#041416]'
                        : 'bg-[#1a1a18]/[0.06] text-[#5c5c56] hover:bg-[#1a1a18]/[0.1] dark:bg-[#f2f0eb]/[0.08] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.14]'
                    }`}
                  >
                    With notes
                  </button>
                </div>

                {availableNoteColors.length > 1 ? (
                  <div className="flex items-center gap-1" role="group" aria-label="Filter by color">
                    {availableNoteColors.map((opt) => {
                      const active = notesColorFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          aria-label={`Filter ${opt.label}`}
                          title={`Filter ${opt.label}`}
                          onClick={() =>
                            setNotesColorFilter((prev) => (prev === opt.id ? 'all' : opt.id))
                          }
                          className={`flex h-5 w-5 cursor-pointer items-center justify-center rounded-full transition-transform ${
                            active ? 'scale-110 ring-2 ring-[#1a1a18] dark:ring-[#f2f0eb]' : 'opacity-75 hover:opacity-100'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            style={{ backgroundColor: opt.swatchHex }}
                            className="h-3 w-3 rounded-full border border-black/15 dark:border-white/25"
                          />
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {filteredHighlights.length > 0 ? (
            <ul className="space-y-2">
              {filteredHighlights.map((highlight) => {
                const swatch = swatchMap.get(highlight.color) ?? '#facc15';
                const isEditing = editingNoteId === highlight.id;
                const hasNote = Boolean(highlight.note && highlight.note.trim());
                const styleTag =
                  highlight.style === 'underline'
                    ? 'Underline'
                    : highlight.style === 'strikethrough'
                      ? 'Strike'
                      : null;
                return (
                  <li
                    key={highlight.id}
                    className="overflow-hidden rounded-xl border border-[#1a1a18]/[0.07] bg-white/62 shadow-[0_2px_8px_rgba(26,26,24,0.035)] transition-all hover:border-[#1a1a18]/[0.13] hover:bg-white/86 dark:border-[#f2f0eb]/[0.09] dark:bg-[#23231f]/65 dark:shadow-[0_3px_12px_rgba(0,0,0,0.28)] dark:hover:border-[#f2f0eb]/[0.15] dark:hover:bg-[#282823]/82"
                  >
                    <div className="flex items-start gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectPage(highlight.pageNumber)}
                        style={{ borderLeftColor: swatch }}
                        className="flex min-h-[38px] min-w-0 flex-1 cursor-pointer flex-col gap-1 border-l-[3px] bg-transparent px-2.5 py-2 text-left active:opacity-75"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-tabular text-[10px] font-bold tracking-[0.05em] uppercase text-[#5c5c56] dark:text-[#a3a199]">
                            Page {String(highlight.pageNumber).padStart(2, '0')}
                          </span>
                          {styleTag ? (
                            <span className="rounded bg-[#1a1a18]/[0.06] px-1.5 py-px text-[9px] font-semibold text-[#5c5c56] dark:bg-[#f2f0eb]/[0.09] dark:text-[#b5b2a8]">
                              {styleTag}
                            </span>
                          ) : null}
                        </div>
                        <p className="line-clamp-3 text-[12px] leading-relaxed text-[#1a1a18] dark:text-[#f2f0eb]">
                          {highlight.text}
                        </p>
                      </button>

                      <div className="mt-1 mr-1 flex shrink-0 items-center">
                        <button
                          type="button"
                          onClick={() => handleCopyQuote(highlight.id, highlight.text)}
                          aria-label={copiedId === highlight.id ? 'Copied quote' : 'Copy quote'}
                          title={copiedId === highlight.id ? 'Copied' : 'Copy quote'}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] active:opacity-70 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
                        >
                          {copiedId === highlight.id ? (
                            <Check className="h-3.5 w-3.5 text-[#15803d] dark:text-[#4ade80]" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingNoteId(null);
                            } else {
                              setEditingNoteId(highlight.id);
                              setNoteDraft(highlight.note ?? '');
                            }
                          }}
                          aria-label={hasNote ? 'Edit note' : 'Add note'}
                          title={hasNote ? 'Edit note' : 'Add note'}
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] active:opacity-70 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
                        >
                          {hasNote ? (
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) setEditingNoteId(null);
                            onRemoveHighlight(highlight.id);
                          }}
                          aria-label={`Delete highlight on page ${highlight.pageNumber}`}
                          title="Delete highlight"
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#5c5c56] transition-colors hover:bg-[#b91c1c]/[0.1] hover:text-[#b91c1c] active:opacity-70 dark:text-[#a3a199] dark:hover:bg-[#f87171]/[0.14] dark:hover:text-[#f87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {hasNote && !isEditing ? (
                      <div
                        style={{ borderLeftColor: swatch }}
                        className="mx-2 mb-2 rounded-lg border-l-2 bg-[#1a1a18]/[0.035] px-2.5 py-1.5 text-[11.5px] leading-relaxed text-[#2d2d29] dark:bg-[#f2f0eb]/[0.055] dark:text-[#e6e3da]"
                      >
                        {highlight.note}
                      </div>
                    ) : null}

                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          onUpdateHighlightNote(highlight.id, noteDraft);
                          setEditingNoteId(null);
                        }}
                        className="mx-2 mb-2 space-y-2 border-t border-[#1a1a18]/[0.08] pt-2 dark:border-[#f2f0eb]/[0.09]"
                      >
                        {onUpdateHighlightColor ? (
                          <div className="flex items-center gap-1.5" role="group" aria-label="Change highlight color">
                            {HIGHLIGHT_COLOR_OPTIONS.map((opt) => {
                              const active = highlight.color === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  aria-pressed={active}
                                  aria-label={`Set color ${opt.label}`}
                                  title={opt.label}
                                  onClick={() => onUpdateHighlightColor(highlight.id, opt.id)}
                                  className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-transform ${
                                    active
                                      ? 'scale-110 ring-2 ring-[#1a1a18] dark:ring-[#f2f0eb]'
                                      : 'opacity-75 hover:opacity-100'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    style={{ backgroundColor: opt.swatchHex }}
                                    className="h-3.5 w-3.5 rounded-full border border-black/10"
                                  />
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                        <textarea
                          rows={2}
                          autoFocus
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setEditingNoteId(null);
                            } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                              e.preventDefault();
                              onUpdateHighlightNote(highlight.id, noteDraft);
                              setEditingNoteId(null);
                            }
                          }}
                          placeholder="Write a note for this highlight…"
                          aria-label="Highlight note"
                          className="w-full resize-none rounded-xl bg-[#1a1a18]/[0.05] px-2.5 py-2 text-xs text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.07] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:bg-[#191916] dark:focus-visible:ring-[#7ee7df]/35"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="cursor-pointer rounded-full bg-transparent px-3 py-1 text-[10.5px] font-semibold text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.08] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="cursor-pointer rounded-full bg-[#1a1a18] px-3 py-1 text-[10.5px] font-semibold text-[#f7f6f2] transition-opacity hover:opacity-90 dark:bg-[#7ee7df] dark:text-[#041416]"
                          >
                            Save
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}

          {filteredStickyNotes.length > 0 ? (
            <div className={filteredHighlights.length > 0 ? 'mt-3.5' : ''}>
              <p className="mb-1.5 px-1 text-[10px] font-bold tracking-[0.08em] uppercase text-[#6e6d66] dark:text-[#9c9a92]">
                Sticky Notes
              </p>
              <ul className="space-y-2">
                {filteredStickyNotes.map((sn) => {
                  const swatch = swatchMap.get(sn.color) ?? '#facc15';
                  const isEditing = editingStickyId === sn.id;
                  return (
                    <li
                      key={sn.id}
                      className="overflow-hidden rounded-xl border border-[#1a1a18]/[0.07] bg-white/62 shadow-[0_2px_8px_rgba(26,26,24,0.035)] transition-all hover:border-[#1a1a18]/[0.13] hover:bg-white/86 dark:border-[#f2f0eb]/[0.09] dark:bg-[#23231f]/65 dark:shadow-[0_3px_12px_rgba(0,0,0,0.28)] dark:hover:border-[#f2f0eb]/[0.15]"
                    >
                      <div className="flex items-start gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectPage(sn.pageNumber)}
                          style={{ borderLeftColor: swatch }}
                          className="flex min-h-[38px] min-w-0 flex-1 cursor-pointer flex-col gap-1 border-l-[3px] bg-transparent px-2.5 py-2 text-left active:opacity-75"
                        >
                          <div className="flex items-center gap-1.5">
                            <StickyNote className="h-3 w-3 opacity-70" aria-hidden="true" />
                            <span className="font-mono-tabular text-[10px] font-bold tracking-[0.05em] uppercase text-[#5c5c56] dark:text-[#a3a199]">
                              Page {String(sn.pageNumber).padStart(2, '0')}
                            </span>
                          </div>
                          {!isEditing ? (
                            <p className="text-[12px] leading-relaxed whitespace-pre-wrap text-[#1a1a18] dark:text-[#f2f0eb]">
                              {sn.text || 'Empty note'}
                            </p>
                          ) : null}
                        </button>
                        <div className="mt-1 mr-1 flex shrink-0 items-center">
                          {onUpdateStickyNote ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  setEditingStickyId(null);
                                } else {
                                  setEditingStickyId(sn.id);
                                  setStickyDraft(sn.text);
                                }
                              }}
                              aria-label="Edit sticky note"
                              title="Edit note"
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.07] hover:text-[#1a1a18] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1] dark:hover:text-[#f2f0eb]"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                          {onRemoveStickyNote ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) setEditingStickyId(null);
                                onRemoveStickyNote(sn.id);
                              }}
                              aria-label={`Delete sticky note on page ${sn.pageNumber}`}
                              title="Delete sticky note"
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#5c5c56] transition-colors hover:bg-[#b91c1c]/[0.1] hover:text-[#b91c1c] dark:text-[#a3a199] dark:hover:bg-[#f87171]/[0.14] dark:hover:text-[#f87171]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                      {isEditing && onUpdateStickyNote ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            onUpdateStickyNote(sn.id, { text: stickyDraft });
                            setEditingStickyId(null);
                          }}
                          className="mx-2 mb-2 space-y-2 border-t border-[#1a1a18]/[0.08] pt-2 dark:border-[#f2f0eb]/[0.09]"
                        >
                          <textarea
                            rows={2}
                            autoFocus
                            value={stickyDraft}
                            onChange={(e) => setStickyDraft(e.target.value)}
                            placeholder="Write a sticky note…"
                            aria-label="Sticky note text"
                            className="w-full resize-none rounded-xl bg-[#1a1a18]/[0.05] px-2.5 py-2 text-xs text-[#1a1a18] placeholder:text-[#5c5c56]/70 focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/20 dark:bg-[#f2f0eb]/[0.07] dark:text-[#f2f0eb] dark:placeholder:text-[#a3a199]/70 dark:focus-visible:bg-[#191916] dark:focus-visible:ring-[#7ee7df]/35"
                          />
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingStickyId(null)}
                              className="cursor-pointer rounded-full bg-transparent px-3 py-1 text-[10.5px] font-semibold text-[#5c5c56] hover:bg-[#1a1a18]/[0.08] dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/[0.1]"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="cursor-pointer rounded-full bg-[#1a1a18] px-3 py-1 text-[10.5px] font-semibold text-[#f7f6f2] hover:opacity-90 dark:bg-[#7ee7df] dark:text-[#041416]"
                            >
                              Save
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {filteredHighlights.length === 0 && filteredStickyNotes.length === 0 ? (
            <div className="rounded-xl border border-[#1a1a18]/[0.07] bg-white/50 p-4 text-center text-[12px] text-[#5c5c56] dark:border-[#f2f0eb]/[0.08] dark:bg-[#23231f]/50 dark:text-[#a3a199]">
              {sortedHighlights.length === 0 && sortedStickyNotes.length === 0
                ? 'No highlights yet. Select text in the PDF or pin a sticky note to see it here.'
                : 'No highlights or notes match your filter.'}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
