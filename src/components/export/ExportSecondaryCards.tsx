import React from 'react';
import { ShieldCheck, FolderArchive, Sliders } from 'lucide-react';
import { FontProject, ThemeClasses } from '../../types';

interface QualityCheckBannerProps {
  themeClasses: ThemeClasses;
  onOpenQualityModal: () => void;
}

export const ExportQualityBanner: React.FC<QualityCheckBannerProps> = ({
  themeClasses,
  onOpenQualityModal,
}) => (
  <div
    className={`p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3 ${themeClasses.accentBadge}`}
  >
    <div className="flex items-start space-x-2.5 min-w-0">
      <ShieldCheck className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
      <div className="min-w-0">
        <div className="text-xs font-bold">フォント品質チェック</div>
        <div className={`text-[11px] leading-relaxed break-words mt-0.5 jp-wrap ${themeClasses.textMuted}`}>
          出力前に字形の重複・交差やベースライン逸脱を自動検査できます
        </div>
      </div>
    </div>
    <button
      type="button"
      onClick={onOpenQualityModal}
      className={`w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold border shrink-0 text-center cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
    >
      品質を検査
    </button>
  </div>
);

interface UfoExportCardProps {
  themeClasses: ThemeClasses;
  isExportingUfo: boolean;
  onExportUfo: () => void;
}

export const UfoExportCard: React.FC<UfoExportCardProps> = ({
  themeClasses,
  isExportingUfo,
  onExportUfo,
}) => (
  <div
    className={`p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
  >
    <div className="flex items-start space-x-2.5 min-w-0">
      <FolderArchive className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
      <div className="min-w-0">
        <div className="text-xs font-bold">UFO v3 ソース書き出し (.ufo.zip)</div>
        <div className={`text-[11px] leading-relaxed mt-0.5 ${themeClasses.textMuted}`}>
          他ソフト連携・Git差分管理向けの標準ソース形式（再読込も対応）
        </div>
      </div>
    </div>
    <button
      type="button"
      disabled={isExportingUfo}
      onClick={onExportUfo}
      className={`w-full sm:w-auto min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border shrink-0 text-center cursor-pointer disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
    >
      {isExportingUfo ? '生成中...' : '.ufo.zip 保存'}
    </button>
  </div>
);

interface VariableFontLauncherCardProps {
  project: FontProject;
  themeClasses: ThemeClasses;
  onOpenVariableFontModal: () => void;
}

export const VariableFontLauncherCard: React.FC<VariableFontLauncherCardProps> = ({
  project,
  themeClasses,
  onOpenVariableFontModal,
}) => (
  <div
    className={`p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
  >
    <div className="flex items-start space-x-2.5 min-w-0">
      <Sliders className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
      <div className="min-w-0">
        <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
          <span>Variable Font (.ttf) / 複数軸マスター管理</span>
          {(project.masters?.length ?? 0) > 0 && (
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${themeClasses.accentBadge}`}>
              {project.masters!.length} マスター
            </span>
          )}
        </div>
        <div className={`text-[11px] leading-relaxed mt-0.5 ${themeClasses.textMuted}`}>
          wght / wdth / slnt / opsz 軸の設定・外部マスター登録・gvar/HVAR/STAT バリアブル書き出し
        </div>
      </div>
    </div>
    <button
      type="button"
      onClick={onOpenVariableFontModal}
      className={`w-full sm:w-auto min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border shrink-0 text-center cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
    >
      VF / マスターを開く
    </button>
  </div>
);
