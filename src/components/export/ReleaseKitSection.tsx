import React, { useEffect, useRef, useState } from 'react';
import { PackageCheck, ChevronDown, ChevronUp, Download } from 'lucide-react';
import { FontProject, ThemeClasses } from '../../types';
import {
  RELEASE_LICENSE_TEMPLATES,
  ReleaseLicenseId,
  buildReleaseDistributionZip,
} from '../../utils/font/releaseKit';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import { downloadBlob } from '../../utils/download';

interface ReleaseKitSectionProps {
  project: FontProject;
  themeClasses: ThemeClasses;
  disabled?: boolean;
  effectiveScale: number;
  mergeOverlaps: boolean;
  balanceSideBearings: boolean;
  ttfTolerance?: number;
  includeLegacyKern?: boolean;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const ReleaseKitSection: React.FC<ReleaseKitSectionProps> = ({
  project,
  themeClasses,
  disabled = false,
  effectiveScale,
  mergeOverlaps,
  balanceSideBearings,
  ttfTolerance,
  includeLegacyKern,
  onShowToast,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [licenseId, setLicenseId] = useState<ReleaseLicenseId>('ofl-1.1');
  const defaultHolder = project.metadata?.copyright || project.metadata?.designer || '';
  const defaultRfn = project.metadata?.familyName || '';
  const [copyrightHolder, setCopyrightHolder] = useState(defaultHolder);
  const [reservedFontName, setReservedFontName] = useState(defaultRfn);
  const holderEditedRef = useRef(false);
  const rfnEditedRef = useRef(false);
  const [customLicenseText, setCustomLicenseText] = useState('');
  const [readmeNote, setReadmeNote] = useState('');
  const [includeTtf, setIncludeTtf] = useState(true);
  const [includeOtf, setIncludeOtf] = useState(true);
  const [includeWoff2, setIncludeWoff2] = useState(true);
  const [includeSpecimen, setIncludeSpecimen] = useState(true);
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildStage, setBuildStage] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!holderEditedRef.current) {
      setCopyrightHolder(defaultHolder);
    }
  }, [defaultHolder]);

  useEffect(() => {
    if (!rfnEditedRef.current) {
      setReservedFontName(defaultRfn);
    }
  }, [defaultRfn]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const hasAnyFormat = includeTtf || includeOtf || includeWoff2;

  const handleBuild = async () => {
    if (disabled || isBuilding) return;
    if (!hasAnyFormat) {
      onShowToast?.('少なくとも1つのフォント形式を選択してください', 'warning');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsBuilding(true);
    setBuildStage('配布ZIPの準備中...');
    try {
      const useWorker = isWebWorkerSupported();
      const workerCompileOpts = {
        scaleFactor: effectiveScale,
        mergeOverlaps,
        balanceSideBearings,
        ...(ttfTolerance !== undefined ? { ttfTolerance } : {}),
        ...(includeLegacyKern !== undefined ? { includeLegacyKern } : {}),
        normalizeWinding: true,
        skipBlobUrl: true,
      };
      const res = await buildReleaseDistributionZip(
        project,
        {
          licenseId,
          copyrightHolder,
          reservedFontName,
          customLicenseText,
          includeTtf,
          includeOtf,
          includeWoff2,
          includeSpecimen,
          readmeNote,
        },
        {
          scaleFactor: effectiveScale,
          mergeOverlaps,
          balanceSideBearings,
          ...(ttfTolerance !== undefined ? { ttfTolerance } : {}),
          ...(includeLegacyKern !== undefined ? { includeLegacyKern } : {}),
          onProgress: (stage) => setBuildStage(stage),
          ...(useWorker
            ? {
                compileFontBuffer: async (format) => {
                  const out = await runFontWorkerTask(
                    'compilePreview',
                    {
                      project,
                      options: { ...workerCompileOpts, format },
                    },
                    { signal: controller.signal }
                  );
                  return out.buffer;
                },
                compileWoff2Buffer: async () => {
                  const out = await runFontWorkerTask(
                    'compileExport',
                    {
                      project,
                      format: 'woff2',
                      options: workerCompileOpts,
                    },
                    { signal: controller.signal }
                  );
                  return out.buffer;
                },
              }
            : {}),
        }
      );
      if (controller.signal.aborted) return;
      downloadBlob(res.blob, res.filename);
      if (res.warnings.length > 0) {
        onShowToast?.(
          `${res.filename} を保存しました（注意: ${res.warnings.join(' / ')}）`,
          'warning'
        );
      } else {
        onShowToast?.(`${res.filename}（${res.files.length}ファイル同梱）を保存しました`, 'success');
      }
    } catch (err) {
      if (err instanceof WorkerCancelledError) {
        onShowToast?.('配布パッケージの生成をキャンセルしました', 'info');
        return;
      }
      const detail = err instanceof Error && err.message ? `: ${err.message}` : '';
      onShowToast?.(`配布パッケージの作成に失敗しました${detail}`, 'error');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsBuilding(false);
      setBuildStage('');
    }
  };

  return (
    <div className={`rounded-xl border overflow-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <PackageCheck className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
          <div className="min-w-0">
            <div className={`text-xs font-bold truncate ${themeClasses.textPrimary}`}>
              公開・配布ウィザード（.ZIP一括生成）
            </div>
            <div className={`text-[10.5px] truncate ${themeClasses.textMuted}`}>
              フォント本体＋ライセンス全文（OFL/MIT等）＋README＋見本帳を同梱
            </div>
          </div>
        </div>
        {isOpen ? (
          <ChevronUp className={`w-4 h-4 shrink-0 ${themeClasses.textMuted}`} />
        ) : (
          <ChevronDown className={`w-4 h-4 shrink-0 ${themeClasses.textMuted}`} />
        )}
      </button>

      {isOpen && (
        <div className={`p-3 border-t space-y-2.5 ${themeClasses.border} ${themeClasses.cardBg}`}>
          <div className="space-y-1">
            <div className={`text-[10.5px] font-bold ${themeClasses.textMuted}`}>ライセンス選択</div>
            <div className="grid grid-cols-2 gap-1.5">
              {RELEASE_LICENSE_TEMPLATES.map((tpl) => {
                const active = licenseId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setLicenseId(tpl.id)}
                    className={`p-2 rounded-lg border text-left cursor-pointer ${
                      active
                        ? `${themeClasses.accentBorder} ${themeClasses.accentBadge}`
                        : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    <div className="text-[11px] font-bold">{tpl.label}</div>
                    <div className="text-[9.5px] opacity-75 leading-snug">{tpl.shortDesc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-0.5 text-[10.5px]">
              <span className={`font-semibold ${themeClasses.textMuted}`}>著作権者表記</span>
              <input
                type="text"
                value={copyrightHolder}
                onChange={(e) => {
                  holderEditedRef.current = true;
                  setCopyrightHolder(e.target.value);
                }}
                placeholder="例: Studio Name / Author"
                className={`w-full px-2 py-1 rounded-lg border text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              />
            </label>
            {licenseId === 'ofl-1.1' && (
              <label className="space-y-0.5 text-[10.5px]">
                <span className={`font-semibold ${themeClasses.textMuted}`}>予約フォント名 (RFN)</span>
                <input
                  type="text"
                  value={reservedFontName}
                  onChange={(e) => {
                    rfnEditedRef.current = true;
                    setReservedFontName(e.target.value);
                  }}
                  placeholder="例: MyFont"
                  className={`w-full px-2 py-1 rounded-lg border text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                />
              </label>
            )}
          </div>

          {licenseId === 'custom' && (
            <label className="block space-y-0.5 text-[10.5px]">
              <span className={`font-semibold ${themeClasses.textMuted}`}>独自ライセンス本文</span>
              <textarea
                rows={3}
                value={customLicenseText}
                onChange={(e) => setCustomLicenseText(e.target.value)}
                placeholder="商用利用可否・再配布・クレジット表記などの規約を入力"
                className={`w-full px-2 py-1.5 rounded-lg border text-xs resize-y ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              />
            </label>
          )}

          <label className="block space-y-0.5 text-[10.5px]">
            <span className={`font-semibold ${themeClasses.textMuted}`}>README 補足メモ（任意）</span>
            <textarea
              rows={2}
              value={readmeNote}
              onChange={(e) => setReadmeNote(e.target.value)}
              placeholder="更新履歴・推奨環境・連絡先など"
              className={`w-full px-2 py-1.5 rounded-lg border text-xs resize-y ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            />
          </label>

          <div className="flex flex-wrap gap-3 text-[11px]">
            {[
              { label: '.TTF', checked: includeTtf, set: setIncludeTtf },
              { label: '.OTF', checked: includeOtf, set: setIncludeOtf },
              { label: '.WOFF2 + CSS', checked: includeWoff2, set: setIncludeWoff2 },
              { label: '見本帳 HTML', checked: includeSpecimen, set: setIncludeSpecimen },
            ].map((item) => (
              <label key={item.label} className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.set(e.target.checked)}
                  className="accent-emerald-600 rounded"
                />
                <span className="font-semibold">{item.label}</span>
              </label>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={disabled || isBuilding || !hasAnyFormat}
              onClick={handleBuild}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${themeClasses.accentBtn}`}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{isBuilding ? (buildStage || '配布ZIPを生成中...') : '配布用ZIPパッケージを作成・保存'}</span>
            </button>
            {isBuilding && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className={`px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              >
                中止
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
