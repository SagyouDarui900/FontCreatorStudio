import React, { useEffect, useRef, useState } from 'react';
import { FontMetadata, FontProject } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { clampUnitsPerEm } from '../../utils/font/metrics';

interface MetricsSettingsSectionProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  formData: FontMetadata;
  setFormData: React.Dispatch<React.SetStateAction<FontMetadata>>;
  project: FontProject;
  scaleGlyphsOnResize: boolean;
  setScaleGlyphsOnResize: (val: boolean) => void;
  handleUpmChange: (newUpm: number) => void;
  ascInputRef?: React.RefObject<HTMLInputElement | null>;
  descInputRef?: React.RefObject<HTMLInputElement | null>;
}

export const MetricsSettingsSection: React.FC<MetricsSettingsSectionProps> = ({
  isLight,
  themeClasses,
  formData,
  setFormData,
  project,
  scaleGlyphsOnResize,
  setScaleGlyphsOnResize,
  handleUpmChange,
  ascInputRef: externalAscInputRef,
  descInputRef: externalDescInputRef,
}) => {
  const effectiveUpm = formData.unitsPerEm ?? 1000;
  const effectiveAsc = formData.ascender ?? 800;
  const effectiveDesc = formData.descender ?? -200;
  const effectiveCapHeight = formData.capHeight ?? Math.round(effectiveUpm * 0.7);
  const effectiveXHeight = formData.xHeight ?? Math.round(effectiveUpm * 0.5);
  const effectiveLineGap = formData.lineGap ?? 0;

  const [upmDraft, setUpmDraft] = useState<string>(String(effectiveUpm));
  const [ascDraft, setAscDraft] = useState<string>(String(effectiveAsc));
  const [descDraft, setDescDraft] = useState<string>(String(effectiveDesc));
  const [capHeightDraft, setCapHeightDraft] = useState<string>(String(effectiveCapHeight));
  const [xHeightDraft, setXHeightDraft] = useState<string>(String(effectiveXHeight));
  const [lineGapDraft, setLineGapDraft] = useState<string>(String(effectiveLineGap));

  const upmInputRef = useRef<HTMLInputElement>(null);
  const localAscInputRef = useRef<HTMLInputElement>(null);
  const localDescInputRef = useRef<HTMLInputElement>(null);
  const ascInputRef = externalAscInputRef ?? localAscInputRef;
  const descInputRef = externalDescInputRef ?? localDescInputRef;
  const capHeightInputRef = useRef<HTMLInputElement>(null);
  const xHeightInputRef = useRef<HTMLInputElement>(null);
  const lineGapInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (document.activeElement !== upmInputRef.current) {
      setUpmDraft(String(effectiveUpm));
    }
  }, [effectiveUpm]);

  useEffect(() => {
    if (document.activeElement !== ascInputRef.current) {
      setAscDraft(String(effectiveAsc));
    }
  }, [effectiveAsc, ascInputRef]);

  useEffect(() => {
    if (document.activeElement !== descInputRef.current) {
      setDescDraft(String(effectiveDesc));
    }
  }, [effectiveDesc, descInputRef]);

  useEffect(() => {
    if (document.activeElement !== capHeightInputRef.current) {
      setCapHeightDraft(String(effectiveCapHeight));
    }
  }, [effectiveCapHeight]);

  useEffect(() => {
    if (document.activeElement !== xHeightInputRef.current) {
      setXHeightDraft(String(effectiveXHeight));
    }
  }, [effectiveXHeight]);

  useEffect(() => {
    if (document.activeElement !== lineGapInputRef.current) {
      setLineGapDraft(String(effectiveLineGap));
    }
  }, [effectiveLineGap]);

  const handleUpmInputChange = (raw: string) => {
    setUpmDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed >= 16 && parsed <= 16384) {
      const rounded = Math.round(parsed);
      if (rounded !== effectiveUpm) {
        handleUpmChange(rounded);
      }
    }
  };

  const commitUpmBlur = () => {
    const trimmed = upmDraft.trim();
    if (!trimmed) {
      setUpmDraft(String(effectiveUpm));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setUpmDraft(String(effectiveUpm));
      return;
    }
    const clamped = clampUnitsPerEm(parsed);
    setUpmDraft(String(clamped));
    if (clamped !== effectiveUpm) {
      handleUpmChange(clamped);
    }
  };

  const handleMetricFieldChange = (
    field: 'ascender' | 'descender' | 'capHeight' | 'xHeight' | 'lineGap',
    raw: string,
    setDraft: React.Dispatch<React.SetStateAction<string>>
  ) => {
    setDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '-' || trimmed === '+') return;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const rounded = field === 'capHeight' || field === 'xHeight' || field === 'lineGap'
        ? Math.max(0, Math.round(parsed))
        : Math.round(parsed);
      setFormData((prev) => ({ ...prev, [field]: rounded }));
    }
  };

  const commitMetricBlur = (
    draft: string,
    fallback: number,
    setDraft: React.Dispatch<React.SetStateAction<string>>,
    minZero = false
  ) => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === '-' || trimmed === '+') {
      setDraft(String(fallback));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(fallback));
      return;
    }
    const normalized = minZero ? Math.max(0, Math.round(parsed)) : Math.round(parsed);
    setDraft(String(normalized));
  };

  const borderCls = themeClasses ? themeClasses.border : isLight ? 'border-[var(--fcs-border)]' : 'border-[var(--fcs-border)]';
  const labelCls = `text-xs font-medium ${themeClasses ? themeClasses.accentText : isLight ? 'text-stone-600' : 'text-emerald-400'}`;
  const inputCls = `border rounded-lg p-2.5 sm:p-2 text-sm font-mono focus:outline-none focus:ring-1 ${
    themeClasses
      ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`
      : isLight
      ? 'bg-white border-[var(--fcs-border)] text-stone-800 focus:border-emerald-700 focus:ring-emerald-700'
      : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)] text-emerald-100 focus:border-emerald-500 focus:ring-emerald-500'
  }`;

  return (
    <div className={`border-t pt-3 lg:border-t-0 lg:pt-0 lg:border-l lg:pl-4 ${borderCls}`}>
      <div className="flex items-center justify-between mb-2">
        <span
          className={`text-[11px] font-bold uppercase tracking-wider block ${
            themeClasses ? themeClasses.accentText : isLight ? 'text-emerald-950' : 'text-emerald-300'
          }`}
        >
          EMメトリクス (単位: FUnit)
        </span>
        <span className={`text-[10px] font-mono tabular-nums ${themeClasses ? themeClasses.textMuted : 'text-stone-500 dark:text-stone-400'}`}>
          標準UPM: 1000
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
        <div className="flex flex-col space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <label htmlFor="font-info-upm" className={`${labelCls} truncate`}>
              UPM (サイズ)
            </label>
            <div className="flex items-center gap-1 shrink-0">
              {[1000, 1200, 1500, 2048].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setUpmDraft(String(val));
                    handleUpmChange(val);
                  }}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors cursor-pointer ${
                    effectiveUpm === val
                      ? themeClasses
                        ? `${themeClasses.accentBtn} border-transparent font-bold`
                        : 'bg-emerald-600 text-white font-bold border-emerald-600'
                      : themeClasses
                      ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                      : isLight
                      ? 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                      : 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)] text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>
          <input
            ref={upmInputRef}
            id="font-info-upm"
            type="text"
            inputMode="numeric"
            aria-label="UPM (サイズ)"
            value={upmDraft}
            onChange={(e) => handleUpmInputChange(e.target.value)}
            onBlur={commitUpmBlur}
            className={inputCls}
          />
        </div>

        <div className="flex flex-col space-y-1">
          <label htmlFor="font-info-ascender" className={labelCls}>
            アセンダ (Ascender)
          </label>
          <input
            ref={ascInputRef}
            id="font-info-ascender"
            type="text"
            inputMode="numeric"
            aria-label="アセンダ (Ascender)"
            value={ascDraft}
            onChange={(e) => handleMetricFieldChange('ascender', e.target.value, setAscDraft)}
            onBlur={() => commitMetricBlur(ascDraft, effectiveAsc, setAscDraft)}
            className={inputCls}
          />
        </div>

        <div className="flex flex-col space-y-1">
          <label htmlFor="font-info-descender" className={labelCls}>
            ディセンダ (Descender)
          </label>
          <input
            ref={descInputRef}
            id="font-info-descender"
            type="text"
            inputMode="numeric"
            aria-label="ディセンダ (Descender)"
            value={descDraft}
            onChange={(e) => handleMetricFieldChange('descender', e.target.value, setDescDraft)}
            onBlur={() => commitMetricBlur(descDraft, effectiveDesc, setDescDraft)}
            className={inputCls}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 mt-2.5">
        <div className="flex flex-col space-y-1">
          <label htmlFor="font-info-cap-height" className={labelCls}>
            キャップハイト (CapHeight)
          </label>
          <input
            ref={capHeightInputRef}
            id="font-info-cap-height"
            type="text"
            inputMode="numeric"
            aria-label="キャップハイト (CapHeight)"
            value={capHeightDraft}
            onChange={(e) => handleMetricFieldChange('capHeight', e.target.value, setCapHeightDraft)}
            onBlur={() => commitMetricBlur(capHeightDraft, effectiveCapHeight, setCapHeightDraft, true)}
            className={inputCls}
          />
        </div>

        <div className="flex flex-col space-y-1">
          <label htmlFor="font-info-x-height" className={labelCls}>
            エックスハイト (xHeight)
          </label>
          <input
            ref={xHeightInputRef}
            id="font-info-x-height"
            type="text"
            inputMode="numeric"
            aria-label="エックスハイト (xHeight)"
            value={xHeightDraft}
            onChange={(e) => handleMetricFieldChange('xHeight', e.target.value, setXHeightDraft)}
            onBlur={() => commitMetricBlur(xHeightDraft, effectiveXHeight, setXHeightDraft, true)}
            className={inputCls}
          />
        </div>

        <div className="flex flex-col space-y-1">
          <label htmlFor="font-info-line-gap" className={labelCls}>
            行間ギャップ (LineGap)
          </label>
          <input
            ref={lineGapInputRef}
            id="font-info-line-gap"
            type="text"
            inputMode="numeric"
            aria-label="行間ギャップ (LineGap)"
            value={lineGapDraft}
            onChange={(e) => handleMetricFieldChange('lineGap', e.target.value, setLineGapDraft)}
            onBlur={() => commitMetricBlur(lineGapDraft, effectiveLineGap, setLineGapDraft, true)}
            className={inputCls}
          />
        </div>
      </div>

      {/* Dynamic Scaling Option when UPM is modified */}
      {(formData.unitsPerEm ?? 1000) !== (project.metadata.unitsPerEm || 1000) && (
        <div
          className={`mt-2 p-3 rounded-lg border text-xs space-y-1.5 transition-colors ${
            themeClasses
              ? themeClasses.accentBadge
              : isLight
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-[var(--fcs-surface)] border-emerald-800 text-emerald-200'
          }`}
        >
          <label className="flex items-start gap-2 cursor-pointer font-medium">
            <input
              type="checkbox"
              checked={scaleGlyphsOnResize}
              onChange={(e) => setScaleGlyphsOnResize(e.target.checked)}
              className="mt-0.5 accent-emerald-600 rounded"
            />
            <div>
              <span className="font-bold">
                既存グリフの輪郭・送り幅もキャンバス比率に合わせて自動拡大縮小する
              </span>
              <div className="text-[11px] opacity-80 mt-0.5 font-normal">
                {scaleGlyphsOnResize
                  ? `現在の倍率: ×${(
                      (formData.unitsPerEm ?? 1000) / (project.metadata.unitsPerEm || 1000)
                    ).toFixed(3)} （全頂点・ベジェ制御点ハンドル・送り幅・ベクター輪郭の控え・メトリクス・カーニング・palt/vpal・IVS異体字を比例変換）`
                  : 'チェックOFF: 既存グリフの座標・サイズは維持し、外枠キャンバス領域（余白）のみを変更します'}
              </div>
            </div>
          </label>
        </div>
      )}

      {/* Windows 11 & Japanese OS/2 Compatibility Note */}
      <div
        className={`p-2.5 sm:p-3 rounded-xl border text-[11px] space-y-1 mt-3 ${
          themeClasses
            ? themeClasses.accentBadge
            : isLight
            ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
            : 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
        }`}
      >
        <div className="font-bold">
          <span>Windows 11 / Mac 日本語フォント規格適合設定</span>
        </div>
        <p className="text-[10.5px] opacity-85 leading-relaxed">
          エクスポート時に、OS/2テーブル（Shift-JIS 932コードページフラグ）、DirectWrite行間クリップ防止メトリクス、縦書き代替グリフ、および日・英バイリンガル名テーブルが自動構成されます。
        </p>
      </div>
    </div>
  );
};
