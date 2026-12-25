import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, BellRing, Check, RefreshCw, Send } from 'lucide-react';
import type { UpdateCheckStatus } from '../hooks/useAppUpdate';
import type { NotificationPermissionState } from '../lib/updateNotifications';

interface UpdateAlertsButtonProps {
  updateAvailable: boolean;
  permission: NotificationPermissionState;
  alertsEnabled: boolean;
  checkStatus: UpdateCheckStatus;
  onToggleAlerts: () => Promise<void>;
  onSendPreview: () => Promise<'sent' | 'denied' | 'unsupported'>;
  onCheckNow: () => void;
  onUpdateNow: () => void;
}

export function UpdateAlertsButton({
  updateAvailable,
  permission,
  alertsEnabled,
  checkStatus,
  onToggleAlerts,
  onSendPreview,
  onCheckNow,
  onUpdateNow,
}: UpdateAlertsButtonProps) {
  const [open, setOpen] = useState(false);
  const [previewMsg, setPreviewMsg] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const flashMsg = (msg: string) => {
    setPreviewMsg(msg);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setPreviewMsg('');
      timerRef.current = null;
    }, 3000);
  };

  const active = permission === 'granted' && alertsEnabled;

  const handleSendPreview = async () => {
    const result = await onSendPreview();
    if (result === 'sent') {
      flashMsg('Sent to your notification center');
    } else if (result === 'denied') {
      flashMsg('Allow notifications in browser settings');
    } else {
      flashMsg('Notifications not supported here');
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          updateAvailable
            ? 'New update available — open update alerts'
            : active
              ? 'Update alerts are enabled'
              : 'Update alerts'
        }
        title={
          updateAvailable
            ? 'Fresh edition ready'
            : active
              ? 'Update alerts on'
              : 'Update alerts'
        }
        className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-transparent text-[#242421] transition-colors hover:bg-[#1a1a18]/[0.07] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 dark:text-[#eae8e1] dark:hover:bg-[#f2f0eb]/[0.09] dark:focus-visible:ring-[#7ee7df]/45"
      >
        {updateAvailable || active ? (
          <BellRing
            className={`h-[18px] w-[18px] ${
              updateAvailable ? 'text-[#0f766e] dark:text-[#7ee7df]' : ''
            }`}
            aria-hidden="true"
          />
        ) : permission === 'denied' ? (
          <BellOff className="h-[18px] w-[18px] opacity-65" aria-hidden="true" />
        ) : (
          <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        )}
        {updateAvailable ? (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#0f766e] ring-2 ring-[#f2f0eb] dark:bg-[#7ee7df] dark:ring-[#141412]"
          />
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Mobile update alerts"
          className="absolute top-full right-0 z-50 mt-2 w-[276px] overflow-hidden rounded-2xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7]/98 p-3.5 text-left shadow-[0_18px_46px_rgba(26,26,24,0.18)] backdrop-blur-xl dark:border-[#f2f0eb]/[0.12] dark:bg-[#12191b]/98 dark:shadow-[0_20px_54px_rgba(0,0,0,0.65)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[#1a1a18] dark:text-[#f2f0eb]">
                Update alerts
              </p>
              <p className="mt-0.5 text-[11.5px] leading-snug text-[#5c5c56] dark:text-[#a8b5b7]">
                {permission === 'unsupported'
                  ? 'Not supported in this browser.'
                  : permission === 'denied'
                    ? 'Blocked in your browser or phone settings.'
                    : active
                      ? 'Notify your phone shade when a new edition is published.'
                      : 'Get notified right in your mobile notification center.'}
              </p>
            </div>
          </div>

          {updateAvailable ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onUpdateNow();
              }}
              className="mt-3 flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0f766e] px-3 text-[12px] font-semibold text-white transition-opacity hover:opacity-90 dark:bg-[#7ee7df] dark:text-[#051517]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Update Now</span>
            </button>
          ) : null}

          <div className="mt-3 flex flex-col gap-1.5">
            {permission !== 'unsupported' && permission !== 'denied' ? (
              <button
                type="button"
                onClick={() => void onToggleAlerts()}
                className={`flex h-9 w-full cursor-pointer items-center justify-between rounded-xl px-3 text-[12px] font-medium transition-colors ${
                  active
                    ? 'bg-[#0f766e]/[0.1] text-[#0f766e] hover:bg-[#0f766e]/[0.16] dark:bg-[#7ee7df]/[0.14] dark:text-[#7ee7df] dark:hover:bg-[#7ee7df]/[0.2]'
                    : 'bg-[#1a1a18] text-[#f7f6f2] hover:opacity-90 dark:bg-[#7ee7df] dark:text-[#051517]'
                }`}
              >
                <span>{active ? 'Phone alerts enabled' : 'Enable phone alerts'}</span>
                {active ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => void handleSendPreview()}
              disabled={permission === 'unsupported' || permission === 'denied'}
              className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-xl bg-[#1a1a18]/[0.06] px-3 text-[12px] font-medium text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.11] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white/[0.08] dark:text-[#f2f0eb] dark:hover:bg-white/[0.14]"
            >
              <Send className="h-3.5 w-3.5 text-[#0f766e] dark:text-[#7ee7df]" aria-hidden="true" />
              <span>Send preview alert</span>
            </button>

            <button
              type="button"
              onClick={onCheckNow}
              disabled={checkStatus === 'checking'}
              className="flex h-9 w-full cursor-pointer items-center justify-between rounded-xl bg-[#1a1a18]/[0.04] px-3 text-[12px] font-medium text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.09] hover:text-[#1a1a18] disabled:opacity-60 dark:bg-white/[0.05] dark:text-[#a8b5b7] dark:hover:bg-white/[0.11] dark:hover:text-white"
            >
              <span className="flex items-center gap-2">
                <RefreshCw
                  className={`h-3.5 w-3.5 ${checkStatus === 'checking' ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {checkStatus === 'checking'
                    ? 'Checking…'
                    : checkStatus === 'up-to-date'
                      ? 'Up to date'
                      : checkStatus === 'update-ready'
                        ? 'Update ready'
                        : 'Check for updates'}
                </span>
              </span>
            </button>
          </div>

          {previewMsg ? (
            <p
              role="status"
              className="mt-2.5 text-center text-[11px] font-medium text-[#0f766e] dark:text-[#7ee7df]"
            >
              {previewMsg}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
