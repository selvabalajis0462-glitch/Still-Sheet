export const DESKTOP_BREAKPOINT = 1024;
export const MOBILE_MIN_SCALE = 0.35;
export const PC_MIN_SCALE = 1.5;
export const MAX_SCALE = 3.5;

export function getZoomBounds(
  viewportWidth: number = typeof window !== 'undefined'
    ? window.innerWidth
    : DESKTOP_BREAKPOINT
): { minScale: number; maxScale: number } {
  const isDesktop = viewportWidth >= DESKTOP_BREAKPOINT;
  return {
    minScale: isDesktop ? PC_MIN_SCALE : MOBILE_MIN_SCALE,
    maxScale: MAX_SCALE,
  };
}
