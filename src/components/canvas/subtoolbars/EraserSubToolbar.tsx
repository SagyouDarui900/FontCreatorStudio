import React from 'react';
import { Trash2, Slash } from 'lucide-react';

interface EraserSubToolbarProps {
  eraserMode: 'stroke' | 'cut' | 'node';
  setEraserMode: (mode: 'stroke' | 'cut' | 'node') => void;
  eraserStraightMode?: boolean;
  setEraserStraightMode?: React.Dispatch<React.SetStateAction<boolean>>;
  eraserSize: number;
  setEraserSize: React.Dispatch<React.SetStateAction<number>>;
  handleClearAll: () => void;
  showCanvasToast?: (msg: string, sub?: string) => void;
}

export const EraserSubToolbar: React.FC<EraserSubToolbarProps> = ({
  eraserMode,
  setEraserMode,
  eraserStraightMode = false,
  setEraserStraightMode,
  eraserSize,
  setEraserSize,
  handleClearAll,
  showCanvasToast,
}) => {
  const minSize = eraserMode === 'cut' ? 4 : 8;
  const presets = eraserMode === 'cut' ? [4, 8, 16, 32, 60, 96] : [16, 32, 60, 96, 140];

  return (
    <div className="flex items-center space-x-1.5 ml-1 pl-1.5 border-l border-[var(--fcs-border)] shrink-0">
      {/* Eraser Mode Buttons */}
      <div className="flex items-center bg-[var(--fcs-surface-subtle)] p-0.5 rounded border border-[var(--fcs-border)]">
        <button
          type="button"
          onClick={() => setEraserMode('stroke')}
          aria-pressed={eraserMode === 'stroke'}
          className={`px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap ${
            eraserMode === 'stroke'
              ? 'bg-rose-600 text-white'
              : 'text-[var(--fcs-text-muted)] hover:text-[var(--fcs-text)]'
          }`}
          title="触れた線・パーツを消去 (標準消しゴム)"
        >
          消しゴム
        </button>
        <button
          type="button"
          onClick={() => setEraserMode('cut')}
          aria-pressed={eraserMode === 'cut'}
          className={`px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap ${
            eraserMode === 'cut'
              ? 'bg-rose-600 text-white'
              : 'text-[var(--fcs-text-muted)] hover:text-[var(--fcs-text)]'
          }`}
          title="なぞった位置のパスを削り取り・分割（Shiftドラッグでも直線カット可能）"
        >
          部分削り
        </button>
        <button
          type="button"
          onClick={() => setEraserMode('node')}
          aria-pressed={eraserMode === 'node'}
          className={`px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap ${
            eraserMode === 'node'
              ? 'bg-rose-600 text-white'
              : 'text-[var(--fcs-text-muted)] hover:text-[var(--fcs-text)]'
          }`}
          title="消しゴム円内の頂点（アンカーポイント）のみ消去"
        >
          アンカー消去
        </button>
      </div>

      {/* Straight Cut Toggle (visible in partial cut mode) */}
      {eraserMode === 'cut' && setEraserStraightMode && (
        <button
          type="button"
          aria-pressed={eraserStraightMode}
          onClick={() => {
            const next = !eraserStraightMode;
            setEraserStraightMode(next);
            showCanvasToast?.(
              next
                ? '部分削り: 直線カットをONにしました'
                : '部分削り: フリーハンドに戻しました',
              next ? '始点から終点までまっすぐ切断（Shiftで45°固定）' : undefined
            );
          }}
          className={`px-2 py-0.5 rounded text-[11px] font-bold border flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
            eraserStraightMode
              ? 'bg-rose-600 text-white border-rose-600'
              : 'bg-[var(--fcs-surface-subtle)] text-[var(--fcs-text-muted)] border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-hover)] hover:text-[var(--fcs-text)]'
          }`}
          title={`直線カット: ${eraserStraightMode ? 'ON' : 'OFF'} (始点と終点を直線でスパスパ切断・Shiftで45°固定)`}
        >
          <Slash className="w-3 h-3 shrink-0" />
          <span>{eraserStraightMode ? '直線 ON' : '直線'}</span>
        </button>
      )}

      {/* Size Controls (diameter in font units) */}
      <div className="flex items-center space-x-0.5 bg-[var(--fcs-surface-subtle)] p-0.5 rounded border border-[var(--fcs-border)]">
        <button
          type="button"
          onClick={() => {
            setEraserSize((prev) => Math.max(minSize, prev - (prev <= 16 ? 4 : 6)));
          }}
          className="w-7 h-7 flex items-center justify-center font-bold text-xs rounded hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text)] cursor-pointer"
          title="消しゴム直径を小さく (-6 / 16以下は-4 unit、ショートカットでも変更可)"
        >
          -
        </button>
        <span
          className="font-mono tabular-nums font-bold text-xs px-1 text-rose-700 dark:text-rose-300 min-w-[46px] text-center shrink-0"
          title={`消しゴムの直径: ${eraserSize} フォント単位`}
        >
          {eraserSize} unit
        </span>
        <button
          type="button"
          onClick={() => {
            setEraserSize((prev) => Math.min(160, prev + (prev < 16 ? 4 : 6)));
          }}
          className="w-7 h-7 flex items-center justify-center font-bold text-xs rounded hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text)] cursor-pointer"
          title="消しゴム直径を大きく (+6 / 16未満は+4 unit、ショートカットでも変更可)"
        >
          +
        </button>
      </div>

      {/* Quick Presets */}
      <div className="hidden lg:flex items-center space-x-1">
        {presets.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setEraserSize(s);
            }}
            title={`直径 ${s} unit に設定`}
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono tabular-nums cursor-pointer ${
              eraserSize === s
                ? 'bg-rose-600 text-white'
                : 'bg-[var(--fcs-surface-subtle)] text-[var(--fcs-text-muted)] hover:bg-rose-100 dark:hover:bg-rose-950 hover:text-rose-700 dark:hover:text-rose-300'
            }`}
          >
            {s}u
          </button>
        ))}
      </div>

      {/* Clear All Contours button */}
      <button
        type="button"
        onClick={handleClearAll}
        className="px-2 py-0.5 rounded text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 dark:hover:text-white flex items-center space-x-1 ml-1 cursor-pointer whitespace-nowrap"
        title="この文字のすべての輪郭を一括消去 (Ctrl+Zで取り消し可能)"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>全クリア</span>
      </button>
    </div>
  );
};
