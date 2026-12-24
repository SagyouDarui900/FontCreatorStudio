import React from 'react';
import { Check } from 'lucide-react';
import { getThemeClasses, ThemeClasses } from '../../utils/theme';
import { ExportOutputFormat, FontSubsetMode } from '../../utils/font';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';

export interface ExportFormatSectionProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  format: ExportOutputFormat;
  setFormat: (format: ExportOutputFormat) => void;
  subsetMode: FontSubsetMode;
  setSubsetMode: (mode: FontSubsetMode) => void;
  subsetCustomText: string;
  setSubsetCustomText: (text: string) => void;
  totalGlyphCount: number;
  subsetGlyphCount: number;
  webKitFallbackFormat?: 'otf' | 'ttf';
  setWebKitFallbackFormat?: (fallback: 'otf' | 'ttf') => void;
  sizePreset: 'raw' | 'standard_jp' | 'custom';
  setSizePreset: (preset: 'raw' | 'standard_jp' | 'custom') => void;
  customScale: number;
  setCustomScale: (scale: number) => void;
  effectiveScale: number;
  balanceSideBearings: boolean;
  setBalanceSideBearings: (balance: boolean) => void;
  mergeOverlaps: boolean;
  setMergeOverlaps: (merge: boolean) => void;
  ttfTolerance?: number;
  setTtfTolerance?: (tolerance: number) => void;
  includeLegacyKern?: boolean;
  setIncludeLegacyKern?: (include: boolean) => void;
}

export const ExportFormatSection: React.FC<ExportFormatSectionProps> = React.memo(({
  isLight,
  themeClasses: propThemeClasses,
  format,
  setFormat,
  subsetMode,
  setSubsetMode,
  subsetCustomText,
  setSubsetCustomText,
  totalGlyphCount,
  subsetGlyphCount,
  webKitFallbackFormat = 'ttf',
  setWebKitFallbackFormat,
  sizePreset,
  setSizePreset,
  customScale,
  setCustomScale,
  effectiveScale,
  balanceSideBearings,
  setBalanceSideBearings,
  mergeOverlaps,
  setMergeOverlaps,
  ttfTolerance = 0.5,
  setTtfTolerance,
  includeLegacyKern = true,
  setIncludeLegacyKern,
}) => {
  const themeClasses = propThemeClasses || getThemeClasses(isLight ? 'light' : 'dark');
  const selectedOption = `${themeClasses.accentBorder} ${themeClasses.accentBadge} font-bold`;
  const unselectedOption = `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`;
  const usesTrueTypeOutlines =
    format === 'ttf' ||
    format === 'woff2' ||
    (format === 'web_kit_zip' && webKitFallbackFormat === 'ttf');

  const formatBadgeText =
    format === 'ttf'
      ? '2次ベジェ (glyf) の TrueType 形式で出力します'
      : format === 'woff2'
        ? 'WOFF2 高圧縮Webフォント形式で出力します'
        : format === 'web_kit_zip'
          ? 'WOFF2 + フォールバック + CSS + 確認HTMLを同梱します'
          : 'CFF アウトラインの OpenType 形式で出力します';

  return (
    <div className="space-y-3">
      <ModalSection
        title="ファイル形式"
        themeClasses={themeClasses}
        badge={
          <span className={`text-[11px] font-normal ${themeClasses.textMuted}`}>
            {formatBadgeText}
          </span>
        }
      >
        <div className="grid grid-cols-2 max-[380px]:grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => setFormat('otf')}
            className={`p-2.5 rounded-xl border text-left min-h-[48px] w-full min-w-0 cursor-pointer ${
              format === 'otf' ? selectedOption : unselectedOption
            }`}
          >
            <div className="flex items-center justify-between gap-1 min-w-0">
              <span className="font-bold text-xs sm:text-sm min-w-0 truncate">.OTF (OpenType)</span>
              {format === 'otf' && <Check className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />}
            </div>
            <p className="mt-0.5 text-[10.5px] sm:text-[11px] opacity-75 leading-snug jp-wrap">
              Illustrator・InDesign等のDTP向け
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFormat('ttf')}
            className={`p-2.5 rounded-xl border text-left min-h-[48px] w-full min-w-0 cursor-pointer ${
              format === 'ttf' ? selectedOption : unselectedOption
            }`}
          >
            <div className="flex items-center justify-between gap-1 min-w-0">
              <span className="font-bold text-xs sm:text-sm min-w-0 truncate">.TTF (TrueType)</span>
              {format === 'ttf' && <Check className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />}
            </div>
            <p className="mt-0.5 text-[10.5px] sm:text-[11px] opacity-75 leading-snug jp-wrap">
              Windows・Office・汎用アプリ向け
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFormat('woff2')}
            className={`p-2.5 rounded-xl border text-left min-h-[48px] w-full min-w-0 cursor-pointer ${
              format === 'woff2' ? selectedOption : unselectedOption
            }`}
          >
            <div className="flex items-center justify-between gap-1 min-w-0">
              <span className="font-bold text-xs sm:text-sm min-w-0 truncate">.WOFF2 (Web)</span>
              {format === 'woff2' && <Check className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />}
            </div>
            <p className="mt-0.5 text-[10.5px] sm:text-[11px] opacity-75 leading-snug jp-wrap">
              Webサイト高速配信向け圧縮形式
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFormat('web_kit_zip')}
            className={`p-2.5 rounded-xl border text-left min-h-[48px] w-full min-w-0 cursor-pointer ${
              format === 'web_kit_zip' ? selectedOption : unselectedOption
            }`}
          >
            <div className="flex items-center justify-between gap-1 min-w-0">
              <span className="font-bold text-xs sm:text-sm min-w-0 truncate">Web一式 (.ZIP)</span>
              {format === 'web_kit_zip' && <Check className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />}
            </div>
            <p className="mt-0.5 text-[10.5px] sm:text-[11px] opacity-75 leading-snug jp-wrap">
              WOFF2＋CSS＋demo.html同梱
            </p>
          </button>
        </div>

        {format === 'web_kit_zip' && setWebKitFallbackFormat && (
          <div className={`mt-2 pt-2 border-t flex items-center justify-between gap-2 ${themeClasses.border}`}>
            <span className={`text-[11px] font-medium ${themeClasses.textMuted}`}>
              ZIP同梱フォールバック形式
            </span>
            <div className="flex items-center gap-1.5">
              {(['ttf', 'otf'] as const).map((fb) => (
                <button
                  key={fb}
                  type="button"
                  onClick={() => setWebKitFallbackFormat(fb)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase whitespace-nowrap shrink-0 cursor-pointer ${
                    webKitFallbackFormat === fb ? selectedOption : unselectedOption
                  }`}
                >
                  .{fb}
                </button>
              ))}
            </div>
          </div>
        )}
      </ModalSection>

      {/* Subsetting */}
      <ModalSection
        title="収録文字範囲（サブセット化）"
        themeClasses={themeClasses}
        badge={
          <span className={`text-[11px] font-mono tabular-nums font-bold shrink-0 ${themeClasses.accentText}`}>
            {subsetGlyphCount} / {totalGlyphCount} 字
          </span>
        }
      >
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'all', title: '全文字', desc: 'プロジェクト全体' },
                { id: 'kana_alnum', title: 'かな・英数', desc: '軽量Web配信向け' },
                { id: 'joyo', title: '常用漢字', desc: 'かな英数＋常用2136字' },
                { id: 'jis1', title: 'JIS第1水準', desc: 'かな英数＋第1水準' },
                { id: 'jis2', title: 'JIS第1・2', desc: 'かな英数＋第1・2水準' },
                { id: 'custom_text', title: '指定文字', desc: '使用文字だけ抽出' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSubsetMode(opt.id)}
                className={`py-2 px-1.5 min-h-[44px] rounded-lg border text-center min-w-0 flex flex-col items-center justify-center cursor-pointer ${
                  subsetMode === opt.id ? selectedOption : unselectedOption
                }`}
              >
                <span className="text-[11px] sm:text-xs font-bold whitespace-nowrap">{opt.title}</span>
                <span className="text-[9.5px] opacity-75 font-normal mt-0.5 truncate max-w-full">
                  {opt.desc}
                </span>
              </button>
            ))}
          </div>

          {subsetMode === 'custom_text' && (
            <div className="space-y-1">
              <textarea
                value={subsetCustomText}
                onChange={(e) => setSubsetCustomText(e.target.value)}
                rows={2}
                placeholder="書き出す文字を直接入力（例: ロゴ見出し専用タイトル 2026）"
                className={`w-full px-2.5 py-1.5 text-base sm:text-xs rounded-lg border resize-y ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              />
              <p className={`text-[10.5px] leading-snug ${themeClasses.textMuted}`}>
                入力テキストに含まれる文字と連動異体字のみを収録し、ファイル容量を大幅に削減します。
              </p>
            </div>
          )}
        </div>
      </ModalSection>

      {/* Size & Em-box Optimization */}
      <ModalSection
        title="文字サイズ・出力倍率"
        themeClasses={themeClasses}
        badge={
          <span className={`text-xs font-mono tabular-nums font-bold shrink-0 ${themeClasses.accentText}`}>
            {Math.round(effectiveScale * 100)}%
          </span>
        }
      >
        <div className="space-y-2">
          <p className="text-[11px] opacity-80 leading-snug sm:leading-relaxed jp-wrap">
            下絵や字面枠どおりに出力する場合は<strong>「原寸 (100%)」</strong>、市販フォント並みの大きさに拡大する場合は「和文拡大 (135%)」をお選びください。
          </p>

          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSizePreset('raw')}
              className={`py-2 px-1 sm:p-2.5 min-h-[48px] rounded-lg border text-center min-w-0 flex flex-col items-center justify-center cursor-pointer ${
                sizePreset === 'raw' ? selectedOption : unselectedOption
              }`}
            >
              <div className="text-[11px] sm:text-xs font-bold whitespace-nowrap tabular-nums">原寸 100%</div>
              <div className="text-[9.5px] sm:text-[10px] opacity-75 font-normal mt-0.5 truncate max-w-full">枠通り推奨</div>
            </button>

            <button
              type="button"
              onClick={() => setSizePreset('standard_jp')}
              className={`py-2 px-1 sm:p-2.5 min-h-[48px] rounded-lg border text-center min-w-0 flex flex-col items-center justify-center cursor-pointer ${
                sizePreset === 'standard_jp' ? selectedOption : unselectedOption
              }`}
            >
              <div className="text-[11px] sm:text-xs font-bold whitespace-nowrap tabular-nums">拡大 135%</div>
              <div className="text-[9.5px] sm:text-[10px] opacity-75 font-normal mt-0.5 truncate max-w-full">動画・大きめ</div>
            </button>

            <button
              type="button"
              onClick={() => setSizePreset('custom')}
              className={`py-2 px-1 sm:p-2.5 min-h-[48px] rounded-lg border text-center min-w-0 flex flex-col items-center justify-center cursor-pointer ${
                sizePreset === 'custom' ? selectedOption : unselectedOption
              }`}
            >
              <div className="text-[11px] sm:text-xs font-bold whitespace-nowrap">カスタム</div>
              <div className="text-[9.5px] sm:text-[10px] opacity-75 font-normal mt-0.5 tabular-nums whitespace-nowrap">
                {Math.round(customScale * 100)}%
              </div>
            </button>
          </div>

          {sizePreset === 'custom' && (
            <SliderRow
              label="カスタム倍率"
              value={Math.round(customScale * 100)}
              min={80}
              max={180}
              step={5}
              unit="%"
              onChange={(v) => setCustomScale(v / 100)}
              hint="80% 〜 180% の範囲で指定します"
              themeClasses={themeClasses}
            />
          )}
        </div>
      </ModalSection>

      {/* Visual Fidelity & Vector Purity */}
      <ModalSection
        title="出力オプション・輪郭補正"
        themeClasses={themeClasses}
        badge={
          <span className={`hidden sm:inline text-[10px] font-semibold shrink-0 ${themeClasses.accentText}`}>
            ベクターデータ保持
          </span>
        }
      >
        <div className="flex flex-col gap-1">
          <label className={`flex items-start gap-2.5 p-2 sm:py-1.5 rounded-lg cursor-pointer min-h-[44px] sm:min-h-0 ${themeClasses.activeToolHover}`}>
            <input
              type="checkbox"
              checked={balanceSideBearings}
              onChange={(e) => setBalanceSideBearings(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded accent-emerald-600 cursor-pointer shrink-0"
            />
            <span className={`text-[11px] leading-snug jp-wrap ${themeClasses.textPrimary}`}>
              文字の左右余白を均等にセンタリング補正（左寄り防止）
            </span>
          </label>

          <label className={`flex items-start gap-2.5 p-2 sm:py-1.5 rounded-lg cursor-pointer min-h-[44px] sm:min-h-0 ${themeClasses.activeToolHover}`}>
            <input
              type="checkbox"
              checked={mergeOverlaps}
              onChange={(e) => setMergeOverlaps(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded accent-emerald-600 cursor-pointer shrink-0"
            />
            <div className="flex flex-col min-w-0">
              <span className={`text-[11px] font-bold leading-snug jp-wrap ${themeClasses.textPrimary}`}>
                一筆書き・重なり白抜き防止（交差輪郭を自動結合）
              </span>
              <span className={`text-[10px] leading-snug mt-0.5 jp-wrap ${themeClasses.textMuted}`}>
                重なったループが白く抜けるのを防ぎ、標準の外輪郭に一体化します
              </span>
            </div>
          </label>

          {setIncludeLegacyKern && (
            <label className={`flex items-start gap-2.5 p-2 sm:py-1.5 rounded-lg cursor-pointer min-h-[44px] sm:min-h-0 ${themeClasses.activeToolHover}`}>
              <input
                type="checkbox"
                checked={includeLegacyKern}
                onChange={(e) => setIncludeLegacyKern(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded accent-emerald-600 cursor-pointer shrink-0"
              />
              <div className="flex flex-col min-w-0">
                <span className={`text-[11px] font-bold leading-snug jp-wrap ${themeClasses.textPrimary}`}>
                  旧仕様 kern テーブルも併記（一部動画・レガシーソフト互換）
                </span>
                <span className={`text-[10px] leading-snug mt-0.5 jp-wrap ${themeClasses.textMuted}`}>
                  標準の GPOS カーニングに加え、旧来の kern テーブルも同時に埋め込みます
                </span>
              </div>
            </label>
          )}

          {usesTrueTypeOutlines && setTtfTolerance && (
            <div className={`mt-1 pt-2 border-t space-y-2 ${themeClasses.border}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-bold ${themeClasses.textPrimary}`}>
                  TTF/WOFF2 曲線変換精度
                </span>
                <div className="flex items-center gap-1">
                  {[
                    { label: '精細', value: 0.25 },
                    { label: '標準', value: 0.5 },
                    { label: '軽量', value: 1.5 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setTtfTolerance(preset.value)}
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                        Math.abs(ttfTolerance - preset.value) < 0.05
                          ? selectedOption
                          : unselectedOption
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <SliderRow
                label="変換許容誤差 (FUnit)"
                value={ttfTolerance}
                min={0.1}
                max={2.5}
                step={0.1}
                formatValue={(v) => v.toFixed(1)}
                onChange={setTtfTolerance}
                hint="小さいほど曲線再現度が向上し、大きいほどファイル容量が軽くなります"
                themeClasses={themeClasses}
              />
            </div>
          )}
        </div>
      </ModalSection>
    </div>
  );
});

ExportFormatSection.displayName = 'ExportFormatSection';

