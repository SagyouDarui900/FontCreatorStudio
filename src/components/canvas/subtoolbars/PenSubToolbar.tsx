import React, { useState, useEffect } from 'react';
import {
  Sliders,
  CornerDownLeft,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { PathContour, SpiroPointType } from '../../../types';

interface PenSubToolbarProps {
  penMode?: 'bezier' | 'corner' | 'spiro';
  setPenMode?: (mode: 'bezier' | 'corner' | 'spiro') => void;
  spiroPointType?: SpiroPointType;
  setSpiroPointType?: (type: SpiroPointType) => void;
  penStrokeWidth: number;
  handleSetPenStrokeWidth: (w: number) => void;
  penCapStyle: 'round' | 'butt' | 'square';
  handleSetPenCapStyle: (cap: 'round' | 'butt' | 'square') => void;
  onOpenPenPresetsModal?: () => void;
  activePenContour?: PathContour | null;
  handleFinishPenContour?: (closed: boolean) => void;
  handleUndoPenNode?: () => void;
  handleResetPenContour?: () => void;
  showTouchLoupe?: boolean;
  handleToggleTouchLoupe?: () => void;
  isGlyphLocked?: boolean;
}

const SPIRO_POINT_OPTIONS: ReadonlyArray<{ id: SpiroPointType; label: string; title: string }> = [
  { id: 'g4', label: 'G4', title: 'G4連続曲線点（最も滑らかなSpiro標準）' },
  { id: 'g2', label: 'G2', title: 'G2曲率連続点' },
  { id: 'corner', label: '角', title: '角（コーナー折れ点）' },
  { id: 'left', label: '左', title: '左片側曲線（次セグメント直線）' },
  { id: 'right', label: '右', title: '右片側曲線（前セグメント直線）' },
];

export const PenSubToolbar: React.FC<PenSubToolbarProps> = ({
  penMode = 'bezier',
  setPenMode,
  spiroPointType = 'g4',
  setSpiroPointType,
  penStrokeWidth,
  handleSetPenStrokeWidth,
  penCapStyle,
  handleSetPenCapStyle,
  onOpenPenPresetsModal,
  activePenContour,
  handleFinishPenContour,
  handleUndoPenNode,
  handleResetPenContour,
  showTouchLoupe = true,
  handleToggleTouchLoupe,
  isGlyphLocked = false,
}) => {
  const hasActiveNodes = Boolean(activePenContour && activePenContour.nodes.length > 0);
  const [widthDraft, setWidthDraft] = useState<string>(String(penStrokeWidth));
  const [isEditingWidth, setIsEditingWidth] = useState<boolean>(false);

  useEffect(() => {
    if (!isEditingWidth) {
      setWidthDraft(String(penStrokeWidth));
    }
  }, [penStrokeWidth, isEditingWidth]);

  const commitWidthDraft = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed)) {
      const clamped = Math.max(2, Math.min(300, parsed));
      handleSetPenStrokeWidth(clamped);
      setWidthDraft(String(clamped));
    } else {
      setWidthDraft(String(penStrokeWidth));
    }
  };

  return (
    <div className="flex items-center gap-1.5 ml-1 pl-1.5 border-l border-stone-200 dark:border-stone-700 shrink-0">
      {/* Pen Mode Selector: Bezier Curve vs Straight Corner vs Spiro */}
      {setPenMode && (
        <div className="flex items-center bg-stone-100 dark:bg-stone-800 p-0.5 rounded border border-stone-200 dark:border-stone-700 text-[10px] shrink-0">
          <button
            type="button"
            onClick={() => setPenMode('bezier')}
            aria-pressed={penMode === 'bezier'}
            className={`px-1.5 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
              penMode === 'bezier'
                ? 'bg-emerald-600 text-white'
                : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
            }`}
            title="クリックで角、ドラッグで滑らかなベジェ曲線ハンドルを作成"
          >
            曲線(ベジェ)
          </button>
          <button
            type="button"
            onClick={() => setPenMode('corner')}
            aria-pressed={penMode === 'corner'}
            className={`px-1.5 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
              penMode === 'corner'
                ? 'bg-emerald-600 text-white'
                : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
            }`}
            title="常に直線・角頂点として配置（多角形・ゴシック骨格向け）"
          >
            直線(角)
          </button>
          <button
            type="button"
            onClick={() => setPenMode('spiro')}
            aria-pressed={penMode === 'spiro'}
            className={`px-1.5 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
              penMode === 'spiro'
                ? 'bg-sky-600 text-white'
                : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
            }`}
            title="Spiro曲線ペン: 曲率連続スプライン（角 / G2 / G4 / 左右接続）で自動変換"
          >
            Spiro
          </button>
        </div>
      )}

      {/* Spiro Constraint Point Type Selector */}
      {penMode === 'spiro' && setSpiroPointType && (
        <div
          className="flex items-center bg-sky-500/10 dark:bg-sky-950/60 p-0.5 rounded border border-sky-500/30 text-[10px] shrink-0"
          title="Spiro拘束点種別"
        >
          {SPIRO_POINT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSpiroPointType(opt.id)}
              aria-pressed={spiroPointType === opt.id}
              title={opt.title}
              className={`px-1.5 py-0.5 rounded font-bold cursor-pointer whitespace-nowrap ${
                spiroPointType === opt.id
                  ? 'bg-sky-600 text-white'
                  : 'text-sky-800 dark:text-sky-200 hover:bg-sky-500/20'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* Touch Magnifier Loupe ON/OFF Toggle */}
      {handleToggleTouchLoupe && (
        <button
          type="button"
          onClick={handleToggleTouchLoupe}
          aria-pressed={showTouchLoupe}
          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
            showTouchLoupe
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700'
          }`}
          title={`パス打ち時の拡大鏡（ルーペ）: 現在 ${showTouchLoupe ? 'ON' : 'OFF'}（クリックで切替）`}
        >
          <Search className="w-3 h-3 shrink-0" />
          <span>拡大鏡: {showTouchLoupe ? 'ON' : 'OFF'}</span>
        </button>
      )}

      {/* In-Progress Pen Action Controls (Compact Inline Toolbar) */}
      {hasActiveNodes && (
        <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/30">
          <span className="text-[10px] font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 px-1 py-0.5 rounded bg-emerald-500/20 whitespace-nowrap">
            {activePenContour!.nodes.length}点
          </span>

          {/* ↵ 閉じて塗り確定 (if >= 3 points) */}
          {activePenContour!.nodes.length >= 3 && (
            <button
              type="button"
              disabled={isGlyphLocked}
              onClick={() => handleFinishPenContour?.(true)}
              className={`px-2 py-0.5 text-xs font-bold rounded bg-emerald-700 hover:bg-emerald-600 text-white flex items-center gap-1 ${
                isGlyphLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
              }`}
              title={isGlyphLocked ? '編集ロック中です' : '始点につないで閉じた塗り輪郭（フォント用アウトライン）として確定'}
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              <span>閉じ確定</span>
            </button>
          )}

          {/* ↵ 開いた線として確定 */}
          <button
            type="button"
            onClick={() => handleFinishPenContour?.(false)}
            disabled={isGlyphLocked || activePenContour!.nodes.length < 2}
            className="px-2 py-0.5 text-xs font-semibold rounded bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
            title={isGlyphLocked ? '編集ロック中です' : `現在の開いたパスを太さ ${penStrokeWidth}px の線として確定`}
          >
            <span>線確定</span>
          </button>

          {/* ⌫ 1点戻す */}
          <button
            type="button"
            onClick={handleUndoPenNode}
            className="px-2 py-0.5 text-xs font-medium rounded bg-stone-200 hover:bg-stone-300 dark:bg-stone-700 dark:hover:bg-stone-600 text-stone-800 dark:text-stone-200 cursor-pointer flex items-center gap-1"
            title="直前の1点を削除 (Backspace / Delete)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>1点戻す</span>
          </button>

          {/* ✕ 破棄 */}
          <button
            type="button"
            onClick={handleResetPenContour}
            className="px-2 py-0.5 text-xs font-medium rounded hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 cursor-pointer flex items-center gap-0.5"
            title="現在描いているパスを破棄 (Escape)"
          >
            <X className="w-3.5 h-3.5" />
            <span>破棄</span>
          </button>
        </div>
      )}
      {/* Pen Stroke Width Controls */}
      <div className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-stone-100/90 dark:bg-stone-800/90 border border-stone-200 dark:border-stone-700">
        <span className="text-[10px] font-semibold text-stone-500 dark:text-stone-400 whitespace-nowrap hidden sm:inline" title="開いた線（オープンパス）を確定した際のアウトライン展開太さ">
          線幅:
        </span>

        {/* Stepper Down */}
        <button
          type="button"
          onClick={() => handleSetPenStrokeWidth(penStrokeWidth - (penStrokeWidth > 20 ? 5 : 2))}
          disabled={penStrokeWidth <= 2}
          className="w-7 h-7 rounded bg-white dark:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs flex items-center justify-center hover:bg-stone-200 dark:hover:bg-stone-600 disabled:opacity-30 cursor-pointer"
          title={`線の太さを減らす (-${penStrokeWidth > 20 ? 5 : 2}px)`}
        >
          -
        </button>

        {/* Input / display */}
        <div className="flex items-center">
          <input
            type="number"
            min={2}
            max={300}
            value={isEditingWidth ? widthDraft : penStrokeWidth}
            aria-label="ペンの線幅"
            onFocus={() => {
              setIsEditingWidth(true);
              setWidthDraft(String(penStrokeWidth));
            }}
            onChange={(e) => {
              const raw = e.target.value;
              setWidthDraft(raw);
              const val = parseInt(raw, 10);
              if (!isNaN(val) && val >= 2 && val <= 300) {
                handleSetPenStrokeWidth(val);
              }
            }}
            onBlur={(e) => {
              setIsEditingWidth(false);
              commitWidthDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setWidthDraft(String(penStrokeWidth));
                setIsEditingWidth(false);
                e.currentTarget.blur();
              }
            }}
            className="w-16 sm:w-14 h-8 sm:h-7 text-center text-xs font-mono tabular-nums font-bold bg-white dark:bg-stone-700 rounded border border-stone-300 dark:border-stone-600 text-stone-900 dark:text-stone-100 focus:outline-emerald-500"
          />
          <span className="text-[9px] text-stone-400 font-mono ml-0.5">px</span>
        </div>

        {/* Stepper Up */}
        <button
          type="button"
          onClick={() => handleSetPenStrokeWidth(penStrokeWidth + (penStrokeWidth >= 20 ? 5 : 2))}
          disabled={penStrokeWidth >= 300}
          className="w-7 h-7 rounded bg-white dark:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold text-xs flex items-center justify-center hover:bg-stone-200 dark:hover:bg-stone-600 disabled:opacity-30 cursor-pointer"
          title={`線の太さを増やす (+${penStrokeWidth >= 20 ? 5 : 2}px)`}
        >
          +
        </button>

        {/* Quick Preset Dropdown */}
        <select
          value={[15, 30, 45, 60, 80].includes(penStrokeWidth) ? penStrokeWidth : ''}
          onChange={(e) => {
            const w = parseInt(e.target.value, 10);
            if (!isNaN(w)) handleSetPenStrokeWidth(w);
          }}
          className="text-[10px] font-mono tabular-nums font-bold px-1.5 py-1 sm:py-0.5 min-h-[30px] sm:min-h-0 bg-white dark:bg-stone-700 rounded border border-stone-300 dark:border-stone-600 text-stone-700 dark:text-stone-200 cursor-pointer outline-none ml-0.5"
          title="太さプリセット選択"
        >
          <option value="" disabled hidden>プリセット</option>
          {[15, 30, 45, 60, 80].map((w) => (
            <option key={w} value={w}>{w}px</option>
          ))}
        </select>

        {/* Single Cyclic Cap Style Toggle Button */}
        <button
          type="button"
          onClick={() => {
            const next = penCapStyle === 'round' ? 'butt' : penCapStyle === 'butt' ? 'square' : 'round';
            handleSetPenCapStyle(next);
          }}
          className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-sky-100 dark:bg-sky-950/80 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-800 hover:bg-sky-200 cursor-pointer flex items-center gap-0.5"
          title={`端点の形状: 現在「${penCapStyle === 'round' ? '丸 (Round)' : penCapStyle === 'butt' ? '平 (Butt)' : '角 (Square)'}」（クリックで切替）`}
        >
          <span>端:</span>
          <span>{penCapStyle === 'round' ? '丸' : penCapStyle === 'butt' ? '平' : '角'}</span>
        </button>
      </div>

      {/* Studio Launch Icon Button */}
      {onOpenPenPresetsModal && (
        <button
          type="button"
          onClick={onOpenPenPresetsModal}
          className="p-1 rounded text-xs font-bold flex items-center bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 border border-stone-300 dark:border-stone-700 cursor-pointer"
          title="ペン作成・ブラシカスタマイズスタジオを開く"
        >
          <Sliders className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
