import { useState, useEffect, useCallback, useRef } from 'react';
import { PathContour, CustomPart, PartCategory } from '../../types';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import { generateId, scaleContoursBetweenUpm } from '../../utils/path';
import { dispatchComponentSourceUpdated } from '../../utils/componentRefs';
import {
  getOrExtractRadicalContours,
  FontStyleOption,
} from '../../utils/radicalExtractor';
import {
  loadCustomParts,
  saveCustomParts,
  isCustomPartsInitialized,
  readInitialCustomParts,
  SaveCustomPartsResult,
} from '../../utils/customPartsStorage';
import { cloneContours, makeUniquePartName } from '../../utils/customParts';
import { convertUpmYToStudioSpace } from '../radicalStudio/RadicalCanvasArea';
import { CUSTOM_PARTS_STORAGE_KEY } from './types';

export interface PendingDuplicatePartSave {
  contours: PathContour[];
  name: string;
  category?: PartCategory;
}

export interface UseCustomPartsPersistenceOptions {
  isOpen: boolean;
  baselineY: number;
  unitsPerEm: number | undefined;
  selectedFontStyle: FontStyleOption;
  showNotice: (msg: string) => void;
}

/**
 * Manages IndexedDB loading, cross-window sync, debounced persistence,
 * duplicate-name confirmation state, and bulk preset radical import
 * for the RadicalsDrawer custom parts tab.
 */
export function useCustomPartsPersistence({
  isOpen,
  baselineY,
  unitsPerEm,
  selectedFontStyle,
  showNotice,
}: UseCustomPartsPersistenceOptions) {
  const [customParts, setCustomParts] = useState<CustomPart[]>(() =>
    readInitialCustomParts(CUSTOM_PARTS_STORAGE_KEY)
  );
  const [newPartName, setNewPartName] = useState<string>('');
  const [newPartCategory, setNewPartCategory] = useState<PartCategory>('other');
  const [createOnlyFrame, setCreateOnlyFrame] = useState<boolean>(false);
  const [showSaveInput, setShowSaveInput] = useState<boolean>(false);
  const [pendingDuplicateSave, setPendingDuplicateSave] =
    useState<PendingDuplicatePartSave | null>(null);

  const lastSavedDrawerJsonRef = useRef<string>('');
  const lastSavedDrawerPartsRef = useRef<CustomPart[] | null>(null);
  const saveSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 初回読み込みが終わるまで同期 effect による保存を行わないためのフラグ。
  // 読み込み前に既定パーツで IndexedDB を上書きしないようにする。
  const initialLoadDoneRef = useRef<boolean>(false);
  const customPartsRef = useRef<CustomPart[]>(customParts);
  // 保存処理の実行中に外部変更の読み込みで編集中の内容を上書きしないためのフラグ
  const saveInFlightRef = useRef<boolean>(false);
  // 自身の保存で発火した font_custom_parts_updated による無駄な全件再読込を防ぐ
  const selfDispatchDepthRef = useRef<number>(0);

  useEffect(() => {
    customPartsRef.current = customParts;
  }, [customParts]);

  // 保存中の読み込み上書きを防ぐため、保存処理はこの経路に集約する
  const savePartsNow = useCallback(async (next: CustomPart[]) => {
    saveInFlightRef.current = true;
    selfDispatchDepthRef.current += 1;
    try {
      return await saveCustomParts(next);
    } finally {
      selfDispatchDepthRef.current = Math.max(0, selfDispatchDepthRef.current - 1);
      saveInFlightRef.current = false;
    }
  }, []);

  // Reload custom parts from IndexedDB
  const reloadCustomParts = useCallback(async () => {
    try {
      const loaded = await loadCustomParts();
      if (saveInFlightRef.current) {
        // 自身の保存が完了すれば保存成功時にイベントが届き、改めて読み込む
        return;
      }
      if (Array.isArray(loaded) && loaded.length > 0) {
        lastSavedDrawerPartsRef.current = loaded;
        lastSavedDrawerJsonRef.current = JSON.stringify(loaded);
        setCustomParts(loaded);
      } else if (isCustomPartsInitialized()) {
        // ユーザーが全件削除した状態。既定パーツを復元しない。
        const empty: CustomPart[] = [];
        lastSavedDrawerPartsRef.current = empty;
        lastSavedDrawerJsonRef.current = '[]';
        setCustomParts(empty);
      } else {
        // 初回起動。現在の表示内容（既定パーツ）を保存済みとみなし、
        // 読み込み直後の不要な書き戻しを行わない。
        lastSavedDrawerPartsRef.current = customPartsRef.current;
        lastSavedDrawerJsonRef.current = JSON.stringify(customPartsRef.current);
      }
    } catch {
      // ignore
    } finally {
      initialLoadDoneRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      reloadCustomParts();
    }
  }, [isOpen, reloadCustomParts]);

  useEffect(() => {
    const handleSync = (event: Event) => {
      if (event.type === 'font_custom_parts_updated' && selfDispatchDepthRef.current > 0) {
        return;
      }
      reloadCustomParts();
    };
    window.addEventListener('font_custom_parts_updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('font_custom_parts_updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [reloadCustomParts]);

  // Sync custom parts to IndexedDB when customParts state updates.
  // id 一覧ではなく輪郭を含む内容全体を比較するため、同名パーツへの上書きも保存される。
  // 空の目録も保存し、全件削除を永続化する。
  useEffect(() => {
    if (!initialLoadDoneRef.current) return;
    if (customParts === lastSavedDrawerPartsRef.current) return;
    if (saveSyncTimerRef.current !== null) {
      clearTimeout(saveSyncTimerRef.current);
    }
    saveSyncTimerRef.current = setTimeout(() => {
      saveSyncTimerRef.current = null;
      const jsonStr = JSON.stringify(customParts);
      if (jsonStr === lastSavedDrawerJsonRef.current) {
        lastSavedDrawerPartsRef.current = customParts;
        return;
      }
      lastSavedDrawerPartsRef.current = customParts;
      lastSavedDrawerJsonRef.current = jsonStr;
      savePartsNow(customParts).then((result: SaveCustomPartsResult) => {
        if (!result.ok) {
          showNotice(`パーツの保存に失敗しました（${result.fallbackDroppedCount}件を保存できませんでした）`);
        } else if (result.fallbackSavedCount > 0) {
          showNotice('パーツをブラウザ保存に退避しました');
        }
      });
    }, 150);
    return () => {
      if (saveSyncTimerRef.current !== null) {
        clearTimeout(saveSyncTimerRef.current);
        saveSyncTimerRef.current = null;
      }
    };
  }, [customParts, showNotice, savePartsNow]);

  // Save contours as custom part (applies the save once the name is decided)
  const applySaveContoursAsPart = async (
    contoursToSave: PathContour[],
    name: string,
    category?: PartCategory
  ) => {
    const normalizedContours = scaleContoursBetweenUpm(contoursToSave || [], unitsPerEm, 1000);
    // 保存前に IndexedDB から最新の一覧を読み、読み込み前に表示していた
    // 古い一覧で保存済みデータを上書きしないようにする。
    const stored = await loadCustomParts();
    const base =
      stored.length > 0 ? stored : isCustomPartsInitialized() ? [] : customParts;
    const existingIndex = base.findIndex((p) => p.name === name);
    let updated: CustomPart[];
    if (existingIndex >= 0) {
      updated = base.map((p, idx) =>
        idx === existingIndex
          ? {
              ...p,
              contours: cloneContours(normalizedContours),
              category: category ?? p.category ?? 'other',
              updatedAt: Date.now(),
            }
          : p
      );
    } else {
      const newPart: CustomPart = {
        id: generateId(),
        name,
        category: category ?? 'other',
        contours: cloneContours(normalizedContours),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      updated = [newPart, ...base];
    }

    lastSavedDrawerPartsRef.current = updated;
    lastSavedDrawerJsonRef.current = JSON.stringify(updated);
    setCustomParts(updated);
    const result = await savePartsNow(updated);
    if (existingIndex >= 0 && updated[existingIndex]?.contours.length > 0) {
      dispatchComponentSourceUpdated({
        sourceType: 'customPart',
        sourceId: updated[existingIndex].id,
        contours: updated[existingIndex].contours,
        name: updated[existingIndex].name,
      });
    }
    setNewPartName('');
    setShowSaveInput(false);
    if (result.ok) {
      showNotice(
        result.fallbackSavedCount > 0
          ? `「${name}」を保存しました（ブラウザ保存に退避）`
          : `「${name}」を保存しました`
      );
    } else {
      showNotice(`「${name}」の保存に失敗しました（${result.fallbackDroppedCount}件を保存できませんでした）`);
    }
  };

  // Save contours as custom part. When a part with the same name already
  // exists, ask whether to overwrite it or save under a different name.
  // The `overwriteExisting` option skips the dialog for flows where the
  // target part is chosen explicitly (assigning contours to a name frame).
  const handleSaveContoursAsPart = (
    contoursToSave: PathContour[],
    defaultName: string,
    options?: { overwriteExisting?: boolean; category?: PartCategory }
  ) => {
    const name = options?.overwriteExisting
      ? defaultName
      : newPartName.trim() || defaultName;
    if (!name) return;

    const existingIndex = customParts.findIndex((p) => p.name === name);
    if (existingIndex >= 0 && !options?.overwriteExisting) {
      setPendingDuplicateSave({ contours: contoursToSave, name, category: options?.category });
      return;
    }
    applySaveContoursAsPart(contoursToSave, name, options?.category);
  };

  // Create clean name-only frame without contours
  const handleCreateNameFrame = async (frameName?: string) => {
    const stored = await loadCustomParts();
    const base =
      stored.length > 0 ? stored : isCustomPartsInitialized() ? [] : customParts;
    const name = makeUniquePartName(
      (frameName || newPartName).trim() || '新規パーツ枠',
      base.map((p) => p.name)
    );
    const newPart: CustomPart = {
      id: generateId(),
      name,
      category: newPartCategory,
      contours: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const updated = [newPart, ...base];
    lastSavedDrawerPartsRef.current = updated;
    lastSavedDrawerJsonRef.current = JSON.stringify(updated);
    setCustomParts(updated);
    const result = await savePartsNow(updated);
    setNewPartName('');
    setShowSaveInput(false);
    if (result.ok) {
      showNotice(
        result.fallbackSavedCount > 0
          ? `名前枠「${name}」を作成しました（ブラウザ保存に退避）`
          : `名前枠「${name}」を作成しました`
      );
    } else {
      showNotice(`名前枠「${name}」の保存に失敗しました（${result.fallbackDroppedCount}件を保存できませんでした）`);
    }
  };

  // Import all high-quality standard radicals into custom parts
  const handleImportAllPresetRadicals = async () => {
    const stored = await loadCustomParts();
    const base =
      stored.length > 0 ? stored : isCustomPartsInitialized() ? [] : customParts;
    const existingNames = new Set(base.map((p) => p.name));
    const toAdd: CustomPart[] = [];

    showNotice('定番部首の高品質ベクターを取り込み中...');
    const studioBaselineY = convertUpmYToStudioSpace(baselineY, unitsPerEm);
    const pendingRads = KANJI_RADICALS.filter((rad) => !existingNames.has(rad.name));
    for (let i = 0; i < pendingRads.length; i++) {
      const rad = pendingRads[i];
      let contours: PathContour[] = rad.contours;
      try {
        const extracted = await getOrExtractRadicalContours(
          rad.char || rad.name,
          'full',
          selectedFontStyle.fontFamily,
          selectedFontStyle.fontWeight,
          studioBaselineY,
          1000
        );
        if (extracted && extracted.length > 0) {
          contours = extracted;
        }
      } catch {
        // fallback to rad.contours
      }

      const now = Date.now();
      toAdd.push({
        id: generateId(),
        name: rad.name,
        category: rad.category as CustomPart['category'],
        description: `定番部首: ${rad.name} (${rad.char})`,
        contours: cloneContours(contours),
        createdAt: now,
        updatedAt: now,
      });
      if ((i + 1) % 6 === 0 && i + 1 < pendingRads.length) {
        showNotice(`定番部首を取り込み中... (${i + 1} / ${pendingRads.length})`);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    if (toAdd.length === 0) {
      showNotice('すべての定番部首は既に登録されています');
      return;
    }

    const merged = [...toAdd, ...base];
    lastSavedDrawerPartsRef.current = merged;
    lastSavedDrawerJsonRef.current = JSON.stringify(merged);
    setCustomParts(merged);
    const result = await savePartsNow(merged);
    if (result.ok) {
      showNotice(
        result.fallbackSavedCount > 0
          ? `${toAdd.length} 件の定番部首を高精度ベクターでマイパーツに取り込みました（ブラウザ保存に退避）`
          : `${toAdd.length} 件の定番部首を高精度ベクターでマイパーツに取り込みました`
      );
    } else {
      showNotice(
        `定番部首の取り込みを保存できませんでした（${result.fallbackDroppedCount}件を保存できませんでした）`
      );
    }
  };

  return {
    customParts,
    setCustomParts,
    newPartName,
    setNewPartName,
    newPartCategory,
    setNewPartCategory,
    createOnlyFrame,
    setCreateOnlyFrame,
    showSaveInput,
    setShowSaveInput,
    pendingDuplicateSave,
    setPendingDuplicateSave,
    applySaveContoursAsPart,
    handleSaveContoursAsPart,
    handleCreateNameFrame,
    handleImportAllPresetRadicals,
  };
}
