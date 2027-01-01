import React from 'react';
import { ChevronDown, Printer } from 'lucide-react';
import { FontProject } from '../../types';
import {
  buildTypeSpecimenHtml,
  compileFont,
  formatFontCompileError,
  printTypeSpecimenHtml,
  SPECIMEN_TEXT_PATTERNS,
  resolveSpecimenSampleText,
  SpecimenTextPatternId,
  stripInvalidPixelData,
  validateFontProject,
} from '../../utils/font';
import { isWebWorkerSupported, runFontWorkerTask } from '../../workers/fontWorkerClient';

interface SpecimenPrintControlProps {
  project: FontProject;
  testText: string;
  writingMode: 'horizontal' | 'vertical';
  fontScaleMultiplier: number;
  autoBalanceMargins: boolean;
  isPixelProject: boolean;
  isLight: boolean;
  onShowToast?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const SpecimenPrintControl: React.FC<SpecimenPrintControlProps> = ({
  project,
  testText,
  writingMode,
  fontScaleMultiplier,
  autoBalanceMargins,
  isPixelProject,
  isLight,
  onShowToast,
}) => {
  const [isPrintingSpecimen, setIsPrintingSpecimen] = React.useState(false);
  const [isSpecimenMenuOpen, setIsSpecimenMenuOpen] = React.useState(false);
  const [specimenPattern, setSpecimenPattern] = React.useState<SpecimenTextPatternId>('custom');
  const [specimenCustomText, setSpecimenCustomText] = React.useState('');
  const [hasEditedSpecimenCustomText, setHasEditedSpecimenCustomText] = React.useState(false);
  const specimenMenuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!isSpecimenMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (specimenMenuRef.current && !specimenMenuRef.current.contains(e.target as Node)) {
        setIsSpecimenMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsSpecimenMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isSpecimenMenuOpen]);

  const effectiveCustomText = hasEditedSpecimenCustomText
    ? specimenCustomText
    : specimenCustomText || testText;

  const handlePrintSpecimen = async (overridePattern?: SpecimenTextPatternId) => {
    if (isPrintingSpecimen) return;
    const activePattern = overridePattern ?? specimenPattern;
    const resolvedSampleText = resolveSpecimenSampleText(
      activePattern,
      effectiveCustomText,
      testText
    );
    setIsPrintingSpecimen(true);
    try {
      let fontBuffer: ArrayBuffer | undefined;
      try {
        const cleanedProject = stripInvalidPixelData(project).project;
        const validation = validateFontProject(cleanedProject);
        if (!validation.valid) {
          throw new Error(validation.errors.join(' / '));
        }
        const compileOptions = {
          scaleFactor: isPixelProject ? 1.0 : fontScaleMultiplier,
          balanceSideBearings: isPixelProject ? false : autoBalanceMargins,
          mergeOverlaps: isPixelProject ? false : true,
          normalizeWinding: true,
          skipBlobUrl: true,
          format: 'otf' as const,
        };
        if (isWebWorkerSupported()) {
          const compiled = await runFontWorkerTask('compilePreview', {
            project: cleanedProject,
            options: compileOptions,
          });
          fontBuffer = compiled.buffer;
        } else {
          const compiled = compileFont(cleanedProject, compileOptions);
          fontBuffer = compiled.buffer;
        }
      } catch {
        fontBuffer = undefined;
      }
      const html = buildTypeSpecimenHtml(project, {
        fontBuffer,
        fontFormat: 'otf',
        sampleText: resolvedSampleText || undefined,
        pattern: activePattern,
        includeVerticalSection:
          activePattern === 'pangram' ? false : writingMode === 'vertical' || undefined,
      });
      const ok = await printTypeSpecimenHtml(html);
      if (ok) {
        onShowToast?.('見本帳の印刷プレビュー（PDF保存可）を開きました', 'info');
      } else {
        onShowToast?.('見本帳の印刷を開けませんでした', 'error');
      }
    } catch (err) {
      onShowToast?.(`見本帳印刷エラー: ${formatFontCompileError(err)}`, 'error');
    } finally {
      setIsPrintingSpecimen(false);
    }
  };

  return (
    <div className="relative flex items-center" ref={specimenMenuRef}>
      <button
        type="button"
        disabled={isPrintingSpecimen}
        onClick={() => {
          void handlePrintSpecimen();
        }}
        className={`h-7 px-2 sm:px-2.5 rounded-l-md text-xs font-semibold border border-r-0 transition-colors flex items-center space-x-1 cursor-pointer disabled:opacity-50 ${
          isLight
            ? 'bg-white border-[var(--fcs-border)] text-stone-700 hover:bg-emerald-50'
            : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
        }`}
        title="選択中の文章パターンと収録文字一覧をA4見本帳として印刷 / PDF保存します"
      >
        <Printer className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="hidden xl:inline">見本帳印刷</span>
      </button>
      <button
        type="button"
        aria-label="見本帳の文章パターンを選択"
        aria-expanded={isSpecimenMenuOpen}
        onClick={() => setIsSpecimenMenuOpen((prev) => !prev)}
        className={`h-7 px-1.5 rounded-r-md text-xs font-semibold border transition-colors flex items-center justify-center cursor-pointer ${
          isSpecimenMenuOpen
            ? isLight
              ? 'bg-emerald-100 border-emerald-400 text-emerald-950'
              : 'bg-emerald-900 border-emerald-600 text-emerald-100'
            : isLight
            ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
            : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
        }`}
        title="見本帳の文章パターンを選択（いろは歌・イーハトーヴォ・パングラム・任意の文章）"
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>

      {isSpecimenMenuOpen && (
        <div
          className={`absolute right-0 top-full mt-1.5 w-72 p-3 rounded-xl border shadow-xl z-40 space-y-2 ${
            isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-800'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-100'
          }`}
        >
          <div className="text-[11px] font-bold">見本帳サンプル文章</div>
          <div className="grid grid-cols-2 gap-1">
            {SPECIMEN_TEXT_PATTERNS.map((preset) => {
              const active = specimenPattern === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSpecimenPattern(preset.id)}
                  className={`px-2 py-1.5 rounded-md border text-[11px] font-bold text-left truncate cursor-pointer transition-colors ${
                    active
                      ? isLight
                        ? 'bg-emerald-800 text-white border-emerald-900'
                        : 'bg-emerald-500 text-stone-950 border-emerald-400'
                      : isLight
                      ? 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-emerald-50'
                      : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
                  }`}
                  title={preset.text}
                >
                  {preset.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSpecimenPattern('custom')}
              className={`px-2 py-1.5 rounded-md border text-[11px] font-bold text-left truncate cursor-pointer transition-colors ${
                specimenPattern === 'custom'
                  ? isLight
                    ? 'bg-emerald-800 text-white border-emerald-900'
                    : 'bg-emerald-500 text-stone-950 border-emerald-400'
                  : isLight
                  ? 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-emerald-50'
                  : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
              }`}
            >
              任意の文章
            </button>
          </div>

          {specimenPattern === 'custom' ? (
            <textarea
              rows={2}
              value={effectiveCustomText}
              onChange={(e) => {
                setHasEditedSpecimenCustomText(true);
                setSpecimenCustomText(e.target.value);
              }}
              placeholder="見本帳に印刷したい任意の文章..."
              className={`w-full px-2 py-1.5 rounded-md border text-xs focus:outline-none leading-relaxed ${
                isLight
                  ? 'bg-white border-[var(--fcs-border)] text-stone-800'
                  : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100'
              }`}
            />
          ) : (
            <div
              className={`px-2 py-1.5 rounded-md border text-[11px] leading-relaxed line-clamp-2 ${
                isLight
                  ? 'bg-stone-50 border-stone-200 text-stone-600'
                  : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-300/80'
              }`}
            >
              {resolveSpecimenSampleText(specimenPattern)}
            </div>
          )}

          <button
            type="button"
            disabled={isPrintingSpecimen}
            onClick={() => {
              setIsSpecimenMenuOpen(false);
              void handlePrintSpecimen();
            }}
            className={`w-full py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              isLight
                ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-800'
                : 'bg-emerald-500 hover:bg-emerald-400 text-stone-950 border-emerald-400'
            }`}
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>この文章で見本帳印刷</span>
          </button>
        </div>
      )}
    </div>
  );
};
