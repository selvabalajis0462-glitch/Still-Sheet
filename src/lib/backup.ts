export const BACKUP_FORMAT_ID = 'still-sheet-backup';
export const BACKUP_VERSION = 1;

export const BACKUP_STORAGE_KEYS = [
  'quiet-pdf-theme',
  'quiet-pdf-reading-filter',
  'quiet-pdf-tone-adjustments-v1',
  'quiet-pdf-layout-mode-v2',
  'quiet-pdf-highlights-v1',
  'quiet-pdf-ink-v1',
  'quiet-pdf-signatures-v1',
  'quiet-pdf-textboxes-v1',
  'quiet-pdf-shapes-v1',
  'quiet-pdf-stickynotes-v1',
  'quiet-pdf-bookmarks-v1',
  'quiet-pdf-reading-state-v1',
  'quiet-pdf-saved-signatures-v1',
  'quiet-pdf-recent-docs-v1',
] as const;

const ANNOTATION_KEYS = [
  'quiet-pdf-highlights-v1',
  'quiet-pdf-ink-v1',
  'quiet-pdf-signatures-v1',
  'quiet-pdf-textboxes-v1',
  'quiet-pdf-shapes-v1',
  'quiet-pdf-stickynotes-v1',
] as const;

const MAP_MERGE_KEYS = new Set<string>([
  'quiet-pdf-highlights-v1',
  'quiet-pdf-ink-v1',
  'quiet-pdf-signatures-v1',
  'quiet-pdf-textboxes-v1',
  'quiet-pdf-shapes-v1',
  'quiet-pdf-stickynotes-v1',
  'quiet-pdf-bookmarks-v1',
  'quiet-pdf-reading-state-v1',
]);

export interface StillSheetBackupPayload {
  format: typeof BACKUP_FORMAT_ID;
  version: number;
  exportedAt: string;
  data: Record<string, string>;
}

export function loadAnnotatedDocKeys(): Set<string> {
  const keys = new Set<string>();
  for (const storageKey of ANNOTATION_KEYS) {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') continue;
      for (const [docKey, val] of Object.entries(parsed)) {
        if (Array.isArray(val) && val.length > 0) {
          keys.add(docKey);
        }
      }
    } catch {
      // Ignore malformed localStorage entries
    }
  }
  return keys;
}

export function isRecentDocAnnotated(
  entry: { name: string; numPages: number; sizeBytes?: number },
  annotatedKeys: Set<string>
): boolean {
  if (annotatedKeys.size === 0) return false;
  if (typeof entry.sizeBytes === 'number') {
    if (annotatedKeys.has(`${entry.name}::${entry.numPages}::${entry.sizeBytes}`)) {
      return true;
    }
  }
  const prefix = `${entry.name}::${entry.numPages}::`;
  for (const key of annotatedKeys) {
    if (key.startsWith(prefix)) return true;
  }
  return false;
}

export function countBackupItems(): {
  documents: number;
  highlights: number;
  bookmarks: number;
  signatures: number;
} {
  const docSet = new Set<string>();
  let highlights = 0;
  let bookmarks = 0;
  let signatures = 0;

  try {
    const rawH = localStorage.getItem('quiet-pdf-highlights-v1');
    if (rawH) {
      const parsed = JSON.parse(rawH) as Record<string, unknown[]>;
      for (const [k, list] of Object.entries(parsed ?? {})) {
        if (Array.isArray(list) && list.length > 0) {
          docSet.add(k);
          highlights += list.length;
        }
      }
    }
  } catch {
    // Ignore
  }

  try {
    const rawN = localStorage.getItem('quiet-pdf-stickynotes-v1');
    if (rawN) {
      const parsed = JSON.parse(rawN) as Record<string, unknown[]>;
      for (const [k, list] of Object.entries(parsed ?? {})) {
        if (Array.isArray(list) && list.length > 0) {
          docSet.add(k);
          highlights += list.length;
        }
      }
    }
  } catch {
    // Ignore
  }

  try {
    const rawB = localStorage.getItem('quiet-pdf-bookmarks-v1');
    if (rawB) {
      const parsed = JSON.parse(rawB) as Record<string, unknown[]>;
      for (const [k, list] of Object.entries(parsed ?? {})) {
        if (Array.isArray(list) && list.length > 0) {
          docSet.add(k);
          bookmarks += list.length;
        }
      }
    }
  } catch {
    // Ignore
  }

  try {
    const rawS = localStorage.getItem('quiet-pdf-saved-signatures-v1');
    if (rawS) {
      const parsed = JSON.parse(rawS) as unknown[];
      if (Array.isArray(parsed)) signatures = parsed.length;
    }
  } catch {
    // Ignore
  }

  for (const k of loadAnnotatedDocKeys()) {
    docSet.add(k);
  }

  return { documents: docSet.size, highlights, bookmarks, signatures };
}

export function exportLocalBackup(): void {
  const data: Record<string, string> = {};
  for (const key of BACKUP_STORAGE_KEYS) {
    try {
      const value = localStorage.getItem(key);
      if (value !== null) {
        data[key] = value;
      }
    } catch {
      // Ignore storage access errors
    }
  }

  const payload: StillSheetBackupPayload = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };

  const dateTag = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `still-sheet-backup-${dateTag}.json`;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 5000);
}

export async function restoreLocalBackup(
  file: File,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{ restoredKeys: number }> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not a valid JSON backup.');
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as StillSheetBackupPayload).format !== BACKUP_FORMAT_ID ||
    typeof (parsed as StillSheetBackupPayload).data !== 'object' ||
    (parsed as StillSheetBackupPayload).data === null
  ) {
    throw new Error('This file is not a Still Sheet backup.');
  }

  const incoming = (parsed as StillSheetBackupPayload).data;
  const allowedSet = new Set<string>(BACKUP_STORAGE_KEYS);
  let restoredKeys = 0;

  for (const [key, rawValue] of Object.entries(incoming)) {
    if (!allowedSet.has(key) || typeof rawValue !== 'string') continue;

    try {
      if (mode === 'merge' && MAP_MERGE_KEYS.has(key)) {
        const existingRaw = localStorage.getItem(key);
        const existingObj = existingRaw ? (JSON.parse(existingRaw) as Record<string, unknown>) : {};
        const incomingObj = JSON.parse(rawValue) as Record<string, unknown>;
        if (
          existingObj &&
          typeof existingObj === 'object' &&
          incomingObj &&
          typeof incomingObj === 'object'
        ) {
          localStorage.setItem(key, JSON.stringify({ ...existingObj, ...incomingObj }));
          restoredKeys += 1;
          continue;
        }
      }

      if (mode === 'merge' && key === 'quiet-pdf-saved-signatures-v1') {
        const existingRaw = localStorage.getItem(key);
        const existingList = existingRaw ? (JSON.parse(existingRaw) as Array<{ id?: string }>) : [];
        const incomingList = JSON.parse(rawValue) as Array<{ id?: string }>;
        if (Array.isArray(existingList) && Array.isArray(incomingList)) {
          const seen = new Set(existingList.map((item) => item?.id).filter(Boolean));
          const merged = [...existingList];
          for (const item of incomingList) {
            if (!item?.id || !seen.has(item.id)) {
              merged.push(item);
            }
          }
          localStorage.setItem(key, JSON.stringify(merged));
          restoredKeys += 1;
          continue;
        }
      }

      localStorage.setItem(key, rawValue);
      restoredKeys += 1;
    } catch {
      // Skip malformed entry safely
    }
  }

  if (restoredKeys === 0) {
    throw new Error('The backup file did not contain any restorable data.');
  }

  return { restoredKeys };
}
