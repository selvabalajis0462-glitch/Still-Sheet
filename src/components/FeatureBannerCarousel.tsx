import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import easyReadingBanner from '../assets/images/easy_reading_banner_1798015900936.jpg';
import lightweightOfflineBanner from '../assets/images/lightweight_offline_banner_1798015903093.jpg';
import fastSmoothBanner from '../assets/images/fast_smooth_banner_1798015903530.jpg';
import powerfulFeaturesBanner from '../assets/images/powerful_features_banner_1798015902161.jpg';
import imagePdfBanner from '../assets/images/image_pdf_banner_1798015905903.jpg';

const AUTO_ADVANCE_MS = 3000;

interface FeatureBannerSlide {
  id: string;
  label: string;
  image: string;
  alt: string;
  fit: 'cover' | 'contain';
}

const FEATURE_BANNERS: FeatureBannerSlide[] = [
  {
    id: 'app-intro',
    label: 'StillSheet',
    image: '/assets/aistudio/App_intro_759466a1.png',
    alt: 'StillSheet — No noise. No rush. Just your words, still.',
    fit: 'contain',
  },
  {
    id: 'easy-reading',
    label: 'Easy Reading',
    image: easyReadingBanner,
    alt: 'Easy Reading — A smooth and comfortable reading experience.',
    fit: 'cover',
  },
  {
    id: 'lightweight-offline',
    label: 'Lightweight & Offline',
    image: lightweightOfflineBanner,
    alt: 'Lightweight & Offline — Your PDF, always at your fingertips.',
    fit: 'cover',
  },
  {
    id: 'fast-and-smooth',
    label: 'Fast & Smooth',
    image: fastSmoothBanner,
    alt: 'Fast & Smooth — Open your PDFs in a snap.',
    fit: 'cover',
  },
  {
    id: 'powerful-features',
    label: 'Powerful Features',
    image: powerfulFeaturesBanner,
    alt: 'Powerful Features — Zoom, Search, Bookmark and more.',
    fit: 'cover',
  },
  {
    id: 'image-to-pdf',
    label: 'Images to PDF',
    image: imagePdfBanner,
    alt: 'Images to PDF — Turn your photos into high-quality PDFs.',
    fit: 'cover',
  },
  {
    id: 'scan-to-pdf',
    label: 'Scan to PDF',
    image: '/assets/aistudio/Scan_to_pdf_5d6d825e.png',
    alt: 'Scan to PDF — Turn your documents into PDF effortlessly.',
    fit: 'contain',
  },
];

export function FeatureBannerCarousel() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const pointerStartRef = useRef<{ x: number; y: number; width: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const remainingMsRef = useRef<number>(AUTO_ADVANCE_MS);
  const prevIndexRef = useRef<number>(0);

  const count = FEATURE_BANNERS.length;

  const goToIndex = useCallback(
    (next: number) => {
      const normalized = ((next % count) + count) % count;
      setActiveIndex(normalized);
    },
    [count]
  );

  // Auto-swipe every 3 seconds; pause & resume remaining time in sync with progress bar
  useEffect(() => {
    if (prevIndexRef.current !== activeIndex) {
      remainingMsRef.current = AUTO_ADVANCE_MS;
      prevIndexRef.current = activeIndex;
    }
    if (paused || isDragging) return;
    let fired = false;
    const startedAt = Date.now();
    const waitMs = Math.max(80, remainingMsRef.current);
    const timer = window.setTimeout(() => {
      fired = true;
      remainingMsRef.current = AUTO_ADVANCE_MS;
      setActiveIndex((prev) => (prev + 1) % count);
    }, waitMs);
    return () => {
      window.clearTimeout(timer);
      if (!fired) {
        remainingMsRef.current = Math.max(0, waitMs - (Date.now() - startedAt));
      }
    };
  }, [activeIndex, count, isDragging, paused]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const width = viewportRef.current?.clientWidth || 360;
    pointerStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      width,
    };
    setIsDragging(true);
    setDragOffsetPx(0);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dx) < 12) {
      return;
    }
    setDragOffsetPx(dx);
  };

  const handleTouchEnd = () => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (start) {
      const threshold = Math.min(72, start.width * 0.18);
      if (dragOffsetPx <= -threshold) {
        goToIndex(activeIndex + 1);
      } else if (dragOffsetPx >= threshold) {
        goToIndex(activeIndex - 1);
      }
    }
    setDragOffsetPx(0);
    setIsDragging(false);
  };

  const handleImageError = (id: string) => {
    setFailedImages((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Still Sheet features"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
      className="group relative mx-auto w-full shrink-0 sm:max-w-[600px] lg:max-w-[560px]"
    >
      <div className="relative w-full overflow-hidden rounded-[6px] border border-[#1a1a18]/18 bg-[#020a0b] shadow-[0_8px_24px_rgba(26,26,24,0.14)] dark:border-[#f2f0eb]/18 dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
        <div
          ref={viewportRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="relative aspect-[16/9] max-h-[calc(100dvh-8.5rem)] w-full touch-pan-y overflow-hidden bg-[#020a0b]"
        >
          <div
            style={{
              transform: `translate3d(calc(-${activeIndex * 100}% + ${dragOffsetPx}px), 0, 0)`,
            }}
            className={`flex h-full w-full ${
              isDragging
                ? 'transition-none'
                : 'transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
            }`}
          >
            {FEATURE_BANNERS.map((slide, idx) => {
              const imgFailed = failedImages.has(slide.id);
              const isActive = idx === activeIndex;
              return (
                <div
                  key={slide.id}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${idx + 1} of ${count}: ${slide.label}`}
                  aria-hidden={!isActive}
                  className="relative flex h-full w-full shrink-0 items-center justify-center overflow-hidden bg-[#020a0b] select-none"
                >
                  {!imgFailed ? (
                    <img
                      src={slide.image}
                      alt={slide.alt}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      loading={idx <= 1 ? 'eager' : 'lazy'}
                      onError={() => handleImageError(slide.id)}
                      className={`h-full w-full object-center transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                        slide.fit === 'cover' ? 'object-cover' : 'object-contain'
                      } ${
                        isActive ? 'scale-100 opacity-100' : 'scale-[0.965] opacity-75'
                      }`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-[#070f10] px-6 text-center">
                      <span className="text-sm font-medium tracking-wide text-[#f2f0eb]/80">
                        {slide.alt}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop hover prev/next arrows */}
          <button
            type="button"
            onClick={() => goToIndex(activeIndex - 1)}
            aria-label="Previous feature banner"
            className="absolute top-1/2 left-2.5 z-20 hidden h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#020a0b]/60 text-[#f2f0eb] opacity-0 backdrop-blur-sm transition-opacity hover:bg-[#020a0b]/85 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#f2f0eb] group-hover:opacity-100 sm:inline-flex"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => goToIndex(activeIndex + 1)}
            aria-label="Next feature banner"
            className="absolute top-1/2 right-2.5 z-20 hidden h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-[#020a0b]/60 text-[#f2f0eb] opacity-0 backdrop-blur-sm transition-opacity hover:bg-[#020a0b]/85 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#f2f0eb] group-hover:opacity-100 sm:inline-flex"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Pagination indicators placed cleanly below the banner with a 3s progress fill */}
      <div
        role="tablist"
        aria-label="Choose feature banner"
        className="mt-2.5 flex items-center justify-center gap-1"
      >
        {FEATURE_BANNERS.map((slide, idx) => {
          const selected = idx === activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={`Show banner ${idx + 1}: ${slide.label}`}
              onClick={() => goToIndex(idx)}
              className="flex h-5 cursor-pointer items-center px-0.5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1a1a18] dark:focus-visible:outline-[#f2f0eb]"
            >
              <span
                className={`relative block h-[3.5px] overflow-hidden rounded-full transition-all duration-300 ${
                  selected
                    ? 'w-7 bg-[#1a1a18]/20 dark:bg-[#7ee7df]/22'
                    : 'w-1.5 bg-[#1a1a18]/28 hover:bg-[#1a1a18]/55 dark:bg-[#f2f0eb]/35 dark:hover:bg-[#f2f0eb]/65'
                }`}
              >
                {selected && (
                  <span
                    key={`${slide.id}-${activeIndex}`}
                    style={{
                      ['--banner-duration' as string]: `${AUTO_ADVANCE_MS}ms`,
                      animationPlayState: paused || isDragging ? 'paused' : 'running',
                    }}
                    className="banner-progress-fill block h-full w-full rounded-full bg-[#1a1a18] motion-reduce:animate-none dark:bg-[#7ee7df]"
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
