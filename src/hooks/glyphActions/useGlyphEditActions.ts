import React, { useCallback } from 'react';
import {
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
} from '../../types';
import { simplifyGlyphContours } from '../../utils/path';
import { countFilledPixelGlyphs } from '../../utils/glyphCompletion';
import { calculateOptimalSpacing, AutoSpacingPreset } from '../../utils/metricsHelper';
import { batchOptimizeProjectNodes } from '../../utils/quality/nodeOptimizer';
import { safeFromCodePoint } from '../../utils/font/compilerHelpers';

interface UseGlyphEditActionsOptions {
  project: FontProject;
  latestProjectRef: React.MutableRefObject<FontProject>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  selectedChar: string;
  setSelectedUnicode: (unicode: number) => void;
  setSelectedChar: (char: string) => void;
  onSelectGlyph?: (unicode: number, char?: string) => void;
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
    }
  ) => void;
}

export function useGlyphEditActions({
  project,
  latestProjectRef,
  setProject,
  selectedUnicode,
  selectedChar,
  setSelectedUnicode,
  setSelectedChar,
  onSelectGlyph,
  activeIvsKey,
  activeIvsVariant,
  currentGlyph,
  currentGlyphRef,
  commitHistory,
  onShowToast,
  handleUpdateContours,
}: UseGlyphEditActionsOptions) {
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

  // Optimize a single glyph's paths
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

  return {
    handleSimplifyCurrentGlyph,
    handleAutoSpaceCurrentGlyph,
    handleClearGlyph,
    handleOptimizeGlyph,
  };
}
