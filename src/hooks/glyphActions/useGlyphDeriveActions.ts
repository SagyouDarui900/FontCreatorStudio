import React, { useCallback, useRef, useEffect } from 'react';
import {
  FontProject,
  GlyphComponentRef,
  GlyphData,
  PathContour,
  RadicalLinkSource,
  ToolMode,
} from '../../types';
import { createSmallKanaContours, contoursHaveFiniteCoordinates, getContoursBoundingBox } from '../../utils/path';
import { cloneContours, resolveSourceContours, synthesizeDakutenContours } from '../../utils/dakutenHelper';
import { computeLsbFromContours, countFilledPixelGlyphs } from '../../utils/glyphCompletion';
import { buildGlyphComponentRef } from '../../utils/componentRefs';
import { KANA_PAIRS } from '../../data/unicodeTables';
import { requestConfirm } from '../../components/modals/ConfirmDialog';
import { safeFromCodePoint } from '../../utils/font/compilerHelpers';
import { regenerateContourIds } from './clipboardUtils';

interface UseGlyphDeriveActionsOptions {
  latestProjectRef: React.MutableRefObject<FontProject>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  selectedChar: string;
  setSelectedUnicode: (unicode: number) => void;
  setSelectedChar: (char: string) => void;
  onSelectGlyph?: (unicode: number, char?: string) => void;
  activeIvsKey: string | null;
  currentGlyph: GlyphData;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  commitHistory: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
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

export function useGlyphDeriveActions({
  latestProjectRef,
  setProject,
  selectedUnicode,
  selectedChar,
  setSelectedUnicode,
  setSelectedChar,
  onSelectGlyph,
  activeIvsKey,
  currentGlyph,
  currentGlyphRef,
  commitHistory,
  commitBatchHistory,
  setToolMode,
  onShowToast,
  handleUpdateContours,
}: UseGlyphDeriveActionsOptions) {
  const selectInsertedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (selectInsertedTimerRef.current !== null) {
        clearTimeout(selectInsertedTimerRef.current);
        selectInsertedTimerRef.current = null;
      }
    };
  }, []);

  // Duplicate Normal Kana to Small Kana automatically.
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
  const handleGenerateDakutenTarget = useCallback(
    async (targetChar: string, isHandakuten?: boolean, sourceChar?: string) => {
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

  return {
    handleDuplicateAsSmallKana,
    handleGenerateDakutenTarget,
    handleCopyFromChar,
    handleInsertRadical,
    handleBatchInsertRadical,
  };
}
