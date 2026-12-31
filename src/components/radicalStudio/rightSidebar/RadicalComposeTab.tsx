import React from 'react';
import { BookmarkPlus, Plus } from 'lucide-react';
import { CustomPart, RadicalPlacement } from '../../../types';
import { KANJI_PRESETS_BY_CATEGORY } from '../types';
import type { getRadicalKanjiDatabase } from '../../../data/kanjiRadicalDatabase';
import type { groupContoursForRendering } from '../../../utils/path';

interface RadicalComposeTabProps {
  isLight: boolean;
  activePart: CustomPart;
  selectedChar: string;
  unitsPerEm: number;
  companionGhostPath: string | null;
  previewGroups: ReturnType<typeof groupContoursForRendering>;
  insertMode: 'single' | 'batch';
  setInsertMode: (mode: 'single' | 'batch') => void;
  insertPlacement: RadicalPlacement;
  setInsertPlacement: (placement: RadicalPlacement) => void;
  handleInsertToGlyph: (asBackground: boolean) => void;
  selectedBatchChars: string[];
  setSelectedBatchChars: React.Dispatch<React.SetStateAction<string[]>>;
  batchCharsInput: string;
  setBatchCharsInput: (val: string) => void;
  handleBatchInsertToGlyphs: (asBackground: boolean) => void;
  matchingDbEntry: ReturnType<typeof getRadicalKanjiDatabase>[number] | null;
  batchTargetCount: number;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  linkAsComponent?: boolean;
  setLinkAsComponent?: (val: boolean) => void;
}

export const RadicalComposeTab: React.FC<RadicalComposeTabProps> = ({
  isLight,
  activePart,
  selectedChar,
  unitsPerEm,
  companionGhostPath,
  previewGroups,
  insertMode,
  setInsertMode,
  insertPlacement,
  setInsertPlacement,
  handleInsertToGlyph,
  selectedBatchChars,
  setSelectedBatchChars,
  batchCharsInput,
  setBatchCharsInput,
  handleBatchInsertToGlyphs,
  matchingDbEntry,
  batchTargetCount,
  notify,
  linkAsComponent,
  setLinkAsComponent,
}) => (
 <>
 {/* Target Glyph Info */}
 <div
 className={`p-3 rounded-xl border flex items-center justify-between ${
 isLight ? 'bg-emerald-50/90 border-emerald-300' : 'bg-[var(--fcs-surface-active)] border-emerald-800'
 }`}
 >
 <div>
 <span className="text-[11px] font-semibold text-stone-500 block">合成対象の文字</span>
 <span className="text-xl font-bold font-serif text-emerald-950 dark:text-emerald-200">
 「{selectedChar}」
 </span>
 </div>
 <div className="text-right">
 <span className="text-[10px] text-stone-400 block">パーツ名</span>
 <span className="text-xs font-bold text-emerald-800 dark:text-emerald-400">
 {activePart.name}
 </span>
 </div>
 </div>

 {/* Spacious Live Kanji Composition Simulator */}
 <div
 className={`p-3.5 rounded-xl border space-y-2.5 ${
 isLight ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] ' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
 }`}
 >
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-emerald-950 dark:text-emerald-300">
 漢字合成シミュレータ
 </span>
 <span className="text-[10.5px] text-stone-400 font-medium">{unitsPerEm}×{unitsPerEm} 仮想漢字枠</span>
 </div>

 {/* Large Composite Preview Frame */}
 <div
 className={`w-full aspect-square max-w-[280px] mx-auto rounded-xl border-2 flex items-center justify-center relative p-3 transition-colors ${
 isLight
 ? 'bg-[var(--fcs-surface-card)] border-emerald-200'
 : 'bg-[var(--fcs-surface-inset)] border-emerald-900/60'
 }`}
 >
 <svg viewBox={`0 0 ${unitsPerEm} ${unitsPerEm}`} className="w-full h-full">
 {/* Nine-box grid guide in preview */}
 <line x1={unitsPerEm / 3} y1={0} x2={unitsPerEm / 3} y2={unitsPerEm} stroke="#3b82f6" strokeWidth={1} strokeDasharray="4 4" opacity={0.3} />
 <line x1={(2 * unitsPerEm) / 3} y1={0} x2={(2 * unitsPerEm) / 3} y2={unitsPerEm} stroke="#3b82f6" strokeWidth={1} strokeDasharray="4 4" opacity={0.3} />
 <line x1={0} y1={unitsPerEm / 3} x2={unitsPerEm} y2={unitsPerEm / 3} stroke="#3b82f6" strokeWidth={1} strokeDasharray="4 4" opacity={0.3} />
 <line x1={0} y1={(2 * unitsPerEm) / 3} x2={unitsPerEm} y2={(2 * unitsPerEm) / 3} stroke="#3b82f6" strokeWidth={1} strokeDasharray="4 4" opacity={0.3} />

 {/* Center Crosshair */}
 <line x1={unitsPerEm / 2} y1={0} x2={unitsPerEm / 2} y2={unitsPerEm} stroke="#10b981" strokeWidth={1.5} strokeDasharray="4 4" opacity={0.4} />
 <line x1={0} y1={unitsPerEm / 2} x2={unitsPerEm} y2={unitsPerEm / 2} stroke="#10b981" strokeWidth={1.5} strokeDasharray="4 4" opacity={0.4} />

 {/* Companion ghost radical to simulate actual character balance */}
 {companionGhostPath && (
 <g opacity={0.3}>
 <path
 d={companionGhostPath}
 fill={isLight ? '#475569' : '#94a3b8'}
 />
 </g>
 )}

                    {/* Render Current Part positioned per insertPlacement */}
                    {previewGroups.map((group) => (
                      <path
                        key={group.id}
                        d={group.d}
                        fill={isLight ? '#064e3b' : '#34d399'}
                        fillRule={group.fillRule}
                      />
                    ))}
 </svg>
 </div>
 <p className="text-[10.5px] text-stone-500 leading-relaxed text-center break-words">
 選択中の配置設定（{insertPlacement}）に従って自動変形・配置された姿をプレビューしています
 </p>
 </div>

 {/* Insertion Mode Switcher: Single vs Batch */}
 <div className="flex rounded-xl p-1 border border-emerald-300 dark:border-emerald-800 bg-stone-100 dark:bg-[var(--fcs-surface)]">
 <button
 onClick={() => setInsertMode('single')}
 className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors ${
 insertMode === 'single'
 ? isLight
 ? 'bg-[var(--fcs-surface-card)] text-emerald-950 '
 : 'bg-emerald-700 text-white '
 : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
 }`}
 >
 単一文字へ挿入
 </button>
 <button
 onClick={() => setInsertMode('batch')}
 className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors ${
 insertMode === 'batch'
 ? isLight
 ? 'bg-[var(--fcs-surface-card)] text-emerald-950 '
 : 'bg-emerald-700 text-white '
 : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
 }`}
 >
 複数文字へ一括挿入
 </button>
 </div>

 {/* Placement Preset Selector */}
 <div
 className={`p-3 rounded-xl border space-y-2 ${
 isLight ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
 }`}
 >
 <label className="text-xs font-bold block text-stone-800 dark:text-stone-200">
 文字への自動配置位置を選択
 </label>
 <div className="grid grid-cols-3 gap-1.5 text-[11px]">
 {[
 { id: 'original', label: 'そのまま (原寸)' },
 { id: 'hen', label: '偏 (左46%)' },
 { id: 'tsukuri', label: '旁 (右46%)' },
 { id: 'kanmuri', label: '冠 (上36%)' },
 { id: 'ashi', label: '脚 (下36%)' },
 { id: 'tare', label: '垂 (左上)' },
 { id: 'nyo', label: '繞 (左下)' },
 { id: 'kamae', label: '構 (外枠)' },
 { id: 'center_small', label: '中央縮小 (60%)' },
 ].map((p) => (
 <button
 key={p.id}
 onClick={() => setInsertPlacement(p.id as RadicalPlacement)}
 className={`py-2 rounded-lg text-center font-bold border transition-colors ${
 insertPlacement === p.id
 ? isLight
 ? 'bg-emerald-800 text-white border-emerald-800 '
 : 'bg-emerald-600 text-white border-emerald-600 '
 : isLight
 ? 'bg-stone-50 border-[var(--fcs-border-strong)] text-stone-700 hover:bg-emerald-50'
 : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 >
 {p.label}
 </button>
 ))}
 </div>
 </div>

 {/* Single Insert Mode Controls */}
 {insertMode === 'single' ? (
 <div className="space-y-2 pt-2">
 {setLinkAsComponent && (
 <label
 className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
 isLight
 ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
 : 'bg-[var(--fcs-surface-active)] border-emerald-800/70 text-emerald-100'
 }`}
 >
 <input
 type="checkbox"
 checked={Boolean(linkAsComponent)}
 onChange={(e) => setLinkAsComponent(e.target.checked)}
 className="mt-0.5 accent-emerald-700 cursor-pointer"
 />
 <span className="leading-snug">
 <strong className="block">部品としてリンク配置（親パーツ編集時に連動更新）</strong>
 <span className="text-[10px] opacity-75">パーツ更新時に配置済み漢字の輪郭を同期できます</span>
 </span>
 </label>
 )}
 <button
 type="button"
 onClick={() => handleInsertToGlyph(true)}
 className={`w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center space-x-2 transition-colors ${
 isLight
 ? 'bg-emerald-800 text-white hover:bg-emerald-900'
 : 'bg-emerald-600 text-white hover:bg-emerald-500'
 }`}
 >
 <BookmarkPlus className="w-4 h-4" />
 <span>文字「{selectedChar}」に挿入して閉じる</span>
 </button>
 <button
 onClick={() => handleInsertToGlyph(false)}
 className={`w-full py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center space-x-1.5 border transition-colors ${
 isLight
 ? 'bg-[var(--fcs-surface-card)] border-emerald-300 text-emerald-900 hover:bg-emerald-50'
 : 'bg-[var(--fcs-surface-card)] border-emerald-800 text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 >
 <Plus className="w-3.5 h-3.5" />
 <span>工房を開いたまま文字に挿入</span>
 </button>
 </div>
 ) : (
 /* Batch Insert Mode Controls */
 <div className={`p-3 rounded-xl border space-y-3 ${
 isLight ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
 }`}>
 {(() => {
 if (!activePart) {
 return (
 <div className="text-xs text-stone-500 py-1">
 パーツが選択されていません
 </div>
 );
 }
 const partCategory = activePart.category || 'other';
 const categoryPresets = KANJI_PRESETS_BY_CATEGORY[partCategory] || KANJI_PRESETS_BY_CATEGORY.other;

 return (
 <div className="space-y-2">
 <div className="flex items-center justify-between">
 <label className="text-xs font-bold text-stone-800 dark:text-stone-200">
 一括挿入の対象漢字を選択
 </label>
 <button
 onClick={() => setSelectedBatchChars([])}
 className="text-[10.5px] text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 font-semibold"
 >
 選択解除
 </button>
 </div>

 {/* Quick selection action buttons */}
 <div className="flex flex-wrap gap-1.5 text-[11px]">
 {matchingDbEntry && matchingDbEntry.kanjiList.length > 0 && (
 <button
 onClick={() => {
 setSelectedBatchChars(matchingDbEntry.kanjiList);
 notify(`「${matchingDbEntry.name}」を主部首とする漢字全${matchingDbEntry.kanjiList.length}字を選択しました`, 'info');
 }}
 className={`px-2.5 py-1 rounded-lg font-bold flex items-center space-x-1 border transition-colors ${
 isLight
 ? 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
 : 'bg-[var(--fcs-surface-card)] border-emerald-700 text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 title={`主部首が「${matchingDbEntry.name}」の漢字${matchingDbEntry.kanjiList.length}文字すべてを選択`}
 >
 <BookmarkPlus className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
 <span>主部首の漢字全{matchingDbEntry.kanjiList.length}字を選択</span>
 </button>
 )}
 <button
 onClick={() => {
 setSelectedBatchChars(categoryPresets);
 }}
 className={`px-2 py-1 rounded-lg font-semibold border transition-colors ${
 isLight
 ? 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
 : 'bg-[var(--fcs-surface)] border-stone-800 text-stone-300 hover:bg-[var(--fcs-surface-card)]'
 }`}
 >
 カテゴリー推奨({categoryPresets.length}字)
 </button>
 </div>
 </div>
 );
 })()}

 {/* Preset Kanji Chips */}
 <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto p-1.5 rounded-lg border bg-stone-50 dark:bg-[var(--fcs-surface-inset)] border-stone-200 dark:border-stone-800">
 {((activePart?.category ? KANJI_PRESETS_BY_CATEGORY[activePart.category] : null) || KANJI_PRESETS_BY_CATEGORY.other).map((kanji: string, kIdx: number) => {
 const isSelected = selectedBatchChars.includes(kanji);
 return (
 <button
 key={`batch_preset_${activePart?.category || 'other'}_${kanji}_${kIdx}`}
 onClick={() => {
 setSelectedBatchChars((prev) =>
 prev.includes(kanji) ? prev.filter((k) => k !== kanji) : [...prev, kanji]
 );
 }}
 className={`w-7 h-7 rounded-md font-bold text-xs flex items-center justify-center transition-colors ${
 isSelected
 ? 'bg-emerald-700 text-white ring-1 ring-emerald-400'
 : isLight
 ? 'bg-[var(--fcs-surface-card)] border border-stone-200 text-stone-700 hover:border-emerald-400'
 : 'bg-[var(--fcs-surface-card)] border border-stone-800 text-stone-300 hover:border-emerald-600'
 }`}
 >
 {kanji}
 </button>
 );
 })}
 </div>

 {/* Custom Kanji Input */}
 <div>
 <span className="text-[11px] font-semibold text-stone-600 dark:text-stone-300 block mb-1">
 追加の対象漢字を直接入力（連続入力OK）:
 </span>
 <input
 type="text"
 value={batchCharsInput}
 onChange={(e) => setBatchCharsInput(e.target.value)}
 placeholder="例: 休体位作保信"
 className={`w-full px-3 py-1.5 rounded-lg text-xs font-bold border outline-hidden transition-colors ${
 isLight
 ? 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)] focus:border-emerald-700'
 : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] focus:border-emerald-500 text-emerald-100'
 }`}
 />
 </div>

 {/* Primary Batch Action Button */}
 <div className="space-y-1.5 pt-1">
 <button
 type="button"
 onClick={() => handleBatchInsertToGlyphs(true)}
 className={`w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center space-x-2 transition-colors ${
 isLight
 ? 'bg-emerald-800 text-white hover:bg-emerald-900'
 : 'bg-emerald-600 text-white hover:bg-emerald-500'
 }`}
 >
 <BookmarkPlus className="w-4 h-4" />
 <span>
 選択された {batchTargetCount} 文字に一括挿入して閉じる
 </span>
 </button>
 <button
 onClick={() => handleBatchInsertToGlyphs(false)}
 className={`w-full py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center space-x-1.5 border transition-colors ${
 isLight
 ? 'bg-[var(--fcs-surface-card)] border-emerald-300 text-emerald-900 hover:bg-emerald-50'
 : 'bg-[var(--fcs-surface-card)] border-emerald-800 text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 >
 <Plus className="w-3.5 h-3.5" />
 <span>工房を開いたまま一括挿入</span>
 </button>
 </div>
 </div>
 )}
 </>
);
