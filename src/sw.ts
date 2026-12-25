import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkOnly } from 'workbox-strategies';

const SHARE_CACHE_NAME = 'quiet-pdf-share-target-v1';
const SHARE_CACHE_KEY = '/_shared_pdf_payload';

interface SWClient {
  url?: string;
  postMessage: (message: unknown) => void;
  focus?: () => Promise<SWClient | void>;
}

interface SWFetchEvent {
  request: Request;
  respondWith: (response: Response | Promise<Response>) => void;
}

interface SWMessageEvent {
  data: unknown;
}

interface SWNotificationEvent {
  action: string;
  notification: {
    data?: { type?: string; buildId?: string; isPreview?: boolean; url?: string };
    close: () => void;
  };
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SWGlobal {
  __WB_MANIFEST: Array<{ url: string; revision: string | null } | string>;
  skipWaiting: () => Promise<void>;
  clients: {
    matchAll: (options?: {
      type?: 'window' | 'worker' | 'sharedworker' | 'all';
      includeUncontrolled?: boolean;
    }) => Promise<SWClient[]>;
    openWindow?: (url: string) => Promise<SWClient | null>;
  };
  addEventListener: (
    type: 'install' | 'activate' | 'fetch' | 'message' | 'notificationclick',
    listener: (event: never) => void
  ) => void;
}

const sw = self as unknown as SWGlobal;

sw.addEventListener('message', ((event: SWMessageEvent) => {
  if (event.data && (event.data as { type?: string }).type === 'SKIP_WAITING') {
    void sw.skipWaiting();
  }
}) as (event: never) => void);

clientsClaim();

precacheAndRoute((self as unknown as SWGlobal).__WB_MANIFEST, {
  ignoreURLParametersMatching: [/^v$/, /^shared$/, /^source$/, /^share_error$/, /^t$/, /^utm_/],
});
cleanupOutdatedCaches();

registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname === '/version.json',
  new NetworkOnly()
);

if (!import.meta.env.DEV) {
  const precachedShellHandler = createHandlerBoundToURL('index.html');
  registerRoute(
    new NavigationRoute(
      async (options) => {
        try {
          return await precachedShellHandler(options);
        } catch {
          const cached =
            (await caches.match('index.html', { ignoreSearch: true })) ??
            (await caches.match('/index.html', { ignoreSearch: true }));
          if (cached) return cached;
          return fetch(options.request);
        }
      },
      {
        denylist: [/^\/share-target/, /^\/version\.json/],
      }
    )
  );
}

registerRoute(
  ({ url, request }) =>
    url.origin === self.location.origin &&
    request.method === 'GET' &&
    (url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/pdfjs/') ||
      /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?|css|js|mjs|wasm|bcmap|pfb|ttf|otf|icc|webmanifest)$/i.test(
        url.pathname
      )),
  new CacheFirst({
    cacheName: 'still-sheet-local-assets-v1',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 400,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  'GET'
);

const SHARE_CACHE_MANIFEST_KEY = '/_shared_pdf_manifest';

async function handleShareTarget(request: Request): Promise<Response> {
  const okRedirectUrl = new URL('/?shared=1', self.location.origin).href;
  const errRedirectUrl = new URL('/?share_error=1', self.location.origin).href;

  try {
    const formData = await request.formData();
    const sharedFiles: File[] = [];
    const seen = new Set<File>();

    for (const value of formData.getAll('pdf')) {
      if (value instanceof File && value.size > 0 && !seen.has(value)) {
        seen.add(value);
        sharedFiles.push(value);
      }
    }

    if (sharedFiles.length === 0) {
      for (const value of formData.values()) {
        if (value instanceof File && value.size > 0 && !seen.has(value)) {
          seen.add(value);
          sharedFiles.push(value);
        }
      }
    }

    if (sharedFiles.length > 0) {
      const cache = await caches.open(SHARE_CACHE_NAME);
      const manifestItems: Array<{ key: string; name: string; type: string }> = [];

      for (let i = 0; i < sharedFiles.length; i += 1) {
        const file = sharedFiles[i];
        const buffer = await file.arrayBuffer();
        const rawName = (file.name || `shared-${i + 1}.pdf`).trim() || `shared-${i + 1}.pdf`;
        const safeName = /\.pdf$/i.test(rawName) ? rawName : `${rawName}.pdf`;
        const contentType = file.type || 'application/pdf';
        const keyUrl = new URL(`${SHARE_CACHE_KEY}_${i}`, self.location.origin).href;
        const headers = new Headers({
          'Content-Type': contentType,
          'X-Shared-Filename': encodeURIComponent(safeName),
        });
        await cache.put(keyUrl, new Response(buffer, { status: 200, headers }));
        manifestItems.push({ key: keyUrl, name: safeName, type: contentType });
      }

      // Also keep legacy single-file key pointing at the first file for older tabs
      if (manifestItems.length === 1) {
        const firstRes = await cache.match(manifestItems[0].key);
        if (firstRes) {
          await cache.put(
            new URL(SHARE_CACHE_KEY, self.location.origin).href,
            firstRes.clone()
          );
        }
      }

      await cache.put(
        new URL(SHARE_CACHE_MANIFEST_KEY, self.location.origin).href,
        new Response(JSON.stringify(manifestItems), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const clients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clients) {
        client.postMessage({ type: 'SHARED_PDF_READY', count: manifestItems.length });
      }

      return Response.redirect(okRedirectUrl, 303);
    }
  } catch {
    // Fall through to error redirect
  }

  return Response.redirect(errRedirectUrl, 303);
}

sw.addEventListener('fetch', ((event: SWFetchEvent) => {
  const url = new URL(event.request.url);
  if (
    url.origin === self.location.origin &&
    (url.pathname === '/share-target' || url.pathname === '/share-target/')
  ) {
    if (event.request.method === 'POST') {
      event.respondWith(handleShareTarget(event.request));
    } else if (event.request.method === 'GET') {
      event.respondWith(
        Promise.resolve(
          Response.redirect(new URL('/?shared=1', self.location.origin).href, 303)
        )
      );
    }
  }
}) as (event: never) => void);

sw.addEventListener('notificationclick', ((event: SWNotificationEvent) => {
  const { action, notification } = event;
  notification.close();

  if (action === 'later') {
    return;
  }

  const data = notification.data ?? {};
  const isPreview = Boolean(data.isPreview);
  const targetUrl = isPreview ? '/' : data.url || '/?update=1';

  event.waitUntil(
    (async () => {
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      if (windowClients.length > 0) {
        const client = windowClients[0];
        if (typeof client.focus === 'function') {
          await client.focus().catch(() => {});
        }
        if (!isPreview && data.type === 'APP_UPDATE') {
          client.postMessage({ type: 'TRIGGER_APP_UPDATE' });
        }
        return;
      }

      if (typeof sw.clients.openWindow === 'function') {
        await sw.clients.openWindow(targetUrl);
      }
    })()
  );
}) as (event: never) => void);
