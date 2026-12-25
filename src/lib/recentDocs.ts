import type { RecentDocumentEntry } from '../types/viewer';

const RECENT_DOCS_STORAGE_KEY = 'quiet-pdf-recent-docs';
const IDB_NAME = 'quiet-pdf-recent-cache';
const IDB_STORE = 'files';
const CACHE_API_NAME = 'quiet-pdf-recent-files-v1';
const CACHE_API_PREFIX = '/_recent_pdf_cache/';
const MAX_CACHEABLE_BYTES = 100 * 1024 * 1024;

const memoryBlobCache = new Map<string, Blob>();

function getCacheApiKey(name: string): string {
  return `${CACHE_API_PREFIX}${encodeURIComponent(name)}`;
}

function setMemoryCachedBlob(name: string, blob: Blob): void {
  memoryBlobCache.set(name, blob);
}

export function loadRecentDocuments(): RecentDocumentEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_DOCS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentDocumentEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as RecentDocumentEntry).name === 'string' &&
        (item as RecentDocumentEntry).name.trim().length > 0 &&
        typeof (item as RecentDocumentEntry).numPages === 'number' &&
        typeof (item as RecentDocumentEntry).lastOpenedAt === 'number'
    );
  } catch {
    return [];
  }
}

function saveRecentDocuments(entries: RecentDocumentEntry[]): void {
  try {
    localStorage.setItem(RECENT_DOCS_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

function openRecentDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function syncIndexedDbCache(activeName: string, blob: Blob | null): Promise<boolean> {
  if (!blob) return false;
  const db = await openRecentDb();
  if (!db) return false;

  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);

    try {
      store.put(blob, activeName);
    } catch {
      // Fallback for older IndexedDB implementations that don't store Blobs
      const buf = await blob.arrayBuffer();
      store.put(buf, activeName);
    }

    return await new Promise<boolean>((resolve) => {
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db.close();
  }
}

async function syncCacheStorage(activeName: string, blob: Blob | null): Promise<boolean> {
  if (!blob || typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(CACHE_API_NAME);
    await cache.put(
      getCacheApiKey(activeName),
      new Response(blob, {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' },
      })
    );
    return true;
  } catch {
    return false;
  }
}

async function deleteIndexedDbCache(name: string): Promise<void> {
  const db = await openRecentDb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(name);
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore IndexedDB errors
  } finally {
    db.close();
  }
}

async function deleteCacheStorage(name: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(CACHE_API_NAME);
    await cache.delete(getCacheApiKey(name));
  } catch {
    // Ignore Cache API errors
  }
}

function toPdfFile(raw: unknown, name: string): File | null {
  if (!raw) return null;
  if (raw instanceof Blob) {
    return new File([raw], name, { type: 'application/pdf' });
  }
  const tag = Object.prototype.toString.call(raw);
  if (raw instanceof ArrayBuffer || tag === '[object ArrayBuffer]') {
    return new File([raw as ArrayBuffer], name, { type: 'application/pdf' });
  }
  if (ArrayBuffer.isView(raw)) {
    const view = raw as ArrayBufferView;
    const copy = new Uint8Array(view.byteLength);
    copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    return new File([copy], name, { type: 'application/pdf' });
  }
  return null;
}

export async function recordRecentDocument(
  entry: RecentDocumentEntry,
  buffer?: ArrayBuffer
): Promise<RecentDocumentEntry[]> {
  const existing = loadRecentDocuments();
  const previous = existing.find((item) => item.name === entry.name);

  const blob =
    buffer && buffer.byteLength > 0 && buffer.byteLength <= MAX_CACHEABLE_BYTES
      ? new Blob([buffer.slice(0)], { type: 'application/pdf' })
      : null;

  if (blob) {
    setMemoryCachedBlob(entry.name, blob);
  }

  const [idbOk, cacheOk] = await Promise.all([
    syncIndexedDbCache(entry.name, blob),
    syncCacheStorage(entry.name, blob),
  ]);

  const cachedOffline = Boolean(blob && (idbOk || cacheOk || memoryBlobCache.has(entry.name))) || Boolean(previous?.cachedOffline);

  const mergedEntry: RecentDocumentEntry = {
    ...entry,
    pinned: entry.pinned ?? previous?.pinned ?? false,
    cachedOffline,
  };

  const next = [mergedEntry, ...existing.filter((item) => item.name !== entry.name)];
  saveRecentDocuments(next);

  return next;
}

export function togglePinRecentDocument(name: string): RecentDocumentEntry[] {
  const existing = loadRecentDocuments();
  const next = existing.map((item) =>
    item.name === name ? { ...item, pinned: !item.pinned } : item
  );
  saveRecentDocuments(next);
  return next;
}

export async function removeRecentDocument(name: string): Promise<RecentDocumentEntry[]> {
  memoryBlobCache.delete(name);
  const existing = loadRecentDocuments();
  const next = existing.filter((item) => item.name !== name);
  saveRecentDocuments(next);

  await Promise.all([deleteIndexedDbCache(name), deleteCacheStorage(name)]);
  return next;
}

export function normalizePdfFileName(raw: string): string {
  const clean = raw.replace(/[\\/:*?"<>|]/g, '').trim();
  const base = clean.replace(/\.pdf$/i, '').trim() || 'document';
  return `${base}.pdf`;
}

export async function renameRecentDocument(
  oldName: string,
  rawNewName: string
): Promise<{ entries: RecentDocumentEntry[]; newName: string }> {
  const newName = normalizePdfFileName(rawNewName);
  const existing = loadRecentDocuments();
  if (!oldName || oldName === newName) {
    return { entries: existing, newName: oldName || newName };
  }

  // Migrate cached offline PDF blob under the new key
  let cachedBlob: Blob | null = memoryBlobCache.get(oldName) ?? null;
  if (!cachedBlob) {
    const file = await getCachedRecentFile(oldName);
    if (file) {
      cachedBlob = new Blob([await file.arrayBuffer()], { type: 'application/pdf' });
    }
  }

  if (cachedBlob) {
    setMemoryCachedBlob(newName, cachedBlob);
    await Promise.all([
      syncIndexedDbCache(newName, cachedBlob),
      syncCacheStorage(newName, cachedBlob),
    ]);
  }
  memoryBlobCache.delete(oldName);
  await Promise.all([deleteIndexedDbCache(oldName), deleteCacheStorage(oldName)]);

  const next = existing.map((item) =>
    item.name === oldName
      ? { ...item, name: newName, cachedOffline: Boolean(cachedBlob) || Boolean(item.cachedOffline) }
      : item
  );
  saveRecentDocuments(next);
  return { entries: next, newName };
}

export async function getCachedRecentNameSet(): Promise<Set<string>> {
  const names = new Set<string>(memoryBlobCache.keys());

  const db = await openRecentDb();
  if (db) {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAllKeys();
      const keys = await new Promise<IDBValidKey[]>((resolve) => {
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      });
      for (const k of keys) {
        if (typeof k === 'string') names.add(k);
      }
    } catch {
      // Ignore IndexedDB key scan errors
    } finally {
      db.close();
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_API_NAME);
      const requests = await cache.keys();
      for (const req of requests) {
        const pathname = new URL(req.url).pathname;
        if (pathname.startsWith(CACHE_API_PREFIX)) {
          const decoded = decodeURIComponent(pathname.slice(CACHE_API_PREFIX.length));
          if (decoded) names.add(decoded);
        }
      }
    } catch {
      // Ignore Cache API errors
    }
  }

  return names;
}

export async function getCachedRecentFile(name: string): Promise<File | null> {
  const memBlob = memoryBlobCache.get(name);
  if (memBlob) {
    return new File([memBlob], name, { type: 'application/pdf' });
  }

  const db = await openRecentDb();
  if (db) {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(name);
      const result = await new Promise<unknown>((resolve) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
      const file = toPdfFile(result, name);
      if (file) {
        memoryBlobCache.set(name, file);
        return file;
      }
    } catch {
      // Fall through to Cache Storage
    } finally {
      db.close();
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_API_NAME);
      const response = await cache.match(getCacheApiKey(name));
      if (response) {
        const blob = await response.blob();
        if (blob.size > 0) {
          const pdfBlob =
            blob.type === 'application/pdf'
              ? blob
              : new Blob([blob], { type: 'application/pdf' });
          memoryBlobCache.set(name, pdfBlob);
          void syncIndexedDbCache(name, pdfBlob);
          return new File([pdfBlob], name, { type: 'application/pdf' });
        }
      }
    } catch {
      // Ignore Cache API errors
    }
  }

  return null;
}

export async function clearRecentDocuments(): Promise<void> {
  memoryBlobCache.clear();
  try {
    localStorage.removeItem(RECENT_DOCS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }

  const db = await openRecentDb();
  if (db) {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      await new Promise<void>((resolve) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } catch {
      // Ignore IndexedDB errors
    } finally {
      db.close();
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(CACHE_API_NAME);
    } catch {
      // Ignore Cache API errors
    }
  }
}

export function formatRecentTimestamp(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  if (diffMs < 60_000) return 'Just now';
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `${diffMin}m ago`;

  const date = new Date(timestamp);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return 'Today';
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface OfflineStorageEntry {
  name: string;
  bytes: number;
}

export interface OfflineStorageSummary {
  cachedCount: number;
  cachedBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
  entries: OfflineStorageEntry[];
}

function getRawByteLength(raw: unknown): number {
  if (!raw) return 0;
  if (raw instanceof Blob) return raw.size;
  if (raw instanceof ArrayBuffer) return raw.byteLength;
  if (ArrayBuffer.isView(raw)) return raw.byteLength;
  return 0;
}

export async function getOfflineStorageSummary(): Promise<OfflineStorageSummary> {
  const sizeMap = new Map<string, number>();

  for (const [name, blob] of memoryBlobCache.entries()) {
    sizeMap.set(name, blob.size);
  }

  const db = await openRecentDb();
  if (db) {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const keysReq = store.getAllKeys();
      const keys = await new Promise<IDBValidKey[]>((resolve) => {
        keysReq.onsuccess = () => resolve(Array.isArray(keysReq.result) ? keysReq.result : []);
        keysReq.onerror = () => resolve([]);
      });
      for (const k of keys) {
        if (typeof k !== 'string') continue;
        if (sizeMap.has(k) && (sizeMap.get(k) ?? 0) > 0) continue;
        const valReq = store.get(k);
        const val = await new Promise<unknown>((resolve) => {
          valReq.onsuccess = () => resolve(valReq.result);
          valReq.onerror = () => resolve(null);
        });
        const bytes = getRawByteLength(val);
        if (bytes > 0) sizeMap.set(k, bytes);
      }
    } catch {
      // Ignore IndexedDB scan errors
    } finally {
      db.close();
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_API_NAME);
      const requests = await cache.keys();
      for (const req of requests) {
        const pathname = new URL(req.url).pathname;
        if (!pathname.startsWith(CACHE_API_PREFIX)) continue;
        const decoded = decodeURIComponent(pathname.slice(CACHE_API_PREFIX.length));
        if (!decoded || (sizeMap.get(decoded) ?? 0) > 0) continue;
        const res = await cache.match(req);
        if (res) {
          const blob = await res.blob();
          if (blob.size > 0) sizeMap.set(decoded, blob.size);
        }
      }
    } catch {
      // Ignore Cache API errors
    }
  }

  // Fallback to recorded metadata size for any entry still reporting 0
  const recentMeta = loadRecentDocuments();
  for (const entry of recentMeta) {
    if (sizeMap.has(entry.name) && (sizeMap.get(entry.name) ?? 0) === 0 && entry.sizeBytes) {
      sizeMap.set(entry.name, entry.sizeBytes);
    }
  }

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      quotaBytes = typeof estimate.quota === 'number' ? estimate.quota : null;
      usageBytes = typeof estimate.usage === 'number' ? estimate.usage : null;
    } catch {
      // Ignore StorageManager estimate errors
    }
  }

  const entries: OfflineStorageEntry[] = Array.from(sizeMap.entries())
    .map(([name, bytes]) => ({ name, bytes }))
    .sort((a, b) => b.bytes - a.bytes);

  const cachedBytes = entries.reduce((sum, item) => sum + item.bytes, 0);

  return {
    cachedCount: entries.length,
    cachedBytes,
    quotaBytes,
    usageBytes,
    entries,
  };
}

export async function removeOfflineCachedCopy(name: string): Promise<RecentDocumentEntry[]> {
  memoryBlobCache.delete(name);
  await Promise.all([deleteIndexedDbCache(name), deleteCacheStorage(name)]);

  const existing = loadRecentDocuments();
  const next = existing.map((item) =>
    item.name === name ? { ...item, cachedOffline: false } : item
  );
  saveRecentDocuments(next);
  return next;
}

export async function clearAllOfflineCachedCopies(): Promise<RecentDocumentEntry[]> {
  memoryBlobCache.clear();
  const db = await openRecentDb();
  if (db) {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      await new Promise<void>((resolve) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } catch {
      // Ignore IndexedDB errors
    } finally {
      db.close();
    }
  }

  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(CACHE_API_NAME);
    } catch {
      // Ignore Cache API errors
    }
  }

  const existing = loadRecentDocuments();
  const next = existing.map((item) => ({ ...item, cachedOffline: false }));
  saveRecentDocuments(next);
  return next;
}

