import React from 'react';
import { AlertTriangle, Info, Link2, RotateCcw } from 'lucide-react';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';
import {
  DAKUTEN_MAPPINGS,
  DakutenStyle,
  HandakutenStyle,
} from '../../utils/dakutenHelper';
import { ThemeClasses } from '../../utils/theme';
import { DakutenPreviewMeta, DakutenSourceItem, KanaScope } from './types';

interface DakutenSynthesisPanelProps {
  isLight: boolean;
  themeClasses: ThemeClasses;
  dakuScope: KanaScope;
  onChangeDakuScope: (scope: KanaScope) => void;
  dakuOverwrite: boolean;
  onChangeDakuOverwrite: (overwrite: boolean) => void;
  dakuLinkComponentRef?: boolean;
  onChangeDakuLinkComponentRef?: (linked: boolean) => void;
  dakuStyle: DakutenStyle;
  onChangeDakuStyle: (style: DakutenStyle) => void;
  handakuStyle: HandakutenStyle;
  onChangeHandakuStyle: (style: HandakutenStyle) => void;
  dakuOffsetX: number;
  onChangeDakuOffsetX: (val: number) => void;
  dakuOffsetY: number;
  onChangeDakuOffsetY: (val: number) => void;
  dakuBaseOffsetX?: number;
  onChangeDakuBaseOffsetX?: (val: number) => void;
  dakuScale: number;
  onChangeDakuScale: (val: number) => void;
  onResetOffsets: () => void;
  availableDakutenSources: DakutenSourceItem[];
  dakuPreviewChar: string;
  onSelectPreviewChar: (char: string) => void;
  dakuPreviewKind: 'daku' | 'handaku';
  onChangeDakuPreviewKind: (kind: 'daku' | 'handaku') => void;
  dakutenPreviewSvgPath: string;
  dakutenPreviewMeta?: DakutenPreviewMeta | null;
  unitsPerEm?: number;
  overwriteCount?: number;
  lockedCount?: number;
  standaloneAccentState?: { hasDaku: boolean; hasHandaku: boolean };
}

const SCOPE_OPTIONS: { id: KanaScope; label: string }[] = [
  { id: 'all', label: 'ひらがな＋カタカナ' },
  { id: 'hiragana', label: 'ひらがな' },
  { id: 'katakana', label: 'カタカナ' },
];

const DAKUTEN_STYLES: { id: DakutenStyle; name: string }[] = [
  { id: 'none', name: '追加しない（親文字のみ）' },
  { id: 'standard', name: '標準' },
  { id: 'brush', name: '毛筆' },
  { id: 'round', name: '丸' },
  { id: 'square', name: '四角' },
];

const HANDAKUTEN_STYLES: { id: HandakutenStyle; name: string }[] = [
  { id: 'none', name: '追加しない（親文字のみ）' },
  { id: 'standard', name: '標準' },
  { id: 'brush', name: '手書き' },
  { id: 'solid', name: '塗り丸' },
];

export const DakutenSynthesisPanel: React.FC<DakutenSynthesisPanelProps> = ({
  isLight,
  themeClasses,
  dakuScope,
  onChangeDakuScope,
  dakuOverwrite,
  onChangeDakuOverwrite,
  dakuLinkComponentRef = false,
  onChangeDakuLinkComponentRef,
  dakuStyle,
  onChangeDakuStyle,
  handakuStyle,
  onChangeHandakuStyle,
  dakuOffsetX,
  onChangeDakuOffsetX,
  dakuOffsetY,
  onChangeDakuOffsetY,
  dakuBaseOffsetX = 0,
  onChangeDakuBaseOffsetX,
  dakuScale,
  onChangeDakuScale,
  onResetOffsets,
  availableDakutenSources,
  dakuPreviewChar,
  onSelectPreviewChar,
  dakuPreviewKind,
  onChangeDakuPreviewKind,
  dakutenPreviewSvgPath,
  dakutenPreviewMeta,
  unitsPerEm = 1000,
  overwriteCount = 0,
  lockedCount = 0,
  standaloneAccentState,
}) => {
  const previewMapping = DAKUTEN_MAPPINGS[dakuPreviewChar];
  const isHandakuPreview = Boolean(
    previewMapping?.handaku && (dakuPreviewKind === 'handaku' || !previewMapping?.daku)
  );
  const previewTargetChar = isHandakuPreview
    ? previewMapping?.handaku || ''
    : previewMapping?.daku || previewMapping?.handaku || '';
  const isCopyOnlyMode = dakuStyle === 'none' && handakuStyle === 'none';
  const isPreviewCopyOnly = isHandakuPreview ? handakuStyle === 'none' : dakuStyle === 'none';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
      {/* Left Controls */}
      <div className="lg:col-span-7 flex flex-col gap-2.5 order-last lg:order-first">
        {/* Scope & Overwrite Card */}
        <ModalSection
          title="対象範囲"
          themeClasses={themeClasses}
        >
          <div className="flex flex-col gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-2">
            <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
              {SCOPE_OPTIONS.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  onClick={() => onChangeDakuScope(option.id)}
                  className={`shrink-0 px-2.5 py-1.5 sm:py-1 text-[11px] rounded font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    dakuScope === option.id
                      ? themeClasses.accentBtn
                      : `${themeClasses.cardBg} border ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className={`pt-2 border-t space-y-1 ${themeClasses.border}`}>
            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span className={themeClasses.textMuted}>作成済みの濁音・半濁音を上書き</span>
              <input
                type="checkbox"
                checked={dakuOverwrite}
                onChange={(e) => onChangeDakuOverwrite(e.target.checked)}
                className="w-4 h-4 rounded text-[var(--fcs-selection-color)] accent-[var(--fcs-selection-color)] focus:ring-[var(--fcs-selection-color)]"
              />
            </label>
            {onChangeDakuLinkComponentRef && (
              <label className="flex items-center justify-between gap-2 text-xs cursor-pointer pt-1">
                <span className={`flex items-center gap-1.5 min-w-0 ${themeClasses.textMuted}`}>
                  <Link2 className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                  <span className="truncate">
                    リンクとして配置（独立「゛・゜」編集時に追従更新）
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={dakuLinkComponentRef}
                  onChange={(e) => onChangeDakuLinkComponentRef(e.target.checked)}
                  className="w-4 h-4 rounded text-[var(--fcs-selection-color)] accent-[var(--fcs-selection-color)] focus:ring-[var(--fcs-selection-color)] shrink-0"
                />
              </label>
            )}
            {(overwriteCount > 0 || lockedCount > 0) && (
              <div className={`flex flex-wrap items-center gap-2 text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                {overwriteCount > 0 && (
                  <span className="text-amber-600 dark:text-amber-300 font-semibold">
                    上書き対象: {overwriteCount}字
                  </span>
                )}
                {lockedCount > 0 && (
                  <span>ロック保護スキップ: {lockedCount}字</span>
                )}
              </div>
            )}
          </div>
          </div>
        </ModalSection>

        {/* Style Options */}
        <ModalSection
          title="濁点・半濁点のスタイル"
          themeClasses={themeClasses}
        >
          <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
            <div>
              <label className={`block text-[11px] font-bold mb-1 ${themeClasses.textMuted}`}>
                濁点「゛」スタイル
              </label>
              <div className="grid grid-cols-2 gap-1.5 sm:gap-1">
                {DAKUTEN_STYLES.map((st) => (
                  <button
                    type="button"
                    key={st.id}
                    onClick={() => onChangeDakuStyle(st.id)}
                    className={`${st.id === 'none' ? 'col-span-2 ' : ''}p-2 sm:p-1.5 text-[11px] rounded border font-medium text-center transition-colors cursor-pointer ${
                      dakuStyle === st.id
                        ? `${themeClasses.accentBadge} font-bold`
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    {st.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={`block text-[11px] font-bold mb-1 ${themeClasses.textMuted}`}>
                半濁点「゜」スタイル
              </label>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-1">
                {HANDAKUTEN_STYLES.map((st) => (
                  <button
                    type="button"
                    key={st.id}
                    onClick={() => onChangeHandakuStyle(st.id)}
                    className={`${st.id === 'none' ? 'col-span-3 ' : ''}p-2 sm:p-1.5 text-[11px] rounded border font-medium text-center transition-colors cursor-pointer ${
                      handakuStyle === st.id
                        ? `${themeClasses.accentBadge} font-bold`
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    {st.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {(standaloneAccentState?.hasDaku || standaloneAccentState?.hasHandaku) && (
            <div className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] leading-snug ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
              登録済みの独立記号（
              {[
                standaloneAccentState.hasDaku ? '「゛」U+309B' : null,
                standaloneAccentState.hasHandaku ? '「゜」U+309C' : null,
              ]
                .filter(Boolean)
                .join(' / ')}
              ）が作成されています。{isCopyOnlyMode ? '「追加しない」以外のスタイルを選ぶと、手描き字形を優先使用します。' : '対応する記号は手描き字形を優先使用します（倍率・位置調整は有効）。'}
            </div>
          )}

          {/* Position Fine Tuning */}
          <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t text-xs ${themeClasses.border}`}>
            <div className={isCopyOnlyMode ? 'opacity-50 transition-opacity' : ''}>
              <SliderRow
                label="左右位置 (X)"
                value={dakuOffsetX}
                min={-150}
                max={150}
                step={5}
                unit="U"
                formatValue={(v) => (v > 0 ? `+${v}` : String(v))}
                onChange={onChangeDakuOffsetX}
                themeClasses={themeClasses}
              />
            </div>

            <div className={isCopyOnlyMode ? 'opacity-50 transition-opacity' : ''}>
              <SliderRow
                label="上下位置 (Y)"
                value={dakuOffsetY}
                min={-150}
                max={150}
                step={5}
                unit="U"
                formatValue={(v) => (v > 0 ? `+${v}` : String(v))}
                onChange={onChangeDakuOffsetY}
                themeClasses={themeClasses}
              />
            </div>

            <div className={isCopyOnlyMode ? 'opacity-50 transition-opacity' : ''}>
              <SliderRow
                label="濁点サイズ"
                value={dakuScale}
                min={0.6}
                max={1.5}
                step={0.05}
                unit="%"
                formatValue={(v) => String(Math.round(v * 100))}
                onChange={onChangeDakuScale}
                themeClasses={themeClasses}
              />
            </div>

            {onChangeDakuBaseOffsetX && (
              <SliderRow
                label="親文字シフト (X)"
                value={dakuBaseOffsetX}
                min={-100}
                max={40}
                step={5}
                unit="U"
                formatValue={(v) => (v > 0 ? `+${v}` : String(v))}
                onChange={onChangeDakuBaseOffsetX}
                hint={
                  isCopyOnlyMode
                    ? '左へ寄せて直接書き込む余白を確保（既定 -40U）'
                    : '左へ寄せて濁点の右はみ出しを抑制'
                }
                themeClasses={themeClasses}
              />
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onResetOffsets}
              className={`min-h-[44px] px-3 py-2 text-[11px] rounded-lg border flex items-center gap-1 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
            >
              <RotateCcw className="w-3 h-3" />
              <span>設定リセット</span>
            </button>
          </div>
          </div>
        </ModalSection>

        {/* Parent Char Quick Selectors */}
        <ModalSection
          title="対象文字プレビュー"
          badge={
            <span className={`text-[11px] font-bold ${themeClasses.accentText}`}>
              作成済: {availableDakutenSources.filter((s) => s.hasContours).length} /{' '}
              {availableDakutenSources.length}字
            </span>
          }
          themeClasses={themeClasses}
        >
          <div
            className={`flex flex-wrap gap-1.5 sm:gap-1 max-h-36 sm:max-h-24 overflow-y-auto p-1.5 rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
          >
            {availableDakutenSources.map((item) => (
              <button
                type="button"
                key={item.char}
                onClick={() => onSelectPreviewChar(item.char)}
                className={`min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 sm:w-8 sm:h-8 rounded text-xs font-bold transition-colors flex items-center justify-center cursor-pointer ${
                  dakuPreviewChar === item.char
                    ? themeClasses.accentBtn
                    : item.hasContours
                    ? `${themeClasses.accentBadge} hover:opacity-90`
                    : `${themeClasses.cardBg} ${themeClasses.textMuted} hover:opacity-80`
                }`}
                title={`「${item.char}」→ 濁音:「${item.daku || ''}」${
                  item.handaku ? ` 半濁音:「${item.handaku}」` : ''
                }${item.hasContours ? ' (作図済)' : ' (未作図)'}`}
              >
                {item.char}
              </button>
            ))}
          </div>
        </ModalSection>
      </div>

      {/* Right Live Preview Box (shown first on mobile for immediate feedback) */}
      <div className="lg:col-span-5 flex flex-col gap-3 order-first lg:order-last">
        <ModalSection
          title="合成プレビュー"
          badge={
            <span className="flex items-center gap-1.5">
              {previewMapping?.daku && previewMapping?.handaku && (
                <span className="flex items-center rounded-md border overflow-hidden text-[10px]">
                  <button
                    type="button"
                    onClick={() => onChangeDakuPreviewKind('daku')}
                    className={`px-1.5 py-0.5 font-bold cursor-pointer transition-colors ${
                      !isHandakuPreview
                        ? themeClasses.accentBtn
                        : `${themeClasses.subtoolbarBg} ${themeClasses.textMuted}`
                    }`}
                    title={`濁音「${previewMapping.daku}」をプレビュー`}
                  >
                    ゛{previewMapping.daku}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeDakuPreviewKind('handaku')}
                    className={`px-1.5 py-0.5 font-bold cursor-pointer transition-colors ${
                      isHandakuPreview
                        ? themeClasses.accentBtn
                        : `${themeClasses.subtoolbarBg} ${themeClasses.textMuted}`
                    }`}
                    title={`半濁音「${previewMapping.handaku}」をプレビュー`}
                  >
                    ゜{previewMapping.handaku}
                  </button>
                </span>
              )}
              <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md border font-bold ${themeClasses.accentBadge}`}>
                「{dakuPreviewChar}」⇒「{previewTargetChar}」
              </span>
            </span>
          }
          themeClasses={themeClasses}
        >
          <div className="flex flex-col items-center justify-center">
          <div
            className={`w-44 h-44 sm:w-56 sm:h-56 lg:w-full lg:h-auto lg:aspect-square lg:max-w-[250px] relative rounded-xl border flex items-center justify-center overflow-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            <div className="absolute inset-0 pointer-events-none opacity-20">
              <div className="absolute left-1/2 top-0 bottom-0 w-px border-r border-dashed border-current" />
              <div className="absolute top-1/2 left-0 right-0 h-px border-b border-dashed border-current" />
              <div className="absolute inset-4 border border-dashed border-current opacity-40" />
            </div>

            {dakutenPreviewSvgPath ? (
              <svg viewBox={`0 0 ${unitsPerEm} ${unitsPerEm}`} className="w-full h-full p-2">
                {dakutenPreviewMeta && (
                  <line
                    x1={dakutenPreviewMeta.previewAdvance}
                    y1={0}
                    x2={dakutenPreviewMeta.previewAdvance}
                    y2={unitsPerEm}
                    stroke={dakutenPreviewMeta.advanceWidened ? '#f59e0b' : '#38bdf8'}
                    strokeWidth={Math.max(2, unitsPerEm * 0.004)}
                    strokeDasharray="6 6"
                    opacity={0.7}
                  />
                )}
                <path
                  d={dakutenPreviewSvgPath}
                  fill={isLight ? '#0f172a' : '#34d399'}
                  fillRule="nonzero"
                />
              </svg>
            ) : (
              <div className={`text-center p-4 text-xs ${themeClasses.textMuted}`}>
                親文字「{dakuPreviewChar}」がまだ作成されていません
              </div>
            )}
          </div>

          {dakutenPreviewMeta && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono">
              <span className={`px-1.5 py-0.5 rounded border ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
                送り幅: {dakutenPreviewMeta.previewAdvance}U
                {dakutenPreviewMeta.advanceWidened ? ` (元${dakutenPreviewMeta.baseAdvance}Uから自動拡張)` : ''}
              </span>
              {dakutenPreviewMeta.overflowsUpm && (
                <span className="px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300 font-bold flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>UPM境界超過</span>
                </span>
              )}
            </div>
          )}

          <div className={`mt-2 text-[11px] text-center flex items-center gap-1.5 ${themeClasses.textMuted}`}>
            <Info className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            <span>
              {isPreviewCopyOnly
                ? '親文字をコピーして位置のみ調整します（作成後に濁点・半濁点を直接描画できます）'
                : '親文字に選択した濁点・半濁点を合成します'}
            </span>
          </div>
          </div>
        </ModalSection>
      </div>
    </div>
  );
};
