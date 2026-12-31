import React, { useMemo, useCallback, useRef } from 'react';
import { FontProject, GlyphData, PathContour } from '../../../types';
import { balanceProjectGlyphMargins } from '../../../utils/font';
import { DEFAULT_ASCENDER, DEFAULT_DESCENDER, DEFAULT_UPM } from '../../../utils/font/constants';
import { pixelGridToContours, normalizePixelGrid } from '../../../utils/pixelFontUtils';
import { getContoursBoundingBox } from '../../../utils/path';
import { commitChangedGlyphHistory } from '../../../utils/historyHelper';
import { transformGlyphContours } from '../previewUtils';
import { clampAdjustOffset, resolvePreviewAdvanceWidth } from './previewProjectUtils';

export interface UseTestPreviewGlyphAdjustOptions {
  project: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onClose?: () => void;
  onSelectGlyphForEdit?: (unicode: number) => void;
  commitHistory?: (unicode?: number) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'error') => void;
  selectedCharInfo: { char: string; unicode: number; lineIndex: number; charIndex: number } | null;
  adjustDx: number;
  setAdjustDx: React.Dispatch<React.SetStateAction<number>>;
  adjustDy: number;
  setAdjustDy: React.Dispatch<React.SetStateAction<number>>;
  adjustScaleX: number;
  setAdjustScaleX: React.Dispatch<React.SetStateAction<number>>;
  adjustScaleY: number;
  setAdjustScaleY: React.Dispatch<React.SetStateAction<number>>;
  clearAdjustDraft: (unicode: number) => void;
}

export function useTestPreviewGlyphAdjust({
  project,
  setProject,
  onClose,
  onSelectGlyphForEdit,
  commitHistory,
  onShowToast,
  selectedCharInfo,
  adjustDx,
  setAdjustDx,
  adjustDy,
  setAdjustDy,
  adjustScaleX,
  setAdjustScaleX,
  adjustScaleY,
  setAdjustScaleY,
  clearAdjustDraft,
}: UseTestPreviewGlyphAdjustOptions) {
  // Per-glyph cache for the pixel-grid -> contour conversion (M13).
  // resolveGlyphPreviewContours used to rebuild the contours on every
  // call, so a repeated character in the preview text paid the conversion
  // once per occurrence per render. The entry is valid only while the
  // glyph object and every conversion input (UPM, ascender, descender,
  // advance width, dot shape, merge setting) are unchanged; a glyph edit
  // replaces the glyph object, so the entry is dropped.
  const previewContoursCacheRef = useRef(
    new Map<number, { glyph: GlyphData; sig: string; contours: PathContour[] }>()
  );

  // Derive effective contours including pixel-only glyphs for metrics & preview
  const resolveGlyphPreviewContours = useCallback(
    (g: GlyphData | undefined | null): PathContour[] => {
      if (!g) return [];
      if (g.contours && g.contours.length > 0) return g.contours;
      if (g.pixelData?.data && g.pixelData.width && g.pixelData.height) {
        const pGrid = normalizePixelGrid(g.pixelData.data);
        if (pGrid.some((v) => v === 1)) {
          const upm = project.metadata.unitsPerEm || DEFAULT_UPM;
          const advWidth = resolvePreviewAdvanceWidth(g, upm);
          const dotShape = g.pixelData.shape || project.pixelFontSettings?.dotShape || 'square';
          const mergeContours = project.pixelFontSettings?.mergeContours !== false;
          const sig = [
            upm,
            project.metadata.ascender || DEFAULT_ASCENDER,
            project.metadata.descender || DEFAULT_DESCENDER,
            advWidth,
            dotShape,
            mergeContours,
          ].join('|');
          const cached = previewContoursCacheRef.current.get(g.unicode);
          if (cached && cached.glyph === g && cached.sig === sig) {
            return cached.contours;
          }
          const contours = pixelGridToContours(
            pGrid,
            g.pixelData.width,
            g.pixelData.height,
            upm,
            project.metadata.ascender || DEFAULT_ASCENDER,
            project.metadata.descender || DEFAULT_DESCENDER,
            advWidth,
            dotShape,
            mergeContours
          );
          previewContoursCacheRef.current.set(g.unicode, { glyph: g, sig, contours });
          return contours;
        }
      }
      return [];
    },
    [
      project.metadata.unitsPerEm,
      project.metadata.ascender,
      project.metadata.descender,
      project.pixelFontSettings?.dotShape,
      project.pixelFontSettings?.mergeContours,
    ]
  );

  // Handle batch centering all glyphs in project
  const handleBatchCenterAll = () => {
    if (!setProject) return;
    const { project: updatedProj, modifiedCount } = balanceProjectGlyphMargins(project);
    if (modifiedCount === 0) {
      onShowToast?.('整列が必要な文字はありませんでした', 'info');
      return;
    }
    // Register history for every glyph the batch changed before
    // applying, so each one can be undone individually.
    commitChangedGlyphHistory(project, updatedProj, (unicode) => commitHistory?.(unicode));
    setProject(updatedProj);
    if (onShowToast) {
      onShowToast(`${modifiedCount} 文字の左右余白を中央に整列しました`, 'success');
    }
  };

  // Per-character cache for glyph metrics (M13).
  const glyphMetricCacheRef = useRef(
    new Map<
      string,
      {
        glyph: GlyphData | undefined;
        upm: number;
        metric: {
          char: string;
          unicode: number;
          adv: number;
          lsb: number;
          rsb: number;
          diff: number;
          zeroWidth: boolean;
        } | null;
      }
    >()
  );

  // Helper to get glyph metric info (L39).
  const getGlyphMetric = useCallback(
    (char: string) => {
      const code = char.codePointAt(0) ?? 0;
      const g = project.glyphs[code];
      const upm = project.metadata.unitsPerEm || DEFAULT_UPM;
      const cached = glyphMetricCacheRef.current.get(char);
      if (cached && cached.glyph === g && cached.upm === upm) {
        return cached.metric;
      }
      const contours = resolveGlyphPreviewContours(g);
      if (!g || contours.length === 0) {
        glyphMetricCacheRef.current.set(char, { glyph: g, upm, metric: null });
        return null;
      }
      const bbox = getContoursBoundingBox(contours);
      const adv = resolvePreviewAdvanceWidth(g, upm);
      const lsb = Math.round(bbox.minX);
      const rsb = Math.round(adv - bbox.maxX);
      const diff = lsb - rsb;
      const metric = { char, unicode: code, adv, lsb, rsb, diff, zeroWidth: bbox.width <= 0 };
      glyphMetricCacheRef.current.set(char, { glyph: g, upm, metric });
      return metric;
    },
    [project.glyphs, project.metadata.unitsPerEm, resolveGlyphPreviewContours]
  );

  // Apply vector transform directly to glyph contour in project
  const handleApplyTransformToGlyph = () => {
    if (!selectedCharInfo || !setProject) return;
    const unicode = selectedCharInfo.unicode;
    const g = project.glyphs[unicode];
    if (!g) {
      onShowToast?.(`「${selectedCharInfo.char}」のグリフデータが見つかりません`, 'info');
      return;
    }
    if (g.locked) {
      onShowToast?.(`「${selectedCharInfo.char}」はロックされているため変更できません`, 'error');
      return;
    }
    if (!g.contours || g.contours.length === 0) {
      const isPixelOnly = Boolean(g.pixelData?.data && g.pixelData.data.some((p) => p === 1));
      onShowToast?.(
        isPixelOnly
          ? `「${selectedCharInfo.char}」はドット絵グリフのためドットスタジオまたはメイン編集で調整してください`
          : `「${selectedCharInfo.char}」の輪郭データが見つかりません`,
        'info'
      );
      return;
    }

    const scaleXMult = adjustScaleX / 100;
    const scaleYMult = adjustScaleY / 100;

    const transformedContours = transformGlyphContours(
      g.contours,
      adjustDx,
      adjustDy,
      scaleXMult,
      scaleYMult
    );

    const newBbox = getContoursBoundingBox(transformedContours);
    const newLsb = Math.round(newBbox.minX);

    commitHistory?.(unicode);
    setProject((prev) => {
      const prevG = prev.glyphs[unicode];
      if (!prevG) return prev;
      return {
        ...prev,
        updatedAt: Date.now(),
        glyphs: {
          ...prev.glyphs,
          [unicode]: {
            ...prevG,
            contours: transformedContours,
            lsb: newLsb,
            modified: true,
            updatedAt: Date.now(),
          },
        },
      };
    });

    if (onShowToast) {
      onShowToast(
        `「${selectedCharInfo.char}」のグリフ輪郭（位置 X:${adjustDx}, Y:${adjustDy}, 拡縮 ${adjustScaleX}%×${adjustScaleY}%）を永続保存しました`,
        'success'
      );
    }

    // The saved adjustment is now the glyph data; drop the draft so
    // re-selecting the character starts from the saved state (M3).
    clearAdjustDraft(unicode);
    setAdjustDx(0);
    setAdjustDy(0);
    setAdjustScaleX(100);
    setAdjustScaleY(100);
  };

  const handleJumpToMainEditor = () => {
    if (!selectedCharInfo) return;
    if (onSelectGlyphForEdit) {
      onSelectGlyphForEdit(selectedCharInfo.unicode);
    } else if (onClose) {
      onClose();
    }
  };

  // Center selected character in EM Box (M5).
  const handleAutoCenterGlyph = () => {
    if (!selectedCharInfo || !setProject) return;
    const unicode = selectedCharInfo.unicode;
    const g = project.glyphs[unicode];
    if (!g) return;
    if (g.locked) {
      onShowToast?.(`「${selectedCharInfo.char}」はロックされているため変更できません`, 'error');
      return;
    }
    const contours = resolveGlyphPreviewContours(g);
    if (contours.length === 0) {
      onShowToast?.(`「${selectedCharInfo.char}」の輪郭データが見つかりません`, 'info');
      return;
    }
    const bbox = getContoursBoundingBox(contours);
    if (bbox.width <= 0 || bbox.height <= 0) return;

    const upm = project.metadata.unitsPerEm || DEFAULT_UPM;
    const adv = resolvePreviewAdvanceWidth(g, upm);
    const targetLsb = (adv - bbox.width) / 2;
    const deltaX = clampAdjustOffset(Math.round(targetLsb - bbox.minX));
    const deltaY = clampAdjustOffset(Math.round(bbox.centerY - upm / 2));

    setAdjustDx(deltaX);
    setAdjustDy(deltaY);
    const isPixelOnly = !g.contours || g.contours.length === 0;
    if (onShowToast) {
      onShowToast(
        isPixelOnly
          ? `「${selectedCharInfo.char}」をEM枠中央に自動配置しました。プレビューに反映しましたが、ドット絵グリフのためここから保存できません。`
          : `「${selectedCharInfo.char}」をEM枠中央に自動配置しました。プレビューに反映しました。保存すると確定します。`,
        'info'
      );
    }
  };

  // Live SVG Preview calculation for active selected character
  const activeGlyph = selectedCharInfo ? project.glyphs[selectedCharInfo.unicode] : null;
  const activeGlyphContours = useMemo(
    () => resolveGlyphPreviewContours(activeGlyph),
    [activeGlyph, resolveGlyphPreviewContours]
  );
  const isPixelOnlyActiveGlyph = Boolean(
    activeGlyph &&
      (!activeGlyph.contours || activeGlyph.contours.length === 0) &&
      activeGlyphContours.length > 0
  );
  const livePreviewContours = useMemo(() => {
    if (activeGlyphContours.length === 0) return [];
    if (adjustDx === 0 && adjustDy === 0 && adjustScaleX === 100 && adjustScaleY === 100) {
      return activeGlyphContours;
    }
    return transformGlyphContours(
      activeGlyphContours,
      adjustDx,
      adjustDy,
      adjustScaleX / 100,
      adjustScaleY / 100
    );
  }, [activeGlyphContours, adjustDx, adjustDy, adjustScaleX, adjustScaleY]);

  // All available glyph entries in project for dropdown selection.
  // Blank glyphs are included (M12): a space has no visible shape, but
  // its advance width still needs adjusting, so it must be selectable.
  const glyphEntries = useMemo(() => {
    return Object.keys(project.glyphs)
      .map((codeStr) => {
        const u = Number(codeStr);
        const g = project.glyphs[u];
        const ch = g?.char || String.fromCodePoint(u);
        return { unicode: u, char: ch, name: g?.name || ch };
      })
      .filter((item) => item.char && item.char.length > 0);
  }, [project.glyphs]);

  return {
    handleBatchCenterAll,
    getGlyphMetric,
    handleApplyTransformToGlyph,
    handleJumpToMainEditor,
    handleAutoCenterGlyph,
    activeGlyph,
    activeGlyphContours,
    isPixelOnlyActiveGlyph,
    livePreviewContours,
    glyphEntries,
  };
}
