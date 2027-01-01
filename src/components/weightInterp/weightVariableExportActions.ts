import React from 'react';
import { FontProject } from '../../types';
import {
  compileVariableFontPrototype,
  compileMultiAxisVariableFont,
  MultiAxisConfigItem,
  formatFontCompileError,
  sanitizeFontFilenamePart,
} from '../../utils/font';
import { downloadBlob } from '../../utils/download';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import type { ExternalMasterSlot } from './MultiAxisVariableTab';
import type { WeightToastFn } from './weightApplyActions';

export async function executeExportVariableFontPrototype(params: {
  project: FontProject;
  weightDelta: number;
  isExportingVariableFont: boolean;
  isExportingMultiVf: boolean;
  vfAbortControllerRef: React.MutableRefObject<AbortController | null>;
  setIsExportingVariableFont: React.Dispatch<React.SetStateAction<boolean>>;
  onShowToast?: WeightToastFn;
}): Promise<void> {
  const {
    project,
    weightDelta,
    isExportingVariableFont,
    isExportingMultiVf,
    vfAbortControllerRef,
    setIsExportingVariableFont,
    onShowToast,
  } = params;
  if (isExportingVariableFont || isExportingMultiVf) return;
  vfAbortControllerRef.current?.abort();
  const controller = new AbortController();
  vfAbortControllerRef.current = controller;
  setIsExportingVariableFont(true);
  try {
    const isNegativeDelta = weightDelta < 0;
    const boldWeightDelta = weightDelta > 0 ? Math.max(20, weightDelta) : 65;
    const res = isWebWorkerSupported()
      ? await runFontWorkerTask(
          'compileVariableFontPrototype',
          { project, options: { boldWeightDelta } },
          { signal: controller.signal }
        )
      : compileVariableFontPrototype(project, { boldWeightDelta });
    const safeFamilyName = sanitizeFontFilenamePart(project.metadata.familyName, 'CustomFont');
    const blob = new Blob([res.buffer], { type: 'font/ttf' });
    downloadBlob(blob, `${safeFamilyName}-Variable.ttf`);
    const negNote = isNegativeDelta ? '（単軸試作は400→700の太字方向のみのため +65px で生成。細字方向は複数軸タブを使用してください）' : '';
    onShowToast?.(
      `バリアブル試作 (.ttf / wght ${res.minWeight}–${res.maxWeight}) を出力しました（対象 ${res.variableGlyphCount}字${res.skippedGlyphCount > 0 ? `・スキップ ${res.skippedGlyphCount}字` : ''}）${negNote}`,
      isNegativeDelta || res.skippedGlyphCount > 0 ? 'warning' : 'success'
    );
  } catch (error) {
    if (error instanceof WorkerCancelledError) {
      onShowToast?.('バリアブル試作の出力を中断しました', 'info');
      return;
    }
    onShowToast?.(
      `バリアブルフォントの試作生成に失敗しました: ${formatFontCompileError(error)}`,
      'error'
    );
  } finally {
    if (vfAbortControllerRef.current === controller) {
      vfAbortControllerRef.current = null;
    }
    setIsExportingVariableFont(false);
  }
}

export async function executeExportMultiAxisVariableFont(params: {
  project: FontProject;
  varFontAxes: MultiAxisConfigItem[];
  varMasterProjects: Partial<Record<ExternalMasterSlot, FontProject>>;
  isExportingMultiVf: boolean;
  isExportingVariableFont: boolean;
  vfAbortControllerRef: React.MutableRefObject<AbortController | null>;
  setIsExportingMultiVf: React.Dispatch<React.SetStateAction<boolean>>;
  onShowToast?: WeightToastFn;
}): Promise<void> {
  const {
    project,
    varFontAxes,
    varMasterProjects,
    isExportingMultiVf,
    isExportingVariableFont,
    vfAbortControllerRef,
    setIsExportingMultiVf,
    onShowToast,
  } = params;
  if (isExportingMultiVf || isExportingVariableFont) return;
  vfAbortControllerRef.current?.abort();
  const controller = new AbortController();
  vfAbortControllerRef.current = controller;
  setIsExportingMultiVf(true);
  try {
    const vfOptions = {
      axes: varFontAxes,
      masterProjects: varMasterProjects,
    };
    const res = isWebWorkerSupported()
      ? await runFontWorkerTask(
          'compileMultiAxisVariableFont',
          { project, options: vfOptions },
          { signal: controller.signal }
        )
      : compileMultiAxisVariableFont(project, vfOptions);
    const safeFamilyName = sanitizeFontFilenamePart(project.metadata.familyName, 'CustomFont');
    const blob = new Blob([res.buffer], { type: 'font/ttf' });
    downloadBlob(blob, `${safeFamilyName}-MultiAxis-VF.ttf`);
    const axisSummary = res.axes.map((a) => `${a.tag}:${a.minValue}–${a.maxValue}`).join(' / ');
    onShowToast?.(
      `複数軸バリアブルフォント (${axisSummary} / gvar+HVAR+STAT) を出力しました（対象 ${res.variableGlyphCount}字${res.skippedGlyphCount > 0 ? `・除外 ${res.skippedGlyphCount}字` : ''}）`,
      res.skippedGlyphCount > 0 ? 'warning' : 'success'
    );
  } catch (error) {
    if (error instanceof WorkerCancelledError) {
      onShowToast?.('複数軸バリアブルフォントの生成を中断しました', 'info');
      return;
    }
    onShowToast?.(
      `複数軸バリアブルフォントの生成に失敗しました: ${formatFontCompileError(error)}`,
      'error'
    );
  } finally {
    if (vfAbortControllerRef.current === controller) {
      vfAbortControllerRef.current = null;
    }
    setIsExportingMultiVf(false);
  }
}
