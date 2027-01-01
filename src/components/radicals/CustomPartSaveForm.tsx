import React from 'react';
import { BookmarkPlus, Plus } from 'lucide-react';
import { PartCategory, PathContour } from '../../types';

/** 分類の選択肢。自動配置は偏・旁・冠・脚・垂・繞・構を使い、それ以外は偏になる。 */
export const PART_CATEGORY_OPTIONS: { id: PartCategory; label: string }[] = [
  { id: 'other', label: 'その他' },
  { id: 'hen', label: '偏 (へん)' },
  { id: 'tsukuri', label: '旁 (つくり)' },
  { id: 'kanmuri', label: '冠 (かんむり)' },
  { id: 'ashi', label: '脚 (あし)' },
  { id: 'tare', label: '垂 (たれ)' },
  { id: 'nyo', label: '繞 (にょう)' },
  { id: 'kamae', label: '構 (かまえ)' },
  { id: 'stroke', label: '筆画・点・払い' },
  { id: 'geometric', label: '幾何学パーツ' },
  { id: 'kana', label: '仮名共通部' },
];

export interface CustomPartSaveFormProps {
  isLight: boolean;
  showSaveInput: boolean;
  setShowSaveInput: (s: boolean) => void;
  createOnlyFrame: boolean;
  setCreateOnlyFrame: (c: boolean) => void;
  newPartName: string;
  setNewPartName: (n: string) => void;
  newPartCategory: PartCategory;
  setNewPartCategory: (c: PartCategory) => void;
  selectedChar: string;
  currentContours: PathContour[];
  handleCreateNameFrame: (name?: string) => void;
  handleSaveContoursAsPart: (
    contours: PathContour[],
    defaultName: string,
    options?: { overwriteExisting?: boolean; category?: PartCategory }
  ) => void;
}

export const CustomPartSaveForm: React.FC<CustomPartSaveFormProps> = ({
  isLight,
  showSaveInput,
  setShowSaveInput,
  createOnlyFrame,
  setCreateOnlyFrame,
  newPartName,
  setNewPartName,
  newPartCategory,
  setNewPartCategory,
  selectedChar,
  currentContours,
  handleCreateNameFrame,
  handleSaveContoursAsPart,
}) =>
  !showSaveInput ? (
    <div className="grid grid-cols-2 gap-1.5 shrink-0">
      <button
        type="button"
        onClick={() => {
          setCreateOnlyFrame(false);
          setShowSaveInput(true);
        }}
        disabled={!currentContours || currentContours.length === 0}
        className={`min-w-0 overflow-hidden py-1.5 px-1.5 rounded-md border flex items-center justify-center gap-1 transition-colors font-bold text-[10.5px] cursor-pointer ${
          !currentContours || currentContours.length === 0
            ? 'opacity-50 cursor-not-allowed bg-stone-100 dark:bg-stone-800 text-stone-400 border-stone-200 dark:border-stone-700'
            : isLight
            ? 'bg-emerald-800 border-emerald-900 text-white hover:bg-emerald-900 shadow-xs'
            : 'bg-emerald-700 border-emerald-600 text-white hover:bg-emerald-600 shadow-xs'
        }`}
        title="現在の文字全体をマイパーツに保存"
      >
        <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate whitespace-nowrap">現在文字を保存</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setCreateOnlyFrame(true);
          setShowSaveInput(true);
        }}
        className={`min-w-0 overflow-hidden py-1.5 px-1.5 rounded-md border flex items-center justify-center gap-1 transition-colors font-bold text-[10.5px] cursor-pointer ${
          isLight
            ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50 shadow-xs'
            : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)] shadow-xs'
        }`}
        title="空の名前枠を作成"
      >
        <Plus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span className="truncate whitespace-nowrap">空の枠を作成</span>
      </button>
    </div>
  ) : (
    <div
      className={`p-2 rounded-lg border space-y-1.5 shrink-0 ${
        isLight ? 'bg-white border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
        <span className="text-[11px] font-bold truncate min-w-0">
          {createOnlyFrame ? 'パーツ枠の名前を入力:' : '保存するパーツ名を入力:'}
        </span>
        <button
          type="button"
          onClick={() => setCreateOnlyFrame(!createOnlyFrame)}
          className="text-[10px] text-emerald-700 dark:text-emerald-400 underline cursor-pointer whitespace-nowrap shrink-0"
        >
          {createOnlyFrame ? '→ 形状も保存' : '→ 名前枠だけ作成'}
        </button>
      </div>
      <input
        type="text"
        value={newPartName}
        onChange={(e) => setNewPartName(e.target.value)}
        placeholder={createOnlyFrame ? '例: さんずい, きへん, 自作枠1' : `例: ${selectedChar || '無題'}のへん`}
        className={`w-full px-2.5 py-1.5 rounded border text-xs font-bold ${
          isLight ? 'bg-[var(--fcs-surface-subtle)] border-stone-300 text-stone-800' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100'
        }`}
        autoFocus
      />
      <label className="flex items-center gap-1.5 text-[11px] font-bold">
        <span className="shrink-0">分類:</span>
        <select
          value={newPartCategory}
          onChange={(e) => setNewPartCategory(e.target.value as PartCategory)}
          className={`flex-1 min-w-0 px-1.5 py-1 rounded border text-[11px] cursor-pointer ${
            isLight ? 'bg-[var(--fcs-surface-subtle)] border-stone-300 text-stone-800' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100'
          }`}
          title="自動配置で使う分類。偏・旁・冠・脚・垂・繞・構以外は偏として挿入されます"
        >
          {PART_CATEGORY_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex justify-end gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={() => setShowSaveInput(false)}
          className="px-2.5 py-1 rounded text-[11px] border border-stone-300 dark:border-stone-700 cursor-pointer whitespace-nowrap shrink-0"
        >
          キャンセル
        </button>
        {createOnlyFrame ? (
          <button
            type="button"
            onClick={() => handleCreateNameFrame()}
            className="px-3 py-1 rounded text-[11px] bg-emerald-800 text-white font-bold hover:bg-emerald-900 cursor-pointer whitespace-nowrap shrink-0"
          >
            名前枠を作成
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              handleSaveContoursAsPart(currentContours, `パーツ_${selectedChar || '無題'}`, {
                category: newPartCategory,
              })
            }
            className="px-3 py-1 rounded text-[11px] bg-emerald-800 text-white font-bold hover:bg-emerald-900 cursor-pointer whitespace-nowrap shrink-0"
          >
            保存
          </button>
        )}
      </div>
    </div>
  );
