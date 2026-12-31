import React from 'react';
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  Spline,
  Sliders,
  Split,
  Box,
  Hash,
} from 'lucide-react';
import { AlignDirection, DistributeDirection } from '../../utils/geometry/alignment';

export interface PrecisionGeometrySectionsProps {
  isGlyphLocked: boolean;
  isLight: boolean;
  lockReason: string;
  lockedTitle: (action: string) => string;
  selectedContourCount: number;
  selBBox: { width: number; height: number } | null;
  keepAspect: boolean;
  setKeepAspect: (value: boolean) => void;
  widthDraft: string;
  heightDraft: string;
  setWidthDraft: (value: string) => void;
  setHeightDraft: (value: string) => void;
  commitDimensionDraft: (axis: 'w' | 'h') => void;
  offsetStrokeWidth: number;
  setOffsetStrokeWidth: (value: number) => void;
  offsetCapStyle: 'round' | 'butt' | 'square';
  setOffsetCapStyle: (value: 'round' | 'butt' | 'square') => void;
  handleAlign: (direction: AlignDirection) => void;
  handleDistribute: (direction: DistributeDirection) => void;
  handleExpandOffset: () => void;
}

export const PrecisionGeometrySections: React.FC<PrecisionGeometrySectionsProps> = ({
  isGlyphLocked,
  isLight,
  lockReason,
  lockedTitle,
  selectedContourCount,
  selBBox,
  keepAspect,
  setKeepAspect,
  widthDraft,
  heightDraft,
  setWidthDraft,
  setHeightDraft,
  commitDimensionDraft,
  offsetStrokeWidth,
  setOffsetStrokeWidth,
  offsetCapStyle,
  setOffsetCapStyle,
  handleAlign,
  handleDistribute,
  handleExpandOffset,
}) => {
  return (
    <>
      {/* 2. ALIGNMENT & DISTRIBUTION SECTION */}
      <div className={`p-3 rounded-lg border ${isGlyphLocked ? 'opacity-65' : ''} ${isLight ? 'bg-white border-stone-200 shadow-xs' : 'bg-stone-900/60 border-stone-800'}`}>
        <div className="flex items-center justify-between mb-2">
          <span className="font-bold flex items-center gap-1.5 text-stone-800 dark:text-stone-200">
            <AlignCenter className="w-3.5 h-3.5 text-emerald-500" />
            <span>整列 & 等間隔分布</span>
          </span>
          <span className="text-[10px] text-stone-400 font-mono">
            {selectedContourCount} 個選択
          </span>
        </div>

        {/* Alignment Grid */}
        <div className="grid grid-cols-3 gap-1.5 mb-2.5">
          <button
            type="button"
            onClick={() => handleAlign('left')}
            disabled={isGlyphLocked}
            className={`min-h-[36px] py-2 px-1.5 rounded flex items-center justify-center border cursor-pointer disabled:cursor-not-allowed transition-colors ${
              isLight ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700' : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
            }`}
            title={lockedTitle('左揃え')}
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleAlign('centerH')}
            disabled={isGlyphLocked}
            className={`min-h-[36px] py-2 px-1.5 rounded flex items-center justify-center border cursor-pointer disabled:cursor-not-allowed transition-colors ${
              isLight ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700' : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
            }`}
            title={lockedTitle('水平方向中央揃え')}
          >
            <AlignCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleAlign('right')}
            disabled={isGlyphLocked}
            className={`min-h-[36px] py-2 px-1.5 rounded flex items-center justify-center border cursor-pointer disabled:cursor-not-allowed transition-colors ${
              isLight ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700' : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
            }`}
            title={lockedTitle('右揃え')}
          >
            <AlignRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleAlign('top')}
            disabled={isGlyphLocked}
            className={`min-h-[36px] py-2 px-1.5 rounded flex items-center justify-center border cursor-pointer disabled:cursor-not-allowed transition-colors ${
              isLight ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700' : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
            }`}
            title={lockedTitle('上揃え')}
          >
            <AlignStartVertical className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleAlign('centerV')}
            disabled={isGlyphLocked}
            className={`min-h-[36px] py-2 px-1.5 rounded flex items-center justify-center border cursor-pointer disabled:cursor-not-allowed transition-colors ${
              isLight ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700' : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
            }`}
            title={lockedTitle('垂直方向中央揃え')}
          >
            <AlignCenterVertical className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleAlign('bottom')}
            disabled={isGlyphLocked}
            className={`min-h-[36px] py-2 px-1.5 rounded flex items-center justify-center border cursor-pointer disabled:cursor-not-allowed transition-colors ${
              isLight ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700' : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
            }`}
            title={lockedTitle('下揃え')}
          >
            <AlignEndVertical className="w-4 h-4" />
          </button>
        </div>

        {/* Em-box Centering & Distribution Buttons */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => handleAlign('emBoxCenterH')}
            disabled={isGlyphLocked}
            className={`px-2 py-1.5 rounded border text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed ${
              isLight ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border-emerald-800'
            }`}
            title={lockedTitle('フォント仮想ボディ（全角枠）の中央に揃える')}
          >
            <Box className="w-3 h-3" />
            <span>全角枠中央揃え</span>
          </button>
          <button
            type="button"
            onClick={() => handleDistribute('horizontal')}
            disabled={isGlyphLocked}
            className={`px-2 py-1.5 rounded border text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed ${
              isLight ? 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200' : 'bg-stone-800 hover:bg-stone-700 text-stone-300 border-stone-700'
            }`}
            title={lockedTitle('水平方向に均等配分 (3個以上)')}
          >
            <Split className="w-3 h-3 rotate-90" />
            <span>水平均等分布</span>
          </button>
          <button
            type="button"
            onClick={() => handleDistribute('vertical')}
            disabled={isGlyphLocked}
            className={`px-2 py-1.5 rounded border text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed ${
              isLight ? 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200' : 'bg-stone-800 hover:bg-stone-700 text-stone-300 border-stone-700'
            }`}
            title={lockedTitle('垂直方向に均等配分 (3個以上)')}
          >
            <Split className="w-3 h-3" />
            <span>垂直均等分布</span>
          </button>
        </div>
      </div>

      {/* 3. DIMENSIONS & NUMERIC RESIZE (When contour is selected) */}
      {selBBox && (
        <div className={`p-3 rounded-lg border ${isGlyphLocked ? 'opacity-65' : ''} ${isLight ? 'bg-white border-stone-200 shadow-xs' : 'bg-stone-900/60 border-stone-800'}`}>
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold flex items-center gap-1.5 text-stone-800 dark:text-stone-200">
              <Hash className="w-3.5 h-3.5 text-indigo-500" />
              <span>幾何学サイズ指定</span>
            </span>
            <label
              className="flex items-center gap-1 text-[10px] text-stone-500 cursor-pointer"
              title={isGlyphLocked ? lockReason : undefined}
            >
              <input
                type="checkbox"
                checked={keepAspect}
                disabled={isGlyphLocked}
                onChange={(e) => setKeepAspect(e.target.checked)}
                className="rounded text-emerald-600 focus:ring-0"
              />
              <span>比率固定</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-2">
            <div className="min-w-0">
              <label className="text-[10px] text-stone-500 block mb-0.5 font-mono">幅 (W)</label>
              <input
                type="text"
                inputMode="numeric"
                aria-label="幅 (W)"
                disabled={isGlyphLocked}
                title={isGlyphLocked ? lockReason : undefined}
                value={widthDraft}
                onChange={(e) => setWidthDraft(e.target.value)}
                onBlur={() => commitDimensionDraft('w')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setWidthDraft(String(Math.max(1, Math.round(selBBox.width))));
                    e.currentTarget.blur();
                  }
                }}
                className={`w-full min-w-0 px-2 py-1 border rounded font-mono tabular-nums text-xs ${
                  isLight ? 'bg-stone-50 border-stone-300 text-stone-900' : 'bg-stone-800 border-stone-700 text-stone-100'
                }`}
              />
            </div>
            <div className="min-w-0">
              <label className="text-[10px] text-stone-500 block mb-0.5 font-mono">高さ (H)</label>
              <input
                type="text"
                inputMode="numeric"
                aria-label="高さ (H)"
                disabled={isGlyphLocked}
                title={isGlyphLocked ? lockReason : undefined}
                value={heightDraft}
                onChange={(e) => setHeightDraft(e.target.value)}
                onBlur={() => commitDimensionDraft('h')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setHeightDraft(String(Math.max(1, Math.round(selBBox.height))));
                    e.currentTarget.blur();
                  }
                }}
                className={`w-full min-w-0 px-2 py-1 border rounded font-mono tabular-nums text-xs ${
                  isLight ? 'bg-stone-50 border-stone-300 text-stone-900' : 'bg-stone-800 border-stone-700 text-stone-100'
                }`}
              />
            </div>
          </div>
        </div>
      )}

      {/* 4. PATH OFFSET / STROKE EXPANSION */}
      <div className={`p-3 rounded-lg border ${isGlyphLocked ? 'opacity-65' : ''} ${isLight ? 'bg-white border-stone-200 shadow-xs' : 'bg-stone-900/60 border-stone-800'}`}>
        <div className="flex items-center justify-between mb-2">
          <span className="font-bold flex items-center gap-1.5 text-stone-800 dark:text-stone-200">
            <Sliders className="w-3.5 h-3.5 text-amber-500" />
            <span>パスオフセット（線幅均一展開）</span>
          </span>
        </div>
        <p className="text-[10px] text-stone-500 mb-2 leading-relaxed">
          骨格のパスから指定した太さの均一な輪郭を自動生成します（ゴシック体・幾何学フォント制作に最適）。
        </p>

        <div className="flex items-center gap-2 mb-2 min-w-0">
          <label className="text-[10px] text-stone-500 font-mono shrink-0">太さ:</label>
          <input
            type="range"
            min={10}
            max={160}
            step={5}
            value={offsetStrokeWidth}
            disabled={isGlyphLocked}
            title={isGlyphLocked ? lockReason : undefined}
            onChange={(e) => setOffsetStrokeWidth(Number(e.target.value))}
            className="flex-1 min-w-0 accent-emerald-600 touch-pan-x"
          />
          <span className="font-mono tabular-nums text-xs font-bold w-12 text-right shrink-0">{offsetStrokeWidth}px</span>
        </div>

        {/* Quick Presets */}
        <div className="flex gap-1 mb-2 min-w-0">
          {[20, 40, 60, 80, 100].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setOffsetStrokeWidth(w)}
              disabled={isGlyphLocked}
              title={lockedTitle(`線幅を ${w}px に設定`)}
              className={`flex-1 min-w-0 py-1.5 rounded text-[10px] font-mono tabular-nums border cursor-pointer disabled:cursor-not-allowed ${
                offsetStrokeWidth === w
                  ? 'bg-emerald-600 text-white border-transparent'
                  : isLight
                  ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700'
                  : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
              }`}
            >
              {w}
            </button>
          ))}
        </div>

        {/* Cap Style Selector */}
        <div className="flex items-center justify-between gap-2 mb-2.5 min-w-0">
          <span className="text-[10px] text-stone-500 shrink-0">端点の形状:</span>
          <div className="flex gap-1 flex-1 min-w-0">
            {([
              { id: 'round', label: '丸 (Round)' },
              { id: 'butt', label: '平 (Butt)' },
              { id: 'square', label: '角 (Square)' },
            ] as const).map((cap) => (
              <button
                key={cap.id}
                type="button"
                onClick={() => setOffsetCapStyle(cap.id)}
                disabled={isGlyphLocked}
                title={lockedTitle(`端点の形状を${cap.label}に変更`)}
                className={`flex-1 min-w-0 py-1.5 px-1 rounded text-[10px] font-medium border cursor-pointer disabled:cursor-not-allowed truncate ${
                  offsetCapStyle === cap.id
                    ? 'bg-emerald-600 text-white border-transparent'
                    : isLight
                    ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-700'
                    : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
                }`}
              >
                {cap.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleExpandOffset}
          disabled={isGlyphLocked}
          title={lockedTitle('選択パスを均一線幅でアウトライン化')}
          className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shadow-xs transition-colors"
        >
          <Spline className="w-3.5 h-3.5" />
          <span>選択パスを均一線幅でアウトライン化</span>
        </button>
      </div>
    </>
  );
};
