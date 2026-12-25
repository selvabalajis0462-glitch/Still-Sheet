import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy, TextItem } from 'pdfjs-dist/types/src/display/api';
import {
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { getFloatingGlassClasses } from '../lib/chromeTheme';
import type { ReadingFilter, TextCache } from '../types/viewer';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
const VOICE_STORAGE_KEY = 'still-sheet-read-aloud-voice-uri-v1';

interface ReadAloudPillBarProps {
  open: boolean;
  doc: PDFDocumentProxy;
  currentPage: number;
  numPages: number;
  readingFilter?: ReadingFilter;
  isDark?: boolean;
  textCacheRef: React.MutableRefObject<TextCache>;
  onNavigatePage: (page: number) => void;
  onClose: () => void;
}

function loadSavedVoiceUri(): string {
  try {
    return localStorage.getItem(VOICE_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveVoiceUri(uri: string): void {
  try {
    if (uri) {
      localStorage.setItem(VOICE_STORAGE_KEY, uri);
    } else {
      localStorage.removeItem(VOICE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function getShortVoiceLabel(voice: SpeechSynthesisVoice | null): string {
  if (!voice) return 'Voice';
  const cleaned = voice.name
    .replace(/^Microsoft\s+/i, '')
    .replace(/^Google\s+/i, '')
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\s+Online\s*\(Natural\)\s*/i, ' ')
    .trim();
  const firstWord = cleaned.split(/\s+/)[0] || cleaned;
  return firstWord.length > 10 ? `${firstWord.slice(0, 9)}…` : firstWord;
}

function loadSortedVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    const raw = window.speechSynthesis.getVoices();
    const seen = new Set<string>();
    const unique: SpeechSynthesisVoice[] = [];
    for (const v of raw) {
      const key = v.voiceURI || `${v.name}-${v.lang}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(v);
    }
    const browserLang = (typeof navigator !== 'undefined' ? navigator.language : 'en')
      .toLowerCase();
    const primaryLang = browserLang.split('-')[0];

    unique.sort((a, b) => {
      const aLang = a.lang.toLowerCase();
      const bLang = b.lang.toLowerCase();
      const aExact = aLang === browserLang ? 2 : aLang.startsWith(primaryLang) ? 1 : 0;
      const bExact = bLang === browserLang ? 2 : bLang.startsWith(primaryLang) ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      if (a.localService !== b.localService) return a.localService ? -1 : 1;
      if (aLang !== bLang) return aLang.localeCompare(bLang);
      return a.name.localeCompare(b.name);
    });
    return unique;
  } catch {
    return [];
  }
}

function splitIntoSpeechChunks(text: string): string[] {
  const sentences =
    text
      .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? [text];
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if ((current + ' ' + sentence).length > 260 && current) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function extractPageSpeechText(
  doc: PDFDocumentProxy,
  pageNumber: number,
  textCacheRef: React.MutableRefObject<TextCache>
): Promise<string> {
  try {
    let items = textCacheRef.current.get(pageNumber);
    if (!items) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      items = content.items.filter((item): item is TextItem => 'str' in item);
      textCacheRef.current.set(pageNumber, items);
    }
    const raw = items
      .map((item) => item.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    return raw;
  } catch {
    return '';
  }
}

export function ReadAloudPillBar({
  open,
  doc,
  currentPage,
  numPages,
  readingFilter = 'original',
  isDark = false,
  textCacheRef,
  onNavigatePage,
  onClose,
}: ReadAloudPillBarProps) {
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(1); // 1x default
  const [statusNote, setStatusNote] = useState('');
  const [readingPage, setReadingPage] = useState(currentPage);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => loadSortedVoices());
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>(() => loadSavedVoiceUri());
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [voiceQuery, setVoiceQuery] = useState('');

  const sessionIdRef = useRef(0);
  const speedRef = useRef<number>(SPEED_OPTIONS[1]);
  const voicesRef = useRef<SpeechSynthesisVoice[]>(voices);
  const selectedVoiceUriRef = useRef<string>(selectedVoiceUri);
  const currentChunksRef = useRef<string[]>([]);
  const currentChunkIndexRef = useRef(0);
  const currentSpeechPageRef = useRef(currentPage);
  const voicePickerContainerRef = useRef<HTMLDivElement | null>(null);

  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  speedRef.current = SPEED_OPTIONS[speedIndex];
  voicesRef.current = voices;
  selectedVoiceUriRef.current = selectedVoiceUri;

  // Load device voices and subscribe to async voiceschanged updates
  useEffect(() => {
    if (!supported) return;
    const syncVoices = () => {
      setVoices(loadSortedVoices());
    };
    syncVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', syncVoices);
      return () => {
        synth.removeEventListener('voiceschanged', syncVoices);
      };
    }
    const prev = synth.onvoiceschanged;
    synth.onvoiceschanged = syncVoices;
    return () => {
      if (synth.onvoiceschanged === syncVoices) {
        synth.onvoiceschanged = prev ?? null;
      }
    };
  }, [supported, open]);

  // Close voice picker on outside click or Escape
  useEffect(() => {
    if (!voiceMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        voicePickerContainerRef.current &&
        target &&
        !voicePickerContainerRef.current.contains(target)
      ) {
        setVoiceMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setVoiceMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [voiceMenuOpen]);

  const selectedVoice = useMemo(() => {
    if (!selectedVoiceUri) return null;
    return (
      voices.find((v) => (v.voiceURI || `${v.name}-${v.lang}`) === selectedVoiceUri) ?? null
    );
  }, [selectedVoiceUri, voices]);

  const filteredVoices = useMemo(() => {
    const q = voiceQuery.trim().toLowerCase();
    if (!q) return voices;
    return voices.filter(
      (v) => v.name.toLowerCase().includes(q) || v.lang.toLowerCase().includes(q)
    );
  }, [voiceQuery, voices]);

  const resolveActiveVoice = useCallback((): SpeechSynthesisVoice | null => {
    const uri = selectedVoiceUriRef.current;
    if (!uri) return null;
    return (
      voicesRef.current.find((v) => (v.voiceURI || `${v.name}-${v.lang}`) === uri) ?? null
    );
  }, []);

  const stopSpeech = useCallback(() => {
    sessionIdRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    setSpeaking(false);
    setPaused(false);
  }, []);

  const speakChunksFrom = useCallback(
    (safePage: number, chunks: string[], startIdx: number, mySession: number) => {
      const speakChunk = (idx: number) => {
        if (sessionIdRef.current !== mySession) return;
        currentChunkIndexRef.current = idx;
        if (idx >= chunks.length) {
          if (safePage < numPages) {
            void speakPageRef.current?.(safePage + 1);
          } else {
            setSpeaking(false);
            setPaused(false);
            setStatusNote('Finished reading');
          }
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunks[idx]);
        utterance.rate = speedRef.current;
        const chosenVoice = resolveActiveVoice();
        if (chosenVoice) {
          utterance.voice = chosenVoice;
          if (chosenVoice.lang) {
            utterance.lang = chosenVoice.lang;
          }
        }
        utterance.onend = () => {
          if (sessionIdRef.current !== mySession) return;
          speakChunk(idx + 1);
        };
        utterance.onerror = () => {
          if (sessionIdRef.current !== mySession) return;
          setSpeaking(false);
          setPaused(false);
        };

        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          setSpeaking(false);
          setPaused(false);
        }
      };

      speakChunk(Math.max(0, startIdx));
    },
    [numPages, resolveActiveVoice]
  );

  const speakPageRef = useRef<((pageNumber: number) => Promise<void>) | null>(null);

  const speakPage = useCallback(
    async (pageNumber: number) => {
      if (!supported) {
        setStatusNote('Read Aloud unavailable on this browser');
        return;
      }
      stopSpeech();
      const mySession = sessionIdRef.current;
      const safePage = Math.max(1, Math.min(numPages, pageNumber));
      setReadingPage(safePage);
      currentSpeechPageRef.current = safePage;
      currentChunksRef.current = [];
      currentChunkIndexRef.current = 0;

      if (safePage !== currentPage) {
        onNavigatePage(safePage);
      }
      setStatusNote('Loading text…');

      const text = await extractPageSpeechText(doc, safePage, textCacheRef);
      if (sessionIdRef.current !== mySession) return;

      if (!text) {
        setStatusNote(`No text on page ${safePage}`);
        setSpeaking(false);
        return;
      }

      const chunks = splitIntoSpeechChunks(text);
      currentChunksRef.current = chunks;
      currentChunkIndexRef.current = 0;

      setStatusNote('');
      setSpeaking(true);
      setPaused(false);
      speakChunksFrom(safePage, chunks, 0, mySession);
    },
    [currentPage, doc, numPages, onNavigatePage, speakChunksFrom, stopSpeech, supported, textCacheRef]
  );

  speakPageRef.current = speakPage;

  const restartCurrentChunk = useCallback(() => {
    const chunks = currentChunksRef.current;
    if (chunks.length === 0) {
      void speakPage(readingPage);
      return;
    }
    stopSpeech();
    const mySession = sessionIdRef.current;
    setStatusNote('');
    setSpeaking(true);
    setPaused(false);
    speakChunksFrom(
      currentSpeechPageRef.current,
      chunks,
      currentChunkIndexRef.current,
      mySession
    );
  }, [readingPage, speakChunksFrom, speakPage, stopSpeech]);

  const previewVoice = useCallback(
    (voice: SpeechSynthesisVoice | null) => {
      if (!supported) return;
      stopSpeech();
      const mySession = sessionIdRef.current;
      const utterance = new SpeechSynthesisUtterance('Here is how this voice sounds.');
      utterance.rate = speedRef.current;
      if (voice) {
        utterance.voice = voice;
        if (voice.lang) utterance.lang = voice.lang;
      }
      utterance.onend = () => {
        if (sessionIdRef.current !== mySession) return;
        setSpeaking(false);
        setPaused(false);
      };
      utterance.onerror = () => {
        if (sessionIdRef.current !== mySession) return;
        setSpeaking(false);
        setPaused(false);
      };
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore preview errors
      }
    },
    [stopSpeech, supported]
  );

  // Stop speech and close menu when closed or doc changes
  useEffect(() => {
    if (!open) {
      stopSpeech();
      setVoiceMenuOpen(false);
      setVoiceQuery('');
      setStatusNote('');
      return;
    }
    setReadingPage(currentPage);
    currentSpeechPageRef.current = currentPage;
    return () => {
      stopSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, doc]);

  // Auto-start speaking when opened
  useEffect(() => {
    if (open && supported) {
      void speakPage(currentPage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, doc]);

  if (!open) return null;

  const handleTogglePlayPause = () => {
    if (!supported) return;
    if (speaking && !paused) {
      try {
        window.speechSynthesis.pause();
        setPaused(true);
      } catch {
        stopSpeech();
      }
      return;
    }
    if (speaking && paused) {
      try {
        window.speechSynthesis.resume();
        setPaused(false);
      } catch {
        restartCurrentChunk();
      }
      return;
    }
    void speakPage(readingPage);
  };

  const handleCycleSpeed = () => {
    const nextIdx = (speedIndex + 1) % SPEED_OPTIONS.length;
    setSpeedIndex(nextIdx);
    speedRef.current = SPEED_OPTIONS[nextIdx];
    if (speaking && !paused) {
      restartCurrentChunk();
    }
  };

  const handleSelectVoice = (voice: SpeechSynthesisVoice | null) => {
    const uri = voice ? voice.voiceURI || `${voice.name}-${voice.lang}` : '';
    setSelectedVoiceUri(uri);
    selectedVoiceUriRef.current = uri;
    saveVoiceUri(uri);
    if (speaking && !paused) {
      restartCurrentChunk();
    } else {
      previewVoice(voice);
    }
  };

  const glass = getFloatingGlassClasses(readingFilter, isDark);

  const iconBtn = `inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent transition-colors active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 ${glass.iconBtnHover}`;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(3.75rem+var(--app-safe-bottom,0px))] z-40 flex justify-center px-3 md:bottom-[calc(1.25rem+var(--app-safe-bottom,0px))]">
      <div
        ref={voicePickerContainerRef}
        className="pointer-events-auto relative max-w-full"
      >
        {voiceMenuOpen ? (
          <div
            role="dialog"
            aria-label="Choose reading voice"
            className={`absolute right-0 bottom-full mb-2.5 flex w-[min(292px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl p-2 popover-panel-in ${glass.subSurface}`}
          >
            <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
              <span className={`text-[11px] font-bold tracking-[0.06em] uppercase ${glass.mutedText}`}>
                Voice
              </span>
              {selectedVoiceUri ? (
                <button
                  type="button"
                  onClick={() => handleSelectVoice(null)}
                  className={`cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${glass.chipBg}`}
                >
                  Use default
                </button>
              ) : null}
            </div>

            {voices.length > 8 ? (
              <div className="relative mb-1.5">
                <Search
                  className={`pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 ${glass.mutedText}`}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={voiceQuery}
                  onChange={(e) => setVoiceQuery(e.target.value)}
                  placeholder="Search voices or language…"
                  aria-label="Search voices"
                  className={`h-8 w-full rounded-xl pr-2.5 pl-8 text-[12px] focus-visible:outline-none focus-visible:ring-2 ${glass.input}`}
                />
              </div>
            ) : null}

            <div className="max-h-[240px] space-y-0.5 overflow-y-auto pr-0.5">
              {voices.length === 0 ? (
                <p className={`px-2 py-4 text-center text-[12px] ${glass.mutedText}`}>
                  Using your device&apos;s default voice.
                </p>
              ) : filteredVoices.length === 0 ? (
                <p className={`px-2 py-4 text-center text-[12px] ${glass.mutedText}`}>
                  No voices match &ldquo;{voiceQuery.trim()}&rdquo;.
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleSelectVoice(null)}
                    aria-pressed={!selectedVoiceUri}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                      !selectedVoiceUri ? glass.chipActive : glass.iconBtnHover
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-semibold">
                        System Default
                      </span>
                      <span className={`block text-[10px] ${glass.mutedText}`}>
                        Automatic device voice
                      </span>
                    </span>
                    {!selectedVoiceUri ? (
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : null}
                  </button>

                  {filteredVoices.map((voice) => {
                    const uri = voice.voiceURI || `${voice.name}-${voice.lang}`;
                    const active = selectedVoiceUri === uri;
                    return (
                      <button
                        key={uri}
                        type="button"
                        onClick={() => handleSelectVoice(voice)}
                        aria-pressed={active}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                          active ? glass.chipActive : glass.iconBtnHover
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-semibold">
                            {voice.name}
                          </span>
                          <span className={`font-mono-tabular flex items-center gap-1.5 text-[10px] ${glass.mutedText}`}>
                            <span>{voice.lang}</span>
                            {voice.localService ? (
                              <span className="opacity-75">· Offline</span>
                            ) : null}
                          </span>
                        </span>
                        {active ? (
                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : null}
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        ) : null}

        <div
          role="region"
          aria-label="Offline Read Aloud controls"
          className={`flex max-w-full items-center gap-1 overflow-x-auto rounded-full px-2 py-1.5 transition-[background-color,border-color,box-shadow] duration-300 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden popover-panel-in ${glass.surface}`}
        >
          <span
            aria-hidden="true"
            className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-full sm:inline-flex ${glass.chipBg.split(' ')[0]} ${glass.text}`}
          >
            <Volume2 className="h-3.5 w-3.5" />
          </span>

          <button
            type="button"
            onClick={() => void speakPage(readingPage - 1)}
            disabled={readingPage <= 1 || !supported}
            aria-label="Read previous page"
            title="Previous page"
            className={iconBtn}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleTogglePlayPause}
            disabled={!supported}
            aria-label={speaking && !paused ? 'Pause reading' : 'Play reading'}
            title={speaking && !paused ? 'Pause' : 'Play'}
            className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all active:scale-[0.95] disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 ${glass.primaryBtn}`}
          >
            {speaking && !paused ? (
              <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void speakPage(readingPage + 1)}
            disabled={readingPage >= numPages || !supported}
            aria-label="Read next page"
            title="Next page"
            className={iconBtn}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <span
            aria-hidden="true"
            className={`mx-0.5 h-4 w-px shrink-0 ${glass.divider}`}
          />

          <span className={`font-mono-tabular shrink-0 px-1 text-[11px] font-medium whitespace-nowrap ${glass.mutedText}`}>
            {statusNote || `p.${readingPage}/${numPages}`}
          </span>

          <button
            type="button"
            onClick={() => {
              if (!voiceMenuOpen && supported) {
                setVoices(loadSortedVoices());
              }
              setVoiceMenuOpen((prev) => !prev);
            }}
            disabled={!supported}
            aria-expanded={voiceMenuOpen}
            aria-haspopup="dialog"
            aria-label={`Choose reading voice. Current: ${selectedVoice ? selectedVoice.name : 'System default'}`}
            title={selectedVoice ? `Voice: ${selectedVoice.name}` : 'Choose voice'}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors disabled:opacity-35 ${
              voiceMenuOpen ? glass.chipActive : glass.chipBg
            }`}
          >
            <AudioLines className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{getShortVoiceLabel(selectedVoice)}</span>
          </button>

          <button
            type="button"
            onClick={handleCycleSpeed}
            disabled={!supported}
            aria-label={`Playback speed ${SPEED_OPTIONS[speedIndex]}x. Tap to change.`}
            title="Change reading speed"
            className={`font-mono-tabular inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-35 ${glass.chipBg}`}
          >
            {SPEED_OPTIONS[speedIndex]}×
          </button>

          <button
            type="button"
            onClick={() => {
              stopSpeech();
              setVoiceMenuOpen(false);
              onClose();
            }}
            aria-label="Close Read Aloud"
            title="Stop & close"
            className={iconBtn}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
