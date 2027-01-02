import { useCallback, useRef } from 'react';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import type { KangxiRadicalFullEntry } from '../../data/kangxi214Radicals';
import { findKangxiRadicalByChar } from '../../data/kanjiRadicalDatabase';
import { CustomPart, PathContour, RadicalPlacement } from '../../types';
import {
  compensateAnisotropicStrokeWidth,
  generateId,
  scaleContoursBetweenUpm,
  transformContoursForPlacement,
} from '../../utils/path';
import { computeComponentRefTransform } from '../../utils/componentRefs';
import {
  FontStyleOption,
  getOrExtractRadicalContours,
} from '../../utils/radicalExtractor';
import type { BatchModalTarget } from './useRadicalsDrawerController';
import type { DrawerTab, RadicalsDrawerProps } from './index';

interface UseRadicalsPlacementActionsParams {
  activeTab: DrawerTab;
  customParts: CustomPart[];
  placement: RadicalPlacement;
  linkAsComponent: boolean;
  preserveStrokeWidth: boolean;
  selectedFontStyle: FontStyleOption;
  baselineY: number;
  unitsPerEm: number | undefined;
  onInsertRadical: RadicalsDrawerProps['onInsertRadical'];
  showNotice: (msg: string) => void;
  setBatchModalTarget: (target: BatchModalTarget | null) => void;
  setExtractingKangxiNum: (num: number | null) => void;
}

export function useRadicalsPlacementActions({
  activeTab,
  customParts,
  placement,
  linkAsComponent,
  preserveStrokeWidth,
  selectedFontStyle,
  baselineY,
  unitsPerEm,
  onInsertRadical,
  showNotice,
  setBatchModalTarget,
  setExtractingKangxiNum,
}: UseRadicalsPlacementActionsParams) {
  // Insert helper with placement
  const handleInsertWithPlacement = useCallback(
    (
      rawContours: PathContour[],
      partName?: string,
      defaultCategory?: string,
      linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string },
      options?: { sourceSpace?: 'studio' | 'project' }
    ) => {
      if (!rawContours || rawContours.length === 0) {
        showNotice('挿入する輪郭データがありません');
        return;
      }
      const clonedContours: PathContour[] = rawContours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      }));

      const workingContours =
        options?.sourceSpace === 'studio'
          ? scaleContoursBetweenUpm(clonedContours, 1000, unitsPerEm)
          : clonedContours;

      const shouldLink = Boolean(linkAsComponent && linkMeta);
      let positioned: PathContour[];
      let initialTransform:
        | { offset: { x: number; y: number }; scale: { x: number; y: number } }
        | undefined;

      if (preserveStrokeWidth && shouldLink) {
        const fittedUncompensated = transformContoursForPlacement(
          workingContours,
          placement,
          defaultCategory,
          { baselineY, unitsPerEm, fitPlacementBox: true }
        );
        initialTransform = computeComponentRefTransform(rawContours, fittedUncompensated);
        positioned = compensateAnisotropicStrokeWidth(
          fittedUncompensated,
          initialTransform.scale.x,
          initialTransform.scale.y,
          {
            referenceHalfStroke:
              32 *
              (options?.sourceSpace === 'studio'
                ? 1
                : (unitsPerEm && unitsPerEm > 0 ? unitsPerEm : 1000) / 1000),
          }
        );
      } else {
        positioned = transformContoursForPlacement(workingContours, placement, defaultCategory, {
          baselineY,
          unitsPerEm,
          preserveStrokeWidth,
        });
      }

      const linkSource = shouldLink && linkMeta
        ? {
            sourceType: linkMeta.sourceType,
            sourceId: linkMeta.sourceId,
            sourceContours: rawContours,
            name: partName,
            ...(preserveStrokeWidth ? { preserveStrokeWidth: true } : {}),
            ...(initialTransform ? { initialTransform } : {}),
          }
        : undefined;
      onInsertRadical(positioned, linkSource);
      showNotice(
        linkSource
          ? `「${partName || '部品'}」をリンク配置しました`
          : partName
            ? `「${partName}」をキャンバスに挿入しました`
            : '部首をキャンバスに挿入しました'
      );
    },
    [unitsPerEm, placement, baselineY, linkAsComponent, preserveStrokeWidth, onInsertRadical, showNotice]
  );

  const handleInsertCustomPart = useCallback(
    (
      contours: PathContour[],
      name?: string,
      category?: string,
      linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string }
    ) => {
      handleInsertWithPlacement(contours, name, category, linkMeta, { sourceSpace: 'studio' });
    },
    [handleInsertWithPlacement]
  );

  const resolveBatchPlacement = useCallback(
    (category?: string): RadicalPlacement => {
      if (placement !== 'auto') return placement;
      if (
        category === 'hen' ||
        category === 'tsukuri' ||
        category === 'kanmuri' ||
        category === 'ashi' ||
        category === 'tare' ||
        category === 'nyo' ||
        category === 'kamae'
      ) {
        return category;
      }
      return 'hen';
    },
    [placement]
  );

  const insertingPresetRef = useRef(false);

  // High-fidelity insertion for preset radicals using vector cache
  const handleInsertPresetRadical = async (radical: (typeof KANJI_RADICALS)[0]) => {
    if (insertingPresetRef.current) return;
    insertingPresetRef.current = true;
    try {
      const contours = await getOrExtractRadicalContours(
        radical.char || radical.name,
        'full',
        selectedFontStyle.fontFamily,
        selectedFontStyle.fontWeight,
        baselineY,
        unitsPerEm
      );
      if (contours && contours.length > 0) {
        handleInsertWithPlacement(contours, `${radical.name} (${selectedFontStyle.label})`, radical.category);
        return;
      }
      handleInsertWithPlacement(
        scaleContoursBetweenUpm(radical.contours, 1000, unitsPerEm),
        radical.name,
        radical.category
      );
    } catch (e) {
      console.error('Preset extraction error:', e);
      handleInsertWithPlacement(
        scaleContoursBetweenUpm(radical.contours, 1000, unitsPerEm),
        radical.name,
        radical.category
      );
    } finally {
      insertingPresetRef.current = false;
    }
  };

  const handleOpenBatchModalForPreset = useCallback(
    async (radical: (typeof KANJI_RADICALS)[0]) => {
      let contours = scaleContoursBetweenUpm(radical.contours, 1000, unitsPerEm);
      try {
        const extracted = await getOrExtractRadicalContours(
          radical.char || radical.name,
          'full',
          selectedFontStyle.fontFamily,
          selectedFontStyle.fontWeight,
          baselineY,
          unitsPerEm
        );
        if (extracted && extracted.length > 0) {
          contours = extracted;
        }
      } catch {
        // fallback to preset contours
      }
      const kangxiMatch = findKangxiRadicalByChar(radical.char);
      const kanjiList = kangxiMatch?.kanjiList || [];
      setBatchModalTarget({
        radicalName: radical.name,
        sourceContours: contours,
        defaultKanjiList: kanjiList,
        defaultPlacement: resolveBatchPlacement(radical.category),
      });
    },
    [selectedFontStyle, baselineY, unitsPerEm, resolveBatchPlacement, setBatchModalTarget]
  );

  const handleOpenBatchModalForKangxi = useCallback(
    async (item: KangxiRadicalFullEntry) => {
      const charToUse = item.altChars?.[0] || item.char;
      const matchedPreset = KANJI_RADICALS.find(
        (r) => r.char === charToUse || r.char === item.char || r.name.startsWith(item.name)
      );
      let contours: PathContour[] = [];
      try {
        setExtractingKangxiNum(item.number);
        const extracted = await getOrExtractRadicalContours(
          charToUse,
          'full',
          selectedFontStyle.fontFamily,
          selectedFontStyle.fontWeight,
          baselineY,
          unitsPerEm
        );
        if (extracted && extracted.length > 0) {
          contours = extracted;
        }
      } catch {
        // fallback below
      } finally {
        setExtractingKangxiNum(null);
      }
      if (contours.length === 0 && matchedPreset && matchedPreset.contours.length > 0) {
        contours = scaleContoursBetweenUpm(matchedPreset.contours, 1000, unitsPerEm);
      }
      if (!contours || contours.length === 0) {
        showNotice(`「${item.char}」の輪郭を取得できませんでした`);
        return;
      }
      setBatchModalTarget({
        radicalName: item.name,
        sourceContours: contours,
        defaultKanjiList: item.kanjiList || [],
        defaultPlacement: resolveBatchPlacement(item.category),
      });
    },
    [selectedFontStyle, baselineY, unitsPerEm, resolveBatchPlacement, showNotice, setBatchModalTarget, setExtractingKangxiNum]
  );

  const handleOpenBatchModalForCustomPart = useCallback(
    (part: CustomPart) => {
      if (!part.contours || part.contours.length === 0) {
        showNotice(`「${part.name}」には輪郭が未登録です`);
        return;
      }
      setBatchModalTarget({
        radicalName: part.name,
        sourceContours: scaleContoursBetweenUpm(part.contours, 1000, unitsPerEm),
        defaultKanjiList: [],
        defaultPlacement: resolveBatchPlacement(part.category),
      });
    },
    [resolveBatchPlacement, showNotice, unitsPerEm, setBatchModalTarget]
  );

  const handleOpenBatchInsert = useCallback(() => {
    if (activeTab === 'custom') {
      const customTarget = customParts.find((p) => p.contours && p.contours.length > 0);
      if (customTarget) {
        handleOpenBatchModalForCustomPart(customTarget);
        return;
      }
    }
    const firstRad = KANJI_RADICALS.find((r) => r.id === 'rad_kihen') || KANJI_RADICALS[0];
    handleOpenBatchModalForPreset(firstRad);
  }, [activeTab, customParts, handleOpenBatchModalForCustomPart, handleOpenBatchModalForPreset]);

  return {
    handleInsertWithPlacement,
    handleInsertCustomPart,
    handleInsertPresetRadical,
    handleOpenBatchModalForPreset,
    handleOpenBatchModalForKangxi,
    handleOpenBatchModalForCustomPart,
    handleOpenBatchInsert,
  };
}
