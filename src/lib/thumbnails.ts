import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';

const THUMB_DB_NAME = 'quiet-pdf-thumbs-v1';
const THUMB_STORE = 'covers';
const memoryThumbs = new Map<string, string>();

function openThumbDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(THUMB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(THUMB_STORE)) {
          db.createObjectStore(THUMB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadAllCoverThumbnails(): Promise<Map<string, string>> {
  const result = new Map<string, string>(memoryThumbs);
  const db = await openThumbDb();
  if (!db) return result;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(THUMB_STORE, 'readonly');
      const store = tx.objectStore(THUMB_STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            result.set(cursor.key, cursor.value);
            memoryThumbs.set(cursor.key, cursor.value);
          }
          cursor.continue();
        } else {
          resolve(result);
        }
      };
      req.onerror = () => resolve(result);
    } catch {
      resolve(result);
    }
  });
}

export async function saveCoverThumbnail(name: string, dataUrl: string): Promise<void> {
  memoryThumbs.set(name, dataUrl);
  const db = await openThumbDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(THUMB_STORE, 'readwrite');
      tx.objectStore(THUMB_STORE).put(dataUrl, name);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function removeCoverThumbnail(name: string): Promise<void> {
  memoryThumbs.delete(name);
  const db = await openThumbDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(THUMB_STORE, 'readwrite');
      tx.objectStore(THUMB_STORE).delete(name);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function renameCoverThumbnail(oldName: string, newName: string): Promise<string | null> {
  if (!oldName || !newName || oldName === newName) return memoryThumbs.get(oldName) ?? null;
  let dataUrl = memoryThumbs.get(oldName) ?? null;
  const db = await openThumbDb();
  if (db) {
    if (!dataUrl) {
      dataUrl = await new Promise<string | null>((resolve) => {
        try {
          const tx = db.transaction(THUMB_STORE, 'readonly');
          const req = tx.objectStore(THUMB_STORE).get(oldName);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(THUMB_STORE, 'readwrite');
        const store = tx.objectStore(THUMB_STORE);
        if (dataUrl) store.put(dataUrl, newName);
        store.delete(oldName);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  memoryThumbs.delete(oldName);
  if (dataUrl) memoryThumbs.set(newName, dataUrl);
  return dataUrl;
}

export async function clearAllCoverThumbnails(): Promise<void> {
  memoryThumbs.clear();
  const db = await openThumbDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(THUMB_STORE, 'readwrite');
      tx.objectStore(THUMB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function capturePdfCoverThumbnail(
  proxy: PDFDocumentProxy,
  name: string
): Promise<string | null> {
  if (!name || proxy.numPages < 1) return null;
  try {
    const page = await proxy.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    if (baseViewport.width <= 0 || baseViewport.height <= 0) return null;
    const targetWidth = 108;
    const scale = targetWidth / baseViewport.width;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    await saveCoverThumbnail(name, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}
