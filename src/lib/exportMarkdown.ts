import type {
  PdfBookmark,
  PdfStickyNote,
  PdfTextHighlight,
  TextHighlightColor,
  TextHighlightStyle,
} from '../types/viewer';

const COLOR_LABEL: Record<TextHighlightColor, string> = {
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
  red: 'Red',
};

const STYLE_LABEL: Record<TextHighlightStyle, string> = {
  highlight: 'Highlight',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
};

export function buildNotesMarkdown(
  fileName: string,
  numPages: number,
  highlights: PdfTextHighlight[],
  bookmarks: PdfBookmark[],
  stickyNotes: PdfStickyNote[] = []
): string {
  const cleanTitle = (fileName.trim() || 'document.pdf').replace(/\.pdf$/i, '');
  const exportedAt = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const lines: string[] = [
    `# ${cleanTitle}`,
    '',
    `- **Pages:** ${numPages}`,
    `- **Highlights:** ${highlights.length}`,
    `- **Sticky Notes:** ${stickyNotes.length}`,
    `- **Bookmarks:** ${bookmarks.length}`,
    `- **Exported:** ${exportedAt}`,
    '',
  ];

  if (bookmarks.length > 0) {
    const sortedBm = [...bookmarks].sort((a, b) => a.pageNumber - b.pageNumber);
    lines.push('## Bookmarks', '');
    for (const bm of sortedBm) {
      const label = bm.label?.trim() ? ` — ${bm.label.trim()}` : '';
      lines.push(`- Page ${bm.pageNumber}${label}`);
    }
    lines.push('');
  }

  if (stickyNotes.length > 0) {
    lines.push('## Sticky Notes', '');
    const sortedNotes = [...stickyNotes].sort((a, b) => {
      if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
      return a.yRatio - b.yRatio;
    });
    let currentPage = -1;
    for (const sn of sortedNotes) {
      if (sn.pageNumber !== currentPage) {
        currentPage = sn.pageNumber;
        lines.push(`### Page ${currentPage}`, '');
      }
      const text = sn.text.trim() || '_Empty note_';
      lines.push(`- _(${COLOR_LABEL[sn.color] ?? 'Yellow'})_ ${text}`);
    }
    lines.push('');
  }

  if (highlights.length > 0) {
    lines.push('## Highlights & Notes', '');
    const sorted = [...highlights].sort((a, b) => {
      if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
      const aTop = a.rects[0]?.topRatio ?? 0;
      const bTop = b.rects[0]?.topRatio ?? 0;
      return aTop - bTop;
    });

    let currentPage = -1;
    for (const h of sorted) {
      if (h.pageNumber !== currentPage) {
        currentPage = h.pageNumber;
        lines.push(`### Page ${currentPage}`, '');
      }
      const quote = h.text.replace(/\s+/g, ' ').trim();
      if (quote) {
        lines.push(`> ${quote}`);
      }
      const styleTag =
        h.style && h.style !== 'highlight'
          ? ` ${STYLE_LABEL[h.style] ?? ''}`
          : '';
      lines.push('', `_${COLOR_LABEL[h.color] ?? 'Highlight'}${styleTag}_`);
      const note = h.note?.trim();
      if (note) {
        lines.push('', `**Note:** ${note}`);
      }
      lines.push('');
    }
  } else {
    lines.push('## Highlights & Notes', '', '_No highlights saved yet._', '');
  }

  return lines.join('\n');
}

export function downloadNotesMarkdown(
  fileName: string,
  numPages: number,
  highlights: PdfTextHighlight[],
  bookmarks: PdfBookmark[],
  stickyNotes: PdfStickyNote[] = []
): void {
  const md = buildNotesMarkdown(fileName, numPages, highlights, bookmarks, stickyNotes);
  const stem = (fileName.trim() || 'document.pdf').replace(/\.pdf$/i, '');
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${stem}-notes.md`;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 5000);
}
