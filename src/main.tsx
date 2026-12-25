import { createRoot } from 'react-dom/client';
import '@fontsource/fraunces/latin-500.css';
import '@fontsource/fraunces/latin-600.css';
import '@fontsource/fraunces/latin-700.css';
import '@fontsource/lora/latin-400.css';
import '@fontsource/lora/latin-400-italic.css';
import '@fontsource/lora/latin-500.css';
import '@fontsource/lora/latin-600.css';
import '@fontsource/lora/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import App from './App.tsx';
import './index.css';

function syncSystemBarSafeArea() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement;

  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;top:0;left:0;' +
    'padding-top:env(safe-area-inset-top,0px);' +
    'padding-right:env(safe-area-inset-right,0px);' +
    'padding-bottom:env(safe-area-inset-bottom,0px);' +
    'padding-left:env(safe-area-inset-left,0px);';
  root.appendChild(probe);
  const cs = window.getComputedStyle(probe);
  const envTop = parseFloat(cs.paddingTop) || 0;
  const envRight = parseFloat(cs.paddingRight) || 0;
  const envBottom = parseFloat(cs.paddingBottom) || 0;
  const envLeft = parseFloat(cs.paddingLeft) || 0;
  probe.remove();

  // Only pin inline values when non-zero so native CSS env(safe-area-inset-*) stays live
  // on initial load, rotation, keyboard toggle, and Android/iOS system bar transitions.
  const applyInset = (prop: string, value: number) => {
    if (value > 0) {
      root.style.setProperty(prop, `${value}px`);
    } else {
      root.style.removeProperty(prop);
    }
  };

  applyInset('--app-safe-top', envTop);
  applyInset('--app-safe-right', envRight);
  applyInset('--app-safe-bottom', envBottom);
  applyInset('--app-safe-left', envLeft);
}

syncSystemBarSafeArea();
window.addEventListener('resize', syncSystemBarSafeArea);
window.addEventListener('orientationchange', syncSystemBarSafeArea);
window.addEventListener('DOMContentLoaded', syncSystemBarSafeArea);
window.addEventListener('load', syncSystemBarSafeArea);
window.addEventListener('focus', syncSystemBarSafeArea);
window.addEventListener('pageshow', syncSystemBarSafeArea);
window.visualViewport?.addEventListener('resize', syncSystemBarSafeArea);

window.addEventListener('quiet-android-pdf', () => {
  window.__quietAndroidEventQueued = true;
  syncSystemBarSafeArea();
});

if (typeof window !== 'undefined' && 'launchQueue' in window && window.launchQueue) {
  try {
    window.__pendingLaunchParams = window.__pendingLaunchParams ?? [];
    window.launchQueue.setConsumer((launchParams) => {
      if (window.__launchParamsHandler) {
        void window.__launchParamsHandler(launchParams);
      } else {
        window.__pendingLaunchParams?.push(launchParams);
      }
    });
  } catch {
    // Ignore unsupported launchQueue implementations in embedded WebViews
  }
}

createRoot(document.getElementById('root')!).render(<App />);
