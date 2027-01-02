import { useCallback, useEffect, useMemo } from 'react';
import { FontProject } from '../../../types';
import {
  DAKUTEN_MAPPINGS,
  DakutenStyle,
  HandakutenStyle,
  batchSynthesizeDakuten,
  synthesizeDakutenContours,
} from '../../../utils/dakutenHelper';
import { isGlyphCompleted, resolveSourceContours } from '../../../utils/glyphCompletion';
import { contoursToSvgPath, getContoursBoundingBox } from '../../../utils/path';
import { DakutenPreviewMeta, DakutenSourceItem, KanaScope } from '../types';
import {
  HistoryCommitHandlers,
  SynthesisNotify,
  commitSynthesisBatch,
  matchesKanaScope,
} from './synthesisUtils';

interface UseDakutenSynthesisParams extends HistoryCommitHandlers {
  project: FontProject;
  unitsPerEm: number;
  dakuScope: KanaScope;
  dakuStyle: DakutenStyle;
  setDakuStyle: (style: DakutenStyle) => void;
  handakuStyle: HandakutenStyle;
  setHandakuStyle: (style: HandakutenStyle) => void;
  dakuOffsetX: number;
  dakuOffsetY: number;
  dakuBaseOffsetX: number;
  dakuScale: number;
  dakuOverwrite: boolean;
  dakuLinkComponentRef: boolean;
  dakuPreviewChar: string;
  setDakuPreviewChar: (char: string) => void;
  dakuPreviewKind: 'daku' | 'handaku';
  setDakuPreviewKind: (kind: 'daku' | 'handaku') => void;
  isExecuting: boolean;
  setIsExecuting: (val: boolean) => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: SynthesisNotify;
  onClose: () => void;
}

export function useDakutenSynthesis({
  project,
  unitsPerEm,
  dakuScope,
  dakuStyle,
  setDakuStyle,
  handakuStyle,
  setHandakuStyle,
  dakuOffsetX,
  dakuOffsetY,
  dakuBaseOffsetX,
  dakuScale,
  dakuOverwrite,
  dakuLinkComponentRef,
  dakuPreviewChar,
  setDakuPreviewChar,
  dakuPreviewKind,
  setDakuPreviewKind,
  isExecuting,
  setIsExecuting,
  commitAtomicBatch,
  commitBatchHistory,
  commitHistory,
  updateProject,
  onMetricsChanged,
  notify,
  onClose,
}: UseDakutenSynthesisParams) {
  const availableDakutenSources = useMemo<DakutenSourceItem[]>(() => {
    return Object.entries(DAKUTEN_MAPPINGS)
      .filter(([, info]) => info.type === 'seion')
      .map(([char, info]) => {
        const code = char.codePointAt(0) || 0;
        const glyph = project.glyphs[code];
        const hasContours = isGlyphCompleted(glyph);
        return {
          char,
          code,
          daku: info.daku,
          handaku: info.handaku,
          hasContours,
        };
      })
      .filter((item) => matchesKanaScope(item.code, dakuScope));
  }, [project.glyphs, dakuScope]);

  useEffect(() => {
    const info = DAKUTEN_MAPPINGS[dakuPreviewChar];
    if (!info) return;
    if (dakuPreviewKind === 'handaku' && !info.handaku && info.daku) {
      setDakuPreviewKind('daku');
    } else if (dakuPreviewKind === 'daku' && !info.daku && info.handaku) {
      setDakuPreviewKind('handaku');
    }
  }, [dakuPreviewChar, dakuPreviewKind, setDakuPreviewKind]);

  const handleSelectDakuStyle = useCallback(
    (style: DakutenStyle) => {
      setDakuStyle(style);
      setDakuPreviewKind('daku');
    },
    [setDakuStyle, setDakuPreviewKind]
  );

  const handleSelectHandakuStyle = useCallback(
    (style: HandakutenStyle) => {
      setHandakuStyle(style);
      setDakuPreviewKind('handaku');
      const currentInfo = DAKUTEN_MAPPINGS[dakuPreviewChar];
      if (!currentInfo?.handaku) {
        const drawnHandaku = availableDakutenSources.find((s) => s.handaku && s.hasContours);
        const anyHandaku = availableDakutenSources.find((s) => s.handaku);
        if (drawnHandaku) {
          setDakuPreviewChar(drawnHandaku.char);
        } else if (anyHandaku) {
          setDakuPreviewChar(anyHandaku.char);
        }
      }
    },
    [availableDakutenSources, dakuPreviewChar, setHandakuStyle, setDakuPreviewKind, setDakuPreviewChar]
  );

  const { dakutenPreviewSvgPath, dakutenPreviewMeta } = useMemo<{
    dakutenPreviewSvgPath: string;
    dakutenPreviewMeta: DakutenPreviewMeta | null;
  }>(() => {
    const code = dakuPreviewChar.codePointAt(0);
    if (!code) return { dakutenPreviewSvgPath: '', dakutenPreviewMeta: null };
    const glyph = project.glyphs[code];
    const baseContours = glyph
      ? resolveSourceContours(
          glyph,
          unitsPerEm,
          project.metadata?.ascender,
          project.metadata?.descender,
          project.pixelFontSettings
        )
      : [];
    if (baseContours.length === 0) return { dakutenPreviewSvgPath: '', dakutenPreviewMeta: null };

    const info = DAKUTEN_MAPPINGS[dakuPreviewChar];
    const isHandaku = Boolean(
      info?.handaku && (dakuPreviewKind === 'handaku' || !info?.daku)
    );
    const targetChar = isHandaku ? info?.handaku : info?.daku;
    const targetCode = targetChar?.codePointAt(0);
    const existingTarget = targetCode ? project.glyphs[targetCode] : undefined;

    const standaloneCode = isHandaku ? 0x309c : 0x309b;
    const standaloneGlyph = project.glyphs[standaloneCode];
    const standaloneAccent = standaloneGlyph
      ? resolveSourceContours(
          standaloneGlyph,
          unitsPerEm,
          project.metadata?.ascender,
          project.metadata?.descender,
          project.pixelFontSettings
        )
      : [];

    const synthesized = synthesizeDakutenContours(baseContours, isHandaku, {
      offsetX: dakuOffsetX,
      offsetY: dakuOffsetY,
      baseOffsetX: dakuBaseOffsetX,
      scale: dakuScale,
      dakuStyle,
      handakuStyle,
      unitsPerEm,
      standaloneAccentContours: standaloneAccent.length > 0 ? standaloneAccent : undefined,
    });

    const combinedBbox = getContoursBoundingBox(synthesized);
    const lsb = Number.isFinite(combinedBbox.minX) ? Math.round(combinedBbox.minX) : 0;
    const baseAdvance = glyph?.advanceWidth || existingTarget?.advanceWidth || unitsPerEm;
    const rightMargin = Math.max(0, Math.min(Math.max(0, lsb), Math.round(unitsPerEm * 0.05)));
    const previewAdvance = Math.max(baseAdvance, Math.round(combinedBbox.maxX + rightMargin));

    const overflowsUpm =
      combinedBbox.minX < 0 ||
      combinedBbox.maxX > unitsPerEm ||
      combinedBbox.minY < 0 ||
      combinedBbox.maxY > unitsPerEm;

    return {
      dakutenPreviewSvgPath: contoursToSvgPath(synthesized),
      dakutenPreviewMeta: {
        overflowsUpm,
        advanceWidened: previewAdvance > baseAdvance,
        baseAdvance,
        previewAdvance,
        lsb,
        maxX: Math.round(combinedBbox.maxX),
      },
    };
  }, [
    dakuPreviewChar,
    dakuPreviewKind,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    unitsPerEm,
    dakuOffsetX,
    dakuOffsetY,
    dakuBaseOffsetX,
    dakuScale,
    dakuStyle,
    handakuStyle,
  ]);

  const { dakutenTargetCount, dakutenOverwriteCount, dakutenLockedCount } = useMemo(() => {
    let count = 0;
    let overwriteCount = 0;
    let lockedCount = 0;
    for (const item of availableDakutenSources) {
      if (!item.hasContours) continue;
      for (const targetChar of [item.daku, item.handaku]) {
        if (!targetChar) continue;
        const targetCode = targetChar.codePointAt(0);
        if (!targetCode) continue;
        const existing = project.glyphs[targetCode];
        if (existing?.locked) {
          lockedCount++;
          continue;
        }
        const hasExisting = isGlyphCompleted(existing);
        if (!hasExisting || dakuOverwrite) {
          count++;
          if (hasExisting && dakuOverwrite) overwriteCount++;
        }
      }
    }
    return {
      dakutenTargetCount: count,
      dakutenOverwriteCount: overwriteCount,
      dakutenLockedCount: lockedCount,
    };
  }, [availableDakutenSources, project.glyphs, dakuOverwrite]);

  const handleExecuteDakutenBatch = useCallback(() => {
    if (isExecuting) return;
    setIsExecuting(true);
    let succeeded = false;
    try {
      const { updatedGlyphs, generatedCount, linkedCount } = batchSynthesizeDakuten(project.glyphs, {
        scope: dakuScope,
        overwriteExisting: dakuOverwrite,
        dakuStyle,
        handakuStyle,
        offsetX: dakuOffsetX,
        offsetY: dakuOffsetY,
        baseOffsetX: dakuBaseOffsetX,
        scale: dakuScale,
        unitsPerEm,
        ascender: project.metadata?.ascender,
        descender: project.metadata?.descender,
        pixelFontSettings: project.pixelFontSettings,
        linkComponentRef: dakuLinkComponentRef,
      });

      if (generatedCount === 0) {
        let drawnParentCount = 0;
        let lockedCount = 0;
        let existingCount = 0;
        for (const item of availableDakutenSources) {
          if (!item.hasContours) continue;
          drawnParentCount++;
          for (const targetChar of [item.daku, item.handaku]) {
            if (!targetChar) continue;
            const targetCode = targetChar.codePointAt(0);
            if (!targetCode) continue;
            const target = project.glyphs[targetCode];
            if (target?.locked) {
              lockedCount++;
            } else if (isGlyphCompleted(target) && !dakuOverwrite) {
              existingCount++;
            }
          }
        }
        const reasons: string[] = [];
        if (drawnParentCount === 0) reasons.push('作図済みの親文字がありません');
        if (existingCount > 0) reasons.push(`生成先が作成済み: ${existingCount}字`);
        if (lockedCount > 0) reasons.push(`生成先がロック中: ${lockedCount}字`);
        notify(
          reasons.length > 0
            ? `合成できる文字がありません（${reasons.join('、')}）`
            : '合成対象の親文字（清音）が未作成、または生成先が既に作成済/ロック中です',
          'warning'
        );
        return;
      }

      const changedUnicodes = Object.entries(updatedGlyphs)
        .filter(([key, glyph]) => project.glyphs[Number(key)] !== glyph)
        .map(([key]) => Number(key));

      const hasUndo = commitSynthesisBatch({
        changedUnicodes,
        updatedGlyphs,
        label: 'glyph-synthesis-dakuten',
        warnMessage:
          'GlyphSynthesis: commitHistory が渡されていないため、濁点の一括合成の Undo 履歴が登録されません',
        commitAtomicBatch,
        commitBatchHistory,
        commitHistory,
        updateProject,
        onMetricsChanged,
      });

      notify(
        `濁音・半濁音 ${generatedCount} 文字を一括自動合成しました！${
          linkedCount > 0 ? `（${linkedCount}字を部品リンク配置）` : ''
        }${hasUndo ? '' : '（履歴が利用できないため Undo できません）'}`,
        'success'
      );
      succeeded = true;
    } catch (error) {
      notify(
        `濁音・半濁音の一括合成に失敗しました: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'error'
      );
    } finally {
      setIsExecuting(false);
    }
    if (succeeded) onClose();
  }, [
    availableDakutenSources,
    commitAtomicBatch,
    commitBatchHistory,
    commitHistory,
    dakuLinkComponentRef,
    dakuOffsetX,
    dakuOffsetY,
    dakuBaseOffsetX,
    dakuOverwrite,
    dakuScale,
    dakuScope,
    dakuStyle,
    handakuStyle,
    isExecuting,
    notify,
    onClose,
    onMetricsChanged,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    setIsExecuting,
    unitsPerEm,
    updateProject,
  ]);

  return {
    availableDakutenSources,
    dakutenPreviewSvgPath,
    dakutenPreviewMeta,
    dakutenTargetCount,
    dakutenOverwriteCount,
    dakutenLockedCount,
    handleSelectDakuStyle,
    handleSelectHandakuStyle,
    handleExecuteDakutenBatch,
  };
}
