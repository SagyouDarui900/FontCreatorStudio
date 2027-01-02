import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Combine, Link2 } from 'lucide-react';
import { RadicalPlacement } from '../../types';

interface PlacementSelectorProps {
  placement: RadicalPlacement;
  setPlacement: (p: RadicalPlacement) => void;
  isLight: boolean;
  linkAsComponent?: boolean;
  onChangeLinkAsComponent?: (linked: boolean) => void;
  preserveStrokeWidth?: boolean;
  onChangePreserveStrokeWidth?: (preserve: boolean) => void;
  canLinkCurrentTab?: boolean;
  isExpanded?: boolean;
  onToggleExpanded?: () => void;
}

const PLACEMENT_ITEMS: { id: RadicalPlacement; label: string; sub: string }[] = [
  { id: 'auto', label: '自動', sub: '分類別' },
  { id: 'hen', label: '偏', sub: '左35%' },
  { id: 'tsukuri', label: '旁', sub: '右55%' },
  { id: 'kanmuri', label: '冠', sub: '上40%' },
  { id: 'ashi', label: '脚', sub: '下40%' },
  { id: 'tare', label: '垂', sub: '左上' },
  { id: 'nyo', label: '繞', sub: '左下' },
  { id: 'kamae', label: '構', sub: '外枠' },
  { id: 'center_small', label: '中央', sub: '60%' },
  { id: 'original', label: '原寸', sub: '1:1' },
];

export const PlacementSelector: React.FC<PlacementSelectorProps> = ({
  placement,
  setPlacement,
  isLight,
  linkAsComponent = false,
  onChangeLinkAsComponent,
  preserveStrokeWidth = false,
  onChangePreserveStrokeWidth,
  canLinkCurrentTab = false,
  isExpanded: controlledExpanded,
  onToggleExpanded,
}) => {
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(true);
  const isExpanded = controlledExpanded ?? uncontrolledExpanded;
  const handleToggle = () => {
    if (onToggleExpanded) {
      onToggleExpanded();
    } else {
      setUncontrolledExpanded((prev) => !prev);
    }
  };

  const activeItem = PLACEMENT_ITEMS.find((item) => item.id === placement);

  return (
    <div
      className={`px-2.5 py-1.5 border-b shrink-0 ${
        isExpanded ? 'space-y-1' : ''
      } ${isLight ? 'bg-white border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'}`}
    >
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isExpanded}
        aria-controls="radicals-placement-panel"
        className={`w-full flex items-center justify-between gap-1.5 text-[11px] rounded py-0.5 -mx-1 px-1 transition-colors cursor-pointer text-left ${
          isLight ? 'hover:bg-emerald-50/70' : 'hover:bg-white/5'
        }`}
        title={isExpanded ? '挿入配置・プロポーションを折りたたむ' : '挿入配置・プロポーションを展開'}
      >
        <span className="font-bold flex items-center space-x-1 min-w-0">
          <Combine className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="truncate">挿入配置 &amp; 骨格プロポーション</span>
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {linkAsComponent && (
            <span
              className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-bold ${
                isLight
                  ? 'bg-emerald-100 text-emerald-900'
                  : 'bg-emerald-900/60 text-emerald-200'
              }`}
            >
              <Link2 className="w-2.5 h-2.5 shrink-0" />
              <span>リンク</span>
            </span>
          )}
          <span
            className={`text-[10px] font-mono whitespace-nowrap px-1.5 py-0.5 rounded border ${
              isLight
                ? 'bg-stone-50 border-stone-200 text-stone-600'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300'
            }`}
          >
            {activeItem?.label || ''}（{activeItem?.sub || ''}）
          </span>
          {isExpanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-stone-500 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-stone-500 shrink-0" />
          )}
        </span>
      </button>

      {isExpanded && (
        <div id="radicals-placement-panel" className="space-y-1">
          <div className="grid grid-cols-5 gap-1 text-[10px]">
            {PLACEMENT_ITEMS.map((item) => {
              const isSelected = placement === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPlacement(item.id)}
                  className={`min-w-0 overflow-hidden py-0.5 px-0.5 rounded border text-center transition-colors cursor-pointer flex flex-col items-center justify-center ${
                    isSelected
                      ? isLight
                        ? 'bg-emerald-800 border-emerald-900 text-white font-bold shadow-xs'
                        : 'bg-emerald-600 border-emerald-500 text-white font-bold shadow-xs'
                      : isLight
                      ? 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-emerald-50'
                      : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
                  }`}
                  title={`${item.label}（${item.sub}）`}
                >
                  <span className="font-bold leading-tight truncate max-w-full">{item.label}</span>
                  <span
                    className={`text-[8.5px] leading-tight truncate max-w-full ${
                      isSelected ? 'text-emerald-100' : 'text-stone-400'
                    }`}
                  >
                    {item.sub}
                  </span>
                </button>
              );
            })}
          </div>

          {onChangeLinkAsComponent && (
            <label
              className={`mt-1 flex items-center justify-between gap-2 px-2 py-1 rounded border text-[10px] cursor-pointer transition-colors ${
                linkAsComponent
                  ? isLight
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                    : 'bg-[var(--fcs-surface-card)] border-emerald-700 text-emerald-200 font-semibold'
                  : isLight
                    ? 'bg-stone-50 border-stone-200 text-stone-600'
                    : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300'
              }`}
              title="マイパーツまたは既存文字からの挿入時、親の変更に追従する部品参照としてリンク配置します"
            >
              <span className="flex items-center gap-1 min-w-0">
                <Link2 className={`w-3 h-3 shrink-0 ${linkAsComponent ? 'text-emerald-600' : 'text-stone-400'}`} />
                <span className="truncate">リンクとして配置</span>
                {!canLinkCurrentTab && linkAsComponent && (
                  <span className="text-[9px] text-stone-400 shrink-0">（文字合成・マイパーツで有効）</span>
                )}
              </span>
              <input
                type="checkbox"
                checked={linkAsComponent}
                onChange={(e) => onChangeLinkAsComponent(e.target.checked)}
                className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded cursor-pointer shrink-0"
              />
            </label>
          )}

          {onChangePreserveStrokeWidth && (
            <label
              className={`flex items-center justify-between gap-2 px-2 py-1 rounded border text-[10px] cursor-pointer transition-colors ${
                preserveStrokeWidth
                  ? isLight
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                    : 'bg-[var(--fcs-surface-card)] border-emerald-700 text-emerald-200 font-semibold'
                  : isLight
                    ? 'bg-stone-50 border-stone-200 text-stone-600'
                    : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300'
              }`}
              title="偏・旁・冠・脚の枠に合わせて非等比配置する際、縦画・横画の線幅バランスを自動補正します"
            >
              <span className="truncate">枠合わせ配置＋線幅を自動補正</span>
              <input
                type="checkbox"
                checked={preserveStrokeWidth}
                onChange={(e) => onChangePreserveStrokeWidth(e.target.checked)}
                className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded cursor-pointer shrink-0"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
};
