import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronRight,
  CreditCard,
  Crop,
  Flashlight,
  FlashlightOff,
  Grid3X3,
  ImagePlus,
  Layers,
  Loader2,
  RotateCcw,
  ScanLine,
  SwitchCamera,
  Undo2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  detectDocumentQuad,
  quadMaxDistance,
  smoothQuad,
  warpDocumentQuadToCanvas,
  type DocumentQuad,
} from '../lib/autoCrop';
import {
  getScanFilterCss,
  SCAN_FILTER_OPTIONS,
  type ScanFilter,
} from '../lib/scanFilters';

export type ScannerCaptureMode = 'single' | 'batch' | 'id-card';

interface ExtendedTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step?: number };
}

interface ExtendedConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
  zoom?: number;
}

export interface ScannerBatchItem {
  id: string;
  previewUrl: string;
  filter: ScanFilter;
  rotationDelta: number;
}

interface DocumentScannerPaneProps {
  capturedCount: number;
  lastPreviewUrl: string | null;
  prevPreviewUrl?: string | null;
  lastPreviewFilter?: ScanFilter;
  batchItems?: ReadonlyArray<ScannerBatchItem>;
  filter: ScanFilter;
  autoCrop: boolean;
  onChangeFilter: (filter: ScanFilter) => void;
  onToggleAutoCrop: () => void;
  onCaptureFile: (
    file: File,
    filter: ScanFilter,
    originalFile?: File,
    cropped?: boolean,
    cropQuad?: DocumentQuad | null
  ) => void;
  onPickFallbackFiles: (
    files: FileList | null,
    filter: ScanFilter,
    applyAutoCrop: boolean
  ) => void;
  onReviewPages: () => void;
  onRemovePage?: (index: number) => void;
  onPreviewPage?: (index: number) => void;
  onUndoLast?: () => void;
}

interface VideoContentBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const ZOOM_PRESETS = [1, 1.5, 2] as const;
const AUTO_HOLD_PRESETS = [
  { ms: 650, label: 'Fast' },
  { ms: 950, label: 'Normal' },
  { ms: 1450, label: 'Steady' },
] as const;
const SOUND_PREF_KEY = 'still-sheet-scanner-sound-v1';
const HOLD_PREF_KEY = 'still-sheet-scanner-hold-v1';

function readStoredSoundPref(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_PREF_KEY);
    return raw === '0' ? false : true;
  } catch {
    return true;
  }
}

function readStoredHoldMs(): number {
  try {
    const raw = Number(window.localStorage.getItem(HOLD_PREF_KEY));
    if (raw === 650 || raw === 950 || raw === 1450) return raw;
  } catch {
    // Ignore storage errors
  }
  return 950;
}

function computeObjectContainBox(
  containerW: number,
  containerH: number,
  mediaW: number,
  mediaH: number
): VideoContentBox {
  if (!containerW || !containerH || !mediaW || !mediaH) {
    return { left: 0, top: 0, width: containerW, height: containerH };
  }
  const containerRatio = containerW / containerH;
  const mediaRatio = mediaW / mediaH;

  let width = containerW;
  let height = containerH;
  if (mediaRatio > containerRatio) {
    height = containerW / mediaRatio;
  } else {
    width = containerH * mediaRatio;
  }
  return {
    left: (containerW - width) * 0.5,
    top: (containerH - height) * 0.5,
    width,
    height,
  };
}

/** Synthesizes a subtle, crisp offline camera shutter click via Web Audio API */
function playShutterSound(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.045);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

/** Stitches front and back ID card canvases cleanly onto one crisp white sheet */
function stitchIdCardCanvases(
  front: HTMLCanvasElement,
  back: HTMLCanvasElement | null
): HTMLCanvasElement {
  const sheetW = 1240;
  const sheetH = 1754; // A4 proportion @ 150dpi
  const sheet = document.createElement('canvas');
  sheet.width = sheetW;
  sheet.height = sheetH;
  const ctx = sheet.getContext('2d');
  if (!ctx) return front;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sheetW, sheetH);

  const drawCard = (card: HTMLCanvasElement, centerY: number) => {
    const maxW = sheetW * 0.78;
    const maxH = sheetH * 0.36;
    const scale = Math.min(maxW / card.width, maxH / card.height);
    const dw = card.width * scale;
    const dh = card.height * scale;
    const x = (sheetW - dw) * 0.5;
    const y = centerY - dh * 0.5;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.08)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, dw, dh);
    ctx.restore();

    ctx.drawImage(card, x, y, dw, dh);
    ctx.strokeStyle = 'rgba(26,26,24,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, dw, dh);
  };

  if (back) {
    drawCard(front, sheetH * 0.3);
    drawCard(back, sheetH * 0.7);
  } else {
    drawCard(front, sheetH * 0.5);
  }

  return sheet;
}

/** Captures the current video frame into a canvas, honoring digital zoom fallback */
function drawVideoWithZoom(
  video: HTMLVideoElement,
  digitalZoom: number
): HTMLCanvasElement {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const canvas = document.createElement('canvas');
  canvas.width = vw;
  canvas.height = vh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  if (digitalZoom > 1.01) {
    const cw = vw / digitalZoom;
    const ch = vh / digitalZoom;
    const sx = (vw - cw) * 0.5;
    const sy = (vh - ch) * 0.5;
    ctx.drawImage(video, sx, sy, cw, ch, 0, 0, vw, vh);
  } else {
    ctx.drawImage(video, 0, 0, vw, vh);
  }
  return canvas;
}

export function DocumentScannerPane({
  capturedCount,
  lastPreviewUrl,
  prevPreviewUrl = null,
  lastPreviewFilter = 'original',
  batchItems = [],
  filter,
  autoCrop,
  onChangeFilter,
  onToggleAutoCrop,
  onCaptureFile,
  onPickFallbackFiles,
  onReviewPages,
  onRemovePage,
  onPreviewPage,
  onUndoLast,
}: DocumentScannerPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const filmstripRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [scanMode, setScanMode] = useState<ScannerCaptureMode>('batch');
  const [status, setStatus] = useState<'starting' | 'ready' | 'unavailable'>('starting');
  const [statusMessage, setStatusMessage] = useState('');
  const [flash, setFlash] = useState(false);
  const [ringBurstKey, setRingBurstKey] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [detectedQuad, setDetectedQuad] = useState<DocumentQuad | null>(null);
  const [autoCapture, setAutoCapture] = useState(true);
  const [autoProgress, setAutoProgress] = useState(0);
  const [awaitingNextPage, setAwaitingNextPage] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readStoredSoundPref());
  const [autoHoldMs, setAutoHoldMs] = useState<number>(() => readStoredHoldMs());
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [hwZoomRange, setHwZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [idFrontCanvas, setIdFrontCanvas] = useState<HTMLCanvasElement | null>(null);
  const [idFrontUrl, setIdFrontUrl] = useState<string | null>(null);

  const [videoBox, setVideoBox] = useState<VideoContentBox>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });
  const [captureNotice, setCaptureNotice] = useState('');
  const noticeTimerRef = useRef<number | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedQuadRef = useRef<DocumentQuad | null>(null);
  const lockStartRef = useRef<number | null>(null);
  const lastCapturedQuadRef = useRef<DocumentQuad | null>(null);
  const lastCaptureAtRef = useRef<number>(0);
  const handleShutterRef = useRef<(() => Promise<void>) | null>(null);
  const capturingRef = useRef(false);
  const autoCaptureRef = useRef(autoCapture);
  const autoHoldMsRef = useRef(autoHoldMs);
  const scanModeRef = useRef(scanMode);
  autoCaptureRef.current = autoCapture;
  autoHoldMsRef.current = autoHoldMs;
  scanModeRef.current = scanMode;
  capturingRef.current = capturing;

  const AUTO_DETECT_INTERVAL_MS = 160;
  const AUTO_COOLDOWN_MS = 2200;

  useEffect(() => {
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, soundEnabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [soundEnabled]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HOLD_PREF_KEY, String(autoHoldMs));
    } catch {
      // Ignore storage errors
    }
  }, [autoHoldMs]);

  // Keep newest batch thumbnail visible automatically
  useEffect(() => {
    const strip = filmstripRef.current;
    if (strip && batchItems.length > 0) {
      strip.scrollTo({ left: strip.scrollWidth, behavior: 'smooth' });
    }
  }, [batchItems.length]);

  const clearIdFront = useCallback(() => {
    setIdFrontCanvas(null);
    setIdFrontUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      setIdFrontUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, []);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
    setHwZoomRange(null);
  }, []);

  const showTransientNotice = useCallback((text: string) => {
    setCaptureNotice(text);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setCaptureNotice('');
      noticeTimerRef.current = null;
    }, 1700);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      stopStream();
      setStatus('starting');
      setStatusMessage('');
      setDetectedQuad(null);
      setZoomLevel(1);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setStatus('unavailable');
          setStatusMessage('Live camera preview is not available in this browser.');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (cancelled) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          try {
            const caps = track.getCapabilities() as ExtendedTrackCapabilities;
            setTorchSupported(Boolean(caps.torch));
            if (caps.zoom && caps.zoom.max > caps.zoom.min) {
              setHwZoomRange({ min: caps.zoom.min, max: caps.zoom.max });
            }
          } catch {
            // Capability query optional across browsers
          }
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
        if (!cancelled) {
          setStatus('ready');
        }
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setStatusMessage(
            'Camera permission was blocked. Allow access or use your device camera below.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setStatusMessage('No camera detected on this device. Capture or choose a photo below.');
        } else {
          setStatusMessage('Could not start the camera. You can still scan using the buttons below.');
        }
        setStatus('unavailable');
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode, stopStream]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as ExtendedConstraintSet],
      });
      setTorchOn(next);
    } catch {
      showTransientNotice('Flash unavailable on this lens');
    }
  };

  const applyZoom = async (preset: number) => {
    setZoomLevel(preset);
    const track = streamRef.current?.getVideoTracks()[0];
    if (track && hwZoomRange) {
      const clamped = Math.max(hwZoomRange.min, Math.min(hwZoomRange.max, preset));
      try {
        await track.applyConstraints({
          advanced: [{ zoom: clamped } as ExtendedConstraintSet],
        });
      } catch {
        // Digital zoom fallback still active
      }
    }
  };

  // Switch between Single / Batch / ID Card
  const handleSelectScanMode = (next: ScannerCaptureMode) => {
    setScanMode(next);
    lockStartRef.current = null;
    setAutoProgress(0);
    setAwaitingNextPage(false);
    lastCapturedQuadRef.current = null;
    if (next === 'batch') {
      setAutoCapture(true);
    } else if (next === 'single') {
      setAutoCapture(false);
    } else if (next === 'id-card') {
      clearIdFront();
    }
  };

  // Track video content rect cleanly on resize
  useEffect(() => {
    const updateBox = () => {
      const video = videoRef.current;
      const container = containerRef.current;
      if (!video || !container || !video.videoWidth || !video.videoHeight) return;
      const rect = container.getBoundingClientRect();
      setVideoBox(
        computeObjectContainBox(rect.width, rect.height, video.videoWidth, video.videoHeight)
      );
    };
    updateBox();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateBox);
    ro.observe(container);
    return () => ro.disconnect();
  }, [status]);

  // Fast live corner detection (~160ms loop, reusable canvas) + steady auto-capture countdown
  useEffect(() => {
    if (status !== 'ready' || !autoCrop || scanMode === 'id-card') {
      smoothedQuadRef.current = null;
      lockStartRef.current = null;
      setDetectedQuad(null);
      setAutoProgress(0);
      setAwaitingNextPage(false);
      return;
    }

    if (!analysisCanvasRef.current) {
      analysisCanvasRef.current = document.createElement('canvas');
    }

    let cancelled = false;
    let missCount = 0;

    const detect = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const container = containerRef.current;
      if (!video || !container || !video.videoWidth || !video.videoHeight) return;

      const rect = container.getBoundingClientRect();
      setVideoBox(
        computeObjectContainBox(rect.width, rect.height, video.videoWidth, video.videoHeight)
      );

      if (capturingRef.current) {
        lockStartRef.current = null;
        setAutoProgress(0);
        return;
      }

      let rawQuad: DocumentQuad | null = null;
      try {
        rawQuad = detectDocumentQuad(video, 160, analysisCanvasRef.current);
      } catch {
        rawQuad = null;
      }

      if (cancelled) return;

      if (!rawQuad) {
        missCount += 1;
        if (missCount >= 2) {
          smoothedQuadRef.current = null;
          lockStartRef.current = null;
          setDetectedQuad(null);
          setAutoProgress(0);
          if (lastCapturedQuadRef.current && Date.now() - lastCaptureAtRef.current > 900) {
            lastCapturedQuadRef.current = null;
            setAwaitingNextPage(false);
          }
        }
        return;
      }

      missCount = 0;
      const prev = smoothedQuadRef.current;
      const next = smoothQuad(prev, rawQuad, 0.58);
      smoothedQuadRef.current = next;
      setDetectedQuad(next);

      if (!autoCaptureRef.current || scanModeRef.current === 'single') {
        lockStartRef.current = null;
        setAutoProgress(0);
        setAwaitingNextPage(false);
        return;
      }

      const now = Date.now();
      const inCooldown = now - lastCaptureAtRef.current < AUTO_COOLDOWN_MS;
      const lastCapQuad = lastCapturedQuadRef.current;

      if (lastCapQuad) {
        const shiftedEnough = quadMaxDistance(next, lastCapQuad) > 0.14;
        if (!shiftedEnough) {
          lockStartRef.current = null;
          setAutoProgress(0);
          setAwaitingNextPage(true);
          return;
        }
        lastCapturedQuadRef.current = null;
        setAwaitingNextPage(false);
      }

      if (inCooldown) {
        lockStartRef.current = null;
        setAutoProgress(0);
        return;
      }

      const isSteady = !prev || quadMaxDistance(prev, rawQuad) < 0.085;
      if (!isSteady) {
        lockStartRef.current = now;
        setAutoProgress(0.08);
        return;
      }

      if (lockStartRef.current === null) {
        lockStartRef.current = now;
        setAutoProgress(0.1);
        return;
      }

      const elapsed = now - lockStartRef.current;
      const pct = Math.min(1, elapsed / autoHoldMsRef.current);
      setAutoProgress(pct);

      if (pct >= 1) {
        lockStartRef.current = null;
        lastCaptureAtRef.current = now;
        lastCapturedQuadRef.current = next;
        setAutoProgress(0);
        setAwaitingNextPage(true);
        void handleShutterRef.current?.();
      }
    };

    const initialTimer = window.setTimeout(detect, 80);
    const intervalId = window.setInterval(detect, AUTO_DETECT_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [autoCrop, scanMode, status]);

  const handleShutter = useCallback(async () => {
    const video = videoRef.current;
    if (!video || status !== 'ready' || capturing) return;
    if (!video.videoWidth || !video.videoHeight) return;

    setCapturing(true);
    setFlash(true);
    setRingBurstKey((k) => k + 1);
    window.setTimeout(() => setFlash(false), 160);

    if (soundEnabled) {
      playShutterSound(audioCtxRef);
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(18);
      } catch {
        // Haptic optional
      }
    }

    try {
      const digitalZoom = hwZoomRange ? 1 : zoomLevel;
      const rawCanvas = drawVideoWithZoom(video, digitalZoom);
      const timestamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');

      // ID Card 2-step guided front & back capture
      if (scanMode === 'id-card') {
        const vw = rawCanvas.width;
        const vh = rawCanvas.height;
        const cardAspect = 1.586;
        let cw = vw * 0.78;
        let ch = cw / cardAspect;
        if (ch > vh * 0.72) {
          ch = vh * 0.72;
          cw = ch * cardAspect;
        }
        const sx = (vw - cw) * 0.5;
        const sy = (vh - ch) * 0.5;
        const cardCanvas = document.createElement('canvas');
        cardCanvas.width = Math.round(cw);
        cardCanvas.height = Math.round(ch);
        const cCtx = cardCanvas.getContext('2d');
        if (cCtx) {
          cCtx.drawImage(rawCanvas, sx, sy, cw, ch, 0, 0, cardCanvas.width, cardCanvas.height);
        }

        if (!idFrontCanvas) {
          const thumbBlob = await new Promise<Blob | null>((r) =>
            cardCanvas.toBlob((b) => r(b), 'image/jpeg', 0.85)
          );
          if (thumbBlob) {
            setIdFrontUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return URL.createObjectURL(thumbBlob);
            });
          }
          setIdFrontCanvas(cardCanvas);
          showTransientNotice('Front captured · Flip for back');
          return;
        }

        const sheet = stitchIdCardCanvases(idFrontCanvas, cardCanvas);
        const sheetBlob = await new Promise<Blob | null>((r) =>
          sheet.toBlob((b) => r(b), 'image/jpeg', 0.92)
        );
        if (sheetBlob) {
          const baseName = `id-card-${capturedCount + 1}-${timestamp}`;
          const file = new File([sheetBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
          onCaptureFile(file, filter, file, false, null);
          showTransientNotice('ID front & back saved to page');
        }
        clearIdFront();
        return;
      }

      const rawBlob = await new Promise<Blob | null>((resolve) => {
        rawCanvas.toBlob((result) => resolve(result), 'image/jpeg', 0.92);
      });
      if (!rawBlob) return;

      const baseName = `scan-${capturedCount + 1}-${timestamp}`;
      const originalFile = new File([rawBlob], `${baseName}.jpg`, {
        type: 'image/jpeg',
      });

      let finalFile = originalFile;
      let didCrop = false;
      let usedQuad: DocumentQuad | null = null;

      if (autoCrop) {
        const quad = detectDocumentQuad(rawCanvas, 260) ?? (hwZoomRange || zoomLevel === 1 ? detectedQuad : null);
        if (quad) {
          try {
            const croppedCanvas = warpDocumentQuadToCanvas(rawCanvas, quad, 1800);
            const croppedBlob = await new Promise<Blob | null>((resolve) => {
              croppedCanvas.toBlob((result) => resolve(result), 'image/jpeg', 0.92);
            });
            if (croppedBlob) {
              finalFile = new File([croppedBlob], `${baseName}.jpg`, {
                type: 'image/jpeg',
              });
              didCrop = true;
              usedQuad = quad;
            }
          } catch {
            // Fall back to uncropped capture if warp fails
          }
        }
      }

      onCaptureFile(finalFile, filter, originalFile, didCrop, usedQuad);
      lastCaptureAtRef.current = Date.now();
      showTransientNotice(didCrop ? 'Auto-cropped & added' : 'Page added');
    } finally {
      setCapturing(false);
    }
  }, [
    autoCrop,
    capturedCount,
    capturing,
    clearIdFront,
    detectedQuad,
    filter,
    hwZoomRange,
    idFrontCanvas,
    onCaptureFile,
    scanMode,
    showTransientNotice,
    soundEnabled,
    status,
    zoomLevel,
  ]);
  handleShutterRef.current = handleShutter;

  const handleSaveIdFrontOnly = useCallback(async () => {
    if (!idFrontCanvas) return;
    const sheet = stitchIdCardCanvases(idFrontCanvas, null);
    const blob = await new Promise<Blob | null>((r) =>
      sheet.toBlob((b) => r(b), 'image/jpeg', 0.92)
    );
    if (blob) {
      const timestamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
      const file = new File([blob], `id-card-${capturedCount + 1}-${timestamp}.jpg`, {
        type: 'image/jpeg',
      });
      onCaptureFile(file, filter, file, false, null);
      showTransientNotice('ID front saved');
    }
    clearIdFront();
  }, [capturedCount, clearIdFront, filter, idFrontCanvas, onCaptureFile, showTransientNotice]);

  // Keyboard shortcuts: Space to snap, R to review, G for grid, Z/Backspace to undo last
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && status === 'ready' && !capturing) {
        e.preventDefault();
        lockStartRef.current = null;
        setAutoProgress(0);
        void handleShutter();
      } else if ((e.key === 'r' || e.key === 'R') && capturedCount > 0) {
        e.preventDefault();
        onReviewPages();
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        setShowGrid((prev) => !prev);
      } else if (
        (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace') &&
        capturedCount > 0 &&
        onUndoLast &&
        !capturing
      ) {
        e.preventDefault();
        onUndoLast();
        showTransientNotice('Removed last page');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    capturedCount,
    capturing,
    handleShutter,
    onReviewPages,
    onUndoLast,
    showTransientNotice,
    status,
  ]);

  const filterCss = getScanFilterCss(filter);
  const digitalScale = !hwZoomRange && zoomLevel > 1 ? zoomLevel : 1;
  const quadPoints =
    detectedQuad && videoBox.width > 0 && videoBox.height > 0
      ? detectedQuad.map((p) => `${p.x * videoBox.width},${p.y * videoBox.height}`).join(' ')
      : null;

  const autoSnapActive = scanMode !== 'id-card' && scanMode !== 'single' && autoCrop && autoCapture;

  const opticalIconBtn =
    'inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-black/48 text-white/92 backdrop-blur-md transition-colors hover:bg-black/72 active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7ee7df]/60';

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-[#060a0b] text-[#f2f0eb]">
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => {
          onPickFallbackFiles(e.target.files, filter, autoCrop);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          onPickFallbackFiles(e.target.files, filter, autoCrop);
          e.target.value = '';
        }}
      />

      {/* Main Viewfinder Stage */}
      <div
        ref={containerRef}
        className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-[#060a0b]"
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          style={{
            filter: filterCss !== 'none' ? filterCss : undefined,
            transform: digitalScale > 1 ? `scale(${digitalScale})` : undefined,
          }}
          className={`h-full w-full object-contain transition-[filter,opacity,transform] duration-200 ${
            status === 'ready' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Subtle rule-of-thirds + crosshair optical grid */}
        {status === 'ready' && showGrid ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/18" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/18" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/18" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/18" />
            <div className="absolute top-1/2 left-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#7ee7df]/55" />
          </div>
        ) : null}

        {/* Subtle corner-search sweep beam (document mode, searching for edges) */}
        {status === 'ready' && autoCrop && scanMode !== 'id-card' && !detectedQuad ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[12%] inset-y-[14%] overflow-hidden"
          >
            <div className="scanner-sweep-beam h-14 w-full bg-gradient-to-b from-transparent via-[#7ee7df]/22 to-[#7ee7df]/55" />
          </div>
        ) : null}

        {/* Live auto-crop edge detection overlay */}
        {status === 'ready' &&
        autoCrop &&
        scanMode !== 'id-card' &&
        quadPoints &&
        detectedQuad &&
        digitalScale === 1 ? (
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${videoBox.width} ${videoBox.height}`}
            style={{
              left: videoBox.left,
              top: videoBox.top,
              width: videoBox.width,
              height: videoBox.height,
            }}
            className="pointer-events-none absolute"
          >
            <polygon
              points={quadPoints}
              fill="rgba(126, 231, 223, 0.14)"
              stroke="#7ee7df"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {detectedQuad.map((p, idx) => (
              <g key={idx}>
                <circle
                  cx={p.x * videoBox.width}
                  cy={p.y * videoBox.height}
                  r="8"
                  fill="rgba(8, 18, 20, 0.55)"
                  stroke="#7ee7df"
                  strokeWidth="2"
                />
                <circle
                  cx={p.x * videoBox.width}
                  cy={p.y * videoBox.height}
                  r="2.8"
                  fill="#ffffff"
                />
              </g>
            ))}
          </svg>
        ) : status === 'ready' && scanMode === 'id-card' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 sm:p-10"
          >
            <div className="relative aspect-[1.586/1] w-full max-w-[440px] rounded-2xl border-2 border-[#7ee7df]/85 shadow-[0_0_0_9999px_rgba(4,8,9,0.52)]">
              <span className="absolute -top-0.5 -left-0.5 h-6 w-6 rounded-tl-2xl border-t-[3px] border-l-[3px] border-white" />
              <span className="absolute -top-0.5 -right-0.5 h-6 w-6 rounded-tr-2xl border-t-[3px] border-r-[3px] border-white" />
              <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-2xl border-b-[3px] border-l-[3px] border-white" />
              <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-br-2xl border-b-[3px] border-r-[3px] border-white" />
              <div className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap text-[12px] font-medium tracking-wide text-[#7ee7df]">
                {idFrontCanvas ? 'Step 2 of 2 · Back of card' : 'Step 1 of 2 · Front of card'}
              </div>
            </div>
          </div>
        ) : status === 'ready' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[10%] inset-y-[12%] max-w-2xl mx-auto"
          >
            <span className="absolute top-0 left-0 h-8 w-8 rounded-tl-xl border-t-2 border-l-2 border-white/65" />
            <span className="absolute top-0 right-0 h-8 w-8 rounded-tr-xl border-t-2 border-r-2 border-white/65" />
            <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-2 border-l-2 border-white/65" />
            <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-2 border-r-2 border-white/65" />
          </div>
        ) : null}

        {/* Top Floating Optical Bar */}
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-black/72 via-black/32 to-transparent px-3.5 pt-3 pb-6 sm:px-5">
          {/* Capture Mode Segmented Switcher */}
          <div
            role="tablist"
            aria-label="Scan mode"
            className="flex items-center gap-0.5 rounded-full bg-black/50 p-1 backdrop-blur-md"
          >
            {(
              [
                { id: 'single', label: 'Single', icon: ScanLine },
                { id: 'batch', label: 'Batch', icon: Layers },
                { id: 'id-card', label: 'ID Card', icon: CreditCard },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = scanMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectScanMode(opt.id)}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#7ee7df] text-[#051517]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Hardware / Optical Quick Controls */}
          <div className="flex items-center gap-1.5">
            {status === 'ready' && torchSupported ? (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                aria-pressed={torchOn}
                aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                title={torchOn ? 'Flashlight on' : 'Flashlight'}
                className={`${opticalIconBtn} ${
                  torchOn ? '!bg-[#7ee7df] !text-[#051517]' : ''
                }`}
              >
                {torchOn ? (
                  <Flashlight className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <FlashlightOff className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            ) : null}

            {status === 'ready' ? (
              <button
                type="button"
                onClick={() => setShowGrid((prev) => !prev)}
                aria-pressed={showGrid}
                aria-label={showGrid ? 'Hide alignment grid' : 'Show alignment grid'}
                title="Alignment grid"
                className={`${opticalIconBtn} ${
                  showGrid ? '!bg-white/22 !text-[#7ee7df]' : ''
                }`}
              >
                <Grid3X3 className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute shutter sound' : 'Enable shutter sound'}
              title={soundEnabled ? 'Shutter sound on' : 'Shutter sound off'}
              className={opticalIconBtn}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4 opacity-70" aria-hidden="true" />
              )}
            </button>

            {status === 'ready' ? (
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                }
                aria-label="Switch camera"
                title="Switch camera"
                className={opticalIconBtn}
              >
                <SwitchCamera className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Captured ID Front mini-preview tray */}
        {scanMode === 'id-card' && idFrontCanvas && idFrontUrl ? (
          <div className="absolute top-16 left-3.5 z-20 flex items-center gap-2 rounded-2xl bg-black/72 p-2 backdrop-blur-md sm:left-5">
            <img
              src={idFrontUrl}
              alt="Captured ID front"
              className="h-10 w-16 rounded-lg object-cover ring-1 ring-[#7ee7df]/60"
            />
            <div className="flex items-center gap-1.5 pr-1">
              <button
                type="button"
                onClick={() => void handleSaveIdFrontOnly()}
                className="cursor-pointer rounded-full bg-[#7ee7df]/20 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[#7ee7df] transition-colors hover:bg-[#7ee7df]/30"
              >
                Save front only
              </button>
              <button
                type="button"
                onClick={clearIdFront}
                aria-label="Retake front of ID"
                title="Retake front"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {/* Bottom Floating Status + Zoom Rail */}
        {status === 'ready' ? (
          <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2.5 bg-gradient-to-t from-black/78 via-black/30 to-transparent px-4 pt-8 pb-3">
            {/* Compact Status Readout */}
            <div className="relative overflow-hidden rounded-full bg-black/58 px-3.5 py-1.5 text-[11.5px] font-medium whitespace-nowrap text-white/95 backdrop-blur-md">
              {captureNotice ? (
                <span className="text-[#7ee7df]">{captureNotice}</span>
              ) : scanMode === 'id-card' ? (
                <span>
                  {idFrontCanvas ? 'Align back of ID inside frame' : 'Align front of ID inside frame'}
                </span>
              ) : autoCrop && detectedQuad ? (
                awaitingNextPage ? (
                  <span>Captured · Move to next page</span>
                ) : autoSnapActive && autoProgress > 0 ? (
                  <span>Hold steady… capturing</span>
                ) : (
                  <span className="text-[#7ee7df]">Corners locked</span>
                )
              ) : autoCrop ? (
                <span>Point at document corners…</span>
              ) : (
                <span>Tap shutter or press Space</span>
              )}
              {autoSnapActive && autoProgress > 0 && !captureNotice && !awaitingNextPage ? (
                <span
                  aria-hidden="true"
                  style={{ transform: `scaleX(${autoProgress})` }}
                  className="absolute inset-x-0 bottom-0 h-[2.5px] origin-left bg-[#7ee7df] transition-transform duration-150 ease-linear"
                />
              ) : null}
            </div>

            {/* Clean Zoom Selector (works via hardware zoom OR instant canvas crop) */}
            <div
              role="group"
              aria-label="Camera zoom"
              className="flex items-center gap-0.5 rounded-full bg-black/48 p-0.5 backdrop-blur-md"
            >
              {ZOOM_PRESETS.map((z) => {
                const active = zoomLevel === z;
                return (
                  <button
                    key={z}
                    type="button"
                    onClick={() => void applyZoom(z)}
                    className={`font-mono-tabular inline-flex h-7 min-w-[40px] cursor-pointer items-center justify-center rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'bg-white/22 text-[#7ee7df]'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {z}×
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Shutter Flash */}
        {flash ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 bg-white/75 transition-opacity duration-150"
          />
        ) : null}

        {/* Starting overlay */}
        {status === 'starting' ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 text-[#f2f0eb]/85">
            <Loader2 className="h-6 w-6 animate-spin text-[#7ee7df]" aria-hidden="true" />
            <p className="text-[12.5px] font-medium">Starting camera…</p>
          </div>
        ) : null}

        {/* Unavailable fallback */}
        {status === 'unavailable' ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center text-[#f2f0eb]">
            <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-[#7ee7df]">
              <CameraOff className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-[15px] font-semibold">Camera preview unavailable</p>
            <p className="mt-1 max-w-sm text-[12.5px] text-[#f2f0eb]/70">
              {statusMessage ||
                'Use your device camera or choose a photo to turn it into a PDF offline.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-[#7ee7df] px-5 text-[13px] font-semibold text-[#051517] transition-opacity hover:opacity-90 active:scale-[0.98]"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Take Photo</span>
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-white/12 px-4 text-[13px] font-medium text-[#f2f0eb] transition-colors hover:bg-white/20 active:scale-[0.98]"
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span>Choose Photo</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bottom Studio Control Deck */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#0b1113]/96 px-4 pt-3 pb-[calc(0.75rem+var(--app-safe-bottom,0px))] backdrop-blur-xl sm:px-6">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-2.5">
          {/* Compact Batch Filmstrip (appears once you capture pages in Batch mode) */}
          {scanMode === 'batch' && batchItems.length > 0 ? (
            <div className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-2 py-1.5">
              <div
                ref={filmstripRef}
                aria-label="Captured pages strip"
                className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto"
              >
                {batchItems.map((item, idx) => {
                  const thumbFilter = getScanFilterCss(item.filter);
                  return (
                    <div key={item.id} className="group relative shrink-0">
                      <button
                        type="button"
                        onClick={() => onPreviewPage?.(idx)}
                        aria-label={`Preview captured page ${idx + 1}`}
                        title={`Page ${idx + 1} · Tap to preview`}
                        className="relative block h-12 w-9 cursor-pointer overflow-hidden rounded-lg bg-white/10 ring-1 ring-white/20 transition-transform hover:scale-[1.04] hover:ring-[#7ee7df]/80"
                      >
                        <img
                          src={item.previewUrl}
                          alt=""
                          style={{
                            filter: thumbFilter !== 'none' ? thumbFilter : undefined,
                            transform:
                              item.rotationDelta % 360 !== 0
                                ? `rotate(${item.rotationDelta}deg)`
                                : undefined,
                          }}
                          className="h-full w-full object-cover"
                        />
                        <span className="font-mono-tabular absolute bottom-0.5 left-0.5 rounded bg-black/72 px-1 text-[9px] leading-tight font-semibold text-white">
                          {idx + 1}
                        </span>
                      </button>
                      {onRemovePage ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemovePage(idx);
                            showTransientNotice(`Removed page ${idx + 1}`);
                          }}
                          aria-label={`Remove captured page ${idx + 1}`}
                          title="Remove page"
                          className="absolute -top-1 -right-1 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-[#1a1a18] text-white/90 ring-1 ring-white/30 transition-colors hover:bg-[#ef4444] hover:text-white"
                        >
                          <X className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {onUndoLast ? (
                <button
                  type="button"
                  onClick={() => {
                    onUndoLast();
                    showTransientNotice('Removed last page');
                  }}
                  title="Undo last capture (Z)"
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-white/[0.08] px-2.5 text-[11px] font-medium whitespace-nowrap text-white/85 transition-colors hover:bg-white/[0.16] hover:text-white active:scale-[0.96]"
                >
                  <Undo2 className="h-3.5 w-3.5 text-[#7ee7df]" aria-hidden="true" />
                  <span className="hidden sm:inline">Undo</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Row 1: Scrollable Filter Presets + Auto-crop / Auto-snap */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-between">
            <div
              role="group"
              aria-label="Scan filter"
              className="flex max-w-full items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0"
            >
              {SCAN_FILTER_OPTIONS.map((opt) => {
                const active = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeFilter(opt.id)}
                    className={`inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full px-3 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#f2f0eb] text-[#0b1113]'
                        : 'bg-white/[0.07] text-[#f2f0eb]/78 hover:bg-white/[0.14] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {scanMode !== 'id-card' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleAutoCrop}
                  aria-pressed={autoCrop}
                  title="Auto-detect paper edges and straighten captured pages"
                  className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                    autoCrop
                      ? 'bg-[#10b981]/22 text-[#6ee7b7] ring-1 ring-[#10b981]/45'
                      : 'bg-white/[0.07] text-white/70 hover:bg-white/[0.14] hover:text-white'
                  }`}
                >
                  <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Auto-crop</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !autoCapture;
                    setAutoCapture(next);
                    if (next && scanMode === 'single') setScanMode('batch');
                    lockStartRef.current = null;
                    setAutoProgress(0);
                    setAwaitingNextPage(false);
                    lastCapturedQuadRef.current = null;
                  }}
                  disabled={!autoCrop}
                  aria-pressed={autoSnapActive}
                  title="Automatically capture once corners stay steady"
                  className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    autoSnapActive
                      ? 'bg-[#7ee7df] text-[#051517]'
                      : 'bg-white/[0.07] text-white/70 hover:bg-white/[0.14] hover:text-white'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Auto-snap</span>
                </button>

                {autoSnapActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      const currentIdx = AUTO_HOLD_PRESETS.findIndex((p) => p.ms === autoHoldMs);
                      const nextPreset = AUTO_HOLD_PRESETS[(currentIdx + 1) % AUTO_HOLD_PRESETS.length];
                      setAutoHoldMs(nextPreset.ms);
                      lockStartRef.current = null;
                      setAutoProgress(0);
                      showTransientNotice(`Auto-snap pace: ${nextPreset.label}`);
                    }}
                    title="Cycle auto-snap hold speed (Fast / Normal / Steady)"
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full bg-white/[0.07] px-2.5 text-[11px] font-medium whitespace-nowrap text-[#7ee7df] transition-colors hover:bg-white/[0.14]"
                  >
                    {AUTO_HOLD_PRESETS.find((p) => p.ms === autoHoldMs)?.label ?? 'Normal'}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Row 2: Tactile Shutter Deck */}
          <div className="flex items-center justify-between gap-4 pt-0.5">
            {/* Import / Gallery */}
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              title="Import photos from device"
              className="inline-flex h-11 min-w-[96px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white/[0.08] px-4 text-[12px] font-medium whitespace-nowrap text-white/90 transition-colors hover:bg-white/[0.15] active:scale-[0.96]"
            >
              <ImagePlus className="h-4 w-4 text-[#7ee7df]" aria-hidden="true" />
              <span>Import</span>
            </button>

            {/* Primary Double-Ring Shutter with Countdown Progress Ring */}
            <button
              type="button"
              onClick={() => {
                if (status === 'ready') {
                  lockStartRef.current = null;
                  setAutoProgress(0);
                  void handleShutter();
                } else {
                  nativeCameraInputRef.current?.click();
                }
              }}
              disabled={capturing}
              aria-label="Capture scanned page"
              title="Capture page (Space)"
              className="group relative inline-flex h-[74px] w-[74px] shrink-0 cursor-pointer items-center justify-center rounded-full border-[2.5px] border-white/35 bg-white/[0.08] p-[6px] transition-transform hover:scale-[1.03] active:scale-[0.93] disabled:opacity-55"
            >
              {ringBurstKey > 0 ? (
                <span
                  key={ringBurstKey}
                  aria-hidden="true"
                  className="shutter-ring-pop pointer-events-none absolute inset-0 rounded-full border-2 border-[#7ee7df]"
                />
              ) : null}

              {autoSnapActive && autoProgress > 0 && !awaitingNextPage ? (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 74 74"
                  className="pointer-events-none absolute -inset-[2.5px] -rotate-90"
                >
                  <circle
                    cx="37"
                    cy="37"
                    r="34.5"
                    fill="none"
                    stroke="#7ee7df"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 34.5}
                    strokeDashoffset={2 * Math.PI * 34.5 * (1 - autoProgress)}
                    className="transition-[stroke-dashoffset] duration-150 ease-linear"
                  />
                </svg>
              ) : null}

              <span className="flex h-full w-full items-center justify-center rounded-full bg-[#f2f0eb] text-[#0b1113] shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors group-hover:bg-white">
                {capturing ? (
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="h-6 w-6" aria-hidden="true" />
                )}
              </span>
            </button>

            {/* Stacked Page Deck Review Trigger */}
            <button
              type="button"
              onClick={onReviewPages}
              disabled={capturedCount === 0}
              className="inline-flex h-11 min-w-[96px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white/[0.08] pr-3 pl-2 text-[12px] font-medium whitespace-nowrap text-white/95 transition-colors hover:bg-white/[0.15] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-35"
            >
              {lastPreviewUrl ? (
                <span className="relative h-7 w-7 shrink-0">
                  {prevPreviewUrl ? (
                    <img
                      src={prevPreviewUrl}
                      alt=""
                      className="absolute inset-0 -translate-x-1 -rotate-6 rounded-[6px] object-cover opacity-65 ring-1 ring-white/25"
                    />
                  ) : null}
                  <img
                    src={lastPreviewUrl}
                    alt=""
                    style={
                      lastPreviewFilter !== 'original'
                        ? { filter: getScanFilterCss(lastPreviewFilter) }
                        : undefined
                    }
                    className="relative h-7 w-7 rounded-[6px] object-cover ring-1 ring-[#7ee7df]/75"
                  />
                </span>
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-white/[0.08] font-mono-tabular text-[11px] font-semibold">
                  0
                </span>
              )}
              <span className="font-mono-tabular">
                {capturedCount === 0 ? 'Pages' : `Review (${capturedCount})`}
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-[#7ee7df]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
