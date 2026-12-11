import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { FontProject } from '../../types';
import { compileFont, stripInvalidPixelData, validateFontProject } from '../../utils/font';
import { ThemeClasses, type ThemeMode } from '../../utils/theme';
import { ModalAlert } from '../modals/ModalAlert';

interface OpenTypePreviewPanelProps {
  project: FontProject;
  exportScaleFactor?: number;
  previewText: string;
  previewWritingMode: 'vertical-rl' | 'horizontal-tb';
  previewUsePalt: boolean;
  metricsStaleNotice?: boolean;
  onJumpToPalt?: () => void;
  themeClasses: ThemeClasses;
  theme?: ThemeMode;
  onChangePreviewText: (text: string) => void;
  onToggleWritingMode: () => void;
  onTogglePreviewPalt: () => void;
}

const PREVIEW_SAMPLE_PRESETS: { label: string; text: string }[] = [
  {
    label: '標準縦組・合字',
    text: '「こんにちは、世界！」ーフォントテスト。\noffice & flight & staff',
  },
  {
    label: '約物・小書き',
    text: '「……『本当っ？』——あぁっ、ちょっと待って！」（テスト）',
  },
  {
    label: '欧文合字',
    text: 'ffi ffl fi fl ff st\noffice difficult offline first cast',
  },
];

export const OpenTypePreviewPanel: React.FC<OpenTypePreviewPanelProps> = ({
  project,
  exportScaleFactor,
  previewText,
  previewWritingMode,
  previewUsePalt,
  metricsStaleNotice = false,
  onJumpToPalt,
  themeClasses,
  theme = 'light',
  onChangePreviewText,
  onToggleWritingMode,
  onTogglePreviewPalt,
}) => {
  const [compiledFontFamily, setCompiledFontFamily] = useState<string | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [compileWarnings, setCompileWarnings] = useState<string[]>([]);
  const activeFontFaceRef = useRef<FontFace | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);
  const versionRef = useRef(0);

  const ivsSampleText = useMemo(() => {
    const entries = Object.values(project.ivsVariants || {}).slice(0, 6);
    if (entries.length === 0) return '';
    return entries
      .map((v) => {
        try {
          const base = String.fromCodePoint(v.baseUnicode);
          const ivs = `${base}${String.fromCodePoint(v.selectorCode)}`;
          return `${base}/${ivs}`;
        } catch {
          return '';
        }
      })
      .filter(Boolean)
      .join(' ');
  }, [project.ivsVariants]);

  useEffect(() => {
    const version = ++versionRef.current;
    let cancelled = false;

    const cleanupFont = () => {
      if (activeFontFaceRef.current && typeof document !== 'undefined' && document.fonts) {
        try {
          document.fonts.delete(activeFontFaceRef.current);
        } catch {}
        activeFontFaceRef.current = null;
      }
      if (activeBlobUrlRef.current) {
        try {
          URL.revokeObjectURL(activeBlobUrlRef.current);
        } catch {}
        activeBlobUrlRef.current = null;
      }
    };

    const timer = setTimeout(() => {
      try {
        const cleaned = stripInvalidPixelData(project).project;
        const validation = validateFontProject(cleaned);
        if (!validation.valid) {
          throw new Error(validation.errors.join(' / '));
        }
        const isPixel = Boolean(cleaned.pixelFontSettings?.isPixelFontProject);
        const resolvedScaleFactor =
          typeof exportScaleFactor === 'number' &&
          Number.isFinite(exportScaleFactor) &&
          exportScaleFactor > 0
            ? exportScaleFactor
            : isPixel
              ? 1.0
              : 1.35;
        const { blobUrl, warnings } = compileFont(cleaned, {
          scaleFactor: resolvedScaleFactor,
          balanceSideBearings: !isPixel,
          mergeOverlaps: !isPixel,
          normalizeWinding: true,
        });
        const faceName = `OTPreviewFont_${version}_${Date.now()}`;

        if (typeof FontFace !== 'undefined') {
          const ff = new FontFace(faceName, `url('${blobUrl}')`);
          ff.load()
            .then((loaded) => {
              if (cancelled || version !== versionRef.current) {
                try {
                  URL.revokeObjectURL(blobUrl);
                } catch {}
                return;
              }
              cleanupFont();
              document.fonts.add(loaded);
              activeFontFaceRef.current = loaded;
              activeBlobUrlRef.current = blobUrl;
              setCompiledFontFamily(faceName);
              setCompileWarnings(warnings || []);
              setCompileError(null);
            })
            .catch(() => {
              try {
                URL.revokeObjectURL(blobUrl);
              } catch {}
              if (!cancelled && version === versionRef.current) {
                setCompileError('プレビュー用フォントの読み込みに失敗しました。');
              }
            });
        } else {
          cleanupFont();
          activeBlobUrlRef.current = blobUrl;
          setCompiledFontFamily(null);
          setCompileWarnings(warnings || []);
          setCompileError(null);
        }
      } catch (err) {
        if (!cancelled && version === versionRef.current) {
          setCompileError(
            err instanceof Error ? err.message : 'プレビュー用フォントの生成に失敗しました。'
          );
          setCompileWarnings([]);
        }
      }
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      cleanupFont();
    };
  }, [project, exportScaleFactor]);

  const otConfig = project.openTypeFeatures;
  const otGlobalEnabled = otConfig?.enabled !== false;
  const vertEnabled =
    otGlobalEnabled &&
    (otConfig?.verticalWriting?.enabled ?? true) &&
    previewWritingMode === 'vertical-rl';
  const hasLigType = (type: 'liga' | 'dlig' | 'rlig') =>
    otGlobalEnabled &&
    (otConfig?.ligatures ? otConfig.ligatures.some((l) => l.enabled && l.type === type) : true);
  const paltEnabled =
    otGlobalEnabled && previewUsePalt && (otConfig?.palt?.enabled ?? true);

  const hasCalt =
    otGlobalEnabled && (otConfig?.contextualAlternates || []).some((r) => r.enabled);
  const activeStylisticTags = Array.from(
    new Set(
      otGlobalEnabled
        ? (otConfig?.stylisticSets || []).filter((r) => r.enabled).map((r) => r.tag)
        : []
    )
  ).filter((tag) => /^(ss(0[1-9]|1[0-9]|20)|hkna|vkna)$/.test(tag));

  const featureSettings = [
    `"vert" ${vertEnabled ? 1 : 0}`,
    `"vrt2" ${vertEnabled ? 1 : 0}`,
    `"calt" ${hasCalt ? 1 : 0}`,
    `"liga" ${hasLigType('liga') ? 1 : 0}`,
    `"dlig" ${hasLigType('dlig') ? 1 : 0}`,
    `"rlig" ${hasLigType('rlig') ? 1 : 0}`,
    `"palt" ${paltEnabled ? 1 : 0}`,
    `"pkna" ${paltEnabled ? 1 : 0}`,
    `"vpal" ${paltEnabled ? 1 : 0}`,
    ...activeStylisticTags.map((tag) => `"${tag}" 1`),
  ].join(', ');

  return (
    <div className="space-y-4">
      <div
        className={`p-3.5 sm:p-4 rounded-xl border transition-colors space-y-3.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h3 className="font-bold text-sm sm:text-base flex items-center space-x-2">
              <span>インタラクティブ縦書き＆合字レンダリング検証</span>
            </h3>
            <p className={`text-xs mt-0.5 ${themeClasses.textMuted}`}>
              現在のプロジェクトをリアルタイムにコンパイルし、`vert`/`vrt2`・`liga`/`dlig`/`rlig`・`palt`/`vpal` の適用結果を検証します
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onTogglePreviewPalt}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                paltEnabled
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
              }`}
            >
              ツメ組 (palt/vpal): {paltEnabled ? 'ON' : otGlobalEnabled && otConfig?.palt?.enabled === false ? '設定OFF' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={onToggleWritingMode}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.accentText} ${themeClasses.activeToolHover}`}
            >
              {previewWritingMode === 'vertical-rl'
                ? '縦書き (vertical-rl)'
                : '横書き (horizontal-tb)'}
            </button>
          </div>
        </div>

        {!otGlobalEnabled && (
          <ModalAlert
            tone="warning"
            title="OpenType 機能全体が「無効」になっています"
            theme={theme}
          >
            右上の「有効 / 無効」ボタンを ON にすると、vert・合字・palt/vpal テーブルが出力・プレビューに適用されます。
          </ModalAlert>
        )}

        {metricsStaleNotice && (
          <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>輪郭・メトリクス変更後のため、palt/vpal ツメ量の再算出をおすすめします。</span>
            </div>
            {onJumpToPalt && (
              <button
                type="button"
                onClick={onJumpToPalt}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-700 cursor-pointer shrink-0"
              >
                palt再算出タブへ
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
          {/* Input Control */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-2.5">
            <div className="space-y-1.5 flex-1 flex flex-col">
              <label className={`text-xs font-bold ${themeClasses.textMuted}`}>
                検証用テストテキスト入力:
              </label>
              <div className="flex flex-wrap gap-1">
                {PREVIEW_SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangePreviewText(preset.text)}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                  >
                    {preset.label}
                  </button>
                ))}
                {ivsSampleText && (
                  <button
                    type="button"
                    onClick={() => onChangePreviewText(ivsSampleText)}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${themeClasses.accentBadge}`}
                    title="登録済みIVS異体字の比較文面を挿入"
                  >
                    IVS異体字
                  </button>
                )}
              </div>
              <textarea
                rows={5}
                value={previewText}
                onChange={(e) => onChangePreviewText(e.target.value)}
                className={`w-full flex-1 p-3 rounded-xl border text-xs outline-hidden transition-colors resize-none ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              />
            </div>

            <div className={`flex items-start space-x-2 text-[11px] p-2.5 rounded-lg border ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
              <Info className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
              <span>
                ブラウザの OpenType シェーパー経由で GSUB/GPOS を適用して表示しています（未作字の文字はシステムフォントで補完されます）。
              </span>
            </div>
          </div>

          {/* Live Writing Render Display Area */}
          <div
            className={`lg:col-span-8 p-5 rounded-xl border min-h-[260px] flex items-center justify-center overflow-auto transition-colors ${themeClasses.cardBg} ${themeClasses.border}`}
          >
            {compileError ? (
              <ModalAlert tone="error" title={compileError} theme={theme} />
            ) : (
              <div
                style={{
                  writingMode: previewWritingMode,
                  textOrientation: previewWritingMode === 'vertical-rl' ? 'mixed' : undefined,
                  whiteSpace: 'pre-wrap',
                  fontFeatureSettings: featureSettings,
                  fontFamily: compiledFontFamily
                    ? `'${compiledFontFamily}', '${project.name}', serif, sans-serif`
                    : `'${project.name}', serif, sans-serif`,
                  fontSize: '32px',
                  lineHeight: '1.8',
                  letterSpacing: '0.02em',
                }}
                className={`font-medium select-text max-h-[340px] ${themeClasses.textPrimary}`}
              >
                {previewText}
              </div>
            )}
          </div>
        </div>

        {compileWarnings.length > 0 && (
          <ModalAlert
            tone="warning"
            title={`コンパイル時の確認事項 (${compileWarnings.length}件)`}
            theme={theme}
          >
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              {compileWarnings.slice(0, 4).map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
              {compileWarnings.length > 4 && (
                <li>ほか {compileWarnings.length - 4} 件（書き出し画面で全件確認できます）</li>
              )}
            </ul>
          </ModalAlert>
        )}
      </div>
    </div>
  );
};
