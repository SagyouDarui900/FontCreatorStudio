import React, { useEffect, useRef, useState } from 'react';
import { FontMetadata } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { DEFAULT_DESCENDER } from '../../utils/font/constants';

interface DraftNumberInputProps {
  id: string;
  ariaLabel: string;
  value: number;
  allowDecimal?: boolean;
  onCommit: (val: number) => void;
  className: string;
}

const DraftNumberInput: React.FC<DraftNumberInputProps> = ({
  id,
  ariaLabel,
  value,
  allowDecimal = false,
  onCommit,
  className,
}) => {
  const [draft, setDraft] = useState<string>(String(value));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setDraft(String(value));
    }
  }, [value]);

  const handleChange = (raw: string) => {
    setDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '-' || trimmed === '+' || trimmed.endsWith('.')) return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    onCommit(allowDecimal ? parsed : Math.round(parsed));
  };

  const handleBlur = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === '-' || trimmed === '+') {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const normalized = allowDecimal ? parsed : Math.round(parsed);
    setDraft(String(normalized));
    if (normalized !== value) {
      onCommit(normalized);
    }
  };

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      aria-label={ariaLabel}
      value={draft}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      className={className}
    />
  );
};

export interface OpenTypeMetricsSectionProps {
  formData: FontMetadata;
  setFormData: React.Dispatch<React.SetStateAction<FontMetadata>>;
  isLight: boolean;
  themeClasses?: ThemeClasses;
}

export const OpenTypeMetricsSection: React.FC<OpenTypeMetricsSectionProps> = React.memo(({
  formData,
  setFormData,
  isLight,
  themeClasses,
}) => {
  const labelCls = `font-bold text-[11px] sm:text-xs ${themeClasses ? themeClasses.accentText : isLight ? 'text-emerald-950' : 'text-emerald-300'}`;
  const inputCls = `w-full border rounded-lg px-3 py-2 text-sm sm:text-xs font-mono transition-colors focus:outline-none focus:ring-1 ${
    themeClasses
      ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} focus:ring-current/30`
      : isLight
      ? 'bg-white border-stone-300 text-stone-800 focus:border-emerald-700 focus:ring-emerald-700/30'
      : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)] text-emerald-100 focus:border-emerald-500 focus:ring-emerald-500/30'
  }`;

  // Display fallbacks use 0.8 x UPM, the same value the compiler
  // writes when ascender is unset (safeAscender), not the 880 of the
  // CJK ideographic EM box (+880/-120).
  const safeUpm =
    typeof formData.unitsPerEm === 'number' &&
    Number.isFinite(formData.unitsPerEm) &&
    formData.unitsPerEm > 0
      ? formData.unitsPerEm
      : 1000;
  const defaultAscender = Math.round(safeUpm * 0.8);
  const defaultDescender =
    typeof formData.descender === 'number' && Number.isFinite(formData.descender)
      ? formData.descender
      : Math.round(safeUpm * (DEFAULT_DESCENDER / 1000));

  return (
    <div className="space-y-3 anim-fade">
      <div
        className={`p-2.5 sm:p-3 rounded-xl border space-y-1 ${
          themeClasses
            ? `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
            : isLight
            ? 'bg-stone-50 border-stone-200 text-slate-800'
            : 'bg-zinc-900/60 border-zinc-700 text-slate-200'
        }`}
      >
        <div className="flex items-center gap-2 font-bold text-xs">
          <span>OpenType OS/2・hhea・post 詳細メタデータ</span>
        </div>
        <p className={`text-[11px] leading-relaxed ${themeClasses ? themeClasses.textMuted : 'opacity-85'}`}>
          Windows DirectWrite, macOS CoreText, AviUtl2 等の描画エンジンでの互換性やウエイト（太さ）、タイポグラフィ行間を決定づけるテーブル数値です。
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {/* Weight Class */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-weight-class" className={labelCls}>
            usWeightClass (ウェイト数値)
          </label>
          <select
            id="ot-weight-class"
            value={formData.usWeightClass ?? 400}
            onChange={(e) => setFormData((prev) => ({ ...prev, usWeightClass: Number(e.target.value) }))}
            className={`w-full border rounded-lg px-3 py-2 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 ${
              themeClasses
                ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} focus:ring-current/30`
                : isLight
                ? 'bg-white border-stone-300 text-stone-800 focus:border-emerald-700 focus:ring-emerald-700/30'
                : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)] text-emerald-100 focus:border-emerald-500 focus:ring-emerald-500/30'
            }`}
          >
            <option value={100}>100 - Thin (極細)</option>
            <option value={200}>200 - Extra Light</option>
            <option value={300}>300 - Light (細字)</option>
            <option value={400}>400 - Regular (標準・通常)</option>
            <option value={500}>500 - Medium (中字)</option>
            <option value={600}>600 - Semi Bold (半太字)</option>
            <option value={700}>700 - Bold (太字)</option>
            <option value={800}>800 - Heavy / Extra Bold</option>
            <option value={900}>900 - Black (極太)</option>
          </select>
        </div>

        {/* Vendor ID */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-vendor-id" className={labelCls}>
            achVendID (ベンダーID / 4文字)
          </label>
          <input
            id="ot-vendor-id"
            type="text"
            maxLength={4}
            value={formData.vendorId ?? ''}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                vendorId: e.target.value.replace(/[^\x20-\x7e]/g, '').toUpperCase().slice(0, 4),
              }))
            }
            placeholder="OTED"
            className={inputCls}
          />
        </div>

        {/* Typo Ascender */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-typo-ascender" className={labelCls}>
            sTypoAscender (OS/2 アセンダ)
          </label>
          <DraftNumberInput
            id="ot-typo-ascender"
            ariaLabel="sTypoAscender (OS/2 アセンダ)"
            value={formData.typoAscender ?? formData.ascender ?? defaultAscender}
            onCommit={(val) => setFormData((prev) => ({ ...prev, typoAscender: val }))}
            className={inputCls}
          />
        </div>

        {/* Typo Descender */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-typo-descender" className={labelCls}>
            sTypoDescender (OS/2 ディセンダ)
          </label>
          <DraftNumberInput
            id="ot-typo-descender"
            ariaLabel="sTypoDescender (OS/2 ディセンダ)"
            value={formData.typoDescender ?? defaultDescender}
            onCommit={(val) => setFormData((prev) => ({ ...prev, typoDescender: val }))}
            className={inputCls}
          />
        </div>

        {/* Win Ascent */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-win-ascent" className={labelCls}>
            usWinAscent (Windows 上部限界)
          </label>
          <DraftNumberInput
            id="ot-win-ascent"
            ariaLabel="usWinAscent (Windows 上部限界)"
            value={formData.winAscent ?? Math.max(formData.ascender ?? defaultAscender, defaultAscender)}
            onCommit={(val) => setFormData((prev) => ({ ...prev, winAscent: Math.max(0, val) }))}
            className={inputCls}
          />
        </div>

        {/* Win Descent */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-win-descent" className={labelCls}>
            usWinDescent (Windows 下部限界)
          </label>
          <DraftNumberInput
            id="ot-win-descent"
            ariaLabel="usWinDescent (Windows 下部限界)"
            value={formData.winDescent ?? Math.abs(defaultDescender)}
            onCommit={(val) => setFormData((prev) => ({ ...prev, winDescent: Math.max(0, val) }))}
            className={inputCls}
          />
        </div>

        {/* Typo LineGap */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-typo-linegap" className={labelCls}>
            sTypoLineGap (追加行間)
          </label>
          <DraftNumberInput
            id="ot-typo-linegap"
            ariaLabel="sTypoLineGap (追加行間)"
            value={formData.typoLineGap ?? formData.lineGap ?? 0}
            onCommit={(val) => setFormData((prev) => ({ ...prev, typoLineGap: val }))}
            className={inputCls}
          />
        </div>

        {/* Italic Angle */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-italic-angle" className={labelCls}>
            italicAngle (イタリック傾斜角)
          </label>
          <DraftNumberInput
            id="ot-italic-angle"
            ariaLabel="italicAngle (イタリック傾斜角)"
            value={formData.italicAngle ?? 0}
            allowDecimal={true}
            onCommit={(val) => setFormData((prev) => ({ ...prev, italicAngle: val }))}
            className={inputCls}
          />
        </div>

        {/* Width Class */}
        <div className="flex flex-col space-y-1">
          <label htmlFor="ot-width-class" className={labelCls}>
            usWidthClass (字幅クラス)
          </label>
          <select
            id="ot-width-class"
            value={formData.usWidthClass ?? 5}
            onChange={(e) => setFormData((prev) => ({ ...prev, usWidthClass: Number(e.target.value) }))}
            className={`w-full border rounded-lg px-3 py-2 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 ${
              themeClasses
                ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} focus:ring-current/30`
                : isLight
                ? 'bg-white border-stone-300 text-stone-800 focus:border-emerald-700 focus:ring-emerald-700/30'
                : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)] text-emerald-100 focus:border-emerald-500 focus:ring-emerald-500/30'
            }`}
          >
            <option value={1}>1 - Ultra-condensed (極細幅)</option>
            <option value={2}>2 - Extra-condensed (特細幅)</option>
            <option value={3}>3 - Condensed (長体・狭幅)</option>
            <option value={4}>4 - Semi-condensed (やや狭幅)</option>
            <option value={5}>5 - Medium (標準幅)</option>
            <option value={6}>6 - Semi-expanded (やや広幅)</option>
            <option value={7}>7 - Expanded (平体・広幅)</option>
            <option value={8}>8 - Extra-expanded (特広幅)</option>
            <option value={9}>9 - Ultra-expanded (極広幅)</option>
          </select>
        </div>

        {/* Fixed Pitch */}
        <div className="flex flex-col justify-end sm:col-span-2 lg:col-span-3">
          <label
            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
              themeClasses
                ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                : isLight
                ? 'bg-white border-stone-300 hover:bg-stone-50'
                : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)] hover:bg-[var(--fcs-surface-hover)]'
            }`}
          >
            <input
              type="checkbox"
              checked={Boolean(formData.isFixedPitch)}
              onChange={(e) => setFormData((prev) => ({ ...prev, isFixedPitch: e.target.checked }))}
              className="mt-0.5 w-4 h-4 accent-emerald-600 rounded shrink-0 cursor-pointer"
            />
            <div className="min-w-0">
              <span className={`font-bold text-xs block ${themeClasses ? themeClasses.textPrimary : ''}`}>
                post.isFixedPitch (等幅フォントフラグを付与)
              </span>
              <span className={`text-[10.5px] leading-snug block mt-0.5 ${themeClasses ? themeClasses.textMuted : 'opacity-80'}`}>
                ターミナル・コードエディタ・等幅指定アプリに等幅書体として認識させます
              </span>
            </div>
          </label>
        </div>
      </div>
    </div>
  );
});
