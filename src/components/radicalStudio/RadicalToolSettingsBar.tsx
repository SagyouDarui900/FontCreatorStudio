import React from 'react';
import {
  Layers,
  Minus,
  Plus,
  Shapes,
  PenTool,
  Eraser,
  MousePointer,
  Slash,
} from 'lucide-react';
import { CustomPart, ToolMode, BrushStyle, PathContour } from '../../types';
import { ThemeClasses, getThemeClasses } from '../../utils/theme';
import { isShapeToolMode } from '../../utils/path';
import {
  RADICAL_BRUSH_STYLE_OPTIONS,
  RadicalBrushSettingsGroup,
} from './RadicalBrushSettingsGroup';

export { RADICAL_BRUSH_STYLE_OPTIONS };

export interface RadicalToolSettingsBarProps {
  toolMode: ToolMode;
  isLight: boolean;
  themeClasses?: ThemeClasses;
  brushStyle: BrushStyle;
  setBrushStyle: (style: BrushStyle) => void;
  isAutoUnionMode: boolean;
  setIsAutoUnionMode: (mode: boolean) => void;
  brushWidth: number;
  setBrushWidth: React.Dispatch<React.SetStateAction<number>>;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  setPressureSensitivity: (val: 'high' | 'normal' | 'low' | 'off') => void;
  isStraightMode: boolean;
  setIsStraightMode: (mode: boolean) => void;
  showPenShortcutsHelp: boolean;
  setShowPenShortcutsHelp: (show: boolean) => void;
  eraserMode: 'stroke' | 'cut' | 'node';
  setEraserMode: (mode: 'stroke' | 'cut' | 'node') => void;
  eraserRadius: number;
  setEraserRadius: (radius: number) => void;
  isEraserStraightMode?: boolean;
  setIsEraserStraightMode?: (mode: boolean) => void;
  selectedNodeId: string | null;
  selectedContourId: string | null;
  handleToggleSelectedNodeType: () => void;
  handleDeleteSelectedNode: () => void;
  handleDuplicateSelectedContour: () => void;
  handleDeleteSelectedContour: () => void;
  activePart: CustomPart | null;
  handleUnionPart: () => void;
  activePenContour: PathContour | null;
  isPenNearFirstNode: boolean;
  isShapeShiftLockRatio?: boolean;
  setIsShapeShiftLockRatio?: React.Dispatch<React.SetStateAction<boolean>>;
  isShapeAltFromCenter?: boolean;
  setIsShapeAltFromCenter?: React.Dispatch<React.SetStateAction<boolean>>;
}

export const RadicalToolSettingsBar: React.FC<RadicalToolSettingsBarProps> = React.memo(({
  toolMode,
  isLight,
  themeClasses,
  brushStyle,
  setBrushStyle,
  isAutoUnionMode,
  setIsAutoUnionMode,
  brushWidth,
  setBrushWidth,
  pressureSensitivity,
  setPressureSensitivity,
  isStraightMode,
  setIsStraightMode,
  showPenShortcutsHelp,
  setShowPenShortcutsHelp,
  eraserMode,
  setEraserMode,
  eraserRadius,
  setEraserRadius,
  isEraserStraightMode = false,
  setIsEraserStraightMode,
  selectedNodeId,
  selectedContourId,
  handleToggleSelectedNodeType,
  handleDeleteSelectedNode,
  handleDuplicateSelectedContour,
  handleDeleteSelectedContour,
  activePart,
  handleUnionPart,
  activePenContour,
  isPenNearFirstNode,
  isShapeShiftLockRatio = false,
  setIsShapeShiftLockRatio,
  isShapeAltFromCenter = false,
  setIsShapeAltFromCenter,
}) => {
  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');
  const toggleInactiveClass = `bg-[var(--fcs-surface-card)] ${tc.textMuted} ${tc.border}`;
  const actionBtnClass = `px-2 py-0.5 rounded text-[11px] font-semibold bg-[var(--fcs-surface-card)] ${tc.textPrimary} ${tc.border} ${tc.activeToolHover} border transition-colors`;

  return (
     <div
 className={`px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0 overflow-x-auto scrollbar-thin scrollbar-thumb-stone-300 dark:scrollbar-thumb-stone-700 min-w-0 text-xs ${
 isLight ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
 }`}
 >
 {toolMode === 'brush' ? (
 /* ================= BRUSH TOOL OPTIONS ================= */
 <RadicalBrushSettingsGroup
   isLight={isLight}
   themeClasses={tc}
   brushStyle={brushStyle}
   setBrushStyle={setBrushStyle}
   isAutoUnionMode={isAutoUnionMode}
   setIsAutoUnionMode={setIsAutoUnionMode}
   brushWidth={brushWidth}
   setBrushWidth={setBrushWidth}
   pressureSensitivity={pressureSensitivity}
   setPressureSensitivity={setPressureSensitivity}
   isStraightMode={isStraightMode}
   setIsStraightMode={setIsStraightMode}
 />
  ) : isShapeToolMode(toolMode) ? (
  /* ================= SHAPE TOOL OPTIONS ================= */
  <div className="flex items-center space-x-2.5 sm:space-x-4 shrink-0 w-full justify-between">
  <div className="flex items-center space-x-2 shrink-0">
  <span className={`text-[11px] font-bold shrink-0 flex items-center space-x-1 ${tc.textMuted}`}>
  <Shapes className={`w-3.5 h-3.5 ${tc.accentText}`} />
  <span>図形描画:</span>
  </span>

  {toolMode === 'line' && (
  <div className={`flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[var(--fcs-surface-card)] border ${tc.border} shrink-0`}>
  <span className={`text-[10.5px] font-bold ${tc.textMuted}`}>太さ</span>
  <button
  type="button"
  onClick={() => setBrushWidth((w) => Math.max(2, w - 4))}
  disabled={brushWidth <= 2}
  className={`w-5 h-5 rounded flex items-center justify-center bg-[var(--fcs-surface)] border ${tc.border} ${tc.textPrimary} ${tc.activeToolHover} disabled:opacity-30`}
  title="線の太さを細く (-4px)"
  >
  <Minus className="w-2.5 h-2.5" />
  </button>
  <span className={`font-mono tabular-nums font-bold text-[11px] min-w-[34px] text-center ${tc.accentText}`}>
  {brushWidth}px
  </span>
  <button
  type="button"
  onClick={() => setBrushWidth((w) => Math.min(120, w + 4))}
  disabled={brushWidth >= 120}
  className={`w-5 h-5 rounded flex items-center justify-center bg-[var(--fcs-surface)] border ${tc.border} ${tc.textPrimary} ${tc.activeToolHover} disabled:opacity-30`}
  title="線の太さを太く (+4px)"
  >
  <Plus className="w-2.5 h-2.5" />
  </button>
  </div>
  )}

  {setIsShapeShiftLockRatio && (
  <button
  type="button"
  onClick={() => setIsShapeShiftLockRatio((v) => !v)}
  className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors shrink-0 ${
  isShapeShiftLockRatio ? tc.accentBadge : toggleInactiveClass
  }`}
  title={toolMode === 'line' ? '直線バーの角度を45°刻みに固定 (Shift)' : '縦横比1:1の正形に固定 (Shift)'}
  >
  {toolMode === 'line'
  ? isShapeShiftLockRatio ? '角度: 45°固定' : '自由角度 (Shift)'
  : isShapeShiftLockRatio ? '正形固定: ON' : '自由比率 (Shift)'}
  </button>
  )}

  {setIsShapeAltFromCenter && (
  <button
  type="button"
  onClick={() => setIsShapeAltFromCenter((v) => !v)}
  className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors shrink-0 ${
  isShapeAltFromCenter ? tc.accentBadge : toggleInactiveClass
  }`}
  title="ドラッグ開始点を中心に図形を拡大配置 (Alt)"
  >
  中心基準: {isShapeAltFromCenter ? 'ON' : 'OFF'}
  </button>
  )}

  {/* Auto-Union Switch for Shape */}
  <button
  onClick={() => setIsAutoUnionMode(!isAutoUnionMode)}
  className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors flex items-center space-x-1 shrink-0 ${
  isAutoUnionMode ? tc.accentBadge : toggleInactiveClass
  }`}
  title="描画した図形を既存の部首パーツに自動合成・合体します"
  >
  <Layers className={`w-3 h-3 ${tc.accentText}`} />
  <span>合体加筆: {isAutoUnionMode ? 'ON' : 'OFF'}</span>
  </button>

  <button
  onClick={handleUnionPart}
  disabled={!activePart || (activePart.contours?.length ?? 0) === 0}
  className={actionBtnClass}
  title="現在の部首パーツと合体する"
  >
  既存パーツと合体
  </button>
  </div>

  <div className={`flex items-center space-x-2 text-[11px] ${tc.textMuted}`}>
  <span>ドラッグして図形を配置 (Shift: 正形/45°, Alt: 中心基準)</span>
  </div>
  </div>
 ) : toolMode === 'pen' ? (
 /* ================= PEN TOOL OPTIONS & TIPS ================= */
 <div className="flex items-center space-x-2 sm:space-x-3 shrink-0 w-full justify-between">
 <div className="flex items-center space-x-2 shrink-0">
 <span className={`text-[11px] font-bold flex items-center space-x-1 ${tc.accentText}`}>
 <PenTool className={`w-3.5 h-3.5 ${tc.accentText}`} />
 <span>ベジェペン操作:</span>
 </span>
 <span className={`text-[11px] ${tc.textMuted}`}>
 クリックで角頂点、ドラッグで滑らかな曲率ハンドル
 </span>
 {/* Auto-Union Switch for Pen */}
 <button
 onClick={() => setIsAutoUnionMode(!isAutoUnionMode)}
 className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors flex items-center space-x-1 shrink-0 ml-2 ${
 isAutoUnionMode ? tc.accentBadge : toggleInactiveClass
 }`}
 title="パス確定時に既存の部首パーツに自動合成・合体します"
 >
 <Layers className={`w-3 h-3 ${tc.accentText}`} />
 <span>合体: {isAutoUnionMode ? 'ON' : 'OFF'}</span>
 </button>
 </div>

 <div className="flex items-center space-x-2 shrink-0">
 {activePenContour ? (
 <span className={`text-[11px] font-bold ${tc.accentText}`}>
 {isPenNearFirstNode ? '◎ 始点クリックでパスを閉じます' : `作図中 (${activePenContour.nodes.length}点)`}
 </span>
 ) : (
 <span className={`text-[11px] ${tc.textMuted}`}>
 キャンバスをクリックしてパスを開始
 </span>
 )}
 <button
 onClick={() => setShowPenShortcutsHelp(!showPenShortcutsHelp)}
 className={`text-[11px] underline font-medium ${tc.accentText}`}
 >
 ショートカット一覧
 </button>
 </div>
 </div>
 ) : toolMode === 'eraser' ? (
 /* ================= ERASER TOOL OPTIONS ================= */
 <div className="flex items-center space-x-2.5 sm:space-x-4 shrink-0 w-full justify-between">
 <div className="flex items-center space-x-2 shrink-0">
 <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 shrink-0 flex items-center space-x-1">
 <Eraser className="w-3.5 h-3.5 text-rose-500" />
 <span>消しゴム:</span>
 </span>

 <div className="flex items-center space-x-1 bg-stone-100 dark:bg-[var(--fcs-surface-card)] p-0.5 rounded-lg border border-stone-200 dark:border-[var(--fcs-border)]">
 <button
 type="button"
 onClick={() => setEraserMode('stroke')}
 className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
 eraserMode === 'stroke'
 ? 'bg-rose-600 text-white'
 : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
 }`}
 title="交差した輪郭を一括削除"
 >
 輪郭一括
 </button>
 <button
 type="button"
 onClick={() => setEraserMode('cut')}
 className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
 eraserMode === 'cut'
 ? 'bg-rose-600 text-white'
 : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
 }`}
 title="ドラッグした軌跡でベジェ曲線を切断・削り取り"
 >
 部分割 (Cut)
 </button>
 <button
 type="button"
 onClick={() => setEraserMode('node')}
 className={`px-2.5 py-1 rounded text-[11px] font-bold transition-colors ${
 eraserMode === 'node'
 ? 'bg-rose-600 text-white'
 : 'text-stone-600 dark:text-stone-300 hover:text-stone-900'
 }`}
 title="範囲内のアンカーノードのみ削除"
 >
 ノード消去
 </button>
 </div>

 {/* Straight Cut Toggle in Cut Mode */}
 {eraserMode === 'cut' && setIsEraserStraightMode && (
 <button
 type="button"
 aria-pressed={isEraserStraightMode}
 onClick={() => setIsEraserStraightMode(!isEraserStraightMode)}
 className={`px-2 py-1 rounded text-[11px] font-bold border flex items-center space-x-1 transition-colors shrink-0 cursor-pointer ${
 isEraserStraightMode
 ? 'bg-rose-600 text-white border-rose-600'
 : 'bg-stone-100 dark:bg-[var(--fcs-surface-card)] text-stone-600 dark:text-stone-300 border-stone-200 dark:border-[var(--fcs-border)] hover:bg-stone-200'
 }`}
 title="始点から終点まで直線で切断・削り取り (Shiftドラッグで45°固定)"
 >
 <Slash className="w-3 h-3 shrink-0" />
 <span>{isEraserStraightMode ? '直線 ON' : '直線'}</span>
 </button>
 )}

 {/* Size Selector (displayed as diameter in font units to match main canvas) */}
 <div className="flex items-center space-x-1.5 ml-2">
 <span className="text-[10px] text-[var(--fcs-text-muted)]">直径(unit):</span>
 {(eraserMode === 'cut' ? [4, 8, 12, 24, 36, 50] : [12, 24, 36, 50]).map((sz) => (
 <button
 type="button"
 key={sz}
 onClick={() => setEraserRadius(sz)}
 title={`直径 ${sz * 2} unit（半径 ${sz} unit）`}
 className={`min-w-[26px] h-6 px-1 rounded-full text-[10px] font-mono tabular-nums font-bold flex items-center justify-center transition-colors cursor-pointer ${
 eraserRadius === sz
 ? 'bg-rose-600 text-white ring-1 ring-rose-400'
 : 'bg-[var(--fcs-surface-subtle)] text-[var(--fcs-text-muted)] hover:bg-[var(--fcs-surface-hover)] hover:text-[var(--fcs-text)]'
 }`}
 >
 {sz * 2}
 </button>
 ))}
 </div>
 </div>

 <div className="text-[11px] text-stone-400 hidden sm:block">
 {eraserMode === 'cut'
 ? (isEraserStraightMode ? '始点→終点を直線で切断（Shiftで45°固定）' : 'なぞった軌跡で輪郭を削り取ります（Shiftで直線カット）')
 : 'ドラッグまたはタップで消去します'}
 </div>
 </div>
 ) : (
 /* ================= SELECT / NODE TOOL OPTIONS ================= */
 <div className="flex items-center space-x-2 sm:space-x-4 shrink-0 w-full justify-between">
 <div className="flex items-center space-x-2 shrink-0">
 <span className={`text-[11px] font-bold flex items-center space-x-1 ${tc.textMuted}`}>
 <MousePointer className={`w-3.5 h-3.5 ${tc.accentText}`} />
 <span>選択中:</span>
 </span>

 {selectedNodeId ? (
 <div className="flex items-center space-x-1.5">
 <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${tc.accentBadge}`}>
 ノード選択中
 </span>
 <button
 onClick={handleToggleSelectedNodeType}
 className={actionBtnClass}
 title="角頂点(Corner)と滑らかな曲線頂点(Smooth)を切り替え"
 >
 曲率切替 (Smooth/Corner)
 </button>
 <button
 onClick={handleDeleteSelectedNode}
 className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 transition-colors"
 title="選択中のノードを削除 (Delete)"
 >
 ノード削除
 </button>
 </div>
 ) : selectedContourId ? (
 <div className="flex items-center space-x-1.5">
 <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${tc.accentBadge}`}>
 輪郭全体を選択中
 </span>
 <button
 onClick={handleDuplicateSelectedContour}
 className={actionBtnClass}
 title="選択した輪郭を複製"
 >
 輪郭を複製
 </button>
 <button
 onClick={handleUnionPart}
 className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors ${tc.accentBadge} ${tc.activeToolHover}`}
 title="全輪郭と結合して1つの輪郭に合体"
 >
 部首と合体
 </button>
 <button
 onClick={handleDeleteSelectedContour}
 className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 transition-colors"
 title="選択した輪郭を削除 (Delete)"
 >
 輪郭を削除
 </button>
 </div>
 ) : (
 <span className={`text-[11px] ${tc.textMuted}`}>
 頂点や輪郭をクリックして選択・ドラッグ移動
 </span>
 )}
 </div>

 <div className={`flex items-center space-x-2 text-[11px] ${tc.textMuted}`}>
 <span>キー: [V]選択 [P]ペン [B]ブラシ [E]消しゴム [H / Space]移動 [Del]削除 [Ctrl+A]全選択 [Ctrl+S]保存 [Ctrl+Z / Y]履歴</span>
 </div>
 </div>
 )}
 </div>
  );
});
RadicalToolSettingsBar.displayName = 'RadicalToolSettingsBar';
