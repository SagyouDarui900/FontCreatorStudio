import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { MAX_CUSTOM_GUIDELINES, clampCustomGuidePosition } from '../../../../utils/gridGuideHelpers';
import { generateId } from '../../../../utils/path';
import { CustomGuideline } from '../../../../types';
import { requestConfirm } from '../../../modals/ConfirmDialog';

interface CustomGuidelinesSectionProps {
  isOpen: boolean;
  onToggle: () => void;
  upm: number;
  customGuidelines: CustomGuideline[];
  setCustomGuidelines:
    | React.Dispatch<React.SetStateAction<CustomGuideline[]>>
    | ((val: CustomGuideline[]) => void);
  handleClearAllGuidelines?: () => boolean | Promise<boolean>;
  lockGuidelines: boolean;
  setLockGuidelines: (val: boolean) => void;
  showCanvasToast: (msg: string) => void;
  onClose: () => void;
}

export const CustomGuidelinesSection: React.FC<CustomGuidelinesSectionProps> = ({
  isOpen,
  onToggle,
  upm,
  customGuidelines,
  setCustomGuidelines,
  handleClearAllGuidelines,
  lockGuidelines,
  setLockGuidelines,
  showCanvasToast,
  onClose,
}) => {
  // L2: numeric custom-guide entry.
  const [newGuideOrientation, setNewGuideOrientation] = useState<'h' | 'v'>('h');
  const [newGuidePosition, setNewGuidePosition] = useState<string>('');
  const handleAddNumericGuide = () => {
    const parsed = parseInt(newGuidePosition, 10);
    if (isNaN(parsed)) {
      showCanvasToast('ガイドの位置を数値で入力してください');
      return;
    }
    if (customGuidelines.length >= MAX_CUSTOM_GUIDELINES) {
      showCanvasToast(`カスタムガイド線は最大${MAX_CUSTOM_GUIDELINES}本までです`);
      return;
    }
    const position = clampCustomGuidePosition(parsed, upm);
    const newGuide: CustomGuideline = {
      id: generateId(),
      type: newGuideOrientation,
      position,
    };
    setCustomGuidelines([...customGuidelines, newGuide]);
    setNewGuidePosition('');
    showCanvasToast(
      newGuideOrientation === 'h'
        ? `水平ガイド線を追加しました (Y: ${position})`
        : `垂直ガイド線を追加しました (X: ${position})`
    );
  };

  return (
    <>
      {/* L2: add a custom guideline by number. Guides are persisted per
          project in localStorage (not included in project backup files);
          at most 100 in total. */}
      <div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
        >
          <span>ガイド線を数値で追加 ({customGuidelines.length}/{MAX_CUSTOM_GUIDELINES}本)</span>
          {isOpen ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>
        <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
          <span>ガイド線を数値で追加 ({customGuidelines.length}/{MAX_CUSTOM_GUIDELINES}本)</span>
          <span className="text-[10px] text-stone-400 font-normal">ローカル保存（バックアップ非対象）</span>
        </div>
        <div className={isOpen ? 'block' : 'hidden sm:block'}>
          <div className="flex items-center gap-1.5">
            <div className="grid grid-cols-2 gap-1 shrink-0">
              <button
                type="button"
                aria-pressed={newGuideOrientation === 'h'}
                onClick={() => setNewGuideOrientation('h')}
                className={`py-1.5 px-2 rounded-lg border text-xs font-bold transition-colors ${
                  newGuideOrientation === 'h'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                水平 (Y)
              </button>
              <button
                type="button"
                aria-pressed={newGuideOrientation === 'v'}
                onClick={() => setNewGuideOrientation('v')}
                className={`py-1.5 px-2 rounded-lg border text-xs font-bold transition-colors ${
                  newGuideOrientation === 'v'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                垂直 (X)
              </button>
            </div>
            <div className="flex items-center bg-stone-100 dark:bg-stone-800 rounded-lg px-2 py-1 border border-stone-300 dark:border-stone-700 flex-1">
              <input
                type="number"
                value={newGuidePosition}
                placeholder={newGuideOrientation === 'h' ? 'Y の位置' : 'X の位置'}
                onChange={(e) => setNewGuidePosition(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddNumericGuide();
                }}
                className="w-full min-h-[30px] sm:min-h-0 bg-transparent text-center font-mono font-bold text-emerald-700 dark:text-emerald-300 text-xs focus:outline-hidden"
                aria-label={newGuideOrientation === 'h' ? '水平ガイド線のY位置' : '垂直ガイド線のX位置'}
              />
              <span className="text-[10px] font-mono text-stone-500 font-bold shrink-0">unit</span>
            </div>
            <button
              type="button"
              onClick={handleAddNumericGuide}
              className="py-1.5 px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold shrink-0 hover:bg-emerald-700 transition-colors"
            >
              追加
            </button>
          </div>
          <div className="text-[10px] text-stone-400 mt-1">
            位置は -300〜{upm + 300} unit の範囲に収められます。Enterでも追加できます。
          </div>
        </div>
      </div>

      {/* Custom Guidelines Lock & Clear if any exist */}
      {customGuidelines.length > 0 && (
        <div>
          <div className="font-bold text-stone-500 dark:text-stone-400 mb-1.5">カスタムガイド線 ({customGuidelines.length}本)</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={lockGuidelines}
              onClick={() => {
                const next = !lockGuidelines;
                setLockGuidelines(next);
                showCanvasToast(next ? 'ガイド線を固定しました' : 'ガイド線ロック解除');
              }}
              className={`p-2 rounded-lg border font-bold flex items-center justify-between ${
                lockGuidelines
                  ? 'bg-stone-100 dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                  : 'bg-amber-100 dark:bg-amber-950 border-amber-400 text-amber-900 dark:text-amber-200'
              }`}
            >
              <span>{lockGuidelines ? 'ガイド固定中' : '移動可能'}</span>
              <span className="text-[10px]">{lockGuidelines ? '固定' : '解除'}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                // M14: route through the shared handler so clearing
                // asks for confirmation (guidelines have no Undo).
                // Only close the modal when the clear happened.
                let cleared: boolean;
                if (handleClearAllGuidelines) {
                  cleared = await handleClearAllGuidelines();
                } else {
                  cleared = await requestConfirm(
                    'カスタムガイド線をすべて消去しますか？この操作は取り消せません。'
                  );
                  if (cleared) {
                    setCustomGuidelines([]);
                    showCanvasToast('カスタムガイド線を消去しました');
                  }
                }
                if (cleared) {
                  onClose();
                }
              }}
              className="p-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold flex items-center justify-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ガイド全消去</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
