import React, { useRef } from 'react';
import {
  CustomPart,
  PartCategory,
  PathContour,
  RadicalPlacement,
  GlyphData,
  FontProject,
  RadicalLinkSource,
} from '../../../types';
import {
  generateId,
  smoothStrokeContour,
  slantSingleContour,
  rotateSingleContour,
  scaleSingleContour,
  flipSingleContourH,
  flipSingleContourV,
  slantContours,
  scaleContours,
  scaleContoursBetweenUpm,
  transformContours,
  transformContoursForPlacement,
  getContoursBoundingBox,
  contoursHaveFiniteCoordinates,
  unionContours,
  normalizeGlyphContoursWinding,
  simplifyGlyphContours,
  flipMultipleContoursH,
  flipMultipleContoursV,
  getSafeGlyphViewBox,
  groupContoursForRendering,
} from '../../../utils/path';
import { downloadBlob, downloadUrl } from '../../../utils/download';
import { parseSvgStringToContours } from '../../../utils/svgParser';
import { parseJsonSafe } from '../../../utils/jsonSafety';
import { KANJI_RADICALS } from '../../../data/kanjiRadicals';
import {
  getOrExtractRadicalContours,
  FontStyleOption,
  INITIAL_STUDIO_RADICAL_DEFS,
} from '../../../utils/radicalExtractor';
import {
  StudioRadicalPresetItem,
  loadStudioRadicalPresets,
  sanitizeCustomParts,
} from '../types';
import { convertUpmYToStudioSpace } from '../RadicalCanvasArea';
import { resolveBaselineY } from '../../../utils/font/constants';
import { RadicalEntry } from '../../../data/kanjiRadicalDatabase';
import { inferDominantPlacementForKanjiList } from '../../../data/kanjiIds';
import { cloneContours, makeUniquePartName } from '../../../utils/customParts';

interface UseRadicalOperationsProps {
  activePart: CustomPart | null;
  parts: CustomPart[];
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  selectedPartId: string;
  setSelectedPartId: (id: string) => void;
  selectedContourId: string | null;
  setSelectedContourId: (id: string | null) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  commitPartChange: (contours: PathContour[]) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  setActivePenContour: (contour: PathContour | null) => void;
  linkAsComponent?: boolean;
  selectedChar: string;
  selectedUnicode: number;
  insertPlacement: RadicalPlacement;
  batchCharsInput: string;
  selectedBatchChars: string[];
  selectedFontStyle: FontStyleOption;
  insertingPresetId: string | null;
  setInsertingPresetId: (id: string | null) => void;
  setIsLoadingPreset: (val: boolean) => void;
  setIsImportingAll: (val: boolean) => void;
  setShowExtractModal: (val: boolean) => void;
  setLeftSidebarTab: (tab: 'presets' | 'kanji_db' | 'custom') => void;
  onInsertToCurrentGlyph: (contours: PathContour[], linkSource?: RadicalLinkSource) => void;
  onBatchInsertToGlyphs?: (contours: PathContour[], targetChars: string[], linkSource?: RadicalLinkSource) => void;
  onClose: () => void;
  project: FontProject;
}

export function useRadicalOperations({
  activePart,
  parts,
  setParts,
  setSelectedPartId,
  selectedContourId,
  setSelectedContourId,
  selectedNodeId,
  setSelectedNodeId,
  commitPartChange,
  notify,
  activeBrushPathRef,
  setActivePenContour,
  linkAsComponent = false,
  selectedChar,
  selectedUnicode,
  insertPlacement,
  batchCharsInput,
  selectedBatchChars,
  selectedFontStyle,
  insertingPresetId,
  setInsertingPresetId,
  setIsLoadingPreset,
  setIsImportingAll,
  setShowExtractModal,
  setLeftSidebarTab,
  onInsertToCurrentGlyph,
  onBatchInsertToGlyphs,
  onClose,
  project,
}: UseRadicalOperationsProps) {
  const activePartIdRef = useRef<string | null>(activePart?.id ?? null);
  activePartIdRef.current = activePart?.id ?? null;
  // Baseline from the project ascender; placement and extraction never
  // extend contours below it.
  const baselineY = resolveBaselineY(project.metadata?.ascender, project.metadata?.unitsPerEm);
  const unitsPerEm = project.metadata?.unitsPerEm;
  const studioBaselineY = convertUpmYToStudioSpace(baselineY, unitsPerEm);

  const svgFileInputRef = useRef<HTMLInputElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);

  const getSelectedNodeType = (): 'smooth' | 'corner' | null => {
    if (!activePart || !selectedContourId || !selectedNodeId) return null;
    const c = activePart.contours.find((item) => item.id === selectedContourId);
    const n = c?.nodes.find((item) => item.id === selectedNodeId);
    return n ? (n.type === 'smooth' || n.type === 'symmetric' ? 'smooth' : 'corner') : 'corner';
  };

  const getContourNodeCount = (): number => {
    if (!activePart || !selectedContourId) return 0;
    const c = activePart.contours.find((item) => item.id === selectedContourId);
    return c?.nodes.length || 0;
  };

  const handleDeleteSelectedNode = () => {
    if (!activePart || !selectedNodeId || !selectedContourId) return;
    const updatedContours: PathContour[] = [];
    for (const contour of activePart.contours) {
      if (contour.id !== selectedContourId) {
        updatedContours.push(contour);
        continue;
      }
      const remainingNodes = contour.nodes.filter((n) => n.id !== selectedNodeId);
      const minNodes = contour.closed ? 3 : 2;
      if (remainingNodes.length >= minNodes) {
        updatedContours.push({
          ...contour,
          nodes: remainingNodes,
          spiroMeta: undefined,
        });
      }
    }
    commitPartChange(updatedContours);
    setSelectedNodeId(null);
    notify('ノードを削除しました', 'info');
  };

  const handleToggleSelectedNodeType = () => {
    if (!activePart || !selectedNodeId || !selectedContourId) return;
    const updatedContours = activePart.contours.map((contour) => {
      if (contour.id !== selectedContourId) return contour;
      return {
        ...contour,
        spiroMeta: undefined,
        nodes: contour.nodes.map((node, idx, arr) => {
          if (node.id !== selectedNodeId) return node;
          if (node.type === 'smooth' || node.type === 'symmetric') {
            return {
              ...node,
              type: 'corner' as const,
              handleIn: null,
              handleOut: null,
            };
          } else {
            const handleLength = 40;
            const prevNode = idx > 0 ? arr[idx - 1] : contour.closed ? arr[arr.length - 1] : null;
            const nextNode = idx < arr.length - 1 ? arr[idx + 1] : contour.closed ? arr[0] : null;
            let dx = 1;
            let dy = 0;
            if (prevNode && nextNode && prevNode.id !== node.id && nextNode.id !== node.id) {
              dx = nextNode.x - prevNode.x;
              dy = nextNode.y - prevNode.y;
            } else if (nextNode && nextNode.id !== node.id) {
              dx = nextNode.x - node.x;
              dy = nextNode.y - node.y;
            } else if (prevNode && prevNode.id !== node.id) {
              dx = node.x - prevNode.x;
              dy = node.y - prevNode.y;
            }
            const len = Math.hypot(dx, dy);
            const ux = len > 0.001 ? dx / len : 1;
            const uy = len > 0.001 ? dy / len : 0;
            return {
              ...node,
              type: 'smooth' as const,
              handleIn: {
                x: Math.round((node.x - ux * handleLength) * 100) / 100,
                y: Math.round((node.y - uy * handleLength) * 100) / 100,
              },
              handleOut: {
                x: Math.round((node.x + ux * handleLength) * 100) / 100,
                y: Math.round((node.y + uy * handleLength) * 100) / 100,
              },
            };
          }
        }),
      };
    });
    commitPartChange(updatedContours);
    notify('ノードの種類を切り替えました', 'info');
  };

  const handleDeleteSelectedContour = () => {
    if (!activePart || !selectedContourId) return;
    const updated = activePart.contours.filter((c) => c.id !== selectedContourId);
    if (updated.length === 0 && activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    commitPartChange(updated);
    setSelectedContourId(null);
    setSelectedNodeId(null);
    notify('輪郭パスを削除しました', 'info');
  };

  const handleDuplicateSelectedContour = () => {
    if (!activePart || !selectedContourId) return;
    const target = activePart.contours.find((c) => c.id === selectedContourId);
    if (!target) return;
    const offset = 24;
    const newId = generateId();
    const cloned: PathContour = {
      id: newId,
      closed: target.closed,
      nodes: target.nodes.map((n) => ({
        id: generateId(),
        x: n.x + offset,
        y: n.y + offset,
        type: n.type,
        handleIn: n.handleIn ? { x: n.handleIn.x + offset, y: n.handleIn.y + offset } : null,
        handleOut: n.handleOut ? { x: n.handleOut.x + offset, y: n.handleOut.y + offset } : null,
      })),
    };
    commitPartChange([...activePart.contours, cloned]);
    setSelectedContourId(newId);
    setSelectedNodeId(null);
    notify('輪郭パスを複製しました', 'success');
  };

  const handleFlipSelectedContour = (dir: 'h' | 'v') => {
    if (!activePart || !selectedContourId) return;
    const target = activePart.contours.find((c) => c.id === selectedContourId);
    if (!target) return;
    const flipped = dir === 'h' ? flipMultipleContoursH([target]) : flipMultipleContoursV([target]);
    const updated = activePart.contours.map((c) => (c.id === selectedContourId ? { ...flipped[0], id: c.id } : c));
    commitPartChange(updated);
    notify(`輪郭パスを${dir === 'h' ? '左右' : '上下'}反転しました`, 'info');
  };

  const handleSmoothSelectedContour = () => {
    if (!activePart || !selectedContourId) return;
    const target = activePart.contours.find((c) => c.id === selectedContourId);
    if (!target) return;
    const smoothedResult = smoothStrokeContour(target, { level: 'standard', preserveCorners: true });
    const updated = activePart.contours.map((c) => (c.id === selectedContourId ? smoothedResult.contour : c));
    commitPartChange(updated);
    notify('パスを平滑化（滑らか化）しました', 'success');
  };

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

  const handleLoadPreset = async (item: StudioRadicalPresetItem) => {
    setIsLoadingPreset(true);
    try {
      let contours = await getOrExtractRadicalContours(
        item.char,
        'full',
        selectedFontStyle.fontFamily,
        selectedFontStyle.fontWeight,
        studioBaselineY,
        1000
      );
      if (!contours || contours.length === 0) {
        const fallbackRad = KANJI_RADICALS.find((r) => r.name === item.name || r.char === item.char);
        contours = fallbackRad?.contours || [];
      }

      const styleLabel = selectedFontStyle.label;
      const partName = `${item.name} (${styleLabel})`;
      const nextContours: PathContour[] = cloneContours(contours);
      const nextDesc = `${item.name}・${selectedFontStyle.subLabel}の高品質ベクター部首`;

      const targetPart = parts.find((p) => p.name === partName || p.name === item.name);
      if (targetPart) {
        if (activePart?.id === targetPart.id) {
          commitPartChange(nextContours);
          setParts((prev) =>
            prev.map((p) => (p.id === targetPart.id ? { ...p, description: nextDesc } : p))
          );
        } else {
          setParts((prev) =>
            prev.map((p) =>
              p.id === targetPart.id
                ? { ...p, contours: nextContours, description: nextDesc, updatedAt: Date.now() }
                : p
            )
          );
        }
        setSelectedPartId(targetPart.id);
      } else {
        const newPart: CustomPart = {
          id: generateId(),
          name: partName,
          category: item.category,
          description: nextDesc,
          contours: nextContours,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setParts((prev) => [newPart, ...prev]);
        setSelectedPartId(newPart.id);
      }
      notify(`部首「${item.name}」を${selectedFontStyle.label}の高精度ベクターとしてキャンバスに読み込みました`, 'success');
    } catch (err) {
      console.error('Failed to extract preset contours:', err);
      notify('部首ベクターの抽出に失敗しました', 'error');
    } finally {
      setIsLoadingPreset(false);
    }
  };

  const handleInsertPresetDirectly = async (
    item: StudioRadicalPresetItem,
    placement: RadicalPlacement = 'original',
    closeAfter: boolean = false
  ) => {
    if (insertingPresetId) return;
    setInsertingPresetId(item.id);
    try {
      let contours = await getOrExtractRadicalContours(
        item.char,
        'full',
        selectedFontStyle.fontFamily,
        selectedFontStyle.fontWeight,
        baselineY,
        unitsPerEm
      );
      if (!contours || contours.length === 0) {
        const fallbackRad = KANJI_RADICALS.find((r) => r.name === item.name || r.char === item.char);
        contours = fallbackRad?.contours ? scaleContoursBetweenUpm(fallbackRad.contours, 1000, unitsPerEm) : [];
      }

      const cloned: PathContour[] = contours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      }));

      const positioned = transformContoursForPlacement(cloned, placement, item.category, { baselineY, unitsPerEm });
      onInsertToCurrentGlyph(positioned);
      notify(`部首「${item.name} (${selectedFontStyle.label})」を文字「${selectedChar}」に挿入しました`, 'success');
      if (closeAfter) {
        onClose();
      }
    } catch {
      notify('部首の挿入に失敗しました', 'error');
    } finally {
      setInsertingPresetId(null);
    }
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

  const handleUpgradeDefaultParts = async (
    fontStyle: FontStyleOption = selectedFontStyle,
    silent: boolean = false
  ) => {
    if (!silent) {
      notify(`初期部首パーツを「${fontStyle.label}」の高精度ベクターに更新しています...`, 'info');
    }
    try {
      const extractedEntries: Array<{
        def: (typeof INITIAL_STUDIO_RADICAL_DEFS)[number];
        contours: PathContour[];
      }> = [];

      for (const def of INITIAL_STUDIO_RADICAL_DEFS) {
        const contours = await getOrExtractRadicalContours(
          def.char,
          'full',
          fontStyle.fontFamily,
          fontStyle.fontWeight,
          studioBaselineY,
          1000
        );
        if (contours && contours.length > 0) {
          extractedEntries.push({ def, contours });
        }
      }

      let updatedCount = 0;
      setParts((prev) => {
        const next = [...prev];
        for (const { def, contours } of extractedEntries) {
          const isExactDefaultMatch = (p: CustomPart) =>
            p.name === def.name ||
            p.name === `${def.name} (${fontStyle.label})` ||
            p.id === def.id;
          const idx = next.findIndex(isExactDefaultMatch);
          if (idx >= 0) {
            if (silent && typeof next[idx].updatedAt === 'number' && next[idx].updatedAt > 0) {
              continue;
            }
            next[idx] = {
              ...next[idx],
              contours: cloneContours(contours),
              description: `${def.description} (${fontStyle.label}・高精度ベクター)`,
              updatedAt: Date.now(),
            };
            updatedCount++;
          } else if (!silent) {
            next.push({
              id: generateId(),
              name: def.name,
              category: def.category as PartCategory,
              description: `${def.description} (${fontStyle.label}・高精度ベクター)`,
              contours: cloneContours(contours),
              createdAt: Date.now(),
              updatedAt: Date.now(),
            });
            updatedCount++;
          }
        }
        return next;
      });
      if (!silent) {
        notify(`${updatedCount}件の部首パーツを高精度フォント（${fontStyle.label}）ベクターに刷新しました！`, 'success');
      }
    } catch (err) {
      console.error(err);
      if (!silent) {
        notify('部首パーツの更新に失敗しました', 'error');
      }
    }
  };

  const handleImportDefaultRadicals = async () => {
    setIsImportingAll(true);
    notify(`高品質な定番部首（${selectedFontStyle.label}）を順次取り込んでいます...`, 'info');
    try {
      const existingNamesSnapshot = new Set(parts.map((p) => p.name));
      const candidateItems: CustomPart[] = [];

      const studioPresets = await loadStudioRadicalPresets();
      for (const item of studioPresets) {
        const partName = `${item.name} (${selectedFontStyle.label})`;
        if (!existingNamesSnapshot.has(item.name) && !existingNamesSnapshot.has(partName)) {
          let contours: PathContour[] = [];
          try {
            contours = await getOrExtractRadicalContours(
              item.char,
              'full',
              selectedFontStyle.fontFamily,
              selectedFontStyle.fontWeight,
              studioBaselineY,
              1000
            );
          } catch {
            // fallback below
          }
          if (!contours || contours.length === 0) {
            const fallbackRad = KANJI_RADICALS.find((r) => r.name === item.name || r.char === item.char);
            if (fallbackRad && fallbackRad.contours && fallbackRad.contours.length > 0) {
              contours = cloneContours(fallbackRad.contours);
            }
          }
          if (contours && contours.length > 0) {
            candidateItems.push({
              id: generateId(),
              name: partName,
              category: item.category,
              description: `${item.name} (${item.char}) - ${selectedFontStyle.subLabel}`,
              contours,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            });
          }
          if (candidateItems.length % 8 === 0) {
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
      }

      let addedCount = 0;
      setParts((prev) => {
        const currentNames = new Set(prev.map((p) => p.name));
        const filtered = candidateItems.filter((c) => !currentNames.has(c.name));
        addedCount = filtered.length;
        return filtered.length > 0 ? [...filtered, ...prev] : prev;
      });

      if (addedCount === 0) {
        notify('すべての定番部首はすでにマイパーツに登録されています', 'info');
        return;
      }

      notify(`${addedCount}件の高品質定番部首（${selectedFontStyle.label}）をマイパーツに取り込みました！`, 'success');
    } catch {
      notify('部首の一括取り込み中にエラーが発生しました', 'error');
    } finally {
      setIsImportingAll(false);
    }
  };

  const handleExportLibraryJson = () => {
    downloadUrl(
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(parts, null, 2)),
      `font_radical_parts_${new Date().toISOString().slice(0, 10)}.json`
    );
    notify('部首パーツライブラリをJSON形式で保存しました', 'success');
  };

  const MAX_RADICAL_IMPORT_FILE_BYTES = 15 * 1024 * 1024;

  const handleImportLibraryJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_RADICAL_IMPORT_FILE_BYTES) {
      notify('ファイルサイズが大きすぎます（15MB以下のJSONファイルを選択してください）', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      notify('JSONファイルの読み込みに失敗しました', 'error');
    };
    reader.onload = (event) => {
      try {
        const json = parseJsonSafe(event.target?.result as string);
        if (Array.isArray(json)) {
          const sanitized = sanitizeCustomParts(json);
          if (sanitized.length === 0) {
            notify('有効なパーツが含まれていません', 'error');
            return;
          }
          if (sanitized.length < json.length) {
            notify(
              `${sanitized.length}件のパーツをライブラリに読み込みました（${json.length - sanitized.length}件の無効なパーツを除外）`,
              'success'
            );
          } else {
            notify(`${sanitized.length}件のパーツをライブラリに読み込みました`, 'success');
          }
          setParts((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const deduped = sanitized.map((part) => {
              if (!existingIds.has(part.id)) {
                existingIds.add(part.id);
                return part;
              }
              let nextId = generateId();
              while (existingIds.has(nextId)) {
                nextId = generateId();
              }
              existingIds.add(nextId);
              return { ...part, id: nextId };
            });
            return [...deduped, ...prev];
          });
        } else {
          notify('無効なパーツJSONファイルです', 'error');
        }
      } catch {
        notify('JSONファイルの解析に失敗しました', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleExportPartSvg = () => {
    if (!activePart) return;
    const groups = groupContoursForRendering(activePart.contours);
    const pathsXml = groups
      .map((g) => `  <path d="${g.d}" fill="#000000" fill-rule="${g.fillRule}" />`)
      .join('\n');
    const viewBox = getSafeGlyphViewBox(activePart.contours, 1000);
    const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">\n${pathsXml}\n</svg>`;
    downloadBlob(
      new Blob([svgContent], { type: 'image/svg+xml' }),
      `${activePart.name.replace(/[^a-zA-Z0-9_\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff-]/g, '_')}.svg`
    );
    notify(`「${activePart.name}」をSVG出力しました`, 'success');
  };

  const handleImportSvgFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activePart) return;
    const MAX_RADICAL_SVG_FILE_BYTES = 1 * 1024 * 1024;
    if (file.size > MAX_RADICAL_SVG_FILE_BYTES) {
      notify('SVGファイルサイズが大きすぎます（1MB以下を選択してください）', 'error');
      return;
    }
    const targetPartId = activePart.id;
    const reader = new FileReader();
    reader.onerror = () => {
      notify('SVGファイルの読み込みに失敗しました', 'error');
    };
    reader.onload = (event) => {
      if (activePartIdRef.current !== targetPartId) {
        return;
      }
      try {
        const text = event.target?.result as string;
        const res = parseSvgStringToContours(text, true, { unitsPerEm: 1000 });
        if (res.contours.length === 0) {
          notify('SVGファイル内に有効なベクターパスが見つかりませんでした', 'warning');
          return;
        }
        if (!contoursHaveFiniteCoordinates(res.contours)) {
          notify('非有限の座標（Infinity / NaN）を含むため取り込みませんでした', 'error');
          return;
        }
        commitPartChange(res.contours);
        notify(`SVGから ${res.contours.length} 本の輪郭を読み込みました`, 'success');
      } catch {
        notify('SVGファイルの読み込みに失敗しました', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleSlantPart = (angleDeg: number) => {
    if (!activePart) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? slantSingleContour(c, angleDeg) : c
      );
      commitPartChange(updated);
    } else {
      const updated = slantContours(activePart.contours, angleDeg);
      commitPartChange(updated);
    }
  };

  const handleRotatePart = (angleDeg: number) => {
    if (!activePart || activePart.contours.length === 0) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? rotateSingleContour(c, angleDeg) : c
      );
      commitPartChange(updated);
    } else {
      const bbox = getContoursBoundingBox(activePart.contours);
      const cx = bbox.width > 0 ? bbox.centerX : 500;
      const cy = bbox.height > 0 ? bbox.centerY : 500;
      const updated = activePart.contours.map((c) => rotateSingleContour(c, angleDeg, cx, cy));
      commitPartChange(updated);
    }
  };

  const handleFlipHPart = () => {
    if (!activePart) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? flipSingleContourH(c) : c
      );
      commitPartChange(updated);
    } else {
      const updated = flipMultipleContoursH(activePart.contours);
      commitPartChange(updated);
    }
  };

  const handleFlipVPart = () => {
    if (!activePart) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? flipSingleContourV(c) : c
      );
      commitPartChange(updated);
    } else {
      const updated = flipMultipleContoursV(activePart.contours);
      commitPartChange(updated);
    }
  };

  const handleScalePart = (factor: number) => {
    if (!activePart) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? scaleSingleContour(c, factor, factor) : c
      );
      commitPartChange(updated);
    } else {
      const updated = scaleContours(activePart.contours, factor, factor);
      commitPartChange(updated);
    }
  };

  const handleFitToPlacement = (place: RadicalPlacement) => {
    if (!activePart) return;
    const positioned = transformContoursForPlacement(activePart.contours, place, activePart.category, { baselineY: studioBaselineY, unitsPerEm: 1000 });
    commitPartChange(positioned);
    notify(`配置を「${place}」基準に自動フィットしました`, 'info');
  };

  const handleUnionPart = () => {
    if (!activePart || !activePart.contours || activePart.contours.length <= 0) {
      notify('合体する輪郭がありません', 'warning');
      return;
    }
    try {
      const merged = unionContours(activePart.contours);
      commitPartChange(merged);
      notify('重なり合うストロークを合体し、交差の白抜けを防止しました', 'success');
    } catch {
      notify('合体処理に失敗しました', 'error');
    }
  };

  const handleNormalizeWinding = () => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) return;
    try {
      const normalized = normalizeGlyphContoursWinding(activePart.contours);
      commitPartChange(normalized);
      notify('輪郭の向き（Winding）をTrueType規格に統一しました', 'success');
    } catch {
      notify('輪郭処理に失敗しました', 'error');
    }
  };

  const handleSimplifyPart = () => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) return;
    try {
      const result = simplifyGlyphContours(activePart.contours, { tolerance: 2.0 });
      commitPartChange(result.contours);
      notify(`パスの単純化を実行しました（${result.reducedCount}頂点削減）`, 'success');
    } catch {
      notify('パスの単純化に失敗しました', 'error');
    }
  };

  const handleCenterPartInCanvas = () => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) return;
    const bbox = getContoursBoundingBox(activePart.contours);
    if (bbox.width <= 0 || bbox.height <= 0) return;
    const dx = 500 - bbox.centerX;
    const dy = 500 - bbox.centerY;
    const centered = transformContours(activePart.contours, (p) => ({
      x: p.x + dx,
      y: p.y + dy,
    }));
    commitPartChange(centered);
    notify('パーツをキャンバス中央に配置しました', 'info');
  };

  const handleClearCanvas = () => {
    if (!activePart) return;
    if (activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    setActivePenContour(null);
    setSelectedContourId(null);
    setSelectedNodeId(null);
    commitPartChange([]);
    notify('輪郭を全消去しました', 'info');
  };

  const handleNudgePart = (dx: number, dy: number) => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) return;
    const roundTenth = (v: number) => Math.round(v * 10) / 10;
    const nudged =
      selectedContourId && selectedNodeId
        ? activePart.contours.map((c) => {
            if (c.id !== selectedContourId) return c;
            return {
              ...c,
              spiroMeta: undefined,
              nodes: c.nodes.map((n) => {
                if (n.id !== selectedNodeId) return n;
                return {
                  ...n,
                  x: roundTenth(n.x + dx),
                  y: roundTenth(n.y + dy),
                  handleIn: n.handleIn
                    ? { x: roundTenth(n.handleIn.x + dx), y: roundTenth(n.handleIn.y + dy) }
                    : null,
                  handleOut: n.handleOut
                    ? { x: roundTenth(n.handleOut.x + dx), y: roundTenth(n.handleOut.y + dy) }
                    : null,
                };
              }),
            };
          })
        : selectedContourId
        ? activePart.contours.map((c) =>
            c.id === selectedContourId
              ? transformContours([c], (p) => ({ x: p.x + dx, y: p.y + dy }))[0]
              : c
          )
        : transformContours(activePart.contours, (p) => ({
            x: p.x + dx,
            y: p.y + dy,
          }));
    commitPartChange(nudged);
  };

  return {
    svgFileInputRef,
    jsonFileInputRef,
    getSelectedNodeType,
    getContourNodeCount,
    handleDeleteSelectedNode,
    handleToggleSelectedNodeType,
    handleDeleteSelectedContour,
    handleDuplicateSelectedContour,
    handleFlipSelectedContour,
    handleSmoothSelectedContour,
    handleExtractFromGlyph,
    handleInsertToGlyph,
    handleBatchInsertToGlyphs,
    handleBatchInsertRadicalEntry,
    handleExtractFromCurrentGlyph,
    handleLoadPreset,
    handleInsertPresetDirectly,
    handleQuickInsertPlacement,
    handleUpgradeDefaultParts,
    handleImportDefaultRadicals,
    handleExportLibraryJson,
    handleImportLibraryJson,
    handleExportPartSvg,
    handleImportSvgFile,
    handleSlantPart,
    handleRotatePart,
    handleFlipHPart,
    handleFlipVPart,
    handleScalePart,
    handleFitToPlacement,
    handleUnionPart,
    handleNormalizeWinding,
    handleSimplifyPart,
    handleCenterPartInCanvas,
    handleClearCanvas,
    handleNudgePart,
  };
}
