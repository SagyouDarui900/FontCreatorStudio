import React, { useState, useCallback } from 'react';
import type { FontProject } from '../../../types';
import { PixelGridPreset } from '../types';
import { PRESET_SIZES } from '../constants';

export interface PendingGridSizeChange {
  width: number;
  height: number;
  preset?: PixelGridPreset;
  notifyLabel?: string;
}

interface UsePixelGridSizeControlsProps {
  defaultW: number;
  defaultH: number;
  projectRef: React.MutableRefObject<FontProject>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitProjectHistory?: () => void;
}

export function usePixelGridSizeControls({
  defaultW,
  defaultH,
  projectRef,
  setProject,
  onShowToast,
  commitProjectHistory,
}: UsePixelGridSizeControlsProps) {
  const [preset, setPreset] = useState<PixelGridPreset>(() => {
    const found = PRESET_SIZES.find((p) => p.w === defaultW && p.h === defaultH);
    return found ? found.id : 'custom';
  });
  const [gridWidth, setGridWidth] = useState<number>(defaultW);
  const [gridHeight, setGridHeight] = useState<number>(defaultH);
  const [pendingGridSizeChange, setPendingGridSizeChange] = useState<PendingGridSizeChange | null>(null);
  const [sizeResetNonce, setSizeResetNonce] = useState<number>(0);

  const updatePixelDefaultSize = useCallback(
    (w: number, h: number) => {
      const prevSettings = projectRef.current.pixelFontSettings;
      if (prevSettings?.defaultWidth === w && prevSettings?.defaultHeight === h) return;
      commitProjectHistory?.();
      setProject((prev) => {
        const currentSettings = prev.pixelFontSettings;
        return {
          ...prev,
          pixelFontSettings: {
            isPixelFontProject: currentSettings?.isPixelFontProject ?? false,
            defaultWidth: w,
            defaultHeight: h,
            dotShape: currentSettings?.dotShape ?? 'square',
            mergeContours: currentSettings?.mergeContours ?? true,
            ...(currentSettings?.proportionalSpacing !== undefined
              ? { proportionalSpacing: currentSettings.proportionalSpacing }
              : {}),
          },
          updatedAt: Date.now(),
        };
      });
    },
    [projectRef, setProject, commitProjectHistory]
  );

  const requestGridSizeChange = useCallback(
    (
      w: number,
      h: number,
      options?: { preset?: PixelGridPreset; notifyLabel?: string }
    ): boolean => {
      const nextW = Math.max(3, Math.min(128, Math.floor(w) || 12));
      const nextH = Math.max(3, Math.min(128, Math.floor(h) || 12));
      if (nextW === gridWidth && nextH === gridHeight) {
        if (options?.preset) {
          setPreset(options.preset);
        }
        if (options?.notifyLabel) {
          onShowToast(`解像度を ${options.notifyLabel} に変更しました`, 'info');
        }
        return true;
      }
      setPendingGridSizeChange({
        width: nextW,
        height: nextH,
        preset: options?.preset,
        notifyLabel: options?.notifyLabel,
      });
      return false;
    },
    [gridWidth, gridHeight, onShowToast]
  );

  const confirmGridSizeChange = useCallback(() => {
    const pending = pendingGridSizeChange;
    if (!pending) return;
    setPendingGridSizeChange(null);
    setGridWidth(pending.width);
    setGridHeight(pending.height);
    if (pending.preset) {
      setPreset(pending.preset);
    }
    updatePixelDefaultSize(pending.width, pending.height);
    if (pending.notifyLabel) {
      onShowToast(`解像度を ${pending.notifyLabel} に変更しました`, 'info');
    }
  }, [pendingGridSizeChange, updatePixelDefaultSize, onShowToast]);

  const cancelGridSizeChange = useCallback(() => {
    setPendingGridSizeChange(null);
    setSizeResetNonce((n) => n + 1);
  }, []);

  const handlePresetSelect = (
    p: PixelGridPreset,
    options?: { notifyOnApply?: boolean }
  ): boolean => {
    const found = PRESET_SIZES.find((item) => item.id === p);
    if (found && p !== 'custom') {
      return requestGridSizeChange(found.w, found.h, {
        preset: p,
        notifyLabel: options?.notifyOnApply ? found.label : undefined,
      });
    }
    setPreset(p);
    if (options?.notifyOnApply && found) {
      onShowToast(`解像度を ${found.label} に変更しました`, 'info');
    }
    return true;
  };

  return {
    preset,
    setPreset,
    gridWidth,
    setGridWidth,
    gridHeight,
    setGridHeight,
    pendingGridSizeChange,
    setPendingGridSizeChange,
    sizeResetNonce,
    requestGridSizeChange,
    confirmGridSizeChange,
    cancelGridSizeChange,
    handlePresetSelect,
  };
}
