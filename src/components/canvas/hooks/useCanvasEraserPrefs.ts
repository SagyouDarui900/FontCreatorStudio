import React, { useState, useRef, useCallback, useEffect } from 'react';
import { ToolMode } from '../../../types';
import { STORAGE_KEYS, getStorageItem, setStorageItem } from '../../../utils/storageKeys';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { DEFAULT_USER_PREFERENCES } from '../../../utils/userPreferences';
import { preloadPaper } from '../../../utils/paperLoader';

export function useCanvasEraserPrefs(toolMode: ToolMode) {
  const { preferences } = useUserPreferences();
  const [eraserMode, setEraserModeState] = useState<'stroke' | 'cut' | 'node'>('stroke');
  const eraserModeRef = useRef<'stroke' | 'cut' | 'node'>(eraserMode);
  eraserModeRef.current = eraserMode;

  useEffect(() => {
    if (toolMode === 'eraser') {
      preloadPaper();
    }
  }, [toolMode]);

  const getMinEraserSize = useCallback((mode: 'stroke' | 'cut' | 'node') => (mode === 'cut' ? 4 : 8), []);

  const [rawEraserSize, setEraserSizeState] = useState<number>(() => {
    const saved = getStorageItem(STORAGE_KEYS.ERASER_SIZE);
    if (saved !== null) {
      const parsed = Number(saved);
      if (Number.isFinite(parsed)) {
        return Math.max(4, Math.min(160, Math.round(parsed)));
      }
    }
    return Math.max(8, Math.min(160, Math.round(preferences.defaultEraserSize ?? 36)));
  });
  // Preserve cut mode's smaller saved size (e.g. 4) without clobbering storage
  // when temporarily switching to stroke/node mode (min 8).
  const eraserSize = Math.max(getMinEraserSize(eraserMode), rawEraserSize);
  const eraserSizeRef = useRef<number>(eraserSize);
  eraserSizeRef.current = eraserSize;

  const setEraserSize: React.Dispatch<React.SetStateAction<number>> = useCallback((value) => {
    setEraserSizeState((prev) => {
      const minSize = getMinEraserSize(eraserModeRef.current);
      const effectivePrev = Math.max(minSize, prev);
      const rawNext = typeof value === 'function' ? value(effectivePrev) : value;
      const clamped = Math.max(minSize, Math.min(160, Math.round(rawNext)));
      setStorageItem(STORAGE_KEYS.ERASER_SIZE, String(clamped));
      return clamped;
    });
  }, [getMinEraserSize]);

  const setEraserMode = useCallback(
    (value: React.SetStateAction<'stroke' | 'cut' | 'node'>) => {
      setEraserModeState((prev) => {
        const next = typeof value === 'function' ? value(prev) : value;
        eraserModeRef.current = next;
        return next;
      });
    },
    []
  );

  useEffect(() => {
    const syncEraser = (ev?: Event) => {
      const isResetAll =
        ev instanceof CustomEvent && Boolean((ev.detail as { resetAll?: boolean } | undefined)?.resetAll);
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (!isResetAll && detail?.keys && !detail.keys.includes(STORAGE_KEYS.ERASER_SIZE.primary)) {
        return;
      }
      const saved = getStorageItem(STORAGE_KEYS.ERASER_SIZE);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          setEraserSizeState(Math.max(4, Math.min(160, Math.round(parsed))));
          return;
        }
      }
      if (isResetAll) {
        setEraserSizeState(DEFAULT_USER_PREFERENCES.defaultEraserSize);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.ERASER_SIZE.primary) syncEraser();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('fcs_local_prefs_changed', syncEraser);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('fcs_local_prefs_changed', syncEraser);
    };
  }, [getMinEraserSize]);

  const [eraserStraightMode, setEraserStraightMode] = useState<boolean>(false);
  // True while the in-progress cut drag is straight (toggle ON, or Shift held
  // during the drag). The preview in CanvasSvgStage reads this so its line
  // caps match what pointerup will commit. It is a state (not just the ref)
  // so the stage re-renders when the drag switches between straight/freehand.
  const [isEraserStraightDrag, setIsEraserStraightDrag] = useState<boolean>(false);

  return {
    eraserMode,
    eraserModeRef,
    setEraserMode,
    eraserSize,
    eraserSizeRef,
    setEraserSize,
    eraserStraightMode,
    setEraserStraightMode,
    isEraserStraightDrag,
    setIsEraserStraightDrag,
  };
}
