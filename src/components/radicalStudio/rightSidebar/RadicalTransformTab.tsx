import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Layers,
  RefreshCw,
  FlipHorizontal,
  FlipVertical,
  RotateCw,
  Italic,
  FileCode,
  Upload,
  Copy,
  Trash2,
} from 'lucide-react';
import { CustomPart, PartCategory, RadicalPlacement } from '../../../types';
import { CATEGORY_TABS } from '../types';

interface RadicalTransformTabProps {
  isLight: boolean;
  activePart: CustomPart;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  handleUnionPart: () => void;
  handleNormalizeWinding: () => void;
  handleScalePart: (factor: number) => void;
  handleNudgePart: (dx: number, dy: number) => void;
  handleCenterPartInCanvas: () => void;
  handleFlipHPart: () => void;
  handleFlipVPart: () => void;
  handleRotatePart: (deg: number) => void;
  handleSlantPart: (deg: number) => void;
  handleFitToPlacement: (preset: RadicalPlacement) => void;
  handleExportPartSvg: () => void;
  svgFileInputRef: React.RefObject<HTMLInputElement | null>;
  handleDuplicatePart: (part: CustomPart, e: React.MouseEvent) => void;
  handleDeletePart: (id: string, e: React.MouseEvent) => void;
}

export const RadicalTransformTab: React.FC<RadicalTransformTabProps> = ({
  isLight,
  activePart,
  setParts,
  handleUnionPart,
  handleNormalizeWinding,
  handleScalePart,
  handleNudgePart,
  handleCenterPartInCanvas,
  handleFlipHPart,
  handleFlipVPart,
  handleRotatePart,
  handleSlantPart,
  handleFitToPlacement,
  handleExportPartSvg,
  svgFileInputRef,
  handleDuplicatePart,
  handleDeletePart,
}) => (
 <>
 {/* Part Info Form */}
 <div className="space-y-2.5">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-emerald-950 dark:text-emerald-300">
 パーツ基本情報
 </span>
 <div className="flex items-center justify-end">
 <span className="text-[10px] text-stone-400 font-mono">
 ID: {activePart.id.slice(0, 8)}
 </span>
 </div>
 </div>

 <div>
 <label className="text-[11px] font-semibold block text-stone-500 mb-1">
 パーツ名
 </label>
 <input
 type="text"
 value={activePart.name || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setParts((prev) =>
                          prev.map((p) => (p.id === activePart.id ? { ...p, name: val, updatedAt: Date.now() } : p))
                        );
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-md text-xs font-bold border outline-hidden ${
                        isLight
                          ? 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)] focus:border-emerald-700'
                          : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] focus:border-emerald-500 text-emerald-100'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold block text-stone-500 mb-1">
                      部位・カテゴリ分類
                    </label>
                    <select
                      value={activePart.category || 'other'}
                      onChange={(e) => {
                        const cat = e.target.value as PartCategory;
                        setParts((prev) =>
                          prev.map((p) => (p.id === activePart.id ? { ...p, category: cat, updatedAt: Date.now() } : p))
                        );
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-md text-xs font-medium border outline-hidden ${
                        isLight
                          ? 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)]'
                          : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100'
                      }`}
                    >
                      {CATEGORY_TABS.filter((c) => c.id !== 'all').map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold block text-stone-500 mb-1">
                      説明・メモ
                    </label>
                    <textarea
                      value={activePart.description || ''}
                      placeholder="使い回し用のメモや構成要素..."
                      rows={2}
                      onChange={(e) => {
                        const val = e.target.value;
                        setParts((prev) =>
                          prev.map((p) => (p.id === activePart.id ? { ...p, description: val, updatedAt: Date.now() } : p))
                        );
                      }}
 className={`w-full px-2.5 py-1.5 rounded-md text-xs border outline-hidden resize-none ${
 isLight
 ? 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)]'
 : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100'
 }`}
 />
 </div>
 </div>

 {/* Overlap & White Gap Resolver Section */}
 <div className="border-t border-stone-200/60 dark:border-stone-800/60 pt-3 space-y-2">
 <div className="flex items-center space-x-1.5">
 <Layers className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
 <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
 重なり・白抜け防止ツール
 </span>
 </div>
 <p className="text-[10.5px] text-stone-500 dark:text-stone-400 leading-relaxed">
 手書き筆ストロークやパーツ交差時の白抜けを、ブール演算合体で防止します。
 </p>
 <div className="space-y-1.5 pt-1">
 <button
 onClick={handleUnionPart}
 className={`w-full py-2 px-2.5 rounded-lg font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors ${
 isLight
 ? 'bg-emerald-800 text-white hover:bg-emerald-900'
 : 'bg-emerald-600 text-white hover:bg-emerald-500'
 }`}
 >
 <Layers className="w-4 h-4" />
 <span>重なり合う線を合体 (白抜け解消)</span>
 </button>
 <button
 onClick={handleNormalizeWinding}
 className={`w-full py-1.5 px-2.5 rounded-lg font-semibold text-xs flex items-center justify-center space-x-1.5 border transition-colors ${
 isLight
 ? 'bg-[var(--fcs-surface-card)] border-stone-300 text-stone-800 hover:bg-stone-50'
 : 'bg-[var(--fcs-surface-card)] border-stone-700 text-stone-200 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 >
 <RefreshCw className="w-3.5 h-3.5" />
 <span>輪郭の向き（Winding）をTrueType規格に統一</span>
 </button>
 </div>
 </div>

 {/* Transform & Geometry Manipulation Section */}
 <div className="border-t border-stone-200/60 dark:border-stone-800/60 pt-3 space-y-3">
 <span className="text-xs font-bold block text-stone-800 dark:text-stone-200">
 形状・位置の精密変形
 </span>

 {/* Scaling Controls */}
 <div>
 <div className="flex items-center justify-between text-[11px] font-semibold text-stone-500 mb-1">
 <span>拡大 / 縮小</span>
 <div className="flex items-center space-x-1">
 <button
 onClick={() => handleScalePart(0.9)}
 className="px-2 py-0.5 rounded border text-[10px] hover:bg-emerald-100 dark:hover:bg-[var(--fcs-surface-hover)]"
 >
 -10%
 </button>
 <button
 onClick={() => handleScalePart(1.1)}
 className="px-2 py-0.5 rounded border text-[10px] hover:bg-emerald-100 dark:hover:bg-[var(--fcs-surface-hover)]"
 >
 +10%
 </button>
 </div>
 </div>
 <div className="grid grid-cols-4 gap-1">
 {[0.5, 0.75, 1.25, 1.5].map((fac) => (
 <button
 key={fac}
 onClick={() => handleScalePart(fac)}
 className={`py-1 rounded text-center text-[10px] font-semibold border transition-colors ${
 isLight ? 'bg-stone-50 border-stone-200 hover:bg-emerald-50' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border-strong)] hover:bg-[var(--fcs-surface-hover)]'
 }`}
 >
 {fac * 100}%
 </button>
 ))}
 </div>
 </div>

 {/* Nudge & Position Arrow Pad */}
 <div>
 <label className="text-[11px] font-semibold block text-stone-500 mb-1.5">
 位置微調整 (矢印で移動)
 </label>
 <div className="flex flex-col items-center space-y-1">
 <button
 onClick={() => handleNudgePart(0, -25)}
 className="w-16 py-1 rounded border text-xs flex justify-center hover:bg-emerald-50 dark:hover:bg-[var(--fcs-surface-hover)]"
 title="上に移動"
 aria-label="上に移動"
 >
 <ChevronUp className="w-3.5 h-3.5" />
 </button>
 <div className="flex items-center space-x-2">
 <button
 onClick={() => handleNudgePart(-25, 0)}
 className="w-14 py-1 rounded border text-xs flex justify-center hover:bg-emerald-50 dark:hover:bg-[var(--fcs-surface-hover)]"
 title="左に移動"
 aria-label="左に移動"
 >
 <ChevronLeft className="w-3.5 h-3.5" />
 </button>
 <button
 onClick={handleCenterPartInCanvas}
 className="px-3 py-1 rounded font-bold text-[10.5px] bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
 title="キャンバス中央に揃える"
 >
 中央揃え
 </button>
 <button
 onClick={() => handleNudgePart(25, 0)}
 className="w-14 py-1 rounded border text-xs flex justify-center hover:bg-emerald-50 dark:hover:bg-[var(--fcs-surface-hover)]"
 title="右に移動"
 aria-label="右に移動"
 >
 <ChevronRight className="w-3.5 h-3.5" />
 </button>
 </div>
 <button
 onClick={() => handleNudgePart(0, 25)}
 className="w-16 py-1 rounded border text-xs flex justify-center hover:bg-emerald-50 dark:hover:bg-[var(--fcs-surface-hover)]"
 title="下に移動"
 aria-label="下に移動"
 >
 <ChevronDown className="w-3.5 h-3.5" />
 </button>
 </div>
 </div>

 {/* Rotation & Flip */}
 <div>
 <label className="text-[11px] font-semibold block text-stone-500 mb-1.5">
 反転・回転・傾斜
 </label>
 <div className="grid grid-cols-4 gap-1.5">
 <button
 onClick={handleFlipHPart}
 className={`py-1.5 rounded text-[10.5px] font-semibold border flex flex-col items-center justify-center ${
 isLight ? 'bg-stone-50 hover:bg-emerald-50' : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)]'
 }`}
 title="左右反転"
 >
 <FlipHorizontal className="w-3.5 h-3.5 mb-0.5" />
 <span>左右反転</span>
 </button>
 <button
 onClick={handleFlipVPart}
 className={`py-1.5 rounded text-[10.5px] font-semibold border flex flex-col items-center justify-center ${
 isLight ? 'bg-stone-50 hover:bg-emerald-50' : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)]'
 }`}
 title="上下反転"
 >
 <FlipVertical className="w-3.5 h-3.5 mb-0.5" />
 <span>上下反転</span>
 </button>
 <button
 onClick={() => handleRotatePart(90)}
 className={`py-1.5 rounded text-[10.5px] font-semibold border flex flex-col items-center justify-center ${
 isLight ? 'bg-stone-50 hover:bg-emerald-50' : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)]'
 }`}
 title="90度時計回りに回転"
 >
 <RotateCw className="w-3.5 h-3.5 mb-0.5" />
 <span>90°回転</span>
 </button>
 <button
 onClick={() => handleSlantPart(10)}
 className={`py-1.5 rounded text-[10.5px] font-semibold border flex flex-col items-center justify-center ${
 isLight ? 'bg-stone-50 hover:bg-emerald-50' : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)]'
 }`}
 title="右に10度傾斜（イタリック）"
 >
 <Italic className="w-3.5 h-3.5 mb-0.5" />
 <span>傾斜 10°</span>
 </button>
 </div>
 </div>

 {/* Fit to Slot Presets */}
 <div>
 <label className="text-[11px] font-semibold block text-stone-500 mb-1.5">
 偏旁枠への自動変形フィット
 </label>
 <div className="grid grid-cols-4 gap-1.5 text-[10px]">
 <button
 onClick={() => handleFitToPlacement('hen')}
 className="py-1.5 rounded font-bold border bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
 >
 偏枠へ
 </button>
 <button
 onClick={() => handleFitToPlacement('tsukuri')}
 className="py-1.5 rounded font-bold border bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
 >
 旁枠へ
 </button>
 <button
 onClick={() => handleFitToPlacement('kanmuri')}
 className="py-1.5 rounded font-bold border bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
 >
 冠枠へ
 </button>
 <button
 onClick={() => handleFitToPlacement('ashi')}
 className="py-1.5 rounded font-bold border bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
 >
 脚枠へ
 </button>
 </div>
 </div>
 </div>

 {/* SVG Single Export / Import for this part */}
 <div className="grid grid-cols-2 gap-2 pt-1">
 <button
 onClick={handleExportPartSvg}
 className={`py-2 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors ${
 isLight
 ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-700 hover:bg-emerald-50 hover:text-emerald-900'
 : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 title="このパーツを単体SVGファイルとして書き出し"
 >
 <FileCode className="w-3.5 h-3.5" />
 <span>単体SVG出力</span>
 </button>
 <button
 onClick={() => svgFileInputRef.current?.click()}
 className={`py-2 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors ${
 isLight
 ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-700 hover:bg-emerald-50 hover:text-emerald-900'
 : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 title="外部SVGファイルをこのパーツにインポート"
 >
 <Upload className="w-3.5 h-3.5" />
 <span>単体SVG読込</span>
 </button>
 </div>

 {/* Duplicate & Delete Part */}
 <div className="flex items-center space-x-2 pt-2 border-t border-stone-200 dark:border-stone-800">
 <button
 onClick={(e) => handleDuplicatePart(activePart, e)}
 className={`flex-1 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-center space-x-1 ${
 isLight ? 'bg-stone-50 hover:bg-emerald-50' : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)]'
 }`}
 >
 <Copy className="w-3.5 h-3.5" />
 <span>パーツを複製</span>
 </button>
 <button
 onClick={(e) => handleDeletePart(activePart.id, e)}
 className="py-1.5 px-3 rounded-lg border text-xs font-semibold text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 border-rose-200 dark:border-rose-900"
 >
 <Trash2 className="w-3.5 h-3.5" />
 </button>
 </div>
 </>
);
