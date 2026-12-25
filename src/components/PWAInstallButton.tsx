import { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'toolbar' | 'dropzone';
}

export function PWAInstallButton({ variant = 'toolbar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isMobileDevice, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  // On desktop browsers that haven't fired beforeinstallprompt and aren't mobile,
  // still show in dropzone or only when installable/mobile so toolbar stays uncluttered.
  const canShowInToolbar = isInstallable || isIOS || isMobileDevice;
  if (variant === 'toolbar' && !canShowInToolbar) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
    } else {
      setShowGuide(true);
    }
  };

  const label = isInstallable
    ? 'Install App'
    : isMobileDevice || isIOS
      ? 'Install on Mobile'
      : 'Install App';

  return (
    <>
      {variant === 'dropzone' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="font-mono-tabular inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[2px] bg-transparent px-3.5 text-[11px] font-bold tracking-[0.08em] uppercase whitespace-nowrap text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/8 active:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a18] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/10 dark:focus-visible:outline-[#f2f0eb]"
        >
          {isInstallable ? (
            <Download className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{label}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          aria-label={label}
          title={label}
          className="font-mono-tabular inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-transparent text-[11px] font-bold tracking-[0.06em] uppercase whitespace-nowrap text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/[0.06] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a1a18]/25 sm:h-9 sm:w-9 xl:w-auto xl:px-2.5 dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/[0.08] dark:focus-visible:ring-[#f2f0eb]/25"
        >
          <Download className="h-[18px] w-[18px]" aria-hidden="true" />
          <span className="hidden xl:inline">Install</span>
        </button>
      )}

      {showGuide ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[2px] border-2 border-[#1a1a18] bg-[#ffffff] p-5 shadow-[8px_8px_0px_rgba(26,26,24,0.18)] dark:border-[#f2f0eb] dark:bg-[#1e1e1b] dark:shadow-[8px_8px_0px_rgba(0,0,0,0.6)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {isIOS ? (
                  <Share className="h-5 w-5 shrink-0 text-[#1a1a18] dark:text-[#f2f0eb]" aria-hidden="true" />
                ) : (
                  <Smartphone className="h-5 w-5 shrink-0 text-[#1a1a18] dark:text-[#f2f0eb]" aria-hidden="true" />
                )}
                <h2
                  id="install-guide-title"
                  className="font-display text-base font-extrabold text-[#1a1a18] dark:text-[#f2f0eb]"
                >
                  {isIOS
                    ? 'Install on iPhone / iPad'
                    : isMobileDevice
                      ? 'Install on Mobile'
                      : 'Install Still Sheet'}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[2px] bg-transparent text-[#5c5c56] hover:bg-[#1a1a18]/8 hover:text-[#1a1a18] active:opacity-70 dark:text-[#a3a199] dark:hover:bg-[#f2f0eb]/10 dark:hover:text-[#f2f0eb]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#1a1a18] dark:text-[#f2f0eb]">
                <li>
                  1. Open this app in <strong>Safari</strong> on your iPhone or iPad.
                </li>
                <li>
                  2. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  3. Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                  <strong>Add</strong>.
                </li>
              </ol>
            ) : isMobileDevice ? (
              <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#1a1a18] dark:text-[#f2f0eb]">
                <p>
                  <strong>Android (Chrome / Edge):</strong> Open the browser menu{' '}
                  <span className="font-mono-tabular">⋮</span> and tap{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
                <p>
                  <strong>iPhone / iPad (Safari):</strong> Tap <strong>Share</strong> and choose{' '}
                  <strong>Add to Home Screen</strong>.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#1a1a18] dark:text-[#f2f0eb]">
                <p>
                  <strong>Desktop Chrome / Edge:</strong> Click the install icon in the address bar,
                  or open the browser menu and select <strong>Install Still Sheet</strong>.
                </p>
                <p>
                  Once installed, you can right-click any PDF file and open it directly with{' '}
                  <strong>Still Sheet</strong>.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="font-mono-tabular mt-4 inline-flex h-8 w-full cursor-pointer items-center justify-center rounded-[2px] bg-transparent text-[11px] font-bold tracking-[0.08em] uppercase text-[#1a1a18] transition-colors hover:bg-[#1a1a18]/8 active:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a18] dark:text-[#f2f0eb] dark:hover:bg-[#f2f0eb]/10 dark:focus-visible:outline-[#f2f0eb]"
            >
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
