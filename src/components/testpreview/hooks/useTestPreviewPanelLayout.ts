import React, { useState, useEffect, useCallback, useRef } from 'react';

export interface UseTestPreviewPanelLayoutOptions {
  isOpen: boolean;
  onClose: () => void;
  isTopModal: boolean;
  writingMode: 'horizontal' | 'vertical';
  isWaterfall: boolean;
}

export function useTestPreviewPanelLayout({
  isOpen,
  onClose,
  isTopModal,
  writingMode,
  isWaterfall,
}: UseTestPreviewPanelLayoutOptions) {
  // Handle mouse wheel scrolling horizontally in vertical writing mode
  const handleVerticalWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (writingMode === 'vertical' && !isWaterfall) {
        const target = e.currentTarget;
        if (
          target.scrollWidth > target.clientWidth &&
          Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.1 &&
          e.deltaY !== 0
        ) {
          // Scroll leftward on wheel-down without inverting direction at scroll bounds
          target.scrollLeft -= e.deltaY;
        }
      }
    },
    [writingMode, isWaterfall]
  );

  // Variable Width & Collapsible Panel States (可変式UI)
  const [isSideAdjusterOpen, setIsSideAdjusterOpen] = useState<boolean>(true);
  const [leftSidebarWidth, setLeftSidebarWidth] = useState<number>(280);
  const [rightAdjusterWidth, setRightAdjusterWidth] = useState<number>(300);

  const mainContainerRef = useRef<HTMLDivElement>(null);
  const [isResizingLeft, setIsResizingLeft] = useState<boolean>(false);
  const [isResizingRight, setIsResizingRight] = useState<boolean>(false);
  // The move handlers must not depend on the state flags (L6): setState
  // is async, so a pointermove arriving before the re-render would read
  // the stale `false` and be dropped. The refs are set synchronously in
  // the pointerdown handlers; the state flags only drive rendering.
  const isResizingLeftRef = useRef<boolean>(false);
  const isResizingRightRef = useRef<boolean>(false);

  const handleLeftResizePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    isResizingLeftRef.current = true;
    setIsResizingLeft(true);
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleLeftResizePointerMove = (e: React.PointerEvent) => {
    if (!isResizingLeftRef.current || !mainContainerRef.current) return;
    const rect = mainContainerRef.current.getBoundingClientRect();
    const newWidth = Math.max(180, Math.min(480, e.clientX - rect.left));
    setLeftSidebarWidth(newWidth);
  };

  const handleLeftResizePointerUp = (e: React.PointerEvent) => {
    if (isResizingLeftRef.current) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      isResizingLeftRef.current = false;
      setIsResizingLeft(false);
    }
  };

  const handleRightResizePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    isResizingRightRef.current = true;
    setIsResizingRight(true);
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleRightResizePointerMove = (e: React.PointerEvent) => {
    if (!isResizingRightRef.current || !mainContainerRef.current) return;
    const rect = mainContainerRef.current.getBoundingClientRect();
    const newWidth = Math.max(200, Math.min(520, rect.right - e.clientX));
    setRightAdjusterWidth(newWidth);
  };

  const handleRightResizePointerUp = (e: React.PointerEvent) => {
    if (isResizingRightRef.current) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      isResizingRightRef.current = false;
      setIsResizingRight(false);
    }
  };

  // Floating / Docked adjustment panel state (default: docked as right sidebar)
  const [isDocked, setIsDocked] = useState<boolean>(true);
  const [floatingPos, setFloatingPos] = useState<{ x: number; y: number }>({ x: 720, y: 60 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ startX: number; startY: number; initialPosX: number; initialPosY: number } | null>(null);

  // Clamp a floating-panel position into the main container (L5). The
  // panel is absolutely positioned inside the container, so its
  // coordinates are container-relative, not viewport-relative: clamping
  // against window.innerWidth / innerHeight put it outside the visible
  // area on narrow or centred modals.
  const clampFloatingPos = useCallback(
    (pos: { x: number; y: number }): { x: number; y: number } => {
      const container = mainContainerRef.current;
      const width = container?.clientWidth ?? window.innerWidth;
      const height = container?.clientHeight ?? window.innerHeight;
      const maxX = Math.max(8, width - rightAdjusterWidth - 8);
      const maxY = Math.max(8, height - 200);
      const x = Math.max(8, Math.min(maxX, pos.x));
      const y = Math.max(8, Math.min(maxY, pos.y));
      return x === pos.x && y === pos.y ? pos : { x, y };
    },
    [rightAdjusterWidth]
  );

  // When the panel is undocked, pull the initial position into the
  // container as well: the default { x: 720, y: 60 } can lie outside a
  // narrower container.
  useEffect(() => {
    if (isDocked) return;
    setFloatingPos((prev) => clampFloatingPos(prev));
  }, [isDocked, clampFloatingPos]);

  const handleDragStart = (e: React.PointerEvent) => {
    if (isDocked) return;
    e.preventDefault();
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    isDraggingRef.current = true;
    setIsDragging(true);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialPosX: floatingPos.x,
      initialPosY: floatingPos.y,
    };
  };

  const handleDragMove = (e: React.PointerEvent) => {
    if (!isDraggingRef.current || !dragStartRef.current || isDocked) return;
    const dx = e.clientX - dragStartRef.current.startX;
    const dy = e.clientY - dragStartRef.current.startY;
    setFloatingPos(
      clampFloatingPos({
        x: dragStartRef.current.initialPosX + dx,
        y: dragStartRef.current.initialPosY + dy,
      })
    );
  };

  const handleDragEnd = (e: React.PointerEvent) => {
    if (isDraggingRef.current) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      isDraggingRef.current = false;
      setIsDragging(false);
      dragStartRef.current = null;
    }
  };

  // Hovered glyph info for inspection
  const [hoveredGlyphInfo, setHoveredGlyphInfo] = useState<{
    char: string;
    unicode: number;
    adv: number;
    lsb: number;
    rsb: number;
    diff: number;
    zeroWidth: boolean;
  } | null>(null);

  // Layout mode: 'split' (side-by-side with full-height paper, recommended) or 'top' (classic stacked)
  const [layoutMode, setLayoutMode] = useState<'split' | 'top'>('split');
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isTopControlsCollapsed, setIsTopControlsCollapsed] = useState<boolean>(false);
  const [showHintBanner, setShowHintBanner] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'settings' | 'adjust' | 'preview'>('settings');
  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobileScreen(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Handle keyboard shortcuts (Escape to exit fullscreen / close, F for fullscreen, Z for Zen/collapse)
  useEffect(() => {
    if (!isOpen || !isTopModal) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      // Shortcuts must not fire while a form control has focus (L4):
      // typing in a select would otherwise toggle fullscreen / panels
      // with f / z, and Escape would close the modal while editing.
      // When a control is focused, Escape is left to the control itself
      // (e.g. closing the select dropdown).
      const activeEl = document.activeElement;
      const isFormControlFocused =
        activeEl instanceof HTMLElement &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable);

      if (e.key === 'Escape') {
        if (isFormControlFocused) return;
        if (isFullscreen) {
          e.preventDefault();
          setIsFullscreen(false);
        } else {
          e.preventDefault();
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isFormControlFocused && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      } else if ((e.key === 'z' || e.key === 'Z') && !isFormControlFocused && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (layoutMode === 'split') {
          setIsSidebarOpen((prev) => !prev);
        } else {
          setIsTopControlsCollapsed((prev) => !prev);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, layoutMode, onClose]);

  return {
    handleVerticalWheel,
    isSideAdjusterOpen,
    setIsSideAdjusterOpen,
    leftSidebarWidth,
    setLeftSidebarWidth,
    rightAdjusterWidth,
    setRightAdjusterWidth,
    mainContainerRef,
    isResizingLeft,
    isResizingRight,
    handleLeftResizePointerDown,
    handleLeftResizePointerMove,
    handleLeftResizePointerUp,
    handleRightResizePointerDown,
    handleRightResizePointerMove,
    handleRightResizePointerUp,
    isDocked,
    setIsDocked,
    floatingPos,
    setFloatingPos,
    isDragging,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    hoveredGlyphInfo,
    setHoveredGlyphInfo,
    layoutMode,
    setLayoutMode,
    isSidebarOpen,
    setIsSidebarOpen,
    isTopControlsCollapsed,
    setIsTopControlsCollapsed,
    showHintBanner,
    setShowHintBanner,
    isFullscreen,
    setIsFullscreen,
    mobileTab,
    setMobileTab,
    isMobileScreen,
  };
}
