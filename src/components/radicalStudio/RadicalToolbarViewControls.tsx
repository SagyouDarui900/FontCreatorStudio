import React from 'react';
import {
  CircleDot,
  ZoomOut,
  ZoomIn,
  Maximize2,
  Undo2,
  Redo2,
  Trash2,
} from 'lucide-react';
import { CustomPart, PathContour } from '../../types';
import { ThemeClasses, getThemeClasses } from '../../utils/theme';
import { RADICAL_MAX_ZOOM, RADICAL_MIN_ZOOM } from './useRadicalCanvas';
import { RadicalWatermarkToolbarGroup } from './RadicalWatermarkControls';

export interface RadicalToolbarViewControlsProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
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
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  handleClearCanvas: () => void;
  activePart: CustomPart | null;
}

export const RadicalToolbarViewControls: React.FC<RadicalToolbarViewControlsProps> = ({
  isLight,
  themeClasses,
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
  notify,
  handleClearCanvas,
  activePart,
}) => {
  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');
  const iconBtnClass = `p-1.5 rounded text-xs transition-colors ${tc.textPrimary} ${tc.activeToolHover}`;
  const inactiveGuideClass = `bg-[var(--fcs-surface-card)] ${tc.border} ${tc.textMuted} ${tc.activeToolHover}`;

  return (
    <div className="flex items-center space-x-0.5 sm:space-x-1 shrink-0 ml-auto">
      {/* Zoom Controls */}
      <div className={`flex items-center space-x-0.5 border-r pr-1 mr-0.5 ${tc.border} shrink-0`}>
        <button
          onClick={() =>
            handleZoomStep
              ? handleZoomStep(0.8)
              : setZoom((z) => Math.max(RADICAL_MIN_ZOOM, Number((z * 0.8).toFixed(2))))
          }
          className={iconBtnClass}
          title="縮小"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className={`text-[10.5px] font-mono font-bold px-1 min-w-[36px] text-center ${tc.textMuted}`}>
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() =>
            handleZoomStep
              ? handleZoomStep(1.25)
              : setZoom((z) => Math.min(RADICAL_MAX_ZOOM, Number((z * 1.25).toFixed(2))))
          }
          className={iconBtnClass}
          title="拡大"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={resetView}
          className={`p-1.5 rounded text-xs transition-colors ${tc.textMuted} ${tc.activeToolHover}`}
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
            ? `${tc.textPrimary} ${tc.activeToolHover}`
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
            ? `${tc.textPrimary} ${tc.activeToolHover}`
            : 'opacity-30 cursor-not-allowed'
        }`}
        title="やり直し (Redo)"
      >
        <Redo2 className="w-3.5 h-3.5" />
      </button>

      <div className={`w-[1px] h-4 border-l ${tc.border} mx-0.5 shrink-0`} />

      {/* Guides Toggles */}
      <button
        onClick={() => setShowKanjiGuides(!showKanjiGuides)}
        className={`p-1 px-1.5 sm:px-2 rounded text-[11px] font-bold border transition-colors shrink-0 ${
          showKanjiGuides ? tc.accentBadge : inactiveGuideClass
        }`}
        title="偏旁分割・配置ガイド線の表示切替"
      >
        偏旁
      </button>

      <button
        onClick={() => setIsWireframeMode(!isWireframeMode)}
        className={`p-1 px-1.5 sm:px-2 rounded text-[11px] font-bold border transition-colors shrink-0 ${
          isWireframeMode ? tc.accentBadge : inactiveGuideClass
        }`}
        title="パス輪郭のみ表示（ワイヤーフレーム表示 / 塗りつぶし切替）"
      >
        輪郭のみ
      </button>

      <button
        onClick={() => setShowNineBoxes(!showNineBoxes)}
        className={`p-1 px-1.5 sm:px-2 rounded text-[11px] font-bold border transition-colors shrink-0 ${
          showNineBoxes ? tc.accentBadge : inactiveGuideClass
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
            : inactiveGuideClass
        }`}
        title="ガイド線・グリッド交点への磁気自動スナップ吸着 (ON/OFF)"
      >
        <CircleDot className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
        <span>吸着</span>
      </button>

      {/* Target Character Watermark Guide & Related Kanji Picker */}
      <RadicalWatermarkToolbarGroup
        isLight={isLight}
        themeClasses={tc}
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
  );
};
