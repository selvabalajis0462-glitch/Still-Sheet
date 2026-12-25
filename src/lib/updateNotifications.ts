export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

const ALERTS_ENABLED_KEY = 'still-sheet-update-alerts-enabled';
const LAST_NOTIFIED_BUILD_KEY = 'still-sheet-last-notified-build';

interface NotificationActionOption {
  action: string;
  title: string;
}

interface RichNotificationOptions extends NotificationOptions {
  image?: string;
  vibrate?: number[];
  renotify?: boolean;
  actions?: NotificationActionOption[];
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermissionState(): NotificationPermissionState {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function getUpdateAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(ALERTS_ENABLED_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setUpdateAlertsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALERTS_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function getLastNotifiedBuildId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LAST_NOTIFIED_BUILD_KEY);
  } catch {
    return null;
  }
}

function setLastNotifiedBuildId(buildId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_NOTIFIED_BUILD_KEY, buildId);
  } catch {
    // Ignore storage errors
  }
}

export async function requestUpdateNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      setUpdateAlertsEnabled(true);
    }
    return result;
  } catch {
    return getNotificationPermissionState();
  }
}

function formatEditionLabel(builtAt?: string | null): string | null {
  if (!builtAt) return null;
  const date = new Date(builtAt);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

export async function showUpdateCenterNotification(params: {
  buildId: string;
  builtAt?: string | null;
  isPreview?: boolean;
  registration?: ServiceWorkerRegistration | null;
}): Promise<boolean> {
  if (!isNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;

  const isPreview = Boolean(params.isPreview);
  const dedupeKey = params.buildId || 'latest';

  if (!isPreview) {
    if (!getUpdateAlertsEnabled()) return false;
    if (getLastNotifiedBuildId() === dedupeKey) return false;
  }

  const edition = formatEditionLabel(params.builtAt);
  const title = isPreview
    ? 'Still Sheet · Preview Alert'
    : 'Still Sheet · Fresh Edition Ready';

  const body = isPreview
    ? 'When you republish the app, users see this update card with a one-tap Update Now button. Your PDFs stay safe on your device.'
    : edition
      ? `A fresh edition (${edition}) just landed on your desk. Tap Update Now to unwrap it — your PDFs stay untouched.`
      : 'A quieter, sharper release just landed on your desk. Tap Update Now to refresh — your PDFs stay untouched.';

  const options: RichNotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/app-favicon-32.png',
    image: '/assets/aistudio/App_intro_759466a1.png',
    tag: isPreview ? 'still-sheet-update-preview' : `still-sheet-update-${dedupeKey}`,
    renotify: isPreview,
    requireInteraction: !isPreview,
    vibrate: [90, 45, 90, 45, 160],
    data: {
      type: 'APP_UPDATE',
      buildId: dedupeKey,
      isPreview,
      url: isPreview ? '/' : '/?update=1',
    },
    actions: [
      { action: 'update-now', title: isPreview ? 'Open App' : 'Update Now' },
      { action: 'later', title: 'Later' },
    ],
  };

  try {
    let reg = params.registration ?? null;
    if (!reg && 'serviceWorker' in navigator) {
      reg = await navigator.serviceWorker.getRegistration().catch(() => null) ?? null;
    }

    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, options);
      if (!isPreview) {
        setLastNotifiedBuildId(dedupeKey);
      }
      return true;
    }

    // Fallback for browsers where SW registration isn't ready yet
    const fallback = new Notification(title, {
      body: options.body,
      icon: options.icon,
      badge: options.badge,
      tag: options.tag,
    });
    fallback.onclick = () => {
      window.focus();
      fallback.close();
    };
    if (!isPreview) {
      setLastNotifiedBuildId(dedupeKey);
    }
    return true;
  } catch {
    return false;
  }
}
