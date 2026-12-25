import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  getNotificationPermissionState,
  getUpdateAlertsEnabled,
  requestUpdateNotificationPermission,
  setUpdateAlertsEnabled,
  showUpdateCenterNotification,
  type NotificationPermissionState,
} from '../lib/updateNotifications';

const UPDATE_CHECK_INTERVAL_MS = 60_000;
const UPDATE_COALESCE_DELAY_MS = 900;
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';

export type UpdateCheckStatus = 'idle' | 'checking' | 'up-to-date' | 'update-ready';

function waitForInstallingWorker(
  registration: ServiceWorkerRegistration,
  timeoutMs = 6000
): Promise<void> {
  const installing = registration.installing;
  if (!installing) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      installing.removeEventListener('statechange', onStateChange);
      window.clearTimeout(timer);
      resolve();
    };
    const onStateChange = () => {
      if (
        installing.state === 'installed' ||
        installing.state === 'activated' ||
        installing.state === 'redundant'
      ) {
        finish();
      }
    };
    const timer = window.setTimeout(finish, timeoutMs);
    installing.addEventListener('statechange', onStateChange);
    onStateChange();
  });
}

export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [permission, setPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState()
  );
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => getUpdateAlertsEnabled());
  const [checkStatus, setCheckStatus] = useState<UpdateCheckStatus>('idle');

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const remoteBuildMismatchRef = useRef(false);
  const remoteBuildIdRef = useRef<string>('');
  const remoteBuiltAtRef = useRef<string | null>(null);
  const lastShownBannerBuildRef = useRef<string>('');
  const coalesceTimerRef = useRef<number | null>(null);
  const applyUpdateRef = useRef<(() => Promise<void>) | null>(null);

  const notifyMobileCenter = useCallback((buildId: string, builtAt?: string | null) => {
    void showUpdateCenterNotification({
      buildId,
      builtAt,
      isPreview: false,
      registration: registrationRef.current,
    });
  }, []);

  const markUpdateAvailable = useCallback(
    (buildId?: string, builtAt?: string | null) => {
      if (buildId) {
        remoteBuildIdRef.current = buildId;
      }
      if (builtAt) {
        remoteBuiltAtRef.current = builtAt;
      }

      if (coalesceTimerRef.current !== null) {
        window.clearTimeout(coalesceTimerRef.current);
      }
      coalesceTimerRef.current = window.setTimeout(() => {
        coalesceTimerRef.current = null;
        const effectiveBuildId = remoteBuildIdRef.current || `sw-${CURRENT_BUILD_ID || 'new'}`;

        // Reset dismiss state if a brand-new edition arrived
        if (lastShownBannerBuildRef.current !== effectiveBuildId) {
          lastShownBannerBuildRef.current = effectiveBuildId;
          setBannerDismissed(false);
        }

        setUpdateAvailable(true);
        setCheckStatus('update-ready');
        notifyMobileCenter(effectiveBuildId, remoteBuiltAtRef.current);
      }, UPDATE_COALESCE_DELAY_MS);
    },
    [notifyMobileCenter]
  );

  const checkVersionManifest = useCallback(
    async (manual = false): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) setCheckStatus('idle');
        return false;
      }
      if (!CURRENT_BUILD_ID) return false;
      if (manual) setCheckStatus('checking');

      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? window.setTimeout(() => controller.abort(), 4000) : null;

      try {
        const response = await fetch(`/version.json?t=${Date.now()}`, {
          cache: 'no-store',
          signal: controller?.signal,
          headers: {
            'Cache-Control': 'no-cache',
          },
        });
        if (!response.ok) {
          if (manual) setCheckStatus('up-to-date');
          return false;
        }
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          if (manual) setCheckStatus('up-to-date');
          return false;
        }

        const data = (await response.json()) as { buildId?: unknown; builtAt?: unknown };
        const builtAt = typeof data.builtAt === 'string' ? data.builtAt : null;
        if (
          typeof data.buildId === 'string' &&
          data.buildId.length > 0 &&
          data.buildId !== CURRENT_BUILD_ID
        ) {
          remoteBuildMismatchRef.current = true;
          markUpdateAvailable(data.buildId, builtAt);
          return true;
        }

        if (manual) {
          setCheckStatus(updateAvailable ? 'update-ready' : 'up-to-date');
        }
        return false;
      } catch {
        if (manual) setCheckStatus('idle');
        return false;
      } finally {
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
        }
      }
    },
    [markUpdateAvailable, updateAvailable]
  );

  const checkForUpdates = useCallback(
    (manual = false) => {
      void checkVersionManifest(manual);
      if (registrationRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
        registrationRef.current.update().catch(() => {});
      }
    },
    [checkVersionManifest]
  );

  const applyUpdate = useCallback(async () => {
    if (isUpdating) return;
    setIsUpdating(true);

    let reloaded = false;
    const triggerReload = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };

    try {
      const reg =
        registrationRef.current ??
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration().catch(() => undefined)
          : undefined);

      if (reg) {
        await reg.update().catch(() => {});
        await waitForInstallingWorker(reg);

        if (reg.waiting) {
          navigator.serviceWorker?.addEventListener('controllerchange', triggerReload, {
            once: true,
          });
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(triggerReload, 2000);
          return;
        }

        if (remoteBuildMismatchRef.current && reg.active) {
          await reg.unregister().catch(() => {});
        }
      }

      triggerReload();
    } catch {
      triggerReload();
    }
  }, [isUpdating]);
  applyUpdateRef.current = applyUpdate;

  useEffect(() => {
    registerSW({
      immediate: true,
      onNeedRefresh() {
        markUpdateAvailable();
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          registrationRef.current = registration;
          if (registration.waiting) {
            markUpdateAvailable();
          }
        }
      },
      onRegisterError() {
        // Ignore service worker registration errors in sandboxed contexts
      },
    });

    void checkVersionManifest(false);

    // Handle launch directly from mobile Notification Center "Update Now" action
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('update') === '1') {
        params.delete('update');
        const query = params.toString();
        const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        window.setTimeout(() => {
          void applyUpdateRef.current?.();
        }, 250);
      }
    } catch {
      // Ignore malformed URLs
    }

    const onSwMessage = (event: MessageEvent) => {
      if (event.data && (event.data as { type?: string }).type === 'TRIGGER_APP_UPDATE') {
        void applyUpdateRef.current?.();
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setPermission(getNotificationPermissionState());
        checkForUpdates(false);
      }
    };

    const onOnline = () => {
      checkForUpdates(false);
    };

    const onFocus = () => {
      setPermission(getNotificationPermissionState());
      checkForUpdates(false);
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkForUpdates(false);
      }
    }, UPDATE_CHECK_INTERVAL_MS);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);

    return () => {
      if (coalesceTimerRef.current !== null) {
        window.clearTimeout(coalesceTimerRef.current);
      }
      window.clearInterval(intervalId);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
    };
  }, [checkForUpdates, checkVersionManifest, markUpdateAvailable]);

  const enableAlerts = useCallback(async (): Promise<NotificationPermissionState> => {
    const result = await requestUpdateNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      setAlertsEnabled(true);
      setUpdateAlertsEnabled(true);
      if (updateAvailable) {
        notifyMobileCenter(
          remoteBuildIdRef.current || `sw-${CURRENT_BUILD_ID || 'new'}`,
          remoteBuiltAtRef.current
        );
      }
    }
    return result;
  }, [notifyMobileCenter, updateAvailable]);

  const toggleAlerts = useCallback(async () => {
    if (permission !== 'granted') {
      await enableAlerts();
      return;
    }
    const next = !alertsEnabled;
    setAlertsEnabled(next);
    setUpdateAlertsEnabled(next);
  }, [alertsEnabled, enableAlerts, permission]);

  const sendPreviewAlert = useCallback(async (): Promise<'sent' | 'denied' | 'unsupported'> => {
    let activePermission = getNotificationPermissionState();
    setPermission(activePermission);

    if (activePermission === 'unsupported') return 'unsupported';
    if (activePermission === 'default') {
      activePermission = await requestUpdateNotificationPermission();
      setPermission(activePermission);
      if (activePermission === 'granted') {
        setAlertsEnabled(true);
      }
    }
    if (activePermission !== 'granted') return 'denied';

    const ok = await showUpdateCenterNotification({
      buildId: 'preview',
      builtAt: new Date().toISOString(),
      isPreview: true,
      registration: registrationRef.current,
    });
    return ok ? 'sent' : 'unsupported';
  }, []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
  }, []);

  return {
    updateAvailable,
    showBanner: updateAvailable && !bannerDismissed,
    isUpdating,
    permission,
    alertsEnabled,
    checkStatus,
    applyUpdate,
    dismissBanner,
    enableAlerts,
    toggleAlerts,
    sendPreviewAlert,
    checkNow: () => checkForUpdates(true),
  };
}
