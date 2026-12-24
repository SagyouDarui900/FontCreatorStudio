import React, { useMemo } from 'react';
import { AlertTriangle, ArrowUpDown, SlidersHorizontal } from 'lucide-react';
import { FontProject } from '../../types';
import { buildEffectiveKerningByCodePair } from '../../utils/kerningPairs';
import { ThemeClasses } from '../../utils/theme';

interface GposKerningPanelProps {
  project?: FontProject;
  kerningPairCount: number;
  metricsStaleNotice?: boolean;
  onOpenKerning?: () => void;
  themeClasses: ThemeClasses;
}

export const GposKerningPanel: React.FC<GposKerningPanelProps> = ({
  project,
  kerningPairCount,
  metricsStaleNotice = false,
  onOpenKerning,
  themeClasses,
}) => {
  const samplePairs = useMemo(() => {
    if (!project) return [];
    const map = buildEffectiveKerningByCodePair(
      project.kerning,
      project.openTypeFeatures?.customKerningPairs,
      project.openTypeFeatures?.enabled !== false,
      project.kerningGroups,
      project.kerningClassPairs
    );
    const items: { key: string; leftChar: string; rightChar: string; amount: number }[] = [];
    for (const [key, amount] of map.entries()) {
      if (amount === 0) continue;
      const [leftStr, rightStr] = key.split(':');
      const leftCode = Number(leftStr);
      const rightCode = Number(rightStr);
      if (!Number.isInteger(leftCode) || !Number.isInteger(rightCode)) continue;
      items.push({
        key,
        leftChar: String.fromCodePoint(leftCode),
        rightChar: String.fromCodePoint(rightCode),
        amount,
      });
      if (items.length >= 12) break;
    }
    return items;
  }, [project]);

  return (
    <div className="space-y-4">
      <div
        className={`p-4 rounded-xl border transition-colors space-y-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${themeClasses.accentBadge}`}
            >
              <ArrowUpDown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base">
                文字ペア送り幅調整 (`kern` GPOS Table)
              </h3>
              <p className={`text-xs mt-0.5 ${themeClasses.textMuted}`}>
                特定の文字同士が隣り合った際の文字間余白（カーニング）をデザインユニット単位で補正します
              </p>
            </div>
          </div>

          {onOpenKerning && (
            <button
              type="button"
              onClick={onOpenKerning}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer shrink-0 ${themeClasses.accentBtn}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>カーニング調整を開く</span>
            </button>
          )}
        </div>

        {metricsStaleNotice && (
          <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              輪郭・メトリクスが一括変更されたため、登録済みカーニングペアの再点検をおすすめします。
            </span>
          </div>
        )}

        <div className="pt-2 text-xs space-y-2.5">
          <p>
            現在、プロジェクト内には <strong>{kerningPairCount} 件</strong>{' '}
            のアクティブなカーニングペアが登録されています。
          </p>

          {samplePairs.length > 0 && (
            <div className="space-y-1.5">
              <div className={`text-[11px] font-bold ${themeClasses.textMuted}`}>
                登録済みペア一覧（先頭 {samplePairs.length} 件）
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {samplePairs.map((pair) => (
                  <div
                    key={pair.key}
                    className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                  >
                    <span className="font-bold tracking-wider">
                      {pair.leftChar} {pair.rightChar}
                    </span>
                    <span
                      className={`font-mono tabular-nums font-bold ${
                        pair.amount < 0 ? 'text-rose-600 dark:text-rose-400' : themeClasses.accentText
                      }`}
                    >
                      {pair.amount > 0 ? `+${pair.amount}` : pair.amount}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!onOpenKerning && (
            <p className={themeClasses.textMuted}>
              ※ より詳細な2Dカーニング調整やペアマトリクス編集は、ツールバーの「カーニング調整」モーダルからシームレスに行えます。
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
