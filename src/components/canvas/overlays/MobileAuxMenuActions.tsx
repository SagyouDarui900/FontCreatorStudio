import React from 'react';
import {
  Trash2,
  Eye,
  EyeOff,
  RotateCcw,
  ArrowRightLeft,
  Sparkles,
  Wand2,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { TraceSettings, GlyphOverlaySettings, ToolMode } from '../../../types';
import type { DAKUTEN_MAPPINGS } from '../../../utils/dakutenHelper';

interface SmallKanaPairInfo {
  smallChar: string;
}

export interface MobileAuxMenuActionsProps {
  isLight: boolean;
  onClose: () => void;
  toolMode: ToolMode;
  selectedNodeCount: number;
  selectedNodeId: string | null;
  selectedContourId: string | null;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  handleDeleteSelectedNode: () => void;
  isGlyphLocked: boolean;
  traceSettings: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  handleResetTracePosition: () => void;
  onOpenGlyphCompareModal?: () => void;
  onDisableGlyphCompare?: () => void;
  overlaySettings?: GlyphOverlaySettings;
  hasContours: boolean;
  handleClearAllContours: () => void;
  selectedUnicode?: number;
  dakuInfo?: (typeof DAKUTEN_MAPPINGS)[string];
  smallPair?: SmallKanaPairInfo;
  onGenerateDakutenTarget?: (targetChar: string, isHandakuten?: boolean) => void;
  onDuplicateAsSmallKana?: (sourceUnicode: number) => void;
  onOpenGlyphSynthesisModal?: () => void;
  onSelectPrevUncompletedGlyph?: () => void;
  onSelectNextUncompletedGlyph?: () => void;
}

export const MobileAuxMenuActions: React.FC<MobileAuxMenuActionsProps> = ({
  isLight,
  onClose,
  toolMode,
  selectedNodeCount,
  selectedNodeId,
  selectedContourId,
  handleToggleNodeType,
  handleDeleteSelectedNode,
  isGlyphLocked,
  traceSettings,
  onChangeTraceSettings,
  handleResetTracePosition,
  onOpenGlyphCompareModal,
  onDisableGlyphCompare,
  overlaySettings,
  hasContours,
  handleClearAllContours,
  selectedUnicode,
  dakuInfo,
  smallPair,
  onGenerateDakutenTarget,
  onDuplicateAsSmallKana,
  onOpenGlyphSynthesisModal,
  onSelectPrevUncompletedGlyph,
  onSelectNextUncompletedGlyph,
}) => (
  <>
    {/* Group 3: ツール補助 & アクション */}
    <div className="space-y-2 pt-1 border-t border-stone-200 dark:border-[var(--fcs-border)]">
      <div className="text-xs font-bold text-stone-600 dark:text-emerald-400">編集・管理アクション</div>
      <div className="grid grid-cols-2 gap-2">
        {/* Node Edit buttons if in node tool */}
        {toolMode === 'node' && selectedNodeCount > 0 && (
          <>
            <button
              type="button"
              disabled={isGlyphLocked}
              onClick={() =>
                handleToggleNodeType(
                  selectedNodeCount > 1 ? undefined : selectedContourId || undefined,
                  selectedNodeCount > 1 ? undefined : selectedNodeId || undefined
                )
              }
              className={`p-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border-sky-300 dark:border-sky-700 ${
                isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
              }`}
            >
              <span>{selectedNodeCount > 1 ? `角⇄曲線 (${selectedNodeCount}点)` : '角 ⇄ スムーズ曲線'}</span>
            </button>
            <button
              type="button"
              disabled={isGlyphLocked}
              onClick={handleDeleteSelectedNode}
              className={`p-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border-rose-300 dark:border-rose-700 ${
                isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{selectedNodeCount > 1 ? `選択削除 (${selectedNodeCount}点)` : '選択ノード削除'}</span>
            </button>
          </>
        )}

        {/* Trace adjust */}
        {traceSettings.enabled && onChangeTraceSettings && (
          <button
            type="button"
            onClick={() =>
              onChangeTraceSettings((s) => ({
                ...s,
                opacity: s.opacity > 0.1 ? 0.05 : 0.4,
              }))
            }
            className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
              isLight ? 'bg-white border-stone-200 text-stone-800' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border-strong)] text-emerald-200'
            }`}
          >
            {traceSettings.opacity > 0.1 ? (
              <Eye className="w-4 h-4 text-emerald-600" />
            ) : (
              <EyeOff className="w-4 h-4 text-stone-400" />
            )}
            <span>下絵濃淡切替</span>
          </button>
        )}

        {/* Reset Trace Pos */}
        {traceSettings.enabled && (traceSettings.offsetX !== 0 || traceSettings.offsetY !== 0) && onChangeTraceSettings && (
          <button
            type="button"
            onClick={handleResetTracePosition}
            className="p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 bg-amber-500 text-stone-950 border-amber-600"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>下絵位置リセット</span>
          </button>
        )}

        {/* Glyph Compare */}
        {onOpenGlyphCompareModal && (
          <button
            type="button"
            aria-pressed={Boolean(overlaySettings?.enabled)}
            onClick={() => {
              onClose();
              onOpenGlyphCompareModal();
            }}
            className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
              overlaySettings?.enabled
                ? 'bg-sky-500 text-white border-sky-600'
                : isLight
                ? 'bg-white border-stone-200 text-stone-800'
                : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border-strong)] text-emerald-200'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span className="max-sm:hidden">グリフ重ね合わせ比較</span>
            <span className="hidden max-sm:inline">重ね合わせ比較</span>
          </button>
        )}
        {overlaySettings?.enabled && onDisableGlyphCompare && (
          <button
            type="button"
            onClick={() => {
              onDisableGlyphCompare();
              onClose();
            }}
            className="p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200 border-sky-300 dark:border-sky-800"
          >
            <X className="w-3.5 h-3.5" />
            <span>比較表示をOFF</span>
          </button>
        )}

        {/* Clear All Contours */}
        <button
          type="button"
          disabled={!hasContours || isGlyphLocked}
          onClick={() => {
            onClose();
            handleClearAllContours();
          }}
          className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 bg-rose-50 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200 border-rose-300 dark:border-rose-800 ${
            !hasContours || isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>この文字を全クリア</span>
        </button>

        {/* Prev / Next Uncompleted Glyph Navigation */}
        {onSelectPrevUncompletedGlyph && (
          <button
            type="button"
            onClick={() => {
              onSelectPrevUncompletedGlyph();
              onClose();
            }}
            className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
              isLight ? 'bg-white border-stone-200 text-stone-800' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border-strong)] text-emerald-200'
            }`}
          >
            <SkipBack className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>前の未作成へ</span>
          </button>
        )}
        {onSelectNextUncompletedGlyph && (
          <button
            type="button"
            onClick={() => {
              onSelectNextUncompletedGlyph();
              onClose();
            }}
            className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
              isLight ? 'bg-white border-stone-200 text-stone-800' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border-strong)] text-emerald-200'
            }`}
          >
            <SkipForward className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>次の未作成へ</span>
          </button>
        )}
      </div>
    </div>

    {/* Group 4: かな合成 (濁音・半濁音・小書き文字) */}
    {(onOpenGlyphSynthesisModal ||
      (dakuInfo?.type === 'seion' && onGenerateDakutenTarget) ||
      (smallPair && onDuplicateAsSmallKana && selectedUnicode !== undefined)) && (
      <div className="space-y-2 pt-1 border-t border-stone-200 dark:border-[var(--fcs-border)]">
        <div className="text-xs font-bold text-stone-600 dark:text-emerald-400">
          濁点・小書き合成
        </div>
        <div className="grid grid-cols-2 gap-2">
          {dakuInfo?.type === 'seion' && dakuInfo.daku && onGenerateDakutenTarget && (
            <button
              type="button"
              disabled={!hasContours}
              onClick={() => {
                onGenerateDakutenTarget(dakuInfo.daku!, false);
                onClose();
              }}
              className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 bg-amber-50 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200 border-amber-300 dark:border-amber-800 ${
                !hasContours ? 'opacity-45 cursor-not-allowed' : ''
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>＋濁点「{dakuInfo.daku}」</span>
            </button>
          )}

          {dakuInfo?.type === 'seion' && dakuInfo.handaku && onGenerateDakutenTarget && (
            <button
              type="button"
              disabled={!hasContours}
              onClick={() => {
                onGenerateDakutenTarget(dakuInfo.handaku!, true);
                onClose();
              }}
              className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 bg-rose-50 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200 border-rose-300 dark:border-rose-800 ${
                !hasContours ? 'opacity-45 cursor-not-allowed' : ''
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>＋半濁点「{dakuInfo.handaku}」</span>
            </button>
          )}

          {smallPair && onDuplicateAsSmallKana && selectedUnicode !== undefined && (
            <button
              type="button"
              disabled={!hasContours}
              onClick={() => {
                onDuplicateAsSmallKana(selectedUnicode);
                onClose();
              }}
              className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 bg-indigo-50 text-indigo-900 dark:bg-indigo-950/70 dark:text-indigo-200 border-indigo-300 dark:border-indigo-800 ${
                !hasContours ? 'opacity-45 cursor-not-allowed' : ''
              }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>小書き「{smallPair.smallChar}」生成</span>
            </button>
          )}

          {onOpenGlyphSynthesisModal && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGlyphSynthesisModal();
              }}
              className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 ${
                !(dakuInfo?.type === 'seion' || smallPair) ? 'col-span-2' : ''
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>濁点・小書き一括合成</span>
            </button>
          )}
        </div>
      </div>
    )}
  </>
);
