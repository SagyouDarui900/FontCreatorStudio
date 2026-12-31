import React from 'react';
import {
  CustomPart,
  FontProject,
  GlyphData,
  PartCategory,
  PathContour,
  RadicalLinkSource,
  RadicalPlacement,
} from '../../../../types';
import {
  generateId,
  scaleContoursBetweenUpm,
  transformContoursForPlacement,
} from '../../../../utils/path';
import { KANJI_RADICALS } from '../../../../data/kanjiRadicals';
import {
  FontStyleOption,
  getOrExtractRadicalContours,
} from '../../../../utils/radicalExtractor';
import { RadicalEntry } from '../../../../data/kanjiRadicalDatabase';
import { inferDominantPlacementForKanjiList } from '../../../../data/kanjiIds';
import { cloneContours, makeUniquePartName } from '../../../../utils/customParts';

export interface UseRadicalPlacementOpsProps {
  activePart: CustomPart | null;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  setSelectedPartId: (id: string) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  linkAsComponent: boolean;
  selectedChar: string;
  selectedUnicode: number;
  insertPlacement: RadicalPlacement;
  batchCharsInput: string;
  selectedBatchChars: string[];
  selectedFontStyle: FontStyleOption;
  setShowExtractModal: (val: boolean) => void;
  setLeftSidebarTab: (tab: 'presets' | 'kanji_db' | 'custom') => void;
  onInsertToCurrentGlyph: (contours: PathContour[], linkSource?: RadicalLinkSource) => void;
  onBatchInsertToGlyphs?: (contours: PathContour[], targetChars: string[], linkSource?: RadicalLinkSource) => void;
  onClose: () => void;
  project: FontProject;
  baselineY: number;
  unitsPerEm: number | undefined;
}

export function useRadicalPlacementOps({
  activePart,
  setParts,
  setSelectedPartId,
  notify,
  linkAsComponent,
  selectedChar,
  selectedUnicode,
  insertPlacement,
  batchCharsInput,
  selectedBatchChars,
  selectedFontStyle,
  setShowExtractModal,
  setLeftSidebarTab,
  onInsertToCurrentGlyph,
  onBatchInsertToGlyphs,
  onClose,
  project,
  baselineY,
  unitsPerEm,
}: UseRadicalPlacementOpsProps) {
  const handleExtractFromGlyph = (glyph: GlyphData) => {
    if (!glyph.contours || glyph.contours.length === 0) {
      notify(`「${glyph.char}」には描画データがありません`, 'warning');
      return;
    }
    const newId = generateId();
    const clonedContours: PathContour[] = scaleContoursBetweenUpm(
      glyph.contours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      })),
      unitsPerEm,
      1000
    );

    setParts((prev) => {
      const newPart: CustomPart = {
        id: newId,
        name: makeUniquePartName(
          `パーツ_${glyph.char || glyph.name}`,
          prev.map((p) => p.name)
        ),
        category: 'other',
        description: `文字「${glyph.char}」から取り込んだ作字パーツ`,
        contours: clonedContours,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      return [newPart, ...prev];
    });
    setSelectedPartId(newId);
    setShowExtractModal(false);
    notify(`文字「${glyph.char}」からパーツを作成しました`, 'success');
  };

  const handleInsertToGlyph = (closeAfter: boolean = false) => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) {
      notify('パーツに輪郭データがありません', 'warning');
      return;
    }
    const cloned: PathContour[] = scaleContoursBetweenUpm(
      activePart.contours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      })),
      1000,
      unitsPerEm
    );

    const positioned = transformContoursForPlacement(cloned, insertPlacement, activePart.category, { baselineY, unitsPerEm });
    const linkSource: RadicalLinkSource | undefined = linkAsComponent
      ? {
          sourceType: 'customPart',
          sourceId: activePart.id,
          sourceContours: activePart.contours,
          name: activePart.name,
        }
      : undefined;
    onInsertToCurrentGlyph(positioned, linkSource);
    notify(
      linkSource
        ? `「${activePart.name}」を「${selectedChar}」にリンク配置しました`
        : `「${activePart.name}」を「${selectedChar}」に挿入しました`,
      'success'
    );
    if (closeAfter) {
      onClose();
    }
  };

  const handleBatchInsertToGlyphs = (closeAfter: boolean = false) => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) {
      notify('パーツに輪郭データがありません', 'warning');
      return;
    }

    const typedChars = Array.from(new Set(Array.from(batchCharsInput).filter((c) => c.trim())));
    const allTargetChars = Array.from(new Set([...selectedBatchChars, ...typedChars]));

    if (allTargetChars.length === 0) {
      notify('一括挿入の対象となる漢字を候補から選択するか、入力してください', 'warning');
      return;
    }

    const cloned: PathContour[] = scaleContoursBetweenUpm(
      activePart.contours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      })),
      1000,
      unitsPerEm
    );

    const positioned = transformContoursForPlacement(cloned, insertPlacement, activePart.category, { baselineY, unitsPerEm });
    const linkSource: RadicalLinkSource | undefined = linkAsComponent
      ? {
          sourceType: 'customPart',
          sourceId: activePart.id,
          sourceContours: activePart.contours,
          name: activePart.name,
        }
      : undefined;

    if (onBatchInsertToGlyphs) {
      onBatchInsertToGlyphs(positioned, allTargetChars, linkSource);
      notify(
        linkSource
          ? `「${activePart.name}」を ${allTargetChars.length} 文字 (${allTargetChars.slice(0, 6).join('')}${allTargetChars.length > 6 ? '…' : ''}) にリンク一括挿入しました`
          : `「${activePart.name}」を ${allTargetChars.length} 文字 (${allTargetChars.slice(0, 6).join('')}${allTargetChars.length > 6 ? '…' : ''}) に一括挿入しました`,
        'success'
      );
    } else {
      onInsertToCurrentGlyph(positioned, linkSource);
      notify(`一括挿入先が未接続のため、「${activePart.name}」を現在編集中文字「${selectedChar}」に挿入しました`, 'info');
    }
    if (closeAfter) {
      onClose();
    }
  };

  const handleBatchInsertRadicalEntry = async (radical: RadicalEntry) => {
    if (!radical.kanjiList || radical.kanjiList.length === 0) {
      notify('対象の漢字リストがありません', 'warning');
      return;
    }

    let contoursToUse: PathContour[] = [];
    const inferredIdsPlacement =
      radical.category === 'basic'
        ? inferDominantPlacementForKanjiList(radical.kanjiList, radical.char)
        : null;
    const placement = (
      radical.category === 'basic' ? inferredIdsPlacement || 'auto' : radical.category
    ) as RadicalPlacement;

    // Only reuse activePart when it clearly corresponds to the clicked radical entry;
    // otherwise extract/load the clicked radical's own contours.
    const matchesActivePart = Boolean(
      activePart &&
        activePart.contours &&
        activePart.contours.length > 0 &&
        (activePart.id === radical.id ||
          activePart.char === radical.char ||
          (activePart.name && radical.name && (activePart.name === radical.name || activePart.name.startsWith(`${radical.name} (`))))
    );

    if (matchesActivePart && activePart) {
      contoursToUse = scaleContoursBetweenUpm(
        cloneContours(activePart.contours),
        1000,
        unitsPerEm
      );
    } else {
      try {
        const extracted = await getOrExtractRadicalContours(
          radical.char,
          'full',
          selectedFontStyle.fontFamily,
          selectedFontStyle.fontWeight,
          baselineY,
          unitsPerEm
        );
        if (extracted && extracted.length > 0) {
          contoursToUse = cloneContours(extracted);
        }
      } catch {
        // Fallback below
      }

      if (contoursToUse.length === 0) {
        const fallbackRad = KANJI_RADICALS.find((r) => r.name === radical.name || r.char === radical.char);
        if (fallbackRad && fallbackRad.contours && fallbackRad.contours.length > 0) {
          contoursToUse = scaleContoursBetweenUpm(
            cloneContours(fallbackRad.contours),
            1000,
            unitsPerEm
          );
        }
      }
    }

    if (contoursToUse.length === 0) {
      notify(`部首「${radical.name}」の輪郭データが見つかりません。まずキャンバスで作字するか部首を読み込んでください`, 'warning');
      return;
    }

    const cloned: PathContour[] = contoursToUse.map((c) => ({
      ...c,
      id: generateId(),
      nodes: c.nodes.map((n) => ({
        ...n,
        id: generateId(),
        handleIn: n.handleIn ? { ...n.handleIn } : null,
        handleOut: n.handleOut ? { ...n.handleOut } : null,
      })),
    }));

    const positioned = transformContoursForPlacement(
      cloned,
      placement,
      radical.category === 'basic' ? 'other' : (radical.category as PartCategory),
      { baselineY, unitsPerEm }
    );

    const linkSource: RadicalLinkSource | undefined =
      linkAsComponent && matchesActivePart && activePart
        ? {
            sourceType: 'customPart',
            sourceId: activePart.id,
            sourceContours: activePart.contours,
            name: activePart.name,
          }
        : undefined;

    if (onBatchInsertToGlyphs) {
      onBatchInsertToGlyphs(positioned, radical.kanjiList, linkSource);
      notify(
        linkSource
          ? `部首「${radical.name}」を収録漢字 ${radical.kanjiList.length} 文字（${radical.kanjiList.slice(0, 6).join('')}${
              radical.kanjiList.length > 6 ? '…' : ''
            }）にリンク一括配置しました`
          : `部首「${radical.name}」を収録漢字 ${radical.kanjiList.length} 文字（${radical.kanjiList.slice(0, 6).join('')}${
              radical.kanjiList.length > 6 ? '…' : ''
            }）に一括配置しました（既存文字は輪郭を追加合成）`,
        'success'
      );
    } else {
      onInsertToCurrentGlyph(positioned, linkSource);
      notify(`一括挿入先が未接続のため、部首「${radical.name}」を現在編集中文字「${selectedChar}」に配置しました`, 'info');
    }
  };

  const handleExtractFromCurrentGlyph = () => {
    const currentGlyph = project.glyphs?.[selectedUnicode];
    if (!currentGlyph || !currentGlyph.contours || currentGlyph.contours.length === 0) {
      notify(`編集中文字「${selectedChar}」には描画された輪郭がありません`, 'warning');
      return;
    }
    const newId = generateId();
    const clonedContours: PathContour[] = scaleContoursBetweenUpm(
      currentGlyph.contours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      })),
      unitsPerEm,
      1000
    );

    setParts((prev) => {
      const newPart: CustomPart = {
        id: newId,
        name: makeUniquePartName(
          `パーツ_${selectedChar || currentGlyph.name || '文字'}`,
          prev.map((p) => p.name)
        ),
        category: 'other',
        description: `文字「${selectedChar}」から取り込んだ作字パーツ`,
        contours: clonedContours,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      return [newPart, ...prev];
    });
    setSelectedPartId(newId);
    setLeftSidebarTab('custom');
    notify(`編集中文字「${selectedChar}」の輪郭（${clonedContours.length}本）をパーツとして取り込みました`, 'success');
  };

  const handleQuickInsertPlacement = (placement: RadicalPlacement, closeAfter: boolean = false) => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) {
      notify('挿入する輪郭データがありません', 'warning');
      return;
    }
    const cloned: PathContour[] = scaleContoursBetweenUpm(
      activePart.contours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      })),
      1000,
      unitsPerEm
    );
    const positioned = transformContoursForPlacement(cloned, placement, activePart.category, { baselineY, unitsPerEm });
    const linkSource: RadicalLinkSource | undefined = linkAsComponent
      ? {
          sourceType: 'customPart',
          sourceId: activePart.id,
          sourceContours: activePart.contours,
          name: activePart.name,
        }
      : undefined;
    onInsertToCurrentGlyph(positioned, linkSource);
    const placementNames: Record<RadicalPlacement, string> = {
      auto: '自動判別',
      original: '原寸のまま',
      hen: '偏 (左46%)',
      tsukuri: '旁 (右46%)',
      kanmuri: '冠 (上36%)',
      ashi: '脚 (下36%)',
      tare: '垂 (左上)',
      nyo: '繞 (左下)',
      kamae: '構 (外枠)',
      center_small: '中央縮小 (60%)',
    };
    notify(
      linkSource
        ? `「${activePart.name}」を【${placementNames[placement] || placement}】として「${selectedChar}」にリンク配置しました`
        : `「${activePart.name}」を【${placementNames[placement] || placement}】として「${selectedChar}」に挿入しました`,
      'success'
    );
    if (closeAfter) {
      onClose();
    }
  };

  return {
    handleExtractFromGlyph,
    handleInsertToGlyph,
    handleBatchInsertToGlyphs,
    handleBatchInsertRadicalEntry,
    handleExtractFromCurrentGlyph,
    handleQuickInsertPlacement,
  };
}
