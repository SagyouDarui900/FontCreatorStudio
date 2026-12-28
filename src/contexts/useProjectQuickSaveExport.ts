import React, { useCallback } from 'react';
import { FontProject, parseIvsVariantKey } from '../types';
import {
  estimateProjectStorageBytes,
  LOCAL_STORAGE_SAFE_JSON_BYTES,
} from '../hooks/useProjectStorage';
import {
  exportGlyphJsonFile,
  LOCAL_STORAGE_PROJECT_KEY,
  setLastAutoSaveTimestamp,
} from '../utils/storageManager';

const LOCAL_STORAGE_KEY = LOCAL_STORAGE_PROJECT_KEY;

interface UseProjectQuickSaveExportOptions {
  projectRef: React.MutableRefObject<FontProject>;
  selectedUnicode: number;
  selectedChar: string;
  effectiveActiveIvsKey: string | null;
  restoreFailedRef: React.MutableRefObject<boolean>;
  saveProjectToIndexedDbWhenIdle: (p: FontProject) => Promise<boolean>;
  showToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function useProjectQuickSaveExport({
  projectRef,
  selectedUnicode,
  selectedChar,
  effectiveActiveIvsKey,
  restoreFailedRef,
  saveProjectToIndexedDbWhenIdle,
  showToast,
}: UseProjectQuickSaveExportOptions) {
  const handleQuickSaveCurrentGlyph = useCallback(() => {
    if (restoreFailedRef.current) {
      showToast(
        '保存データの復元に失敗しているため、上書きを防ぐために保存を停止しています。上部の警告から復元または破棄を選択してください。',
        'warning'
      );
      return;
    }
    void (async () => {
      const targetProject = projectRef.current;
      const estimatedBytes = estimateProjectStorageBytes(targetProject);
      const isOversized = estimatedBytes > LOCAL_STORAGE_SAFE_JSON_BYTES;

      let localSaved = false;
      if (!isOversized) {
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(targetProject));
          setLastAutoSaveTimestamp(Date.now());
          localSaved = true;
        } catch (e) {
          console.warn('Immediate project save failed:', e);
        }
      }

      const indexedDbSaved = await saveProjectToIndexedDbWhenIdle(targetProject);

      if (indexedDbSaved && (localSaved || isOversized)) {
        if (isOversized) {
          setLastAutoSaveTimestamp(Date.now());
          showToast(
            `文字「${selectedChar}」の変更をIndexedDBに永続化しました（大容量のためLocalStorage上限回避）`,
            'success'
          );
        } else {
          showToast(`文字「${selectedChar}」の変更をブラウザに即時永続化しました`, 'success');
        }
      } else if (localSaved || indexedDbSaved) {
        showToast(
          localSaved
            ? `文字「${selectedChar}」の変更はLocalStorageに保存しましたが、IndexedDBへの保存は確認できていません。編集内容は保持されています。`
            : `文字「${selectedChar}」の変更はIndexedDBに保存しましたが、LocalStorageへの保存は確認できていません。編集内容は保持されています。`,
          'warning'
        );
      } else {
        showToast(
          `文字「${selectedChar}」の変更をブラウザに保存できませんでした。編集内容は保持されています。`,
          'error'
        );
      }
    })();
  }, [selectedChar, showToast, saveProjectToIndexedDbWhenIdle, projectRef, restoreFailedRef]);

  const handleExportCurrentGlyphJson = useCallback(() => {
    const g =
      (effectiveActiveIvsKey
        ? projectRef.current.ivsVariants?.[effectiveActiveIvsKey]?.glyph
        : projectRef.current.glyphs?.[selectedUnicode]) || {
        unicode: selectedUnicode,
        char: selectedChar,
        advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
        contours: [],
        strokes: [],
        anchors: [],
      };

    const ivsSelector = effectiveActiveIvsKey
      ? parseIvsVariantKey(effectiveActiveIvsKey)?.selectorCode ?? null
      : null;
    const labelSuffix =
      ivsSelector !== null
        ? `_U+${ivsSelector.toString(16).toUpperCase().padStart(4, '0')}`
        : '';

    const res = exportGlyphJsonFile(
      g,
      selectedUnicode,
      `${selectedChar}${labelSuffix}`,
      projectRef.current.metadata?.familyName || projectRef.current.name || '手書きフォント',
      projectRef.current.metadata?.version || '1.0'
    );

    if (res.success) {
      const ivsNote =
        ivsSelector !== null
          ? ` + U+${ivsSelector.toString(16).toUpperCase().padStart(4, '0')}`
          : '';
      showToast(
        `文字「${selectedChar}」(U+${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}${ivsNote}) のJSONファイル『${res.filename}』をダウンロードしました`,
        'success'
      );
    } else {
      showToast(`文字「${selectedChar}」のJSONファイルのダウンロードに失敗しました`, 'error');
    }
  }, [selectedUnicode, selectedChar, effectiveActiveIvsKey, showToast, projectRef]);

  return {
    handleQuickSaveCurrentGlyph,
    handleExportCurrentGlyphJson,
  };
}
