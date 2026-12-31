import React from 'react';
import {
  MousePointer,
  PenTool,
  Paintbrush,
  CircleDot,
  Sparkles,
  Eraser,
  Hand,
  Layers,
  Wand2,
  RefreshCw,
  Move,
  FlipHorizontal,
  FlipVertical,
  ZoomOut,
  ZoomIn,
  Maximize2,
  Undo2,
  Redo2,
  Trash2,
} from 'lucide-react';
import { CustomPart, PathContour, ToolMode, ShapeType } from '../../types';
import { RADICAL_MAX_ZOOM, RADICAL_MIN_ZOOM } from './useRadicalCanvas';
import { RadicalMobileShapeMenu, RadicalShapeToolButton } from './RadicalShapeToolDropdown';
import { RadicalWatermarkPickerPopover, RadicalWatermarkToolbarGroup } from './RadicalWatermarkControls';

export interface RadicalCanvasToolbarProps {
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  activeShapeType: ShapeType;
  setActiveShapeType: (type: ShapeType) => void;
  showShapeMenu: boolean;
  setShowShapeMenu: React.Dispatch<React.SetStateAction<boolean>>;
  isLight: boolean;
  isAutoUnionMode: boolean;
  setIsAutoUnionMode: (mode: boolean) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  handleUnionPart: () => void;
  handleNormalizeWinding: () => void;
  handleSimplifyPart: () => void;
  handleCenterPartInCanvas: () => void;
  handleFlipHPart: () => void;
  handleFlipVPart: () => void;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  handleZoomStep?: (factor: number) => void;
  resetView: () => void;
  undoStack: PathContour[][];
  redoStack: PathContour[][];
  handleUndo: () => void;
  handleRedo: () => void;
  showKanjiGuides: boolean;
  setShowKanjiGuides: (show: boolean) => void;
  isWireframeMode: boolean;
  setIsWireframeMode: (wire: boolean) => void;
  showNineBoxes: boolean;
  setShowNineBoxes: (show: boolean) => void;
  isSnapEnabled: boolean;
  setIsSnapEnabled: (snap: boolean) => void;
  showWatermark: boolean;
  setShowWatermark: (show: boolean) => void;
  watermarkChar: string;
  setWatermarkChar: (char: string) => void;
  selectedChar: string;
  watermarkOpacity: number;
  setWatermarkOpacity: (op: number) => void;
  showWatermarkPicker: boolean;
  setShowWatermarkPicker: (show: boolean) => void;
  relatedKanjiList: string[];
  watermarkScale: number;
  setWatermarkScale: React.Dispatch<React.SetStateAction<number>>;
  handleClearCanvas: () => void;
  activePart: CustomPart | null;
}

export const RadicalCanvasToolbar: React.FC<RadicalCanvasToolbarProps> = React.memo(({
  toolMode,
  setToolMode,
  activeShapeType,
  setActiveShapeType,
  showShapeMenu,
  setShowShapeMenu,
  isLight,
  isAutoUnionMode,
  setIsAutoUnionMode,
  notify,
  handleUnionPart,
  handleNormalizeWinding,
  handleSimplifyPart,
  handleCenterPartInCanvas,
  handleFlipHPart,
  handleFlipVPart,
  zoom,
  setZoom,
  handleZoomStep,
  resetView,
  undoStack,
  redoStack,
  handleUndo,
  handleRedo,
  showKanjiGuides,
  setShowKanjiGuides,
  isWireframeMode,
  setIsWireframeMode,
  showNineBoxes,
  setShowNineBoxes,
  isSnapEnabled,
  setIsSnapEnabled,
  showWatermark,
  setShowWatermark,
  watermarkChar,
  setWatermarkChar,
  selectedChar,
  watermarkOpacity,
  setWatermarkOpacity,
  showWatermarkPicker,
  setShowWatermarkPicker,
  relatedKanjiList,
  watermarkScale,
  setWatermarkScale,
  handleClearCanvas,
  activePart,
}) => {
  return (
    <div
      className={`px-2 sm:px-2.5 py-1 border-b shrink-0 min-w-0 relative z-10 max-sm:z-40 ${
        isLight ? "bg-[var(--fcs-surface-card)] border-stone-200/60" : "bg-[var(--fcs-surface)] border-stone-800/60"
      }`}
    >
      <div
        onWheel={(e) => {
          if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth) {
            if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
              const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
              e.currentTarget.scrollLeft += delta;
            }
          }
        }}
        className="flex items-center justify-between gap-1 sm:gap-1.5 min-w-0 overflow-x-auto touch-scroll-x custom-scrollbar scrollbar-thin scrollbar-thumb-stone-300 dark:scrollbar-thumb-stone-700"
      >
        {/* Primary Tool Buttons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setToolMode('select')}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 ${
              toolMode === 'select'
                ? isLight
                  ? 'bg-emerald-800 text-white font-bold '
                  : 'bg-emerald-600 text-white font-bold '
                : isLight
                ? 'hover:bg-emerald-100 text-stone-700'
                : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
            }`}
            title="選択・ノード編集 (V)"
          >
            <MousePointer className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">選択</span>
          </button>

          <button
            onClick={() => setToolMode('pen')}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 ${
              toolMode === 'pen'
                ? isLight
                  ? 'bg-emerald-800 text-white font-bold '
                  : 'bg-emerald-600 text-white font-bold '
                : isLight
                ? 'hover:bg-emerald-100 text-stone-700'
                : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
            }`}
            title="ベジェペンツール (P)"
          >
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">ペン</span>
          </button>

          <button
            onClick={() => setToolMode('brush')}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 ${
              toolMode === 'brush'
                ? isLight
                  ? 'bg-emerald-800 text-white font-bold '
                  : 'bg-emerald-600 text-white font-bold '
                : isLight
                ? 'hover:bg-emerald-100 text-stone-700'
                : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
            }`}
            title="手書き筆・ストローク加筆 (B)"
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">ブラシ</span>
          </button>

          {/* Compact Shape Tool with Dropdown */}
          <RadicalShapeToolButton
            toolMode={toolMode}
            setToolMode={setToolMode}
            activeShapeType={activeShapeType}
            setActiveShapeType={setActiveShapeType}
            showShapeMenu={showShapeMenu}
            setShowShapeMenu={setShowShapeMenu}
            isLight={isLight}
          />

          <button
            onClick={() => setToolMode('eraser')}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 ${
              toolMode === 'eraser'
                ? isLight
                  ? 'bg-emerald-800 text-white font-bold '
                  : 'bg-emerald-600 text-white font-bold '
                : isLight
                ? 'hover:bg-emerald-100 text-stone-700'
                : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
            }`}
            title="消しゴム (E)"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">消去</span>
          </button>

          <button
            onClick={() => setToolMode('hand')}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 ${
              toolMode === 'hand'
                ? isLight
                  ? 'bg-emerald-800 text-white font-bold '
                  : 'bg-emerald-600 text-white font-bold '
                : isLight
                ? 'hover:bg-emerald-100 text-stone-700'
                : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
            }`}
            title="手のひら・画面移動 (H)"
          >
            <Hand className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">移動</span>
          </button>
        </div>

        {/* Auto-Union Toggle & Pathfinder Section */}
        <div className="flex items-center space-x-1 border-l pl-1.5 sm:pl-2 ml-0.5 sm:ml-1 border-stone-300 dark:border-stone-700 shrink-0">
          {/* Auto-Union Mode Toggle Switch */}
          <button
            onClick={() => {
              const next = !isAutoUnionMode;
              setIsAutoUnionMode(next);
              notify(
                next
                  ? '合体モード ON: ブラシ描画・図形・パスが既存の部首パーツに自動合成されます'
                  : '合体モード OFF: 各ストローク・図形が独立した輪郭として追加されます',
                'info'
              );
            }}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center space-x-1.5 transition-colors shrink-0 border ${
              isAutoUnionMode
                ? isLight
                  ? 'bg-emerald-700 text-white border-emerald-800 ring-1 ring-emerald-500/40 font-bold'
                  : 'bg-emerald-600 text-white border-emerald-500 ring-1 ring-emerald-400/40 font-bold'
                : isLight
                ? 'bg-[var(--fcs-surface-card)] border-stone-200 text-stone-600 hover:bg-stone-50'
                : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border-strong)] text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
            }`}
            title="【合体モード】ONのとき、手書きブラシや図形追加時に既存の部首パーツと自動的にブーリアン結合（合体）して一体化します"
          >
            <Layers className={`w-3.5 h-3.5 ${isAutoUnionMode ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
            <span className="text-[11px] font-bold">合体: {isAutoUnionMode ? 'ON' : 'OFF'}</span>
          </button>

          <button
            onClick={handleUnionPart}
            disabled={!activePart || activePart.contours.length === 0}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 ${
              isLight
                ? 'bg-emerald-50 text-emerald-950 border border-emerald-300 hover:bg-emerald-100 disabled:opacity-30'
                : 'bg-[var(--fcs-surface-card)] text-emerald-300 border border-emerald-800 hover:bg-[var(--fcs-surface-hover)] disabled:opacity-30'
            }`}
            title="【重なり合体】交差・重なり合うストロークを1つの輪郭に合体し、白抜けを解消します"
          >
            <Wand2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden xl:inline">手動合体</span>
          </button>

          <button
            onClick={handleNormalizeWinding}
            disabled={!activePart || activePart.contours.length === 0}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 ${
              isLight
                ? 'bg-[var(--fcs-surface-card)] border border-stone-300 text-stone-700 hover:bg-stone-50 disabled:opacity-30'
                : 'bg-[var(--fcs-surface-card)] border border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)] disabled:opacity-30'
            }`}
            title="【向き統一】フォント規格に準拠して外側輪郭と穴あき輪郭のWinding方向を自動修正"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">向き統一</span>
          </button>

          <button
            onClick={handleSimplifyPart}
            disabled={!activePart || activePart.contours.length === 0}
            className={`p-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors shrink-0 ${
              isLight
                ? 'bg-[var(--fcs-surface-card)] border border-stone-300 text-stone-700 hover:bg-stone-50 disabled:opacity-30'
                : 'bg-[var(--fcs-surface-card)] border border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)] disabled:opacity-30'
            }`}
            title="【パス単純化】余分なアンカーポイントを削減して滑らかな曲線に最適化"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden xl:inline">単純化</span>
          </button>

          <button
            onClick={handleCenterPartInCanvas}
            disabled={!activePart || activePart.contours.length === 0}
            className={`p-1.5 rounded text-xs transition-colors shrink-0 ${
              isLight ? 'hover:bg-emerald-100 text-stone-700' : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
            }`}
            title="パーツをキャンバス中央(500,500)に配置"
          >
            <Move className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleFlipHPart}
            disabled={!activePart || (activePart.contours?.length ?? 0) === 0}
            className={`p-1.5 rounded text-xs transition-colors shrink-0 ${
              isLight ? 'hover:bg-emerald-100 text-stone-700' : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
            }`}
            title="左右反転"
          >
            <FlipHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleFlipVPart}
            disabled={!activePart || (activePart.contours?.length ?? 0) === 0}
            className={`p-1.5 rounded text-xs transition-colors shrink-0 ${
              isLight ? 'hover:bg-emerald-100 text-stone-700' : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
            }`}
            title="上下反転"
          >
            <FlipVertical className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Undo / Redo, Zoom & Guide Toggles */}
        <div className="flex items-center space-x-0.5 sm:space-x-1 shrink-0 ml-auto">
          {/* Zoom Controls */}
          <div className="flex items-center space-x-0.5 border-r pr-1 mr-0.5 border-stone-300 dark:border-stone-700 shrink-0">
            <button
              onClick={() =>
                handleZoomStep
                  ? handleZoomStep(0.8)
                  : setZoom((z) => Math.max(RADICAL_MIN_ZOOM, Number((z * 0.8).toFixed(2))))
              }
              className={`p-1.5 rounded text-xs transition-colors ${
                isLight ? 'hover:bg-emerald-100 text-stone-700' : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
              }`}
              title="縮小"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10.5px] font-mono font-bold px-1 min-w-[36px] text-center text-stone-600 dark:text-stone-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() =>
                handleZoomStep
                  ? handleZoomStep(1.25)
                  : setZoom((z) => Math.min(RADICAL_MAX_ZOOM, Number((z * 1.25).toFixed(2))))
              }
              className={`p-1.5 rounded text-xs transition-colors ${
                isLight ? 'hover:bg-emerald-100 text-stone-700' : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
              }`}
              title="拡大"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={resetView}
              className={`p-1.5 rounded text-xs transition-colors ${
                isLight ? 'hover:bg-emerald-100 text-stone-600' : 'hover:bg-[var(--fcs-surface-hover)] text-stone-300'
              }`}
              title="全体表示 (フィット)"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Undo / Redo */}
          <button
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className={`p-1.5 rounded text-xs transition-colors shrink-0 ${
              undoStack.length > 0
                ? isLight
                  ? 'hover:bg-emerald-100 text-stone-700'
                  : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
                : 'opacity-30 cursor-not-allowed'
            }`}
            title="元に戻す (Undo)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className={`p-1.5 rounded text-xs transition-colors shrink-0 ${
              redoStack.length > 0
                ? isLight
                  ? 'hover:bg-emerald-100 text-stone-700'
                  : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-200'
                : 'opacity-30 cursor-not-allowed'
            }`}
            title="やり直し (Redo)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-[1px] h-4 bg-stone-300 dark:bg-stone-700 mx-0.5 shrink-0" />

          {/* Guides Toggles */}
          <button
            onClick={() => setShowKanjiGuides(!showKanjiGuides)}
            className={`p-1 px-1.5 sm:px-2 rounded text-[11px] font-bold border transition-colors shrink-0 ${
              showKanjiGuides
                ? isLight
                  ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                  : 'bg-emerald-950 border-emerald-600 text-emerald-300'
                : isLight
                ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-500 hover:bg-stone-50'
                : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-400 hover:bg-[var(--fcs-surface-hover)]'
            }`}
            title="偏旁分割・配置ガイド線の表示切替"
          >
            偏旁
          </button>

          <button
            onClick={() => setIsWireframeMode(!isWireframeMode)}
            className={`p-1 px-1.5 sm:px-2 rounded text-[11px] font-bold border transition-colors shrink-0 ${
              isWireframeMode
                ? isLight
                  ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                  : 'bg-emerald-950 border-emerald-600 text-emerald-300'
                : isLight
                ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-500 hover:bg-stone-50'
                : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-400 hover:bg-[var(--fcs-surface-hover)]'
            }`}
            title="パス輪郭のみ表示（ワイヤーフレーム表示 / 塗りつぶし切替）"
          >
            輪郭のみ
          </button>

          <button
            onClick={() => setShowNineBoxes(!showNineBoxes)}
            className={`p-1 px-1.5 sm:px-2 rounded text-[11px] font-bold border transition-colors shrink-0 ${
              showNineBoxes
                ? isLight
                  ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                  : 'bg-emerald-950 border-emerald-600 text-emerald-300'
                : isLight
                ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-500 hover:bg-stone-50'
                : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-400 hover:bg-[var(--fcs-surface-hover)]'
            }`}
            title="九宮格 (3×3) ガイドの表示切替"
          >
            九宮格
          </button>

          {/* Magnetic Snapping Toggle */}
          <button
            onClick={() => setIsSnapEnabled(!isSnapEnabled)}
            className={`p-1 px-1.5 sm:px-2 rounded text-[11px] font-bold border transition-colors shrink-0 flex items-center space-x-1 ${
              isSnapEnabled
                ? isLight
                  ? 'bg-cyan-100 border-cyan-400 text-cyan-950'
                  : 'bg-cyan-950 border-cyan-600 text-cyan-200'
                : isLight
                ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-500 hover:bg-stone-50'
                : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-400 hover:bg-[var(--fcs-surface-hover)]'
            }`}
            title="ガイド線・グリッド交点への磁気自動スナップ吸着 (ON/OFF)"
          >
            <CircleDot className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
            <span>吸着</span>
          </button>

          {/* Target Character Watermark Guide & Related Kanji Picker */}
          <RadicalWatermarkToolbarGroup
            isLight={isLight}
            showWatermark={showWatermark}
            setShowWatermark={setShowWatermark}
            watermarkChar={watermarkChar}
            setWatermarkChar={setWatermarkChar}
            selectedChar={selectedChar}
            watermarkOpacity={watermarkOpacity}
            setWatermarkOpacity={setWatermarkOpacity}
            showWatermarkPicker={showWatermarkPicker}
            setShowWatermarkPicker={setShowWatermarkPicker}
            relatedKanjiList={relatedKanjiList}
            watermarkScale={watermarkScale}
            setWatermarkScale={setWatermarkScale}
            notify={notify}
            activePart={activePart}
          />

          {/* Clear All */}
          <button
            onClick={handleClearCanvas}
            disabled={!activePart || (activePart.contours?.length ?? 0) === 0}
            className={`p-1.5 rounded text-xs transition-colors shrink-0 ${
              activePart && (activePart.contours?.length ?? 0) > 0
                ? 'text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                : 'opacity-30 cursor-not-allowed text-stone-400'
            }`}
            title="輪郭を全消去"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      {/* Mobile-only menus: rendered outside the horizontal scroll container so they are not clipped (below 640px) */}
      {showShapeMenu && (
        <RadicalMobileShapeMenu
          toolMode={toolMode}
          setToolMode={setToolMode}
          setActiveShapeType={setActiveShapeType}
          setShowShapeMenu={setShowShapeMenu}
          isLight={isLight}
        />
      )}
      {showWatermarkPicker && (
        <RadicalWatermarkPickerPopover
          isLight={isLight}
          activePart={activePart}
          relatedKanjiList={relatedKanjiList}
          watermarkChar={watermarkChar}
          setWatermarkChar={setWatermarkChar}
          setShowWatermark={setShowWatermark}
          watermarkOpacity={watermarkOpacity}
          setWatermarkOpacity={setWatermarkOpacity}
          watermarkScale={watermarkScale}
          setWatermarkScale={setWatermarkScale}
          setShowWatermarkPicker={setShowWatermarkPicker}
          notify={notify}
          containerClassName="absolute top-full right-2 mt-1.5 z-40 p-3 rounded-xl border w-72 max-w-[calc(100vw-1rem)] space-y-2.5 sm:hidden"
        />
      )}
    </div>
  );
});
RadicalCanvasToolbar.displayName = 'RadicalCanvasToolbar';
