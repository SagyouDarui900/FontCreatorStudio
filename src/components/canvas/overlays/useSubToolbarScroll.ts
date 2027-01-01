import { useRef, useState, useEffect, useCallback } from 'react';
import type { ToolMode } from '../../../types';

interface UseSubToolbarScrollOptions {
  showSubToolbar: boolean;
  isMobileFocusMode: boolean;
  toolMode: ToolMode;
  activeChar: string;
}

export function useSubToolbarScroll({
  showSubToolbar,
  isMobileFocusMode,
  toolMode,
  activeChar,
}: UseSubToolbarScrollOptions) {
  const subToolbarRef = useRef<HTMLDivElement>(null);
  const [subToolbarCanScrollLeft, setSubToolbarCanScrollLeft] = useState(false);
  const [subToolbarCanScrollRight, setSubToolbarCanScrollRight] = useState(false);

  const checkSubToolbarScroll = useCallback(() => {
    const el = subToolbarRef.current;
    if (!el) return;
    setSubToolbarCanScrollLeft(el.scrollLeft > 6);
    setSubToolbarCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 6);
  }, []);

  const handleSubToolbarScrollLeft = useCallback(() => {
    if (subToolbarRef.current) {
      subToolbarRef.current.scrollBy({ left: -260, behavior: 'smooth' });
    }
  }, []);

  const handleSubToolbarScrollRight = useCallback(() => {
    if (subToolbarRef.current) {
      subToolbarRef.current.scrollBy({ left: 260, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const el = subToolbarRef.current;
    if (!el || !showSubToolbar || isMobileFocusMode) return;

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth > el.clientWidth) {
        if (!e.ctrlKey && !e.metaKey) {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
            e.preventDefault();
            let delta = e.deltaY;
            if (e.deltaMode === 1) delta *= 33;
            else if (e.deltaMode === 2) delta *= 400;
            el.scrollLeft += delta;
            checkSubToolbarScroll();
          }
        }
      }
    };

    let isDown = false;
    let startX = 0;
    let scrollStart = 0;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, input, select, textarea, a, label, [role="button"], [role="slider"]')) {
        return;
      }
      isDown = true;
      startX = e.pageX - el.offsetLeft;
      scrollStart = el.scrollLeft;
      el.style.cursor = 'grab';
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - el.offsetLeft;
      const walk = (x - startX) * 1.3;
      el.scrollLeft = scrollStart - walk;
      el.style.cursor = 'grabbing';
      checkSubToolbarScroll();
    };

    const onMouseUp = () => {
      if (isDown) {
        isDown = false;
        if (el) el.style.cursor = '';
      }
    };

    const onScroll = () => {
      checkSubToolbarScroll();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    el.addEventListener('scroll', onScroll, { passive: true });

    let rafId: number | null = null;
    const scheduleScrollCheck = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        checkSubToolbarScroll();
      });
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleScrollCheck);
      ro.observe(el);
      Array.from(el.children).forEach((child) => ro!.observe(child));
    }

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(() => {
        if (ro) {
          Array.from(el.children).forEach((child) => ro!.observe(child));
        }
        scheduleScrollCheck();
      });
      mo.observe(el, { childList: true, subtree: true });
    }

    checkSubToolbarScroll();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      el.removeEventListener('scroll', onScroll);
      if (ro) ro.disconnect();
      if (mo) mo.disconnect();
    };
  }, [showSubToolbar, isMobileFocusMode, toolMode, activeChar, checkSubToolbarScroll]);

  return {
    subToolbarRef,
    subToolbarCanScrollLeft,
    subToolbarCanScrollRight,
    handleSubToolbarScrollLeft,
    handleSubToolbarScrollRight,
  };
}
