import React from 'react';
import {
  Plus,
  Copy,
  Trash2,
  Pencil,
  Check,
  RefreshCw,
  GitCompareArrows,
  Search,
} from 'lucide-react';
import { VARIATION_SELECTOR_OPTIONS, formatVariationSelectorLabel } from '../../data/ivsPresets';
import { FontProject, GlyphData, IvsGlyphVariant, ThemeClasses } from '../../types';
import { GlyphMiniPreview } from './GlyphMiniPreview';
import { IVS_COLLECTION_OPTIONS, hasGlyphArtwork } from './ivsUtils';

export interface IvsRegisteredTabProps {
  themeClasses: ThemeClasses;
  upm: number;
  project?: FontProject;
  glyphs: Record<number, GlyphData>;
  canEdit: boolean;
  activeIvsKey: string | null;
  registeredVariants: IvsGlyphVariant[];
  filteredRegisteredVariants: IvsGlyphVariant[];
  registeredSearch: string;
  onRegisteredSearchChange: (value: string) => void;
  customBaseInput: string;
  onCustomBaseInputChange: (value: string) => void;
  customSelectorCode: number;
  onCustomSelectorCodeChange: (code: number) => void;
  customCollection: string;
  onCustomCollectionChange: (col: string) => void;
  customNote: string;
  onCustomNoteChange: (note: string) => void;
  copyFromBaseOnCreate: boolean;
  onCopyFromBaseOnCreateChange: (checked: boolean) => void;
  onRegisterCustom: (e: React.FormEvent) => void;
  copiedKey: string | null;
  confirmOverwriteKey: string | null;
  confirmDeleteKey: string | null;
  editingMetaKey: string | null;
  onStartEditMeta: (variant: IvsGlyphVariant) => void;
  onCancelEditMeta: () => void;
  editCollection: string;
  onEditCollectionChange: (col: string) => void;
  editNote: string;
  onEditNoteChange: (note: string) => void;
  onSaveVariantMeta: (ivsKey: string) => void;
  onCopyIvsString: (variant: IvsGlyphVariant) => void;
  onCompareWithBase?: (baseUnicode: number, ivsKey: string) => void;
  onSyncFromBase: (variant: IvsGlyphVariant) => void;
  onDeleteVariant: (ivsKey: string) => void;
  onSelectIvsVariant?: (ivsKey: string | null) => void;
  onClose: () => void;
  onShowToast: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
}

export const IvsRegisteredTab: React.FC<IvsRegisteredTabProps> = ({
  themeClasses,
  upm,
  project,
  glyphs,
  canEdit,
  activeIvsKey,
  registeredVariants,
  filteredRegisteredVariants,
  registeredSearch,
  onRegisteredSearchChange,
  customBaseInput,
  onCustomBaseInputChange,
  customSelectorCode,
  onCustomSelectorCodeChange,
  customCollection,
  onCustomCollectionChange,
  customNote,
  onCustomNoteChange,
  copyFromBaseOnCreate,
  onCopyFromBaseOnCreateChange,
  onRegisterCustom,
  copiedKey,
  confirmOverwriteKey,
  confirmDeleteKey,
  editingMetaKey,
  onStartEditMeta,
  onCancelEditMeta,
  editCollection,
  onEditCollectionChange,
  editNote,
  onEditNoteChange,
  onSaveVariantMeta,
  onCopyIvsString,
  onCompareWithBase,
  onSyncFromBase,
  onDeleteVariant,
  onSelectIvsVariant,
  onClose,
  onShowToast,
}) => {
  return (
    <div className="space-y-4">
      {canEdit && (
        <form
          onSubmit={onRegisterCustom}
          className={`p-3.5 rounded-xl border space-y-3 ${themeClasses.cardBg} ${themeClasses.border}`}
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className={`text-xs font-bold ${themeClasses.textPrimary}`}>
              新規 IVS 異体字を登録
            </h3>
            <span className={`text-[11px] ${themeClasses.textMuted}`}>
              登録した異体字はメインキャンバスで作図でき、OTF書き出し時に cmap format 14 へ組み込まれます
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-3">
              <label className={`block text-[11px] font-semibold mb-1 ${themeClasses.textMuted}`}>
                基底文字 (文字 / U+XXXX)
              </label>
              <input
                type="text"
                value={customBaseInput}
                onChange={(e) => onCustomBaseInputChange(e.target.value)}
                placeholder="例: 辻 または U+8FBB"
                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              />
            </div>
            <div className="sm:col-span-3">
              <label className={`block text-[11px] font-semibold mb-1 ${themeClasses.textMuted}`}>
                異体字セレクタ (Variation Selector)
              </label>
              <select
                value={customSelectorCode}
                onChange={(e) => {
                  const code = Number(e.target.value);
                  onCustomSelectorCodeChange(code);
                  onCustomCollectionChange(
                    code >= 0xe0100 && code <= 0xe01ef ? 'Adobe-Japan1' : 'SVS'
                  );
                }}
                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              >
                {VARIATION_SELECTOR_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={`block text-[11px] font-semibold mb-1 ${themeClasses.textMuted}`}>
                コレクション
              </label>
              <select
                value={customCollection}
                onChange={(e) => onCustomCollectionChange(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              >
                {IVS_COLLECTION_OPTIONS.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={`block text-[11px] font-semibold mb-1 ${themeClasses.textMuted}`}>
                メモ（字形差の特徴など）
              </label>
              <input
                type="text"
                value={customNote}
                onChange={(e) => onCustomNoteChange(e.target.value)}
                placeholder="例: 2点しんにょう"
                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className={`w-full px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${themeClasses.accentBtn}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>追加登録</span>
              </button>
            </div>
          </div>

          <label className={`inline-flex items-center gap-2 text-xs cursor-pointer ${themeClasses.textMuted}`}>
            <input
              type="checkbox"
              checked={copyFromBaseOnCreate}
              onChange={(e) => onCopyFromBaseOnCreateChange(e.target.checked)}
              className="rounded border-stone-400"
            />
            <span>基底文字の輪郭・メトリクスを複製して開始する</span>
          </label>
        </form>
      )}

      {registeredVariants.length > 3 && (
        <div className="flex items-center justify-between gap-2">
          <div className="relative flex-1 max-w-xs">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeClasses.textMuted}`} />
            <input
              type="text"
              value={registeredSearch}
              onChange={(e) => onRegisteredSearchChange(e.target.value)}
              placeholder="登録済みIVSを検索（漢字・U+・メモ）"
              className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            />
          </div>
          <span className={`text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            {filteredRegisteredVariants.length} / {registeredVariants.length} 件
          </span>
        </div>
      )}

      {registeredVariants.length === 0 ? (
        <div className={`p-6 rounded-xl border text-center space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
          <p className={`text-xs font-bold ${themeClasses.textPrimary}`}>
            登録された IVS 異体字はまだありません
          </p>
          <p className={`text-xs ${themeClasses.textMuted}`}>
            上のフォームから任意の漢字＋セレクタを追加するか、「プリセット」タブから代表的な漢字異体字を登録してください。
          </p>
        </div>
      ) : filteredRegisteredVariants.length === 0 ? (
        <div className={`p-6 rounded-xl border text-center ${themeClasses.cardBg} ${themeClasses.border}`}>
          <p className={`text-xs ${themeClasses.textMuted}`}>検索条件に一致するIVS異体字がありません</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredRegisteredVariants.map((variant) => {
            const baseHex = variant.baseUnicode.toString(16).toUpperCase().padStart(4, '0');
            const selHex = variant.selectorCode.toString(16).toUpperCase().padStart(4, '0');
            let baseChar = '';
            try {
              baseChar = String.fromCodePoint(variant.baseUnicode);
            } catch {}
            const baseGlyph = glyphs[variant.baseUnicode];
            const isActive = activeIvsKey === variant.id;
            const variantDrawn = hasGlyphArtwork(variant.glyph);
            const isConfirmingOverwrite = confirmOverwriteKey === variant.id;
            const isConfirmingDelete = confirmDeleteKey === variant.id;
            const isEditingMeta = editingMetaKey === variant.id;

            return (
              <div
                key={variant.id}
                className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${themeClasses.cardBg} ${
                  isActive
                    ? `border-2 ${themeClasses.accentBorder}`
                    : themeClasses.border
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-2xl font-serif font-bold leading-none">
                        {baseChar || `U+${baseHex}`}
                      </span>
                      <span className={`text-xs font-mono font-bold ${themeClasses.accentText}`}>
                        U+{baseHex} + U+{selHex}
                      </span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${themeClasses.accentBadge}`}>
                        {formatVariationSelectorLabel(variant.selectorCode)}
                      </span>
                      {variant.collection && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border font-mono ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
                          {variant.collection}
                        </span>
                      )}
                      {isActive && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${themeClasses.accentBtn}`}>
                          編集中
                        </span>
                      )}
                    </div>
                    {isEditingMeta ? (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={editCollection}
                            onChange={(e) => onEditCollectionChange(e.target.value)}
                            aria-label="IVSコレクション"
                            className={`px-2 py-1 rounded border text-[11px] ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                          >
                            {IVS_COLLECTION_OPTIONS.map((col) => (
                              <option key={col} value={col}>
                                {col}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={editNote}
                            onChange={(e) => onEditNoteChange(e.target.value)}
                            placeholder="メモ（例: 2点しんにょう）"
                            aria-label="IVSメモ"
                            className={`flex-1 min-w-0 px-2 py-1 rounded border text-[11px] ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSaveVariantMeta(variant.id)}
                            className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${themeClasses.accentBtn}`}
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={onCancelEditMeta}
                            className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}
                          >
                            キャンセル
                          </button>
                        </div>
                      </div>
                    ) : (
                      variant.note && (
                        <p className={`text-xs mt-1 ${themeClasses.textPrimary}`}>{variant.note}</p>
                      )
                    )}
                    <p className={`text-[11px] font-mono mt-1 ${themeClasses.textMuted}`}>
                      {variant.glyph.contours.length > 0
                        ? `輪郭 ${variant.glyph.contours.length} 本`
                        : variantDrawn
                        ? 'ピクセルデータあり'
                        : '未作図（空）'}
                      {' / '}幅 {variant.glyph.advanceWidth}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <GlyphMiniPreview
                      glyph={baseGlyph}
                      project={project}
                      upm={upm}
                      label="基底"
                      cardClass={`${themeClasses.toolbarBg} ${themeClasses.border}`}
                      mutedClass={themeClasses.textMuted}
                    />
                    <GlyphMiniPreview
                      glyph={variant.glyph}
                      project={project}
                      upm={upm}
                      label="異体字"
                      cardClass={`${themeClasses.toolbarBg} ${variantDrawn ? themeClasses.accentBorder : themeClasses.border}`}
                      mutedClass={themeClasses.textMuted}
                    />
                  </div>
                </div>

                <div className={`pt-2 border-t flex items-center justify-between gap-1.5 flex-wrap ${themeClasses.border}`}>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onCopyIvsString(variant)}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                      title="基底文字＋セレクタの実際のUnicode文字列をコピー"
                    >
                      {copiedKey === variant.id ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>IVS文字コピー</span>
                    </button>
                    {canEdit && !isEditingMeta && (
                      <button
                        type="button"
                        onClick={() => onStartEditMeta(variant)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        title="コレクション・メモを編集"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>属性編集</span>
                      </button>
                    )}
                    {onCompareWithBase && (
                      <button
                        type="button"
                        onClick={() => {
                          onCompareWithBase(variant.baseUnicode, variant.id);
                          onClose();
                        }}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        title="基底文字と重ね合わせて比較表示"
                      >
                        <GitCompareArrows className="w-3 h-3" />
                        <span>基底比較</span>
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onSyncFromBase(variant)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        title="基底文字の輪郭をこの異体字へコピー"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>{isConfirmingOverwrite ? 'もう一度押して上書き' : '基底を複製'}</span>
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onDeleteVariant(variant.id)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          isConfirmingDelete
                            ? 'bg-red-600 border-red-500 text-white hover:bg-red-500'
                            : `${themeClasses.toolbarBg} ${themeClasses.border} text-red-500 hover:bg-red-500/10`
                        }`}
                        title="このIVS異体字を削除"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isConfirmingDelete ? 'もう一度押して削除' : '削除'}</span>
                      </button>
                    )}
                  </div>

                  {onSelectIvsVariant && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectIvsVariant(variant.id);
                        onClose();
                        onShowToast(
                          `IVS異体字「${baseChar || `U+${baseHex}`}」(+U+${selHex}) の編集を開始しました`,
                          'success'
                        );
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.accentBtn}`}
                    >
                      <Pencil className="w-3 h-3" />
                      <span>キャンバスで編集</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
