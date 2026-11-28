import React from 'react';
import { FontMetadata } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { DEFAULT_DESCENDER } from '../../utils/font/constants';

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
  const inputCls = `w-full border rounded-lg px-3 py-2 sm:py-2 text-sm sm:text-xs font-mono transition-colors focus:outline-none focus:ring-1 ${
    themeClasses
      ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`
      : isLight
      ? 'bg-white border-[#c8ded3] text-stone-800 focus:border-emerald-700 focus:ring-emerald-700'
      : 'bg-[#101813] border-[#2d4034] text-emerald-100 focus:border-emerald-500 focus:ring-emerald-500'
  }`;

  // Display fallbacks use 0.8 x UPM, the same value the compiler
  // writes when ascender is unset (safeAscender), not the 880 of the
  // CJK ideographic EM box (+880/-120).
  const defaultAscender = Math.round(
    (typeof formData.unitsPerEm === 'number' &&
    Number.isFinite(formData.unitsPerEm) &&
    formData.unitsPerEm > 0
      ? formData.unitsPerEm
      : 1000) * 0.8
  );

  return (
    <div className="space-y-3 anim-fade">
      <div
        className={`p-2.5 sm:p-3 rounded-xl border space-y-1 ${
          isLight ? 'bg-indigo-50/70 border-indigo-200 text-slate-800' : 'bg-indigo-950/40 border-indigo-800/60 text-slate-200'
        }`}
      >
        <div className="flex items-center gap-2 font-bold text-xs">
          <span>OpenType OS/2・hhea・post 詳細メタデータ</span>
        </div>
        <p className="text-[11px] opacity-85 leading-relaxed">
          Windows DirectWrite, macOS CoreText, AviUtl2 等の描画エンジンでの互換性やウエイト（太さ）、タイポグラフィ行間を決定づけるテーブル数値です。
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {/* Weight Class */}
        <div className="flex flex-col space-y-1">
          <label className={labelCls}>
            usWeightClass (ウェイト数値)
          </label>
          <select
            value={formData.usWeightClass ?? 400}
            onChange={(e) => setFormData({ ...formData, usWeightClass: Number(e.target.value) })}
            className={`w-full border rounded-lg px-3 py-2 sm:py-2 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 ${
              themeClasses
                ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`
                : isLight
                ? 'bg-white border-[#c8ded3] text-stone-800 focus:border-emerald-700 focus:ring-emerald-700'
                : 'bg-[#101813] border-[#2d4034] text-emerald-100 focus:border-emerald-500 focus:ring-emerald-500'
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
          <label className={labelCls}>
            achVendID (ベンダーID / 4文字)
          </label>
          <input
            type="text"
            maxLength={4}
            value={formData.vendorId || 'OTED'}
            onChange={(e) => setFormData({ ...formData, vendorId: e.target.value.toUpperCase() })}
            placeholder="OTED"
            className={inputCls}
          />
        </div>

        {/* Typo Ascender */}
        <div className="flex flex-col space-y-1">
          <label className={labelCls}>
            sTypoAscender (OS/2 アセンダ)
          </label>
          <input
            type="number"
            value={formData.typoAscender ?? formData.ascender ?? defaultAscender}
            onChange={(e) => setFormData({ ...formData, typoAscender: Number(e.target.value) })}
            className={inputCls}
          />
        </div>

        {/* Typo Descender */}
        <div className="flex flex-col space-y-1">
          <label className={labelCls}>
            sTypoDescender (OS/2 ディセンダ)
          </label>
          <input
            type="number"
            value={formData.typoDescender ?? formData.descender ?? DEFAULT_DESCENDER}
            onChange={(e) => setFormData({ ...formData, typoDescender: Number(e.target.value) })}
            className={inputCls}
          />
        </div>

        {/* Win Ascent */}
        <div className="flex flex-col space-y-1">
          <label className={labelCls}>
            usWinAscent (Windows 上部限界)
          </label>
          <input
            type="number"
            value={formData.winAscent ?? Math.max(formData.ascender ?? defaultAscender, defaultAscender)}
            onChange={(e) => setFormData({ ...formData, winAscent: Number(e.target.value) })}
            className={inputCls}
          />
        </div>

        {/* Win Descent */}
        <div className="flex flex-col space-y-1">
          <label className={labelCls}>
            usWinDescent (Windows 下部限界)
          </label>
          <input
            type="number"
            value={formData.winDescent ?? Math.abs(formData.descender ?? DEFAULT_DESCENDER)}
            onChange={(e) => setFormData({ ...formData, winDescent: Number(e.target.value) })}
            className={inputCls}
          />
        </div>

        {/* Typo LineGap */}
        <div className="flex flex-col space-y-1">
          <label className={labelCls}>
            sTypoLineGap (追加行間)
          </label>
          <input
            type="number"
            value={formData.typoLineGap ?? formData.lineGap ?? 0}
            onChange={(e) => setFormData({ ...formData, typoLineGap: Number(e.target.value) })}
            className={inputCls}
          />
        </div>

        {/* Italic Angle */}
        <div className="flex flex-col space-y-1">
          <label className={labelCls}>
            italicAngle (イタリック傾斜角)
          </label>
          <input
            type="number"
            step="0.5"
            value={formData.italicAngle ?? 0}
            onChange={(e) => setFormData({ ...formData, italicAngle: Number(e.target.value) })}
            className={inputCls}
          />
        </div>
      </div>
    </div>
  );
});
