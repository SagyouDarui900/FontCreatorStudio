import React, { useRef } from 'react';
import {
  CustomPart,
  PartCategory,
  PathContour,
  RadicalLinkSource,
  RadicalPlacement,
} from '../../../../types';
import {
  contoursHaveFiniteCoordinates,
  generateId,
  getSafeGlyphViewBox,
  groupContoursForRendering,
  scaleContoursBetweenUpm,
  transformContoursForPlacement,
} from '../../../../utils/path';
import { downloadBlob, downloadUrl } from '../../../../utils/download';
import { parseSvgStringToContours } from '../../../../utils/svgParser';
import { parseJsonSafe } from '../../../../utils/jsonSafety';
import { KANJI_RADICALS } from '../../../../data/kanjiRadicals';
import {
  FontStyleOption,
  INITIAL_STUDIO_RADICAL_DEFS,
  getOrExtractRadicalContours,
} from '../../../../utils/radicalExtractor';
import {
  StudioRadicalPresetItem,
  loadStudioRadicalPresets,
  sanitizeCustomParts,
} from '../../types';
import { cloneContours } from '../../../../utils/customParts';

const MAX_RADICAL_IMPORT_FILE_BYTES = 15 * 1024 * 1024;
const MAX_RADICAL_SVG_FILE_BYTES = 1 * 1024 * 1024;

export interface UseRadicalPresetLibraryOpsProps {
  activePart: CustomPart | null;
  activePartIdRef: React.MutableRefObject<string | null>;
  parts: CustomPart[];
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  setSelectedPartId: (id: string) => void;
  commitPartChange: (contours: PathContour[]) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  selectedChar: string;
  selectedFontStyle: FontStyleOption;
  insertingPresetId: string | null;
  setInsertingPresetId: (id: string | null) => void;
  setIsLoadingPreset: (val: boolean) => void;
  setIsImportingAll: (val: boolean) => void;
  onInsertToCurrentGlyph: (contours: PathContour[], linkSource?: RadicalLinkSource) => void;
  onClose: () => void;
  baselineY: number;
  unitsPerEm: number | undefined;
  studioBaselineY: number;
}

export function useRadicalPresetLibraryOps({
  activePart,
  activePartIdRef,
  parts,
  setParts,
  setSelectedPartId,
  commitPartChange,
  notify,
  selectedChar,
  selectedFontStyle,
  insertingPresetId,
  setInsertingPresetId,
  setIsLoadingPreset,
  setIsImportingAll,
  onInsertToCurrentGlyph,
  onClose,
  baselineY,
  unitsPerEm,
  studioBaselineY,
}: UseRadicalPresetLibraryOpsProps) {
  const svgFileInputRef = useRef<HTMLInputElement>(null);
  const jsonFileInputRef = useRef<HTMLInputElement>(null);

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

  return {
    svgFileInputRef,
    jsonFileInputRef,
    handleLoadPreset,
    handleInsertPresetDirectly,
    handleUpgradeDefaultParts,
    handleImportDefaultRadicals,
    handleExportLibraryJson,
    handleImportLibraryJson,
    handleExportPartSvg,
    handleImportSvgFile,
  };
}
