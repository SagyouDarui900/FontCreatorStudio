import React from 'react';
import { ChevronDown, ChevronUp, Square } from 'lucide-react';
import { GridSettings, JapaneseGuidePattern, VerticalGuidePattern } from '../../../../types';

export const JAPANESE_GUIDE_OPTIONS: { id: JapaneseGuidePattern; label: string; sub: string }[] = [
  { id: 'none', label: 'なし', sub: '非表示' },
  { id: 'cross', label: '十字格', sub: '中心' },
  { id: 'tian', label: '田字格', sub: '4象限' },
  { id: 'jiugong', label: '九宮格', sub: '3×3分割' },
  { id: 'sixteen', label: '十六宮格', sub: '4×4分割' },
  { id: 'mi', label: '米字格', sub: '対角線' },
];

export const VERTICAL_GUIDE_OPTIONS: { id: VerticalGuidePattern; label: string; sub: string }[] = [
  { id: 'none', label: 'なし', sub: 'OFF' },
  { id: 'center', label: '左右中心', sub: '' },
  { id: 'thirds', label: '3分割', sub: '偏・中・旁' },
  { id: 'quarters', label: '4分割', sub: '1/4, 1/2, 3/4' },
  { id: 'eighths', label: '8分割', sub: '精密配置' },
];

interface GuidePatternsAndDisplaySectionsProps {
  openSections: {
    japanese: boolean;
    vertical: boolean;
    frames: boolean;
    render: boolean;
    nodes: boolean;
  };
  onToggleSection: (id: 'japanese' | 'vertical' | 'frames' | 'render' | 'nodes') => void;
  gridSettings: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
  upm: number;
  kanjiPct: number;
  kanaPct: number;
  metricsOff: boolean;
  isOutlineMode: boolean;
  setOutlineOnly: (val: boolean) => void;
  nodeStyle: 'full' | 'clean' | 'selected_only';
  setNodeStyle:
    | React.Dispatch<React.SetStateAction<'full' | 'clean' | 'selected_only'>>
    | ((val: 'full' | 'clean' | 'selected_only') => void);
  showNodes: boolean;
  setShowNodes: React.Dispatch<React.SetStateAction<boolean>>;
  showCanvasToast: (msg: string) => void;
}

export const GuidePatternsAndDisplaySections: React.FC<GuidePatternsAndDisplaySectionsProps> = ({
  openSections,
  onToggleSection,
  gridSettings,
  onChangeGridSettings,
  upm,
  kanjiPct,
  kanaPct,
  metricsOff,
  isOutlineMode,
  setOutlineOnly,
  nodeStyle,
  setNodeStyle,
  showNodes,
  setShowNodes,
  showCanvasToast,
}) => {
  return (
    <>
      {/* Japanese Guide Pattern */}
      <div>
        <button
          type="button"
          onClick={() => onToggleSection('japanese')}
          aria-expanded={openSections.japanese}
          className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
        >
          <span>和文目安ガイド (書道・作字格)</span>
          {openSections.japanese ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>
        <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
          <span>和文目安ガイド (書道・作字格)</span>
          <span className="text-[10px] text-stone-400 font-normal">正方形フレーム内</span>
        </div>
        <div className={`${openSections.japanese ? 'grid' : 'hidden sm:grid'} grid-cols-3 sm:grid-cols-6 gap-1.5`}>
          {JAPANESE_GUIDE_OPTIONS.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={(gridSettings.japaneseGuide || 'cross') === g.id}
              onClick={() =>
                onChangeGridSettings?.((prev) => ({
                  ...prev,
                  japaneseGuide: g.id,
                }))
              }
              className={`py-1.5 px-1 rounded-lg border text-center font-bold transition-colors ${
                (gridSettings.japaneseGuide || 'cross') === g.id
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
              title={`${g.label} (${g.sub})`}
            >
              <div className="text-xs">{g.label}</div>
              <div className="text-[9px] opacity-75 font-normal">{g.sub}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Dedicated Vertical Guideline System (縦グリッド・縦分割線) */}
      <div>
        <button
          type="button"
          onClick={() => onToggleSection('vertical')}
          aria-expanded={openSections.vertical}
          className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-purple-700 dark:text-purple-400 mb-1.5"
        >
          <span>縦グリッド・縦分割ガイド</span>
          {openSections.vertical ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>
        <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
          <span className="text-purple-700 dark:text-purple-400">縦グリッド・縦分割ガイド</span>
          <span className="text-[10px] text-stone-400 font-normal">偏・旁・ステム配置</span>
        </div>
        <div className={`${openSections.vertical ? 'grid' : 'hidden sm:grid'} grid-cols-3 sm:grid-cols-5 gap-1.5`}>
          {VERTICAL_GUIDE_OPTIONS.map((vg) => (
            <button
              key={vg.id}
              type="button"
              aria-pressed={(gridSettings.verticalGuide || 'none') === vg.id}
              onClick={() =>
                onChangeGridSettings?.((prev) => ({
                  ...prev,
                  verticalGuide: vg.id,
                }))
              }
              className={`py-1.5 px-1 min-w-0 overflow-hidden rounded-lg border text-center font-bold transition-colors ${
                (gridSettings.verticalGuide || 'none') === vg.id
                  ? 'bg-purple-600 text-white border-purple-600'
                  : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
              title={`縦ガイド: ${vg.label} (${vg.sub})`}
            >
              <div className="text-xs truncate">{vg.label}</div>
              <div className="text-[9px] opacity-75 font-normal truncate">
                {vg.id === 'center' ? `X=${upm / 2}` : vg.sub}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Kanji / Kana Frames & Center Axis */}
      <div>
        <button
          type="button"
          onClick={() => onToggleSection('frames')}
          aria-expanded={openSections.frames}
          className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
        >
          <span>字面枠・中心軸表示</span>
          {openSections.frames ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>
        <div className="hidden sm:block font-bold text-stone-500 dark:text-stone-400 mb-1.5">字面枠・中心軸表示</div>
        <div className={`${openSections.frames ? 'grid' : 'hidden sm:grid'} grid-cols-3 gap-1.5`}>
          <button
            type="button"
            aria-pressed={gridSettings.showBodyFrame !== false}
            onClick={() =>
              onChangeGridSettings?.((prev) => ({
                ...prev,
                showBodyFrame: prev.showBodyFrame === false ? true : false,
              }))
            }
            className={`p-1.5 rounded-lg border font-bold flex flex-col items-center justify-center text-center transition-colors ${
              gridSettings.showBodyFrame !== false
                ? 'bg-emerald-100 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-500'
            }`}
          >
            <span className="text-xs">漢字枠 ({kanjiPct}%)</span>
            <span className="font-mono text-[9px] mt-0.5 px-1 rounded bg-black/10 dark:bg-white/10">
              {gridSettings.showBodyFrame !== false ? 'ON' : 'OFF'}
            </span>
          </button>
          <button
            type="button"
            aria-pressed={gridSettings.showKanaFrame !== false}
            onClick={() =>
              onChangeGridSettings?.((prev) => ({
                ...prev,
                showKanaFrame: prev.showKanaFrame === false ? true : false,
              }))
            }
            className={`p-1.5 rounded-lg border font-bold flex flex-col items-center justify-center text-center transition-colors ${
              gridSettings.showKanaFrame !== false
                ? 'bg-amber-100 dark:bg-amber-950 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-500'
            }`}
          >
            <span className="text-xs">仮名枠 ({kanaPct}%)</span>
            <span className="font-mono text-[9px] mt-0.5 px-1 rounded bg-black/10 dark:bg-white/10">
              {gridSettings.showKanaFrame !== false ? 'ON' : 'OFF'}
            </span>
          </button>
          <button
            type="button"
            aria-pressed={!metricsOff && gridSettings.showVerticalCenter !== false}
            onClick={() =>
              onChangeGridSettings?.((prev) => ({
                ...prev,
                showVerticalCenter: prev.showVerticalCenter === false ? true : false,
              }))
            }
            disabled={metricsOff}
            className={`p-1.5 rounded-lg border font-bold flex flex-col items-center justify-center text-center transition-colors ${
              metricsOff
                ? 'bg-stone-100 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-400 opacity-60 cursor-not-allowed'
                : gridSettings.showVerticalCenter !== false
                ? 'bg-purple-100 dark:bg-purple-950 border-purple-300 dark:border-purple-700 text-purple-900 dark:text-purple-200'
                : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-500'
            }`}
            title={
              metricsOff
                ? 'メトリクス表示がOFFのため無効です（左右中心線はメトリクスガイド内に描かれます）'
                : `メトリクス左右中心線 (X=${upm / 2})`
            }
          >
            <span className="text-xs">左右中心線</span>
            <span className="font-mono text-[9px] mt-0.5 px-1 rounded bg-black/10 dark:bg-white/10">
              {metricsOff ? '無効' : gridSettings.showVerticalCenter !== false ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </div>

      {/* Outline Mode vs Filled Mode Appearance */}
      <div>
        <button
          type="button"
          onClick={() => onToggleSection('render')}
          aria-expanded={openSections.render}
          className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
        >
          <span>文字の描画表示モード</span>
          {openSections.render ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>
        <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
          <span>文字の描画表示モード</span>
          <span className="text-[10px] font-mono text-stone-400">Shift+O / Alt+O / Alt+W</span>
        </div>
        <div className={`${openSections.render ? 'grid' : 'hidden sm:grid'} grid-cols-2 gap-1.5`}>
          <button
            type="button"
            aria-pressed={!isOutlineMode}
            onClick={() => {
              setOutlineOnly(false);
              showCanvasToast('塗りつぶし表示モードに切り替えました');
            }}
            className={`p-2 rounded-lg border text-center font-bold transition-colors flex items-center justify-center gap-1.5 ${
              !isOutlineMode
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
            }`}
          >
            <div className="w-3 h-3 rounded-xs bg-current border border-current" />
            <span>塗りつぶし</span>
          </button>
          <button
            type="button"
            aria-pressed={isOutlineMode}
            onClick={() => {
              setOutlineOnly(true);
              showCanvasToast('輪郭表示モード（ワイヤーフレーム）を有効にしました');
            }}
            className={`p-2 rounded-lg border text-center font-bold transition-colors flex items-center justify-center gap-1.5 ${
              isOutlineMode
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
            }`}
          >
            <Square className="w-3.5 h-3.5 stroke-2 fill-none" />
            <span>輪郭のみ</span>
          </button>
        </div>
      </div>

      {/* Node Points Appearance */}
      <div>
        <button
          type="button"
          onClick={() => onToggleSection('nodes')}
          aria-expanded={openSections.nodes}
          className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
        >
          <span>パス頂点（ノード）表示</span>
          {openSections.nodes ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>
        <div className="hidden sm:block font-bold text-stone-500 dark:text-stone-400 mb-1.5">パス頂点（ノード）表示</div>
        <div className={`${openSections.nodes ? 'grid' : 'hidden sm:grid'} grid-cols-3 gap-1.5`}>
          <button
            type="button"
            aria-pressed={showNodes && nodeStyle === 'clean'}
            onClick={() => {
              setNodeStyle('clean');
              setShowNodes(true);
            }}
            className={`p-2 rounded-lg border text-center font-bold transition-colors ${
              showNodes && nodeStyle === 'clean'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
            }`}
          >
            形状優先
          </button>
          <button
            type="button"
            aria-pressed={showNodes && nodeStyle === 'selected_only'}
            onClick={() => {
              setNodeStyle('selected_only');
              setShowNodes(true);
            }}
            className={`p-2 rounded-lg border text-center font-bold transition-colors ${
              showNodes && nodeStyle === 'selected_only'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
            }`}
          >
            選択のみ
          </button>
          <button
            type="button"
            aria-pressed={!showNodes}
            onClick={() => setShowNodes((prev) => !prev)}
            className={`p-2 rounded-lg border text-center font-bold transition-colors ${
              !showNodes
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
            }`}
          >
            {showNodes ? '全隠す' : '非表示中'}
          </button>
        </div>
      </div>
    </>
  );
};
