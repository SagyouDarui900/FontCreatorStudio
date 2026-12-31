import React from 'react';
import {
  BurasagariMode,
  KinsokuAdjustMode,
  KinsokuSetId,
  MojikumiConfig,
  MojikumiPresetId,
  MojikumiTable,
  ParagraphIndentPresetId,
} from '../../types';
import { MAX_SETTINGS_JSON_FILE_BYTES, parseJsonSafe } from '../../utils/jsonSafety';
import { MOJIKUMI_PRESETS } from '../../utils/mojikumiEngine';

type ToastFn = (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;

export function exportMojikumiConfigJson(
  currentConfig: MojikumiConfig,
  projectName: string | undefined,
  onShowToast: ToastFn
): void {
  const dataStr =
    'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(currentConfig, null, 2));
  const dlAnchor = document.createElement('a');
  dlAnchor.setAttribute('href', dataStr);
  dlAnchor.setAttribute('download', `${projectName || 'font'}_mojikumi_settings.json`);
  document.body.appendChild(dlAnchor);
  dlAnchor.click();
  dlAnchor.remove();
  onShowToast('文字組み設定JSONをエクスポートしました', 'success');
}

export function importMojikumiConfigJson(
  file: File,
  setCurrentConfig: React.Dispatch<React.SetStateAction<MojikumiConfig>>,
  onShowToast: ToastFn
): void {
  if (file.size > MAX_SETTINGS_JSON_FILE_BYTES) {
    onShowToast('文字組み設定JSONファイルが大きすぎます（最大 5MB まで）', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = parseJsonSafe(String(reader.result || '')) as Partial<MojikumiConfig>;
      if (!parsed || typeof parsed !== 'object' || !parsed.table || typeof parsed.table !== 'object') {
        throw new Error('設定JSONの形式が不正です（table が見つかりません）');
      }
      const validPresets = new Set(Object.keys(MOJIKUMI_PRESETS));
      const preset: MojikumiPresetId =
        parsed.preset && validPresets.has(parsed.preset)
          ? (parsed.preset as MojikumiPresetId)
          : 'custom';
      const validKinsoku = new Set<KinsokuSetId>(['strong', 'weak', 'weak_v2', 'none']);
      const validBurasagari = new Set<BurasagariMode>(['none', 'standard', 'forced']);
      const validAdjust = new Set<KinsokuAdjustMode>(['push_in', 'push_out']);
      const validIndent = new Set<ParagraphIndentPresetId>([
        'none',
        'visual_half',
        'visual_full',
        'visual_full_half',
      ]);

      const baseTable = MOJIKUMI_PRESETS.beta.table;
      const importedTable = { ...baseTable } as MojikumiTable;
      for (const key of Object.keys(baseTable) as (keyof MojikumiTable)[]) {
        const candidate = (parsed.table as Partial<MojikumiTable>)[key];
        if (
          candidate &&
          typeof candidate.min === 'number' &&
          Number.isFinite(candidate.min) &&
          typeof candidate.optimal === 'number' &&
          Number.isFinite(candidate.optimal) &&
          typeof candidate.max === 'number' &&
          Number.isFinite(candidate.max)
        ) {
          const rawMin = Math.max(0, Math.min(100, candidate.min));
          const rawMax = Math.max(0, Math.min(100, candidate.max));
          const minVal = Math.min(rawMin, rawMax);
          const maxVal = Math.max(rawMin, rawMax);
          const optimalVal = Math.max(minVal, Math.min(maxVal, Math.max(0, Math.min(100, candidate.optimal))));
          importedTable[key] = {
            min: minVal,
            optimal: optimalVal,
            max: maxVal,
            priority:
              typeof candidate.priority === 'number' && Number.isFinite(candidate.priority)
                ? Math.max(0, Math.min(9, Math.round(candidate.priority)))
                : baseTable[key].priority,
          };
        } else {
          importedTable[key] = { ...baseTable[key] };
        }
      }

      setCurrentConfig((prev) => ({
        preset,
        table: importedTable,
        kinsoku: parsed.kinsoku && validKinsoku.has(parsed.kinsoku) ? parsed.kinsoku : prev.kinsoku,
        burasagari:
          parsed.burasagari && validBurasagari.has(parsed.burasagari)
            ? parsed.burasagari
            : prev.burasagari,
        kinsokuAdjust:
          parsed.kinsokuAdjust && validAdjust.has(parsed.kinsokuAdjust)
            ? parsed.kinsokuAdjust
            : prev.kinsokuAdjust,
        paragraphIndent:
          parsed.paragraphIndent && validIndent.has(parsed.paragraphIndent)
            ? parsed.paragraphIndent
            : prev.paragraphIndent,
      }));
      onShowToast('文字組み設定JSONを読み込みました', 'success');
    } catch (err) {
      onShowToast(
        err instanceof Error ? err.message : '文字組み設定JSONの読み込みに失敗しました',
        'error'
      );
    }
  };
  reader.onerror = () => {
    onShowToast('文字組み設定JSONファイルの読み取りに失敗しました', 'error');
  };
  reader.onabort = () => {
    onShowToast('文字組み設定JSONファイルの読み込みが中断されました', 'warning');
  };
  reader.readAsText(file, 'utf-8');
}
