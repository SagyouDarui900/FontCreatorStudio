import React from 'react';
import { AnchorColorTheme, UserPreferences } from '../../types';
import { ThemeClasses, ThemeMode, resolveThemeMode } from '../../utils/theme';
import { getAnchorColorPalette } from '../../utils/userPreferences';
import { STORAGE_KEYS, setBooleanStorageItem, setStorageItem } from '../../utils/storageKeys';
import { SliderRow } from '../modals/SliderRow';

export interface CanvasPrefsTabProps {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)) => void;
  isLight: boolean;
  theme?: ThemeMode;
  themeClasses: ThemeClasses;
  sectionCardClass: string;
  labelMutedClass: string;
  anchorPalette: ReturnType<typeof getAnchorColorPalette>;
  dispatchLocalPrefsChanged: (keys?: string[]) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const CanvasPrefsTab: React.FC<CanvasPrefsTabProps> = ({
  preferences,
  updatePreferences,
  isLight,
  theme,
  themeClasses,
  sectionCardClass,
  labelMutedClass,
  anchorPalette,
  dispatchLocalPrefsChanged,
  onShowToast,
}) => {
  const resolvedTheme = theme ? resolveThemeMode(theme) : isLight ? 'light' : 'dark';
  const defaultGridColor =
    resolvedTheme === 'gray-light'
      ? '#64748b'
      : resolvedTheme === 'cool-light'
      ? '#0284c7'
      : resolvedTheme === 'sepia'
      ? '#8c673b'
      : resolvedTheme === 'warm'
      ? '#c2410c'
      : resolvedTheme === 'nord'
      ? '#81a1c1'
      : resolvedTheme === 'navy'
      ? '#60a5fa'
      : resolvedTheme === 'slate'
      ? '#94a3b8'
      : resolvedTheme === 'monochrome'
      ? '#18181b'
      : resolvedTheme === 'monochrome-dark'
      ? '#d4d4d8'
      : isLight
      ? '#059669'
      : '#34d399';
  const defaultBgColor =
    resolvedTheme === 'gray-light'
      ? '#fafbfc'
      : resolvedTheme === 'cool-light'
      ? '#ffffff'
      : resolvedTheme === 'sepia'
      ? '#faf5eb'
      : resolvedTheme === 'warm'
      ? '#fffdf7'
      : resolvedTheme === 'nord'
      ? '#2e3440'
      : resolvedTheme === 'navy'
      ? '#111a2e'
      : resolvedTheme === 'slate'
      ? '#222329'
      : resolvedTheme === 'monochrome'
      ? '#ffffff'
      : resolvedTheme === 'monochrome-dark'
      ? '#000000'
      : isLight
      ? '#ffffff'
      : '#161f19';
  const defaultGlyphFillColor =
    resolvedTheme === 'gray-light'
      ? '#111827'
      : resolvedTheme === 'cool-light'
      ? '#0f172a'
      : resolvedTheme === 'sepia'
      ? '#2d2217'
      : resolvedTheme === 'warm'
      ? '#292019'
      : resolvedTheme === 'nord'
      ? '#eceff4'
      : resolvedTheme === 'navy'
      ? '#f8fafc'
      : resolvedTheme === 'slate'
      ? '#e4e4e7'
      : resolvedTheme === 'monochrome'
      ? '#000000'
      : resolvedTheme === 'monochrome-dark'
      ? '#ffffff'
      : isLight
      ? '#1f2937'
      : '#ecfdf5';
  const defaultGlyphStrokeColor =
    resolvedTheme === 'gray-light'
      ? '#1d4ed8'
      : resolvedTheme === 'cool-light'
      ? '#0369a1'
      : resolvedTheme === 'sepia'
      ? isLight ? '#78350f' : '#fbbf24'
      : resolvedTheme === 'warm'
      ? isLight ? '#c2410c' : '#fb923c'
      : resolvedTheme === 'nord'
      ? isLight ? '#5e81ac' : '#88c0d0'
      : resolvedTheme === 'navy'
      ? '#38bdf8'
      : resolvedTheme === 'slate'
      ? '#93c5fd'
      : resolvedTheme === 'monochrome'
      ? '#0f172a'
      : resolvedTheme === 'monochrome-dark'
      ? '#f8fafc'
      : isLight
      ? '#0284c7'
      : '#38bdf8';

  return (
  <div className="space-y-3.5">
    <div className={sectionCardClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1 min-w-[220px] space-y-2.5">
          <div>
            <div className="font-bold text-sm">アンカー点・ベジェハンドルの見た目</div>
            <p className={labelMutedClass}>
              ズーム倍率に依存せず、ノードや制御点の表示サイズと配色を調整できます
            </p>
          </div>

          <SliderRow
            label="アンカー表示サイズ倍率"
            value={preferences.anchorScale}
            formatValue={(v) => v.toFixed(2)}
            unit="x"
            min={0.6}
            max={1.6}
            step={0.05}
            onChange={(val) => updatePreferences({ anchorScale: val })}
            themeClasses={themeClasses}
          />

          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { label: '極小 (0.65x)', val: 0.65 },
              { label: '小さめ (0.8x)', val: 0.8 },
              { label: '標準 (1.0x)', val: 1.0 },
              { label: '大きめ (1.3x)', val: 1.3 },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                aria-pressed={Math.abs(preferences.anchorScale - preset.val) < 0.02}
                onClick={() => updatePreferences({ anchorScale: preset.val })}
                className={`px-2 py-1 rounded border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                  Math.abs(preferences.anchorScale - preset.val) < 0.02
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Anchor Preview */}
        <div
          className={`w-full sm:w-44 h-24 rounded-lg border flex flex-col items-center justify-center shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <svg width="130" height="62" viewBox="0 0 130 62" aria-label="アンカー表示プレビュー">
            <path d="M 15 48 Q 65 10 115 48" fill="none" stroke={anchorPalette.handleLine} strokeWidth="1.5" />
            <line x1="65" y1="29" x2="28" y2="16" stroke={anchorPalette.handleLineSelected} strokeWidth="1" strokeDasharray="3 2" />
            <line x1="65" y1="29" x2="102" y2="16" stroke={anchorPalette.handleLineSelected} strokeWidth="1" strokeDasharray="3 2" />
            <circle cx="28" cy="16" r={2.2 * preferences.anchorScale} fill={anchorPalette.handleFill} stroke="#ffffff" strokeWidth="1" />
            <circle cx="102" cy="16" r={2.2 * preferences.anchorScale} fill={anchorPalette.handleFill} stroke="#ffffff" strokeWidth="1" />
            <circle cx="65" cy="29" r={3.2 * preferences.anchorScale} fill={anchorPalette.cleanFill} stroke={anchorPalette.stroke} strokeWidth="1" />
            <rect
              x={15 - 2.6 * preferences.anchorScale}
              y={48 - 2.6 * preferences.anchorScale}
              width={5.2 * preferences.anchorScale}
              height={5.2 * preferences.anchorScale}
              rx={0.6}
              fill={anchorPalette.cornerFill}
              stroke={anchorPalette.stroke}
              strokeWidth="1"
            />
            <circle
              cx="115"
              cy="48"
              r={3.2 * preferences.anchorScale}
              fill={anchorPalette.selectedFill}
              stroke={anchorPalette.stroke}
              strokeWidth="1"
            />
            <circle
              cx="115"
              cy="48"
              r={5.2 * preferences.anchorScale}
              fill="none"
              stroke={anchorPalette.selectedRing}
              strokeWidth="1.2"
              strokeDasharray="2.5 1.8"
            />
          </svg>
          <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            プレビュー ({preferences.anchorScale.toFixed(2)}x)
          </span>
        </div>
      </div>

      <div className="space-y-1.5 pt-1">
        <div className="font-bold">アンカー配色テーマ</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {(
            [
              { id: 'default', label: '標準ブルー' },
              { id: 'high_contrast', label: '高コントラスト' },
              { id: 'monochrome', label: 'モノクロ' },
              { id: 'warm', label: 'ウォーム（目に優しい）' },
            ] as { id: AnchorColorTheme; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={preferences.anchorColorTheme === t.id}
              onClick={() => updatePreferences({ anchorColorTheme: t.id })}
              className={`py-2 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                preferences.anchorColorTheme === t.id
                  ? themeClasses.activeTool
                  : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>

    {/* ペンモード・ノード表示の標準設定（M4） */}
    <div className={sectionCardClass}>
      <div>
        <div className="font-bold text-sm">ペン・ノード表示の初期設定</div>
        <p className={labelMutedClass}>
          変更すると即時反映され、次回起動時もこの状態で開始します
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <div className="font-bold">標準ペンモード</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'bezier', label: 'ベジェ' },
                { id: 'corner', label: '直線(角)' },
                { id: 'spiro', label: 'Spiro' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={preferences.defaultPenMode === m.id}
                onClick={() => {
                  updatePreferences({ defaultPenMode: m.id });
                  setStorageItem(STORAGE_KEYS.PEN_MODE, m.id);
                  dispatchLocalPrefsChanged([STORAGE_KEYS.PEN_MODE.primary]);
                }}
                className={`py-2 px-2 rounded-lg border font-bold cursor-pointer ${
                  preferences.defaultPenMode === m.id
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="font-bold">ノード表示の既定</div>
          <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
            <span className="font-bold">ノード点を表示</span>
            <input
              type="checkbox"
              checked={preferences.defaultShowNodes}
              onChange={(e) => {
                const checked = e.target.checked;
                updatePreferences({ defaultShowNodes: checked });
                setBooleanStorageItem(STORAGE_KEYS.SHOW_NODES, checked);
                dispatchLocalPrefsChanged([STORAGE_KEYS.SHOW_NODES.primary]);
              }}
              className="accent-emerald-600"
            />
          </label>
        </div>

        <div className="space-y-1.5">
          <div className="font-bold">ノード表示スタイル</div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'clean', label: 'すっきり' },
                { id: 'full', label: '全点' },
                { id: 'selected_only', label: '選択中' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                aria-pressed={preferences.defaultNodeStyle === st.id}
                onClick={() => {
                  updatePreferences({ defaultNodeStyle: st.id });
                  setStorageItem(STORAGE_KEYS.NODE_STYLE, st.id);
                  dispatchLocalPrefsChanged([STORAGE_KEYS.NODE_STYLE.primary]);
                }}
                className={`py-2 px-1.5 rounded-lg border font-bold cursor-pointer ${
                  preferences.defaultNodeStyle === st.id
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>

    <div className={sectionCardClass}>
      <div className="font-bold text-sm">スナップ・ガイド枠・輪郭線</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <SliderRow
          label="スナップ吸着距離（画面ピクセル）"
          value={preferences.snapThresholdPx}
          unit="px"
          min={4}
          max={24}
          step={1}
          onChange={(val) => updatePreferences({ snapThresholdPx: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="輪郭表示モードの線幅"
          value={preferences.outlineStrokeWidth}
          formatValue={(v) => v.toFixed(1)}
          unit="px"
          min={1.0}
          max={3.0}
          step={0.1}
          onChange={(val) => updatePreferences({ outlineStrokeWidth: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="漢字字面枠のサイズ比率"
          value={Math.round(preferences.kanjiFrameRatio * 100)}
          unit="%"
          min={70}
          max={95}
          step={1}
          onChange={(val) => updatePreferences({ kanjiFrameRatio: val / 100 })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="かな字面枠のサイズ比率"
          value={Math.round(preferences.kanaFrameRatio * 100)}
          unit="%"
          min={65}
          max={90}
          step={1}
          onChange={(val) => updatePreferences({ kanaFrameRatio: val / 100 })}
          themeClasses={themeClasses}
        />
      </div>
    </div>

    {/* ブラシ幅・消しゴム・ルーペ・ズーム設定（L5, L6, L7） */}
    <div className={sectionCardClass}>
      <div className="font-bold text-sm">ブラシ初期幅・消しゴム・ルーペ・ズーム範囲</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">初回ブラシ幅の指定</span>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold">
              <input
                type="checkbox"
                checked={preferences.defaultBrushWidth !== null}
                onChange={(e) =>
                  updatePreferences({ defaultBrushWidth: e.target.checked ? 38 : null })
                }
                className="accent-emerald-600"
              />
              <span>固定幅を使う</span>
            </label>
          </div>
          <SliderRow
            label="固定時の初期ブラシ幅"
            value={preferences.defaultBrushWidth ?? 38}
            unit="u"
            min={4}
            max={150}
            step={2}
            disabled={preferences.defaultBrushWidth === null}
            onChange={(val) => updatePreferences({ defaultBrushWidth: val })}
            themeClasses={themeClasses}
            hint={preferences.defaultBrushWidth === null ? '各ペン種ごとの標準幅を使用します' : '保存値が無いスタイル切替時に適用されます'}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">消しゴムサイズ設定</span>
            <button
              type="button"
              onClick={() => {
                setStorageItem(STORAGE_KEYS.ERASER_SIZE, String(preferences.defaultEraserSize));
                dispatchLocalPrefsChanged([STORAGE_KEYS.ERASER_SIZE.primary]);
                onShowToast?.(`現在の消しゴム幅を ${preferences.defaultEraserSize} に設定しました`, 'info');
              }}
              className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
            >
              今すぐ適用
            </button>
          </div>
          <SliderRow
            label="起動時の標準消しゴム幅（直径）"
            value={preferences.defaultEraserSize}
            unit="unit"
            min={8}
            max={160}
            step={2}
            onChange={(val) => updatePreferences({ defaultEraserSize: val })}
            themeClasses={themeClasses}
          />
          <SliderRow
            label="消しゴムサイズ変更刻み"
            value={preferences.eraserSizeStep}
            unit="unit"
            min={1}
            max={20}
            step={1}
            onChange={(val) => updatePreferences({ eraserSizeStep: val })}
            themeClasses={themeClasses}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-black/5 dark:border-white/5">
        <SliderRow
          label="タッチ精細ルーペの表示サイズ"
          value={preferences.touchLoupeSize}
          unit="px"
          min={80}
          max={200}
          step={4}
          onChange={(val) => updatePreferences({ touchLoupeSize: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="キーによるズーム倍率刻み (+ / -)"
          value={preferences.zoomStepFactor}
          formatValue={(v) => v.toFixed(2)}
          unit="x"
          min={1.05}
          max={2.0}
          step={0.05}
          onChange={(val) => updatePreferences({ zoomStepFactor: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="最小ズーム下限"
          value={preferences.minZoom}
          formatValue={(v) => v.toFixed(2)}
          unit="x"
          min={0.05}
          max={0.5}
          step={0.05}
          onChange={(val) => updatePreferences({ minZoom: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="最大ズーム上限"
          value={preferences.maxZoom}
          formatValue={(v) => v.toFixed(0)}
          unit="x"
          min={4}
          max={64}
          step={2}
          onChange={(val) => updatePreferences({ maxZoom: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="フィット表示の余白（狭い画面）"
          value={preferences.fitPaddingCompact}
          unit="px"
          min={4}
          max={80}
          step={2}
          onChange={(val) => updatePreferences({ fitPaddingCompact: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="フィット表示の余白（広い画面）"
          value={preferences.fitPaddingWide}
          unit="px"
          min={8}
          max={120}
          step={2}
          onChange={(val) => updatePreferences({ fitPaddingWide: val })}
          themeClasses={themeClasses}
        />
      </div>
    </div>

    {/* カスタムキャンバス配色（L4） */}
    <div className={sectionCardClass}>
      <div>
        <div className="font-bold text-sm">キャンバス配色の個別上書き</div>
        <p className={labelMutedClass}>
          未指定時は選択中テーマの標準配色が使われます。「標準に戻す」でいつでも解除できます
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {(
          [
            { key: 'canvasGridColor', label: '方眼グリッド線色', fallback: defaultGridColor },
            { key: 'canvasBgColor', label: '字枠（EMボックス）背景色', fallback: defaultBgColor },
            { key: 'canvasGlyphFillColor', label: '文字の塗り色', fallback: defaultGlyphFillColor },
            { key: 'canvasGlyphStrokeColor', label: '輪郭線の色', fallback: defaultGlyphStrokeColor },
          ] as const
        ).map((item) => {
          const val = preferences[item.key];
          const colorInputValue = (() => {
            const trimmed = val.trim();
            if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
            const shortHex = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(trimmed);
            if (shortHex) {
              return `#${shortHex[1]}${shortHex[1]}${shortHex[2]}${shortHex[2]}${shortHex[3]}${shortHex[3]}`;
            }
            return item.fallback;
          })();
          const isNonHexOverride = Boolean(val.trim()) && !/^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(val.trim());
          return (
            <div
              key={item.key}
              className={`flex items-center justify-between gap-2 p-2 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
            >
              <div className="min-w-0">
                <span className="font-bold truncate block">{item.label}</span>
                {isNonHexOverride && (
                  <span className={`text-[10px] font-mono truncate block ${themeClasses.textMuted}`}>
                    {val}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="color"
                  aria-label={item.label}
                  value={colorInputValue}
                  onChange={(e) => updatePreferences({ [item.key]: e.target.value })}
                  className="w-8 h-7 rounded border cursor-pointer"
                />
                {val ? (
                  <button
                    type="button"
                    onClick={() => updatePreferences({ [item.key]: '' })}
                    className={`px-2 py-1 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
                  >
                    標準に戻す
                  </button>
                ) : (
                  <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>テーマ標準</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  </div>
  );
};
