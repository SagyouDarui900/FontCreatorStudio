import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { ToolbarPosition } from '../../types';

interface UseToolBarMenusOptions {
  isSmScreen: boolean;
  effectivePosition: ToolbarPosition;
  onPositionChange?: (position: ToolbarPosition) => void;
}

export function useToolBarMenus({
  isSmScreen,
  effectivePosition,
  onPositionChange,
}: UseToolBarMenusOptions) {
  const [showShapeMenu, setShowShapeMenu] = useState(false);
  const [showBrushMenu, setShowBrushMenu] = useState(false);
  const [showGridMenu, setShowGridMenu] = useState(false);
  const [showPositionMenu, setShowPositionMenu] = useState(false);
  const [positionMenuAnchorStyle, setPositionMenuAnchorStyle] = useState<React.CSSProperties>({});

  const [brushAnchor, setBrushAnchor] = useState<{ top: number; left?: number; right?: number }>({ top: 100 });
  const [shapeAnchor, setShapeAnchor] = useState<{ top: number; left?: number; right?: number }>({ top: 140 });
  const [gridAnchor, setGridAnchor] = useState<{ top: number; left?: number; right?: number }>({ top: 300 });

  const shapeMenuRef = useRef<HTMLDivElement>(null);
  const brushMenuRef = useRef<HTMLDivElement>(null);
  const gridMenuRef = useRef<HTMLDivElement>(null);
  const desktopBrushPopoverRef = useRef<HTMLDivElement>(null);
  const desktopShapePopoverRef = useRef<HTMLDivElement>(null);
  const desktopGridPopoverRef = useRef<HTMLDivElement>(null);
  const mobileBrushSheetRef = useRef<HTMLDivElement>(null);
  const mobileShapeSheetRef = useRef<HTMLDivElement>(null);
  const mobileGridSheetRef = useRef<HTMLDivElement>(null);
  const positionMenuBtnRef = useRef<HTMLButtonElement>(null);

  const prevIsSmScreenRef = useRef<boolean>(isSmScreen);
  useEffect(() => {
    if (prevIsSmScreenRef.current !== isSmScreen) {
      prevIsSmScreenRef.current = isSmScreen;
      setShowBrushMenu(false);
      setShowShapeMenu(false);
      setShowGridMenu(false);
      setShowPositionMenu(false);
    }
  }, [isSmScreen]);

  useEffect(() => {
    if (!showShapeMenu && !showBrushMenu && !showGridMenu) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent | PointerEvent) => {
      const target = e.target as Node;
      if (
        showShapeMenu &&
        shapeMenuRef.current &&
        !shapeMenuRef.current.contains(target) &&
        (!desktopShapePopoverRef.current || !desktopShapePopoverRef.current.contains(target)) &&
        (!mobileShapeSheetRef.current || !mobileShapeSheetRef.current.contains(target))
      ) {
        setShowShapeMenu(false);
      }
      if (
        showBrushMenu &&
        brushMenuRef.current &&
        !brushMenuRef.current.contains(target) &&
        (!desktopBrushPopoverRef.current || !desktopBrushPopoverRef.current.contains(target)) &&
        (!mobileBrushSheetRef.current || !mobileBrushSheetRef.current.contains(target))
      ) {
        setShowBrushMenu(false);
      }
      if (
        showGridMenu &&
        gridMenuRef.current &&
        !gridMenuRef.current.contains(target) &&
        (!desktopGridPopoverRef.current || !desktopGridPopoverRef.current.contains(target)) &&
        (!mobileGridSheetRef.current || !mobileGridSheetRef.current.contains(target))
      ) {
        setShowGridMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowShapeMenu(false);
        setShowBrushMenu(false);
        setShowGridMenu(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showShapeMenu, showBrushMenu, showGridMenu]);

  const calculateAnchor = useCallback(
    (rect: DOMRect): { top: number; left?: number; right?: number } => {
      const vw = window.visualViewport?.width || window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;
      const minTop = vh < 500 ? 12 : 40;
      const reservedVerticalHeight = Math.min(320, Math.round(vh * 0.55));
      const safeVerticalTop = Math.max(
        minTop,
        Math.min(rect.top - 16, Math.max(minTop, vh - reservedVerticalHeight))
      );
      if (effectivePosition === 'top') {
        const minHorizontalSpace = Math.min(240, Math.round(vh * 0.5));
        return {
          top: Math.max(minTop, Math.min(rect.bottom + 4, Math.max(minTop, vh - minHorizontalSpace))),
          left: Math.max(8, Math.min(vw - 330, rect.left)),
        };
      } else if (effectivePosition === 'bottom') {
        const approxBottomHeight = Math.min(320, Math.round(vh * 0.6));
        return {
          top: Math.max(minTop, Math.min(rect.top - approxBottomHeight, Math.max(minTop, vh - approxBottomHeight - 16))),
          left: Math.max(8, Math.min(vw - 330, rect.left)),
        };
      } else if (effectivePosition === 'left') {
        return {
          top: safeVerticalTop,
          left: Math.max(8, Math.min(vw - 300, rect.right + 6)),
        };
      } else {
        return {
          top: safeVerticalTop,
          right: Math.max(8, Math.min(vw - 300, vw - rect.left + 6)),
        };
      }
    },
    [effectivePosition]
  );

  const handleSetBrushAnchor = useCallback(
    (rect: DOMRect) => {
      setBrushAnchor(calculateAnchor(rect));
    },
    [calculateAnchor]
  );

  const handleSetShapeAnchor = useCallback(
    (rect: DOMRect) => {
      setShapeAnchor(calculateAnchor(rect));
    },
    [calculateAnchor]
  );

  const handleSetGridAnchor = useCallback(
    (rect: DOMRect) => {
      setGridAnchor(calculateAnchor(rect));
    },
    [calculateAnchor]
  );

  const handleOpenPositionMenu = useCallback(
    (rect: DOMRect) => {
      setShowPositionMenu((prev) => {
        if (prev) return false;
        const vw = window.visualViewport?.width || window.innerWidth;
        const vh = window.visualViewport?.height || window.innerHeight;
        const popupWidth = 260;
        const popupHeight = Math.min(230, Math.max(140, vh - 24));
        const minTop = vh < 420 ? 12 : 40;
        let top: number;
        let left: number;

        if (effectivePosition === 'top') {
          top = Math.max(minTop, Math.min(rect.bottom + 4, vh - popupHeight - 12));
          left = Math.max(8, Math.min(vw - popupWidth - 8, rect.left - 100));
        } else if (effectivePosition === 'bottom') {
          top = Math.max(minTop, Math.min(rect.top - popupHeight - 4, vh - popupHeight - 12));
          left = Math.max(8, Math.min(vw - popupWidth - 8, rect.left - 100));
        } else if (effectivePosition === 'left') {
          top = Math.max(minTop, Math.min(rect.top, vh - popupHeight - 12));
          left = Math.max(8, Math.min(vw - popupWidth - 8, rect.right + 6));
        } else {
          top = Math.max(minTop, Math.min(rect.top, vh - popupHeight - 12));
          left = Math.max(8, rect.left - popupWidth - 6);
        }

        setPositionMenuAnchorStyle({
          top: `${top}px`,
          left: `${left}px`,
          maxHeight: `${Math.max(140, vh - 24)}px`,
        });
        return true;
      });
    },
    [effectivePosition]
  );

  const handleCyclePosition = useCallback(() => {
    if (!onPositionChange) return;
    const next: Record<ToolbarPosition, ToolbarPosition> = {
      top: 'bottom',
      bottom: 'left',
      left: 'right',
      right: 'top',
    };
    onPositionChange(next[effectivePosition]);
    setShowPositionMenu(false);
  }, [effectivePosition, onPositionChange]);

  return {
    showShapeMenu,
    setShowShapeMenu,
    showBrushMenu,
    setShowBrushMenu,
    showGridMenu,
    setShowGridMenu,
    showPositionMenu,
    setShowPositionMenu,
    positionMenuAnchorStyle,
    brushAnchor,
    setBrushAnchor,
    shapeAnchor,
    setShapeAnchor,
    gridAnchor,
    setGridAnchor,
    shapeMenuRef,
    brushMenuRef,
    gridMenuRef,
    desktopBrushPopoverRef,
    desktopShapePopoverRef,
    desktopGridPopoverRef,
    mobileBrushSheetRef,
    mobileShapeSheetRef,
    mobileGridSheetRef,
    positionMenuBtnRef,
    handleSetBrushAnchor,
    handleSetShapeAnchor,
    handleSetGridAnchor,
    handleOpenPositionMenu,
    handleCyclePosition,
  };
}
