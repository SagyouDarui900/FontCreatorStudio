import React from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react';
import { PrimaryToolId, UserPreferences } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { DEFAULT_TOOL_ORDER } from '../../utils/userPreferences';
import { SHAPE_TOOLS } from '../toolbar/toolbarConstants';

const PRIMARY_TOOL_LABELS: Record<PrimaryToolId, string> = {
  select: '選択ツール',
  node: 'ノード編集',
  pen: 'ペンツール',
  brush: '筆ブラシ',
  eraser: '消しゴム',
  fill: '塗りつぶし（バケツ）',
  shape: '図形（シェイプ）',
  ruler: '定規ツール',
  hand: '手のひら',
};

export interface LayoutToolbarOrderSectionProps {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)) => void;
  themeClasses: ThemeClasses;
  sectionCardClass: string;
  labelMutedClass: string;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  orderedTools: PrimaryToolId[];
  onMoveToolOrder: (index: number, delta: -1 | 1) => void;
  showShapeVisibilityPanel: boolean;
  setShowShapeVisibilityPanel: React.Dispatch<React.SetStateAction<boolean>>;
}

export const LayoutToolbarOrderSection: React.FC<LayoutToolbarOrderSectionProps> = ({
  preferences,
  updatePreferences,
  themeClasses,
  sectionCardClass,
  labelMutedClass,
  onShowToast,
  orderedTools,
  onMoveToolOrder,
  showShapeVisibilityPanel,
  setShowShapeVisibilityPanel,
}) => (
  <div className={sectionCardClass}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <div className="font-bold text-sm">ツールバー項目の並び替え・表示 / 非表示</div>
        <p className={labelMutedClass}>
          よく使うツールの順番変更や、使わないツール・グリッドボタン・個別図形の非表示を設定できます
        </p>
      </div>
      <button
        type="button"
        onClick={() =>
          updatePreferences({
            toolOrder: [...DEFAULT_TOOL_ORDER],
            hiddenTools: [],
            hiddenShapes: [],
          })
        }
        className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
      >
        順番と表示を初期化
      </button>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
      {orderedTools.map((toolId, idx) => {
        const isHidden = preferences.hiddenTools.includes(toolId);
        return (
          <div
            key={toolId}
            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
              isHidden ? 'opacity-60' : ''
            } ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
              <input
                type="checkbox"
                checked={!isHidden}
                onChange={(e) => {
                  const show = e.target.checked;
                  if (!show) {
                    const visiblePrimaryCount = orderedTools.filter(
                      (id) => !preferences.hiddenTools.includes(id)
                    ).length;
                    if (visiblePrimaryCount <= 1) {
                      onShowToast?.('少なくとも1つの主要ツールを表示したままにする必要があります', 'warning');
                      return;
                    }
                  }
                  updatePreferences((prev) => ({
                    ...prev,
                    hiddenTools: show
                      ? prev.hiddenTools.filter((t) => t !== toolId)
                      : prev.hiddenTools.includes(toolId)
                      ? prev.hiddenTools
                      : [...prev.hiddenTools, toolId],
                  }));
                }}
                className="accent-emerald-600"
              />
              <span className={`font-bold truncate ${isHidden ? 'line-through' : ''}`}>
                {PRIMARY_TOOL_LABELS[toolId]}
              </span>
            </label>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => onMoveToolOrder(idx, -1)}
                aria-label={`${PRIMARY_TOOL_LABELS[toolId]}を前へ`}
                className={`p-1 rounded border disabled:opacity-30 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={idx === orderedTools.length - 1}
                onClick={() => onMoveToolOrder(idx, 1)}
                aria-label={`${PRIMARY_TOOL_LABELS[toolId]}を後ろへ`}
                className={`p-1 rounded border disabled:opacity-30 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                <ArrowDown className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
      })}
    </div>

    <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
      <span className="font-bold">方眼・ガイド・下絵・保存メニューボタンを表示</span>
      <input
        type="checkbox"
        checked={!preferences.hiddenTools.includes('grid')}
        onChange={(e) => {
          const show = e.target.checked;
          updatePreferences((prev) => ({
            ...prev,
            hiddenTools: show
              ? prev.hiddenTools.filter((t) => t !== 'grid')
              : prev.hiddenTools.includes('grid')
                ? prev.hiddenTools
                : [...prev.hiddenTools, 'grid'],
          }));
        }}
        className="accent-emerald-600"
      />
    </label>

    <div className={`rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
      <button
        type="button"
        onClick={() => setShowShapeVisibilityPanel((prev) => !prev)}
        className="w-full px-3 py-2 flex items-center justify-between font-bold cursor-pointer"
      >
        <span className="flex items-center gap-1.5">
          {showShapeVisibilityPanel ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
          <span>個別図形ツールの表示設定（{SHAPE_TOOLS.length}種）</span>
        </span>
        <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>
          非表示: {preferences.hiddenShapes.length}件
        </span>
      </button>
      {showShapeVisibilityPanel && (
        <div className="p-2.5 pt-0 space-y-2 border-t border-black/5 dark:border-white/5">
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => updatePreferences({ hiddenShapes: [] })}
              className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              すべて表示に戻す
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {SHAPE_TOOLS.map((shape) => {
              const isHidden = preferences.hiddenShapes.includes(shape.id);
              return (
                <label
                  key={shape.id}
                  className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded border cursor-pointer text-[11px] ${
                    isHidden ? 'opacity-50 line-through' : ''
                  } ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <span className="truncate font-medium">{shape.label.split(' ')[0]}</span>
                  <input
                    type="checkbox"
                    checked={!isHidden}
                    onChange={(e) => {
                      const show = e.target.checked;
                      updatePreferences((prev) => ({
                        ...prev,
                        hiddenShapes: show
                          ? prev.hiddenShapes.filter((s) => s !== shape.id)
                          : [...prev.hiddenShapes, shape.id],
                      }));
                    }}
                    className="accent-emerald-600"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  </div>
);
