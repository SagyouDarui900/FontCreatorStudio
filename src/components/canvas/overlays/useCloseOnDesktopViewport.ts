import { useEffect, useRef } from 'react';

const DESKTOP_MIN_WIDTH_QUERY = '(min-width: 640px)';

/**
 * Automatically closes `sm:hidden` mobile portal drawers/sheets if the viewport
 * widens into the desktop breakpoint (`>= 640px`) while open, preventing
 * hidden focus traps and background pointer-blocking.
 */
export function useCloseOnDesktopViewport(isOpen: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const checkAndClose = () => {
      const hasMediaQueryMatch =
        typeof window.matchMedia === 'function'
          ? window.matchMedia(DESKTOP_MIN_WIDTH_QUERY).matches
          : true;
      const isDesktop =
        typeof window.innerWidth === 'number' && window.innerWidth > 0
          ? hasMediaQueryMatch && window.innerWidth >= 640
          : hasMediaQueryMatch;
      if (isDesktop) {
        onCloseRef.current();
      }
    };

    checkAndClose();

    const mql =
      typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP_MIN_WIDTH_QUERY) : null;
    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', checkAndClose);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(checkAndClose);
      }
    }
    window.addEventListener('resize', checkAndClose);

    return () => {
      if (mql) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', checkAndClose);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(checkAndClose);
        }
      }
      window.removeEventListener('resize', checkAndClose);
    };
  }, [isOpen]);
}
