import React from 'react';
import { Contrast, Crosshair, Eye, Ruler } from 'lucide-react';
import { GridSettings } from '../../types';
import { VERTICAL_GUIDES, JAPANESE_GUIDES } from '../ToolBar';

export interface MobileGridGuidesSectionProps {
  gridSettings: GridSettings;
  setGridSettings: React.Dispatch<React.SetStateAction<GridSettings>>;
  isLight: boolean;
  kanjiPct: number;
  kanaPct: number;
  resolvedUpm: number;
}

export const MobileGridGuidesSection: React.FC<MobileGridGuidesSectionProps> = ({
  gridSettings,
  setGridSettings,
  isLight,
  kanjiPct,
  kanaPct,
  resolvedUpm,
}) => (
  <>
    {/* Mobile Vertical Guides Section */}
    <div className="space-y-1.5 mb-2.5 p-2 rounded-xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200/80 dark:border-purple-900/40 shrink-0">
      <div className="flex items-center justify-between">
        <span className="font-bold text-xs text-purple-900 dark:text-purple-300">
          縦グリッド・縦分割ガイド
        </span>
        <span className="text-[10px] text-purple-700 dark:text-purple-400 font-medium">偏・旁・ステム</span>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
        {VERTICAL_GUIDES.map((vg) => (
          <button
            key={vg.id}
            type="button"
            aria-pressed={(gridSettings.verticalGuide || 'none') === vg.id}
            onClick={() =>
              setGridSettings((prev) => ({
                ...prev,
                verticalGuide: vg.id,
              }))
            }
            className={`py-1.5 px-1 min-w-0 truncate whitespace-nowrap rounded text-[11px] font-bold border ${
              (gridSettings.verticalGuide || 'none') === vg.id
                ? 'bg-purple-600 text-white border-purple-600 '
                : isLight
                ? 'bg-white border-purple-200 text-stone-700 hover:bg-purple-50'
                : 'bg-stone-800 border-purple-900/50 text-stone-300 hover:bg-purple-900/30'
            }`}
          >
            {vg.label}
          </button>
        ))}
      </div>
    </div>

    {/* Mobile Japanese Guide Pattern Section */}
    <div className="space-y-1.5 mb-2.5 p-2 rounded-xl bg-stone-50/80 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 shrink-0">
      <div className="flex items-center justify-between">
        <span className="font-bold text-xs text-stone-700 dark:text-stone-300">
          和文目安ガイド (作字格)
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {JAPANESE_GUIDES.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={(gridSettings.japaneseGuide || 'cross') === g.id}
            onClick={() =>
              setGridSettings((prev) => ({
                ...prev,
                japaneseGuide: g.id,
              }))
            }
            className={`py-1 rounded text-[11px] font-bold border ${
              (gridSettings.japaneseGuide || 'cross') === g.id
                ? 'bg-emerald-600 text-white border-emerald-600 '
                : isLight
                ? 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
                : 'bg-stone-800 border-stone-700 text-stone-300 hover:bg-stone-700'
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>
    </div>

    {/* Guidelines & Auxiliary Displays */}
    <div className="grid grid-cols-3 gap-1.5 mb-3 shrink-0">
      <button
        type="button"
        aria-pressed={gridSettings.showMetrics !== false}
        onClick={() =>
          setGridSettings((s) => ({
            ...s,
            showMetrics: s.showMetrics === false ? true : false,
          }))
        }
        className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
          gridSettings.showMetrics !== false
            ? 'bg-emerald-600 text-white border-emerald-600'
            : isLight
            ? 'bg-stone-50 border-stone-200 text-stone-600'
            : 'bg-stone-900 border-stone-800 text-stone-400'
        }`}
      >
        <Eye className="w-4 h-4" />
        <span>基準線・枠</span>
      </button>

      <button
        type="button"
        aria-pressed={gridSettings.showRulers !== false}
        onClick={() => setGridSettings((s) => ({ ...s, showRulers: !s.showRulers }))}
        className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
          gridSettings.showRulers !== false
            ? 'bg-emerald-600 text-white border-emerald-600'
            : isLight
            ? 'bg-stone-50 border-stone-200 text-stone-600'
            : 'bg-stone-900 border-stone-800 text-stone-400'
        }`}
      >
        <Ruler className="w-4 h-4" />
        <span>目盛定規</span>
      </button>

      <button
        type="button"
        aria-pressed={Boolean(gridSettings.showCursorCrosshair)}
        onClick={() =>
          setGridSettings((s) => {
            const next = !s.showCursorCrosshair;
            return { ...s, showCursorCrosshair: next };
          })
        }
        className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
          gridSettings.showCursorCrosshair
            ? 'bg-emerald-600 text-white border-emerald-600'
            : isLight
            ? 'bg-stone-50 border-stone-200 text-stone-600'
            : 'bg-stone-900 border-stone-800 text-stone-400'
        }`}
      >
        <Crosshair className="w-4 h-4" />
        <span>照準ポインター</span>
      </button>

      <button
        type="button"
        aria-pressed={gridSettings.highContrastCursor !== false}
        onClick={() =>
          setGridSettings((s) => ({
            ...s,
            highContrastCursor: s.highContrastCursor === false,
          }))
        }
        className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
          gridSettings.highContrastCursor !== false
            ? 'bg-emerald-600 text-white border-emerald-600'
            : isLight
            ? 'bg-stone-50 border-stone-200 text-stone-600'
            : 'bg-stone-900 border-stone-800 text-stone-400'
        }`}
      >
        <Contrast className="w-4 h-4" />
        <span>高コントラストカーソル</span>
      </button>
    </div>

    {/* L8: frame / center-axis toggles (previously only reachable via the
        preset buttons or the modal). The center axis is drawn inside the
        metrics layer, so it is disabled while metrics are off (L20b). */}
    <div className="grid grid-cols-3 gap-1.5 mb-3 shrink-0">
      <button
        type="button"
        aria-pressed={gridSettings.showBodyFrame !== false}
        onClick={() =>
          setGridSettings((s) => ({
            ...s,
            showBodyFrame: s.showBodyFrame === false ? true : false,
          }))
        }
        className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
          gridSettings.showBodyFrame !== false
            ? 'bg-emerald-600 text-white border-emerald-600'
            : isLight
            ? 'bg-stone-50 border-stone-200 text-stone-600'
            : 'bg-stone-900 border-stone-800 text-stone-400'
        }`}
      >
        <span>漢字枠 ({kanjiPct}%)</span>
        <span className="text-[10px] font-mono">{gridSettings.showBodyFrame !== false ? 'ON' : 'OFF'}</span>
      </button>
      <button
        type="button"
        aria-pressed={gridSettings.showKanaFrame !== false}
        onClick={() =>
          setGridSettings((s) => ({
            ...s,
            showKanaFrame: s.showKanaFrame === false ? true : false,
          }))
        }
        className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
          gridSettings.showKanaFrame !== false
            ? 'bg-emerald-600 text-white border-emerald-600'
            : isLight
            ? 'bg-stone-50 border-stone-200 text-stone-600'
            : 'bg-stone-900 border-stone-800 text-stone-400'
        }`}
      >
        <span>仮名枠 ({kanaPct}%)</span>
        <span className="text-[10px] font-mono">{gridSettings.showKanaFrame !== false ? 'ON' : 'OFF'}</span>
      </button>
      <button
        type="button"
        aria-pressed={gridSettings.showMetrics !== false && gridSettings.showVerticalCenter !== false}
        disabled={gridSettings.showMetrics === false}
        onClick={() =>
          setGridSettings((s) => ({
            ...s,
            showVerticalCenter: s.showVerticalCenter === false ? true : false,
          }))
        }
        className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
          gridSettings.showMetrics === false
            ? 'bg-stone-100 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-400 opacity-60'
            : gridSettings.showVerticalCenter !== false
            ? 'bg-emerald-600 text-white border-emerald-600'
            : isLight
            ? 'bg-stone-50 border-stone-200 text-stone-600'
            : 'bg-stone-900 border-stone-800 text-stone-400'
        }`}
        title={
          gridSettings.showMetrics === false
            ? 'メトリクス表示がOFFのため無効です'
            : `左右中心線 (X=${resolvedUpm / 2})`
        }
      >
        <span>中心線</span>
        <span className="text-[10px] font-mono">
          {gridSettings.showMetrics === false
            ? '無効'
            : gridSettings.showVerticalCenter !== false
            ? 'ON'
            : 'OFF'}
        </span>
      </button>
    </div>
  </>
);
