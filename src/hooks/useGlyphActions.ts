import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  FontProject,
  GlyphComponentRef,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
  PixelGlyphData,
  RadicalLinkSource,
  ToolMode,
} from '../types';
import { createSmallKanaContours, generateId, simplifyGlyphContours, contoursHaveFiniteCoordinates, getContoursBoundingBox } from '../utils/path';
import { cloneContours, resolveSourceContours, synthesizeDakutenContours } from '../utils/dakutenHelper';
import { computeLsbFromContours, countFilledPixelGlyphs } from '../utils/glyphCompletion';
import { buildGlyphComponentRef } from '../utils/componentRefs';
import { duplicateSpiroMeta } from '../utils/path/stroke_modules/spiro';
import { calculateOptimalSpacing, AutoSpacingPreset } from '../utils/metricsHelper';
import { batchOptimizeProjectNodes } from '../utils/quality/nodeOptimizer';
import { KANA_PAIRS } from '../data/unicodeTables';
import { requestConfirm } from '../components/modals/ConfirmDialog';
import { safeFromCodePoint } from '../utils/font/compilerHelpers';

/** What a clipboard entry holds, and how it must be pasted. */
export interface GlyphClipboard {
  /** 'glyph': a whole-glyph copy, pasted by replacing the target glyph (with its metrics and pixel data). 'contours': selected contours only, pasted by appending to the target glyph. */
  kind: 'glyph' | 'contours';
  /** Project the copy came from. Pasting into another project is refused. */
  sourceProjectId: string;
  contours: PathContour[];
  /** Whole-glyph copies only. */
  advanceWidth?: number;
  lsb?: number;
  pixelData?: PixelGlyphData;
  vectorContoursBackup?: PathContour[];
  notes?: string;
}

/** Whether a clipboard entry carries filled pixel data (a pixel-only glyph copy has no contours). */
function hasCopiedPixelData(entry: GlyphClipboard): boolean {
  return Boolean(entry.pixelData?.data?.some((d) => d !== 0));
}

function clonePixelData(pixelData: PixelGlyphData): PixelGlyphData {
  return {
    ...pixelData,
    data: Array.isArray(pixelData.data) ? pixelData.data.slice() : [],
  };
}

/** Give pasted contours fresh contour and node ids so pasted outlines never share ids with the source or with an earlier paste. */
export function regenerateContourIds(contours: PathContour[]): PathContour[] {
  return contours.map((c) => {
    const newNodes = c.nodes.map((n) => ({
      ...n,
      id: generateId(),
      handleIn: n.handleIn ? { ...n.handleIn } : null,
      handleOut: n.handleOut ? { ...n.handleOut } : null,
    }));
    return {
      ...c,
      id: generateId(),
      nodes: newNodes,
      spiroMeta: c.spiroMeta?.enabled
        ? duplicateSpiroMeta(c.spiroMeta, newNodes, 0, 0)
        : undefined,
    };
  });
}

interface UseGlyphActionsOptions {
  project: FontProject;
  projectRef?: React.MutableRefObject<FontProject>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  selectedChar: string;
  setSelectedUnicode: (unicode: number) => void;
  setSelectedChar: (char: string) => void;
  onSelectGlyph?: (unicode: number, char?: string) => void;
  activeIvsKey?: string | null;
  activeIvsVariant?: IvsGlyphVariant | null;
  currentGlyph: GlyphData;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  commitHistory: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  setUndoStack: React.Dispatch<React.SetStateAction<GlyphData[]>>;
  setToolMode: (mode: ToolMode) => void;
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

export function useGlyphActions({
  project,
  projectRef,
  setProject,
  selectedUnicode,
  selectedChar,
  setSelectedUnicode,
  setSelectedChar,
  onSelectGlyph,
  activeIvsKey = null,
  activeIvsVariant = null,
  currentGlyph,
  currentGlyphRef,
  commitHistory,
  commitBatchHistory,
  setToolMode,
  onShowToast,
  handleUpdateContours,
}: UseGlyphActionsOptions) {
  const internalProjectRef = useRef<FontProject>(project);
  internalProjectRef.current = project;
  const latestProjectRef = projectRef ?? internalProjectRef;
  const selectInsertedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (selectInsertedTimerRef.current !== null) {
        clearTimeout(selectInsertedTimerRef.current);
        selectInsertedTimerRef.current = null;
      }
    };
  }, []);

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

  // Simplify current glyph contours
  const handleSimplifyCurrentGlyph = useCallback(
    (level: 'mild' | 'normal' | 'strong' = 'normal') => {
      if (currentGlyph.locked) {
        onShowToast('この文字は編集ロックされています', 'warning');
        return;
      }
      const contours = currentGlyph.contours || [];
      if (contours.length === 0) {
        onShowToast('単純化する輪郭がありません', 'warning');
        return;
      }
      const res = simplifyGlyphContours(contours, {
        level,
        preserveSharpCorners: true,
      });

      if (!res.changed) {
        onShowToast('既に最適な頂点配置です (不要な重複・共線ノードなし)', 'info');
        return;
      }

      commitHistory();
      handleUpdateContours(res.contours, { skipHistory: true });
      onShowToast(
        `輪郭を単純化しました: 頂点数 ${res.originalNodeCount}点 → ${res.optimizedNodeCount}点 (${res.reductionPercentage}% 削減)`,
        'success'
      );
    },
    [currentGlyph, commitHistory, handleUpdateContours, onShowToast]
  );

  // Auto-Spacing
  const handleAutoSpaceCurrentGlyph = useCallback(
    (preset: AutoSpacingPreset = 'smart', options?: { marginScale?: number }) => {
      if (currentGlyph.locked) {
        onShowToast('この文字は編集ロックされています', 'warning');
        return;
      }
      const contours = currentGlyph.contours || [];
      if (contours.length === 0) {
        onShowToast('字形が作図されていません', 'warning');
        return;
      }
      commitHistory();
      const res = calculateOptimalSpacing(
        selectedUnicode,
        contours,
        preset,
        project.metadata.unitsPerEm,
        options
      );

      const baseGlyph = activeIvsKey
        ? activeIvsVariant?.glyph ?? currentGlyph
        : currentGlyphRef.current.unicode === selectedUnicode
          ? currentGlyphRef.current
          : currentGlyph;
      currentGlyphRef.current = {
        ...baseGlyph,
        advanceWidth: res.advanceWidth,
        lsb: res.lsb,
        contours: res.contours,
        modified: true,
      };

      setProject((prev) => {
        if (activeIvsKey && prev.ivsVariants?.[activeIvsKey]) {
          const existingVariant = prev.ivsVariants[activeIvsKey];
          return {
            ...prev,
            ivsVariants: {
              ...prev.ivsVariants,
              [activeIvsKey]: {
                ...existingVariant,
                glyph: {
                  ...existingVariant.glyph,
                  advanceWidth: res.advanceWidth,
                  lsb: res.lsb,
                  contours: res.contours,
                  modified: true,
                },
                updatedAt: Date.now(),
              },
            },
            updatedAt: Date.now(),
          };
        }

        const existing = prev.glyphs[selectedUnicode] || {
          unicode: selectedUnicode,
          char: selectedChar,
          name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
        };

        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [selectedUnicode]: {
              ...existing,
              advanceWidth: res.advanceWidth,
              lsb: res.lsb,
              contours: res.contours,
              modified: true,
            },
          },
          updatedAt: Date.now(),
        };
      });

      const presetLabel =
        preset === 'smart'
          ? 'スマート自動'
          : preset === 'japanese-fullwidth'
          ? '和文全角センタリング'
          : preset === 'proportional-tight'
          ? '欧文タイト'
          : preset === 'proportional-loose'
          ? '欧文ルーズ'
          : '欧文プロポーショナル';

      onShowToast(
        `オートスペーシング適用 [${presetLabel}]: 送り幅 ${res.advanceWidth}unit, 左余白 ${res.lsb}unit`,
        'success'
      );
    },
    [
      activeIvsKey,
      activeIvsVariant,
      currentGlyph,
      currentGlyphRef,
      selectedUnicode,
      selectedChar,
      commitHistory,
      setProject,
      onShowToast,
      project.metadata.unitsPerEm,
    ]
  );

  // Clear Glyph
  const handleClearGlyph = useCallback(
    (unicode: number) => {
      const currentProj = latestProjectRef.current;
      const isTargetIvs = Boolean(
        activeIvsKey && unicode === selectedUnicode && currentProj.ivsVariants?.[activeIvsKey]
      );

      if (isTargetIvs && activeIvsKey) {
        const targetVariant = currentProj.ivsVariants?.[activeIvsKey];
        if (!targetVariant) return;
        if (targetVariant.glyph.locked) {
          onShowToast('このIVS異体字は編集ロックされています', 'warning');
          return;
        }
        commitHistory();
        setProject((prev) => {
          const existing = prev.ivsVariants?.[activeIvsKey];
          if (!existing || existing.glyph.locked) return prev;
          const nextPixelSettings =
            prev.pixelFontSettings?.isPixelFontProject &&
            countFilledPixelGlyphs(prev, { ivsKey: activeIvsKey }) === 0
              ? { ...prev.pixelFontSettings, isPixelFontProject: false }
              : prev.pixelFontSettings;
          return {
            ...prev,
            ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
            ivsVariants: {
              ...prev.ivsVariants,
              [activeIvsKey]: {
                ...existing,
                glyph: {
                  ...existing.glyph,
                  contours: [],
                  componentRefs: undefined,
                  pixelData: undefined,
                  vectorContoursBackup: undefined,
                  modified: false,
                },
                updatedAt: Date.now(),
              },
            },
            updatedAt: Date.now(),
          };
        });
        const ch = targetVariant.glyph.char || safeFromCodePoint(unicode) || '';
        onShowToast(`IVS異体字「${ch}」の字形を消去しました (Ctrl+Zで復元可能)`, 'info');
        return;
      }

      const targetGlyph = currentProj.glyphs[unicode];
      if (!targetGlyph) return;
      if (targetGlyph.locked) {
        onShowToast('この文字は編集ロックされています', 'warning');
        return;
      }

      commitHistory(unicode);

      setProject((prev) => {
        const copy = { ...prev.glyphs };
        delete copy[unicode];
        const nextPixelSettings =
          prev.pixelFontSettings?.isPixelFontProject &&
          countFilledPixelGlyphs(prev, { unicode }) === 0
            ? { ...prev.pixelFontSettings, isPixelFontProject: false }
            : prev.pixelFontSettings;
        return {
          ...prev,
          ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
          glyphs: copy,
          updatedAt: Date.now(),
        };
      });

      const ch = targetGlyph.char || safeFromCodePoint(unicode) || '';
      if (unicode !== selectedUnicode || activeIvsKey) {
        if (onSelectGlyph) {
          onSelectGlyph(unicode, ch);
        } else {
          setSelectedUnicode(unicode);
          setSelectedChar(ch);
        }
      }
      onShowToast(`文字「${ch}」の字形を消去しました (Ctrl+Zで復元可能)`, 'info');
    },
    [
      latestProjectRef,
      selectedUnicode,
      activeIvsKey,
      onSelectGlyph,
      setSelectedUnicode,
      setSelectedChar,
      commitHistory,
      setProject,
      onShowToast,
    ]
  );

  // Optimize a single glyph's paths: remove redundant nodes on straight
  // lines and smooth micro-wobble without changing the shape. Uses the
  // same defaults as the quality panel's node optimization
  // (level 'normal', preserveSharpCorners, maxBboxDeviation 1.5).
  const handleOptimizeGlyph = useCallback(
    (unicode: number) => {
      const currentProj = latestProjectRef.current;
      const targetGlyph = currentProj.glyphs[unicode];
      if (!targetGlyph) return;
      if (targetGlyph.locked) {
        onShowToast('この文字は編集ロックされています', 'warning');
        return;
      }
      const contours = targetGlyph.contours || [];
      if (contours.length === 0) return;

      const res = batchOptimizeProjectNodes(currentProj, [unicode], {
        level: 'normal',
        preserveSharpCorners: true,
        maxBboxDeviation: 1.5,
      });

      const ch = targetGlyph.char || safeFromCodePoint(unicode) || '';
      if (res.totalReducedNodes <= 0) {
        onShowToast(`文字「${ch}」のパスに削減できる頂点はありませんでした`, 'info');
        return;
      }

      const optimizedGlyph = res.updatedProject.glyphs[unicode];
      if (!optimizedGlyph) return;
      commitHistory(unicode);
      setProject((prev) => {
        if (prev.glyphs[unicode]?.locked) return prev;
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: optimizedGlyph,
          },
          updatedAt: Date.now(),
        };
      });
      onShowToast(
        `文字「${ch}」のパスを最適化しました（${res.totalOriginalNodes}頂点 → ${res.totalOptimizedNodes}頂点） (Ctrl+Zで復元可能)`,
        'success'
      );
    },
    [latestProjectRef, commitHistory, setProject, onShowToast]
  );

  // Copy a whole glyph: contours plus advanceWidth, lsb, pixel data,
  // vector backup and notes. A pixel-only glyph (no contours) can be
  // copied too; only a glyph with neither contours nor filled pixels
  // has nothing to copy.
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

  // Replace the target glyph with the clipboard's whole-glyph copy:
  // fresh contour/node ids, plus the copied advanceWidth, lsb, pixel
  // data, vector backup and notes. A new glyph gets its defaults from
  // the project's unitsPerEm, not from fixed 1000/50.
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

  // Append the clipboard contours to the target glyph with fresh ids,
  // keeping the target glyph's existing contours and metrics.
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

  // Paste into a glyph. The behaviour is fixed by how the clipboard was
  // copied, not by where paste is invoked from: a whole-glyph copy
  // replaces the target glyph, a selected-contours copy appends to it.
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

  // Copy only the selected contours into the shared clipboard. This uses
  // the same clipboard as the glyph-level Ctrl+C handler
  // (handleCopyGlyph), but records the kind as 'contours' so pasting
  // appends instead of replacing the target glyph.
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

  // Paste the shared clipboard into the current glyph. The behaviour is
  // fixed by the copy kind, same as handlePasteGlyph: a whole-glyph copy
  // replaces the current glyph (with its metrics and pixel data), a
  // selected-contours copy appends with fresh ids.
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

  // Duplicate Normal Kana to Small Kana automatically.
  // The overwrite check is async: when the target already has contours,
  // a custom confirm dialog is shown and the generation waits for the
  // answer. Without existing contours there is no await, so the call
  // behaves as before.
  const handleDuplicateAsSmallKana = useCallback(
    async (sourceUnicode: number) => {
      const initialProj = latestProjectRef.current;
      const sourceGlyph = initialProj.glyphs[sourceUnicode];
      if (!sourceGlyph || !sourceGlyph.contours || sourceGlyph.contours.length === 0) {
        const fallbackChar = sourceGlyph?.char || safeFromCodePoint(sourceUnicode) || '';
        onShowToast(`「${fallbackChar}」にはまだ字形が作図されていません`, 'warning');
        return;
      }

      const sourceChar = sourceGlyph.char || safeFromCodePoint(sourceUnicode) || '';
      const pair = KANA_PAIRS[sourceChar];
      if (!pair) return;

      const targetUnicode = pair.smallUnicode;
      if (initialProj.glyphs[targetUnicode]?.locked) {
        onShowToast(`小文字「${pair.smallChar}」は編集ロックされています`, 'warning');
        return;
      }
      const existingTarget = initialProj.glyphs[targetUnicode];
      if (existingTarget?.contours && existingTarget.contours.length > 0) {
        const overwrite = await requestConfirm(
          `「${pair.smallChar}」には既に字形があります。上書きしますか？`
        );
        if (!overwrite) {
          return;
        }
      }
      const latestProj = latestProjectRef.current;
      const latestSourceGlyph = latestProj.glyphs[sourceUnicode];
      if (!latestSourceGlyph || !latestSourceGlyph.contours || latestSourceGlyph.contours.length === 0) {
        onShowToast(`「${sourceChar}」の字形が見つからなかったため中止しました`, 'warning');
        return;
      }
      if (latestProj.glyphs[targetUnicode]?.locked) {
        onShowToast(`小文字「${pair.smallChar}」は編集ロックされています`, 'warning');
        return;
      }
      const upm = latestProj.metadata?.unitsPerEm || 1000;
      const smallContours = createSmallKanaContours(latestSourceGlyph.contours, {
        scale: 0.72,
        placement: 'bottom-left',
        weightDelta: Math.round(4 * (upm / 1000)),
        unitsPerEm: upm,
      });
      const bbox = getContoursBoundingBox(smallContours);

      commitHistory(targetUnicode);
      setProject((prev) => {
        const existing = prev.glyphs[targetUnicode] || {
          unicode: targetUnicode,
          char: pair.smallChar,
          name: `uni${targetUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: latestSourceGlyph.advanceWidth || upm,
          lsb: Math.max(0, Math.round(bbox.minX)),
        };

        const nextPixelSettings =
          prev.pixelFontSettings?.isPixelFontProject &&
          countFilledPixelGlyphs(prev, { unicode: targetUnicode }) === 0
            ? { ...prev.pixelFontSettings, isPixelFontProject: false }
            : prev.pixelFontSettings;
        return {
          ...prev,
          ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
          glyphs: {
            ...prev.glyphs,
            [targetUnicode]: {
              ...existing,
              advanceWidth: latestSourceGlyph.advanceWidth || existing.advanceWidth || upm,
              lsb: Math.max(0, Math.round(bbox.minX)),
              contours: smallContours,
              // The new contours replace any pixel-only drawing, so the
              // old pixel data and its vector backup must not survive.
              pixelData: undefined,
              vectorContoursBackup: undefined,
              modified: true,
            },
          },
          updatedAt: Date.now(),
        };
      });

      if (onSelectGlyph) {
        onSelectGlyph(targetUnicode, pair.smallChar);
      } else {
        setSelectedUnicode(targetUnicode);
        setSelectedChar(pair.smallChar);
      }
      onShowToast(`「${sourceChar}」から小文字「${pair.smallChar}」を自動生成しました`, 'success');
    },
    [latestProjectRef, commitHistory, setProject, onSelectGlyph, setSelectedUnicode, setSelectedChar, onShowToast]
  );

  // Generate Dakuten / Handakuten from a source glyph.
  // The overwrite check is async: when the target already has contours,
  // a custom confirm dialog is shown and the generation waits for the
  // answer. Without existing contours there is no await, so the call
  // behaves as before.
  const handleGenerateDakutenTarget = useCallback(
    async (targetChar: string, isHandakuten?: boolean, sourceChar?: string) => {
      // sourceChar is the right-clicked seion character when the generation is
      // started from the glyph grid context menu. Its contours are used as the
      // base, so generating from a non-selected glyph no longer takes the
      // contours of the previously selected glyph. When sourceChar is omitted
      // (for example from the canvas sub-toolbar), the current glyph is used.
      const targetUnicode = targetChar.codePointAt(0);
      if (!targetUnicode) return;
      const initialProj = latestProjectRef.current;
      if (initialProj.glyphs[targetUnicode]?.locked) {
        onShowToast(`生成先「${targetChar}」は編集ロックされています`, 'warning');
        return;
      }
      const initialSourceGlyph = sourceChar
        ? initialProj.glyphs[sourceChar.codePointAt(0) || 0]
        : undefined;
      const initialBaseGlyph = initialSourceGlyph ?? currentGlyph;
      const baseChar = sourceChar ?? selectedChar;
      if (!initialBaseGlyph?.contours || initialBaseGlyph.contours.length === 0) {
        onShowToast(`「${baseChar}」にはまだ字形が作図されていません`, 'warning');
        return;
      }
      const existingTarget = initialProj.glyphs[targetUnicode];
      if (existingTarget?.contours && existingTarget.contours.length > 0) {
        const overwrite = await requestConfirm(
          `「${targetChar}」には既に字形があります。上書きしますか？`
        );
        if (!overwrite) {
          return;
        }
      }

      const latestProj = latestProjectRef.current;
      if (latestProj.glyphs[targetUnicode]?.locked) {
        onShowToast(`生成先「${targetChar}」は編集ロックされています`, 'warning');
        return;
      }
      const sourceUnicode = sourceChar ? sourceChar.codePointAt(0) || 0 : currentGlyph.unicode;
      const latestSourceGlyph = sourceUnicode ? latestProj.glyphs[sourceUnicode] : undefined;
      const baseGlyph = latestSourceGlyph ?? initialBaseGlyph;
      const baseContours = baseGlyph.contours || [];
      if (baseContours.length === 0) {
        onShowToast(`「${baseChar}」にはまだ字形が作図されていません`, 'warning');
        return;
      }
      const upm = latestProj.metadata?.unitsPerEm || 1000;
      const defaultLsb = Math.round(50 * (upm / 1000));
      const standaloneCode = isHandakuten ? 0x309c : 0x309b;
      const standaloneGlyph = latestProj.glyphs[standaloneCode];
      const standaloneAccent = standaloneGlyph
        ? resolveSourceContours(
            standaloneGlyph,
            upm,
            latestProj.metadata?.ascender,
            latestProj.metadata?.descender,
            latestProj.pixelFontSettings
          )
        : [];
      const hasStandalone = standaloneAccent.length > 0;
      const combinedContours = synthesizeDakutenContours(baseContours, Boolean(isHandakuten), {
        unitsPerEm: upm,
        baseOffsetX: -40,
        dakuStyle: hasStandalone ? 'standard' : 'none',
        handakuStyle: hasStandalone ? 'standard' : 'none',
        standaloneAccentContours: hasStandalone ? standaloneAccent : undefined,
      });
      const computedLsb = computeLsbFromContours(
        combinedContours,
        baseGlyph.lsb ?? existingTarget?.lsb ?? defaultLsb
      );

      commitHistory(targetUnicode);
      setProject((prev) => {
        const currentUpm = prev.metadata?.unitsPerEm || upm;
        const existing = prev.glyphs[targetUnicode] || {
          unicode: targetUnicode,
          char: targetChar,
          name: `uni${targetUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: baseGlyph.advanceWidth || currentUpm,
          lsb: computedLsb,
        };

        const nextPixelSettings =
          prev.pixelFontSettings?.isPixelFontProject &&
          countFilledPixelGlyphs(prev, { unicode: targetUnicode }) === 0
            ? { ...prev.pixelFontSettings, isPixelFontProject: false }
            : prev.pixelFontSettings;
        return {
          ...prev,
          ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
          glyphs: {
            ...prev.glyphs,
            [targetUnicode]: {
              ...existing,
              contours: combinedContours,
              advanceWidth: baseGlyph.advanceWidth || existing.advanceWidth || currentUpm,
              lsb: computedLsb,
              // The new contours replace any pixel-only drawing, so the
              // old pixel data and its vector backup must not survive.
              pixelData: undefined,
              vectorContoursBackup: undefined,
              modified: true,
            },
          },
          updatedAt: Date.now(),
        };
      });

      if (onSelectGlyph) {
        onSelectGlyph(targetUnicode, targetChar);
      } else {
        setSelectedUnicode(targetUnicode);
        setSelectedChar(targetChar);
      }
      onShowToast(
        hasStandalone
          ? `「${baseChar}」と手描き記号から${isHandakuten ? '半濁音' : '濁音'}「${targetChar}」を生成しました`
          : `「${baseChar}」をコピーして左へ移動し「${targetChar}」を作成しました（${isHandakuten ? '半濁点' : '濁点'}を直接描いてください）`,
        'success'
      );
    },
    [latestProjectRef, currentGlyph, commitHistory, setProject, selectedChar, onSelectGlyph, setSelectedUnicode, setSelectedChar, onShowToast]
  );

  // Copy strokes from another char
  const handleCopyFromChar = useCallback(
    (sourceChar: string) => {
      if (currentGlyph.locked) {
        onShowToast('この文字は編集ロックされています', 'warning');
        return;
      }
      const sourceUnicode = sourceChar.codePointAt(0);
      if (!sourceUnicode) return;
      const sourceGlyph = latestProjectRef.current.glyphs[sourceUnicode];
      if (!sourceGlyph || !sourceGlyph.contours || sourceGlyph.contours.length === 0) {
        onShowToast(`「${sourceChar}」にはまだ字形が作図されていません`, 'warning');
        return;
      }
      commitHistory();
      const cloned = cloneContours(sourceGlyph.contours);
      handleUpdateContours(cloned, { skipHistory: true });
      onShowToast(`「${sourceChar}」から字形を読み込みました`, 'success');
    },
    [currentGlyph.locked, latestProjectRef, commitHistory, handleUpdateContours, onShowToast]
  );

  // Insert Radical Contours (with optional component reference linking)
  const handleInsertRadical = useCallback(
    (radicalContours: PathContour[], linkSource?: RadicalLinkSource) => {
      if (currentGlyphRef.current?.locked || currentGlyph.locked) {
        onShowToast('この文字は編集ロックされています', 'warning');
        return;
      }
      if (!radicalContours || radicalContours.length === 0) {
        onShowToast('挿入する輪郭データがありません', 'warning');
        return;
      }
      if (!contoursHaveFiniteCoordinates(radicalContours)) {
        onShowToast('無効な座標を含む輪郭があるため挿入できません', 'warning');
        return;
      }
      commitHistory();
      const base = currentGlyphRef.current?.contours || [];
      const uniqueRadicals = regenerateContourIds(radicalContours);
      const insertedIds = uniqueRadicals.map((c) => c.id);

      let nextComponentRefs: GlyphComponentRef[] | undefined;
      const isSelfGlyphLink =
        linkSource?.sourceType === 'glyph' &&
        !activeIvsKey &&
        String(currentGlyphRef.current?.unicode ?? selectedUnicode) === linkSource.sourceId;

      if (linkSource && !isSelfGlyphLink && linkSource.sourceContours.length > 0) {
        const ref = buildGlyphComponentRef(
          linkSource.sourceType,
          linkSource.sourceId,
          linkSource.sourceContours,
          uniqueRadicals,
          undefined,
          linkSource.preserveStrokeWidth,
          linkSource.initialTransform
        );
        const prevRefs = currentGlyphRef.current?.componentRefs || [];
        nextComponentRefs = [...prevRefs, ref];
      }

      handleUpdateContours([...base, ...uniqueRadicals], {
        skipHistory: true,
        ...(nextComponentRefs !== undefined
          ? { componentRefs: nextComponentRefs }
          : { preserveComponentRefs: true }),
      });
      setToolMode('select');
      if (selectInsertedTimerRef.current !== null) {
        clearTimeout(selectInsertedTimerRef.current);
      }
      selectInsertedTimerRef.current = setTimeout(() => {
        selectInsertedTimerRef.current = null;
        if (typeof window === 'undefined') return;
        window.dispatchEvent(
          new CustomEvent('font_editor_select_contours', { detail: { ids: insertedIds } })
        );
      }, 60);
      onShowToast(
        nextComponentRefs
          ? `部品パーツ「${linkSource?.name || '参照'}」をリンク配置しました (${uniqueRadicals.length}パス)`
          : `部首パーツ (${uniqueRadicals.length}パス) を挿入しました（選択ツールで移動・変形可能）`,
        'success'
      );
    },
    [
      currentGlyph.locked,
      activeIvsKey,
      selectedUnicode,
      commitHistory,
      currentGlyphRef,
      handleUpdateContours,
      setToolMode,
      onShowToast,
    ]
  );

  // Batch Insert Radical Contours to multiple kanji glyphs
  const handleBatchInsertRadical = useCallback(
    (radicalContours: PathContour[], targetChars: string[], linkSource?: RadicalLinkSource) => {
      if (!radicalContours || radicalContours.length === 0) {
        onShowToast('挿入する輪郭データがありません', 'warning');
        return;
      }
      if (!contoursHaveFiniteCoordinates(radicalContours)) {
        onShowToast('無効な座標を含む輪郭があるため挿入できません', 'warning');
        return;
      }
      const currentGlyphs = latestProjectRef.current.glyphs;
      const unlockedChars = targetChars.filter((char) => {
        const unicode = char.codePointAt(0) || 0;
        return unicode > 0 && !currentGlyphs?.[unicode]?.locked;
      });
      const skippedCount = targetChars.length - unlockedChars.length;
      if (unlockedChars.length === 0) {
        onShowToast('選択された対象文字はすべて編集ロックされています', 'warning');
        return;
      }
      const unlockedUnicodes = unlockedChars
        .map((char) => char.codePointAt(0) || 0)
        .filter((u) => u > 0);
      if (commitBatchHistory) {
        commitBatchHistory(unlockedUnicodes);
      } else {
        unlockedUnicodes.forEach((unicode) => commitHistory(unicode));
      }
      setProject((prev) => {
        const currentUpm = prev.metadata?.unitsPerEm || 1000;
        const defaultLsb = Math.round(50 * (currentUpm / 1000));
        const updatedGlyphs = { ...(prev.glyphs || {}) };
        unlockedChars.forEach((char) => {
          const unicode = char.codePointAt(0) || 0;
          if (!unicode || updatedGlyphs[unicode]?.locked) return;
          const existingGlyph = updatedGlyphs[unicode] || {
            unicode,
            char,
            name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
            contours: [],
            advanceWidth: currentUpm,
            lsb: defaultLsb,
          };

          const clonedRadical = regenerateContourIds(radicalContours);
          const isSelfGlyphLink =
            linkSource?.sourceType === 'glyph' && String(unicode) === linkSource.sourceId;

          let nextComponentRefs = existingGlyph.componentRefs;
          if (linkSource && !isSelfGlyphLink && linkSource.sourceContours.length > 0) {
            const ref = buildGlyphComponentRef(
              linkSource.sourceType,
              linkSource.sourceId,
              linkSource.sourceContours,
              clonedRadical,
              undefined,
              linkSource.preserveStrokeWidth,
              linkSource.initialTransform
            );
            nextComponentRefs = [...(existingGlyph.componentRefs || []), ref];
          }

          updatedGlyphs[unicode] = {
            ...existingGlyph,
            contours: [...(existingGlyph.contours || []), ...clonedRadical],
            ...(nextComponentRefs !== undefined ? { componentRefs: nextComponentRefs } : {}),
            pixelData: undefined,
            vectorContoursBackup: undefined,
            modified: true,
            updatedAt: Date.now(),
          };
        });
        const updatedProjectBase = { ...prev, glyphs: updatedGlyphs };
        const nextPixelSettings =
          prev.pixelFontSettings?.isPixelFontProject && countFilledPixelGlyphs(updatedProjectBase) === 0
            ? { ...prev.pixelFontSettings, isPixelFontProject: false }
            : prev.pixelFontSettings;
        return {
          ...updatedProjectBase,
          ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
          updatedAt: Date.now(),
        };
      });
      if (skippedCount > 0) {
        onShowToast(
          `${unlockedChars.length}文字に部首パーツを一括挿入しました（ロック中の${skippedCount}文字をスキップ）`,
          'info'
        );
      } else {
        onShowToast(
          linkSource
            ? `${unlockedChars.length}文字に部首パーツをリンク一括配置しました`
            : `${unlockedChars.length}文字の字形に部首パーツを一括挿入しました`,
          'success'
        );
      }
    },
    [latestProjectRef, commitHistory, commitBatchHistory, setProject, onShowToast]
  );

  return useMemo(
    () => ({
      clipboard,
      clipboardContours,
      clipboardKind,
      setClipboardContours,
      handleSimplifyCurrentGlyph,
      handleAutoSpaceCurrentGlyph,
      handleClearGlyph,
      handleOptimizeGlyph,
      handleCopyGlyph,
      handlePasteGlyph,
      handleCopySelectedContours,
      handlePasteClipboardContours,
      handleDuplicateAsSmallKana,
      handleGenerateDakutenTarget,
      handleCopyFromChar,
      handleInsertRadical,
      handleBatchInsertRadical,
    }),
    [
      clipboard,
      clipboardContours,
      clipboardKind,
      setClipboardContours,
      handleSimplifyCurrentGlyph,
      handleAutoSpaceCurrentGlyph,
      handleClearGlyph,
      handleOptimizeGlyph,
      handleCopyGlyph,
      handlePasteGlyph,
      handleCopySelectedContours,
      handlePasteClipboardContours,
      handleDuplicateAsSmallKana,
      handleGenerateDakutenTarget,
      handleCopyFromChar,
      handleInsertRadical,
      handleBatchInsertRadical,
    ]
  );
}
