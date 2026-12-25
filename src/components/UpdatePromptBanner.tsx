import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, FileText, RefreshCw, X } from 'lucide-react';
import type { NotificationPermissionState } from '../lib/updateNotifications';

interface UpdatePromptBannerProps {
  visible: boolean;
  isUpdating: boolean;
  hasOpenDoc: boolean;
  permission: NotificationPermissionState;
  onUpdate: () => void;
  onDismiss: () => void;
  onEnableAlerts: () => void;
}

export function UpdatePromptBanner({
  visible,
  isUpdating,
  permission,
  onUpdate,
  onDismiss,
  onEnableAlerts,
}: UpdatePromptBannerProps) {
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isUpdating) {
        e.stopPropagation();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isUpdating, onDismiss, visible]);

  if (!visible || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="still-sheet-update-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isUpdating) {
          onDismiss();
        }
      }}
      className="no-print fixed inset-0 z-[110] flex items-center justify-center bg-[#060a0b]/72 p-4 backdrop-blur-md sm:p-6"
    >
      <div className="relative w-full max-w-[420px] overflow-hidden rounded-3xl border border-[#1a1a18]/[0.1] bg-[#fbfaf7] text-[#1a1a18] shadow-[0_28px_80px_rgba(0,0,0,0.45)] dark:border-[#7ee7df]/25 dark:bg-[#101719] dark:text-[#f2f0eb] dark:shadow-[0_32px_90px_rgba(0,0,0,0.72)]">
        {/* Brand Banner Header */}
        <div className="relative overflow-hidden bg-[#081012] px-6 pt-8 pb-7 text-center text-[#f2f0eb]">
          <img
            src="/assets/aistudio/App_intro_759466a1.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-38"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#081012]/62 via-[#081012]/74 to-[#081012]/94"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#7ee7df]/85 to-transparent"
          />

          <button
            type="button"
            onClick={onDismiss}
            disabled={isUpdating}
            aria-label="Close update prompt"
            className="absolute top-3.5 right-3.5 z-10 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white/85 backdrop-blur-sm transition-colors hover:bg-white/20 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="relative z-10 flex flex-col items-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-[#0e1a1d] shadow-[0_10px_28px_rgba(0,0,0,0.5)] ring-1 ring-[#7ee7df]/40">
              {!logoError ? (
                <img
                  src="/assets/stillsheet-icon.png"
                  alt="Still Sheet logo"
                  onError={() => setLogoError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <FileText className="h-7 w-7 text-[#7ee7df]" aria-hidden="true" />
              )}
            </div>

            <h2 className="font-display text-[23px] font-semibold tracking-[-0.01em] text-white">
              Still Sheet
            </h2>

            <p className="font-mono-tabular mt-2.5 max-w-[300px] text-[10.5px] font-medium tracking-[0.14em] text-[#7ee7df] leading-relaxed">
              NO NOISE, NO RUSH.
              <br />
              JUST YOUR WORDS, STILL.
            </p>
          </div>
        </div>

        {/* Update Message & Actions */}
        <div className="px-6 pt-5 pb-6 text-center">
          <h3
            id="still-sheet-update-title"
            className="text-[17px] font-semibold tracking-[-0.01em] text-[#1a1a18] dark:text-[#f2f0eb]"
          >
            A fresh edition is ready
          </h3>
          <p className="mx-auto mt-1.5 max-w-[320px] text-[13px] leading-relaxed text-[#5c5c56] dark:text-[#a8b5b7]">
            Update now to unwrap the latest improvements. Your saved PDFs and notes stay safely on your device.
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onUpdate}
              disabled={isUpdating}
              className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1a1a18] px-5 text-[13.5px] font-semibold text-[#f7f6f2] shadow-[0_8px_20px_rgba(26,26,24,0.2)] transition-all hover:opacity-92 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#7ee7df] dark:text-[#051517] dark:shadow-[0_10px_24px_rgba(126,231,223,0.18)]"
            >
              <RefreshCw
                className={`h-4 w-4 ${isUpdating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isUpdating ? 'Updating…' : 'Update Now'}</span>
            </button>

            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onDismiss}
                disabled={isUpdating}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-[12.5px] font-medium text-[#5c5c56] transition-colors hover:bg-[#1a1a18]/[0.06] hover:text-[#1a1a18] disabled:opacity-45 dark:text-[#a8b5b7] dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                Later
              </button>

              {permission === 'default' ? (
                <button
                  type="button"
                  onClick={onEnableAlerts}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#0f766e]/[0.09] px-3.5 text-[12px] font-medium text-[#0f766e] transition-colors hover:bg-[#0f766e]/[0.15] dark:bg-[#7ee7df]/[0.12] dark:text-[#7ee7df] dark:hover:bg-[#7ee7df]/[0.2]"
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Phone alerts</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
