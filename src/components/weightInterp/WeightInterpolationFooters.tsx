import React from 'react';
import {
  Copy,
  CheckCircle2,
  FolderArchive,
  Sliders,
  X,
} from 'lucide-react';
import { ThemeMode, ThemeClasses } from '../../utils/theme';
import { MultiAxisConfigItem } from '../../utils/font';
import { ModalFooter } from '../modals/ModalFooter';
import type { PendingNewWeightProject } from './weightApplyActions';

export const FamilyWeightFooter: React.FC<{
  pendingNewProject: PendingNewWeightProject | null;
  setPendingNewProject: React.Dispatch<React.SetStateAction<PendingNewWeightProject | null>>;
  handleConfirmNewWeightProject: () => void;
  zipProgress: {
    current: number;
    total: number;
    label: string;
    percent: number;
    stage: string;
  } | null;
  onAbortZip: () => void;
  handleApplyToProject: () => void;
  handleBatchExportWeightFamilyZip: () => void;
  handleExportVariableFontPrototype: () => void;
  handleRequestNewWeightProject: () => void;
  weightDelta: number;
  isExportingZip: boolean;
  isExportingVariableFont: boolean;
  onClose: () => void;
  theme: ThemeMode;
  themeClasses: ThemeClasses;
}> = ({
  pendingNewProject,
  setPendingNewProject,
  handleConfirmNewWeightProject,
  zipProgress,
  onAbortZip,
  handleApplyToProject,
  handleBatchExportWeightFamilyZip,
  handleExportVariableFontPrototype,
  handleRequestNewWeightProject,
  weightDelta,
  isExportingZip,
  isExportingVariableFont,
  onClose,
  theme,
  themeClasses,
}) => (
  <div className="space-y-2.5 w-full">
    {pendingNewProject && (
      <div
        className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${themeClasses.subtoolbarBg} border-amber-500/40`}
        role="region"
        aria-label="新規ウェイトプロジェクト作成の確認"
      >
        <div className="space-y-0.5 min-w-0">
          <p className="font-bold">
            「{pendingNewProject.projectName}」を新規プロジェクトとして作成しますか？
          </p>
          <p className={`text-[11px] leading-snug ${themeClasses.textMuted}`}>
            現在のプロジェクトはスナップショットに保存され、画面上の Undo 履歴はリセットされます。
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 justify-end">
          <button
            type="button"
            onClick={() => setPendingNewProject(null)}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          >
            作成しない
          </button>
          <button
            type="button"
            onClick={handleConfirmNewWeightProject}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${themeClasses.accentBtn}`}
          >
            確定して新規作成
          </button>
        </div>
      </div>
    )}

    {zipProgress && (
      <div className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between font-mono text-[11px] gap-2">
            <span className="font-bold truncate">{zipProgress.stage || `ZIP コンパイル中: ${zipProgress.label}`}</span>
            <span className="shrink-0 tabular-nums">
              {zipProgress.current}/{zipProgress.total} ({zipProgress.percent}%)
            </span>
          </div>
          <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
            <div
              className="h-full bg-[var(--fcs-selection-color)] transition-[width] duration-150"
              style={{ width: `${Math.max(0, Math.min(100, zipProgress.percent))}%` }}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={onAbortZip}
          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
        >
          <X className="w-3.5 h-3.5" />
          <span>中断</span>
        </button>
      </div>
    )}

    <ModalFooter
      primaryLabel="現在のプロジェクトに適用"
      primaryIcon={<CheckCircle2 className="w-4 h-4 shrink-0" />}
      onPrimary={handleApplyToProject}
      primaryDisabled={weightDelta === 0}
      primaryTitle={
        weightDelta === 0
          ? '太さオフセットが ±0px のため適用する変更がありません'
          : '適用すると各文字の左余白（lsb）も輪郭の左端に合わせて再計算します'
      }
      onCancel={onClose}
      theme={theme}
      themeClasses={themeClasses}
      leftInfo={
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleBatchExportWeightFamilyZip}
            disabled={isExportingZip}
            className={`min-h-[44px] sm:min-h-0 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors border cursor-pointer ${themeClasses.accentBadge} hover:opacity-90 disabled:opacity-50`}
          >
            <FolderArchive className="w-4 h-4 shrink-0" />
            <span>全5ウェイト一括ZIP出力</span>
          </button>
          <button
            type="button"
            onClick={handleExportVariableFontPrototype}
            disabled={isExportingVariableFont || isExportingZip}
            title="fvar / gvar / STAT テーブルを含む wght 軸バリアブルフォント試作 (.ttf) を出力します"
            className={`min-h-[44px] sm:min-h-0 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span>バリアブル試作 (.ttf)</span>
          </button>
          <button
            type="button"
            onClick={handleRequestNewWeightProject}
            className={`min-h-[44px] sm:min-h-0 px-3 py-2.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
          >
            <Copy className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">新規ウェイトプロジェクト作成</span>
            <span className="sm:hidden">新規複製</span>
          </button>
        </div>
      }
    />
  </div>
);

export const MasterMorphFooter: React.FC<{
  masterTargetLabel: string;
  handleApplyMasterInterp: () => void;
  disabled: boolean;
  onClose: () => void;
  theme: ThemeMode;
  themeClasses: ThemeClasses;
}> = ({
  masterTargetLabel,
  handleApplyMasterInterp,
  disabled,
  onClose,
  theme,
  themeClasses,
}) => (
  <ModalFooter
    primaryLabel={`補間結果を「${masterTargetLabel}」に適用`}
    primaryIcon={<CheckCircle2 className="w-4 h-4 shrink-0" />}
    onPrimary={handleApplyMasterInterp}
    primaryDisabled={disabled}
    onCancel={onClose}
    theme={theme}
    themeClasses={themeClasses}
  />
);

export const VarFontFooter: React.FC<{
  isExportingMultiVf: boolean;
  enabledVarAxisCount: number;
  varFontAxes: MultiAxisConfigItem[];
  handleExportMultiAxisVariableFont: () => void;
  onClose: () => void;
  theme: ThemeMode;
  themeClasses: ThemeClasses;
}> = ({
  isExportingMultiVf,
  enabledVarAxisCount,
  varFontAxes,
  handleExportMultiAxisVariableFont,
  onClose,
  theme,
  themeClasses,
}) => (
  <ModalFooter
    primaryLabel={isExportingMultiVf ? 'VF生成中...' : '複数軸バリアブルフォント (.ttf) を出力'}
    primaryIcon={<Sliders className="w-4 h-4 shrink-0" />}
    onPrimary={handleExportMultiAxisVariableFont}
    primaryDisabled={isExportingMultiVf || enabledVarAxisCount === 0}
    onCancel={onClose}
    theme={theme}
    themeClasses={themeClasses}
    leftInfo={
      <span className={`text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
        有効軸: {varFontAxes.filter((a) => a.enabled).map((a) => a.tag).join(', ') || 'なし'}
      </span>
    }
  />
);
