import React, { useState, useCallback } from 'react';
import {
  FontProject,
  GlyphComponentRef,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
} from '../../types';
import { cloneContours } from '../../utils/dakutenHelper';
import { countFilledPixelGlyphs } from '../../utils/glyphCompletion';
import { safeFromCodePoint } from '../../utils/font/compilerHelpers';
import {
  GlyphClipboard,
  clonePixelData,
  hasCopiedPixelData,
  regenerateContourIds,
} from './clipboardUtils';

interface UseGlyphClipboardActionsOptions {
  latestProjectRef: React.MutableRefObject<FontProject>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  selectedChar: string;
  activeIvsKey: string | null;
  activeIvsVariant: IvsGlyphVariant | null;
  currentGlyph: GlyphData;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  commitHistory: (targetUnicode?: number) => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  handleUpdateContours: (
    newContours: PathContour[],
    options?: {
      skipHistory?: boolean;
      preserveComponentRefs?: boolean;
      componentRefs?: GlyphComponentRef[];
    }
  ) => void;
}

export function useGlyphClipboardActions({
  latestProjectRef,
  setProject,
  selectedUnicode,
  selectedChar,
  activeIvsKey,
  activeIvsVariant,
  currentGlyph,
  currentGlyphRef,
  commitHistory,
  onShowToast,
  handleUpdateContours,
}: UseGlyphClipboardActionsOptions) {
  const [clipboard, setClipboard] = useState<GlyphClipboard | null>(null);
  // The contours alone, for callers (shortcuts, grid) that only need to
  // know whether something is copied. The kind and the rest of the entry
  // live in `clipboard` and decide how a paste behaves.
  const clipboardContours = clipboard?.contours ?? null;
  const clipboardKind = clipboard?.kind ?? null;
  // Keep the historical setter shape (contours array) for the context:
  // replacing the contours keeps the entry kind, clearing empties it.
  const setClipboardContours: React.Dispatch<React.SetStateAction<PathContour[] | null>> =
    useCallback(
      (action) => {
        setClipboard((prev) => {
          const next = typeof action === 'function' ? action(prev?.contours ?? null) : action;
          if (next === null) return null;
          return {
            kind: prev?.kind ?? 'contours',
            sourceProjectId: prev?.sourceProjectId ?? latestProjectRef.current.id,
            contours: next,
            ...(prev?.kind === 'glyph'
              ? {
                  advanceWidth: prev.advanceWidth,
                  lsb: prev.lsb,
                  pixelData: prev.pixelData,
                  vectorContoursBackup: prev.vectorContoursBackup,
                  notes: prev.notes,
                }
              : {}),
          };
        });
      },
      [latestProjectRef]
    );

  // Copy a whole glyph
  const handleCopyGlyph = useCallback(
    (unicode: number) => {
      const currentProj = latestProjectRef.current;
      const isActiveIvsTarget = Boolean(
        activeIvsKey && unicode === selectedUnicode && activeIvsVariant?.glyph
      );
      const glyph = isActiveIvsTarget ? activeIvsVariant!.glyph : currentProj.glyphs[unicode];
      const contours = glyph?.contours || [];
      const hasFilledPixels = Boolean(glyph?.pixelData?.data?.some((d) => d !== 0));
      if (glyph && (contours.length > 0 || hasFilledPixels)) {
        setClipboard({
          kind: 'glyph',
          sourceProjectId: currentProj.id,
          contours: cloneContours(contours),
          advanceWidth: glyph.advanceWidth,
          lsb: glyph.lsb,
          pixelData: glyph.pixelData ? clonePixelData(glyph.pixelData) : undefined,
          vectorContoursBackup: glyph.vectorContoursBackup
            ? cloneContours(glyph.vectorContoursBackup)
            : undefined,
          notes: glyph.notes,
        });
        const ch = glyph.char || safeFromCodePoint(unicode) || '';
        onShowToast(
          contours.length > 0
            ? `文字「${ch}」の字形 (${contours.length}パス) をコピーしました`
            : `文字「${ch}」のピクセルデータをコピーしました`,
          'success'
        );
      } else {
        onShowToast('コピーする輪郭がありません', 'warning');
      }
    },
    [activeIvsKey, activeIvsVariant, selectedUnicode, latestProjectRef, onShowToast]
  );

  // Replace the target glyph with the clipboard's whole-glyph copy
  const pasteReplaceGlyph = useCallback(
    (unicode: number, entry: GlyphClipboard) => {
      const currentProj = latestProjectRef.current;
      const isTargetIvs = Boolean(
        activeIvsKey && unicode === selectedUnicode && currentProj.ivsVariants?.[activeIvsKey]
      );
      if (isTargetIvs) {
        commitHistory();
      } else {
        commitHistory(unicode);
      }
      const upm = currentProj.metadata?.unitsPerEm || 1000;
      const defaultLsb = Math.round(50 * (upm / 1000));
      const freshContours = regenerateContourIds(entry.contours);
      const nextPixelData = entry.pixelData ? clonePixelData(entry.pixelData) : undefined;
      const nextVectorBackup = entry.vectorContoursBackup
        ? cloneContours(entry.vectorContoursBackup)
        : undefined;

      if (isTargetIvs && activeIvsKey) {
        const currentVariant = currentProj.ivsVariants?.[activeIvsKey];
        if (currentVariant) {
          currentGlyphRef.current = {
            ...currentVariant.glyph,
            contours: freshContours,
            advanceWidth: entry.advanceWidth ?? currentVariant.glyph.advanceWidth ?? upm,
            lsb: entry.lsb ?? currentVariant.glyph.lsb ?? defaultLsb,
            pixelData: nextPixelData,
            vectorContoursBackup: nextVectorBackup,
            notes: entry.notes,
            modified: true,
          };
        }
        setProject((prev) => {
          const prevUpm = prev.metadata?.unitsPerEm || upm;
          const prevDefaultLsb = Math.round(50 * (prevUpm / 1000));
          const existingVariant = prev.ivsVariants?.[activeIvsKey];
          if (!existingVariant) return prev;
          const pastedHasPixels = Boolean(nextPixelData?.data?.some((d) => d === 1));
          const nextPixelSettings = pastedHasPixels
            ? {
                isPixelFontProject: true,
                defaultWidth: prev.pixelFontSettings?.defaultWidth ?? (nextPixelData?.width || 16),
                defaultHeight: prev.pixelFontSettings?.defaultHeight ?? (nextPixelData?.height || 16),
                dotShape: prev.pixelFontSettings?.dotShape ?? nextPixelData?.shape ?? 'square',
                mergeContours: prev.pixelFontSettings?.mergeContours ?? true,
                ...(prev.pixelFontSettings?.proportionalSpacing !== undefined
                  ? { proportionalSpacing: prev.pixelFontSettings.proportionalSpacing }
                  : {}),
              }
            : prev.pixelFontSettings?.isPixelFontProject &&
                countFilledPixelGlyphs(prev, { ivsKey: activeIvsKey }) === 0
              ? { ...prev.pixelFontSettings, isPixelFontProject: false }
              : prev.pixelFontSettings;
          return {
            ...prev,
            ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
            ivsVariants: {
              ...prev.ivsVariants,
              [activeIvsKey]: {
                ...existingVariant,
                glyph: {
                  ...existingVariant.glyph,
                  contours: freshContours,
                  advanceWidth: entry.advanceWidth ?? existingVariant.glyph.advanceWidth ?? prevUpm,
                  lsb: entry.lsb ?? existingVariant.glyph.lsb ?? prevDefaultLsb,
                  pixelData: nextPixelData,
                  vectorContoursBackup: nextVectorBackup,
                  notes: entry.notes,
                  modified: true,
                },
                updatedAt: Date.now(),
              },
            },
            updatedAt: Date.now(),
          };
        });
        return;
      }

      setProject((prev) => {
        const prevUpm = prev.metadata?.unitsPerEm || upm;
        const existing = prev.glyphs[unicode] || {
          unicode,
          char: safeFromCodePoint(unicode) || '',
          name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: entry.advanceWidth ?? prevUpm,
          lsb: entry.lsb ?? Math.round(50 * (prevUpm / 1000)),
        };
        const pastedHasPixels = Boolean(nextPixelData?.data?.some((d) => d === 1));
        const nextPixelSettings = pastedHasPixels
          ? {
              isPixelFontProject: true,
              defaultWidth: prev.pixelFontSettings?.defaultWidth ?? (nextPixelData?.width || 16),
              defaultHeight: prev.pixelFontSettings?.defaultHeight ?? (nextPixelData?.height || 16),
              dotShape: prev.pixelFontSettings?.dotShape ?? nextPixelData?.shape ?? 'square',
              mergeContours: prev.pixelFontSettings?.mergeContours ?? true,
              ...(prev.pixelFontSettings?.proportionalSpacing !== undefined
                ? { proportionalSpacing: prev.pixelFontSettings.proportionalSpacing }
                : {}),
            }
          : prev.pixelFontSettings?.isPixelFontProject &&
              countFilledPixelGlyphs(prev, { unicode }) === 0
            ? { ...prev.pixelFontSettings, isPixelFontProject: false }
            : prev.pixelFontSettings;
        return {
          ...prev,
          ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...existing,
              contours: freshContours,
              advanceWidth: entry.advanceWidth ?? existing.advanceWidth ?? prevUpm,
              lsb: entry.lsb ?? existing.lsb ?? defaultLsb,
              pixelData: nextPixelData,
              vectorContoursBackup: nextVectorBackup,
              notes: entry.notes,
              modified: true,
            },
          },
          updatedAt: Date.now(),
        };
      });
    },
    [activeIvsKey, selectedUnicode, latestProjectRef, commitHistory, currentGlyphRef, setProject]
  );

  // Append the clipboard contours to the target glyph with fresh ids
  const pasteAppendContours = useCallback(
    (unicode: number, entry: GlyphClipboard) => {
      const currentProj = latestProjectRef.current;
      const isTargetIvs = Boolean(
        activeIvsKey && unicode === selectedUnicode && currentProj.ivsVariants?.[activeIvsKey]
      );
      if (isTargetIvs) {
        commitHistory();
      } else {
        commitHistory(unicode);
      }
      const freshContours = regenerateContourIds(entry.contours);
      if (unicode === selectedUnicode) {
        const latestBase = currentGlyphRef.current?.contours || currentGlyph.contours || [];
        handleUpdateContours([...latestBase, ...freshContours], {
          skipHistory: true,
        });
        return;
      }
      setProject((prev) => {
        const prevUpm = prev.metadata?.unitsPerEm || 1000;
        const existing = prev.glyphs[unicode] || {
          unicode,
          char: safeFromCodePoint(unicode) || '',
          name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: prevUpm,
          lsb: Math.round(50 * (prevUpm / 1000)),
          contours: [],
        };
        const nextPixelSettings =
          prev.pixelFontSettings?.isPixelFontProject &&
          countFilledPixelGlyphs(prev, { unicode }) === 0
            ? { ...prev.pixelFontSettings, isPixelFontProject: false }
            : prev.pixelFontSettings;
        return {
          ...prev,
          ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...existing,
              contours: [...(existing.contours || []), ...freshContours],
              pixelData: undefined,
              vectorContoursBackup: undefined,
              modified: true,
            },
          },
          updatedAt: Date.now(),
        };
      });
    },
    [activeIvsKey, selectedUnicode, latestProjectRef, commitHistory, currentGlyph, currentGlyphRef, handleUpdateContours, setProject]
  );

  // Paste into a glyph
  const handlePasteGlyph = useCallback(
    (unicode: number) => {
      const currentProj = latestProjectRef.current;
      const isTargetIvs = Boolean(
        activeIvsKey && unicode === selectedUnicode && currentProj.ivsVariants?.[activeIvsKey]
      );
      const isTargetLocked = isTargetIvs
        ? Boolean(currentProj.ivsVariants?.[activeIvsKey!]?.glyph?.locked)
        : Boolean(currentProj.glyphs[unicode]?.locked);
      if (isTargetLocked) {
        onShowToast('貼り付け先の文字は編集ロックされています', 'warning');
        return;
      }
      if (!clipboard || (clipboard.contours.length === 0 && !hasCopiedPixelData(clipboard))) {
        onShowToast('クリップボードに字形がありません', 'warning');
        return;
      }
      if (clipboard.sourceProjectId !== currentProj.id) {
        onShowToast('コピー元のプロジェクトと異なるため貼り付けできません', 'warning');
        return;
      }
      if (clipboard.kind === 'contours') {
        pasteAppendContours(unicode, clipboard);
        onShowToast(`輪郭 (${clipboard.contours.length}パス) を貼り付けました`, 'success');
        return;
      }
      pasteReplaceGlyph(unicode, clipboard);
      const targetChar = isTargetIvs
        ? currentProj.ivsVariants?.[activeIvsKey!]?.glyph?.char || selectedChar
        : safeFromCodePoint(unicode) || '';
      onShowToast(`「${targetChar}」に字形を貼り付けました`, 'success');
    },
    [
      activeIvsKey,
      selectedUnicode,
      selectedChar,
      latestProjectRef,
      clipboard,
      pasteAppendContours,
      pasteReplaceGlyph,
      onShowToast,
    ]
  );

  // Copy only the selected contours into the shared clipboard
  const handleCopySelectedContours = useCallback(
    (contourIds: string[]) => {
      const selected = (currentGlyph.contours || []).filter((c) =>
        contourIds.includes(c.id)
      );
      if (selected.length === 0) {
        onShowToast('コピーする輪郭が選択されていません', 'warning');
        return;
      }
      setClipboard({
        kind: 'contours',
        sourceProjectId: latestProjectRef.current.id,
        contours: cloneContours(selected),
      });
      onShowToast(
        `選択した輪郭 (${selected.length}パス) をコピーしました`,
        'success'
      );
    },
    [currentGlyph, latestProjectRef, onShowToast]
  );

  // Paste the shared clipboard into the current glyph
  const handlePasteClipboardContours = useCallback(() => {
    if (currentGlyph.locked) {
      onShowToast('貼り付け先の文字は編集ロックされています', 'warning');
      return;
    }
    if (!clipboard || (clipboard.contours.length === 0 && !hasCopiedPixelData(clipboard))) {
      onShowToast('クリップボードに字形がありません', 'warning');
      return;
    }
    if (clipboard.sourceProjectId !== latestProjectRef.current.id) {
      onShowToast('コピー元のプロジェクトと異なるため貼り付けできません', 'warning');
      return;
    }
    if (clipboard.kind === 'glyph') {
      pasteReplaceGlyph(selectedUnicode, clipboard);
      onShowToast(`「${selectedChar}」に字形を貼り付けました`, 'success');
      return;
    }
    pasteAppendContours(selectedUnicode, clipboard);
    onShowToast(`輪郭 (${clipboard.contours.length}パス) を貼り付けました`, 'success');
  }, [currentGlyph, latestProjectRef, clipboard, selectedUnicode, selectedChar, pasteReplaceGlyph, pasteAppendContours, onShowToast]);

  return {
    clipboard,
    clipboardContours,
    clipboardKind,
    setClipboardContours,
    handleCopyGlyph,
    handlePasteGlyph,
    handleCopySelectedContours,
    handlePasteClipboardContours,
  };
}
