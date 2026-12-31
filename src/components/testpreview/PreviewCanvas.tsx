import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { FontProject } from '../../types';
import { resolveCanvasMetrics } from '../../utils/font/constants';
import { TestPreviewState } from './hooks/useTestPreviewState';
import { resolveMixedLatinFontFamily } from './rubyAndMixedUtils';
import {
  buildFontFeatureSettings,
  renderPreviewTextLines,
} from './previewCanvasTextRenderer';
import {
  NotebookGuideLegend,
  NotebookRulingLayer,
} from './PreviewNotebookGuides';

interface PreviewCanvasProps {
  project: FontProject;
  state: TestPreviewState;
  waterfallSizes?: number[];
  patternIdPrefix?: string;
  isTopMode?: boolean;
}

export const PreviewCanvas: React.FC<PreviewCanvasProps> = ({
  project,
  state,
  waterfallSizes = [16, 20, 24, 32, 44, 60, 80],
  patternIdPrefix = 'split',
  isTopMode = false,
}) => {
  const {
    testText,
    writingMode,
    fontSize,
    lineHeight,
    letterSpacing,
    textAlign,
    useTsume,
    showSpaceMarkers,
    showGenkoGrid,
    showCharBoxes,
    showNotebookGuides,
    autoBalanceMargins,
    fontScaleMultiplier,
    isPixelProject,
    isWaterfall,
    fontFamilyName,
    errorMsg,
    selectedCharInfo,
    selectCharForAdjust,
    isShapedText,
    showRuby,
    rubyScale,
    enableMixedFont,
    mixedLatinFontFamily,
    mixedLatinScale,
    mixedLatinBaselineOffset,
    adjustDx,
    adjustDy,
    adjustScaleX,
    adjustScaleY,
    setIsSideAdjusterOpen,
    setMobileTab,
    setHoveredGlyphInfo,
    isFullscreen,
    isLight,
    mobileTab,
    isMobileScreen,
    getGlyphMetric,
  } = state;

  const isMobilePreviewFocused = isMobileScreen && mobileTab === 'preview';
  const paperScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = paperScrollRef.current;
    if (!el || writingMode !== 'vertical' || isWaterfall) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (
        el.scrollWidth > el.clientWidth &&
        Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.1 &&
        e.deltaY !== 0
      ) {
        e.preventDefault();
        el.scrollLeft -= e.deltaY;
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [writingMode, isWaterfall]);

  const getFontFeatureSettings = useCallback(
    (mode: 'horizontal' | 'vertical', tsume: boolean): string =>
      buildFontFeatureSettings(project.openTypeFeatures, mode, tsume),
    [project.openTypeFeatures]
  );

  const drawnGlyphsCount = useMemo(() => {
    return Object.values(project.glyphs || {}).filter(
      (g) =>
        (g.contours && g.contours.length > 0) ||
        (g.pixelData?.data && g.pixelData.data.some((p: number) => p === 1))
    ).length;
  }, [project.glyphs]);

  const canvasMetrics = useMemo(
    () => resolveCanvasMetrics(project.metadata),
    [project.metadata]
  );

  const resolvedMixedFontCss = useMemo(
    () => (enableMixedFont ? resolveMixedLatinFontFamily(mixedLatinFontFamily) : ''),
    [enableMixedFont, mixedLatinFontFamily]
  );

  // Highlight space tokens, character boxes, and interactive character tokens.
  // renderText takes the display font size: the waterfall view reuses this
  // for every size step, and the adjust offset must scale with the step's
  // size instead of the settings font size (M9).
  const renderText = useCallback(
    (displayFontSize: number) =>
      renderPreviewTextLines({
        displayFontSize,
        testText,
        project,
        writingMode,
        showSpaceMarkers,
        showCharBoxes,
        autoBalanceMargins,
        fontScaleMultiplier,
        isPixelProject,
        isLight,
        selectedCharInfo,
        adjustDx,
        adjustDy,
        adjustScaleX,
        adjustScaleY,
        getGlyphMetric,
        selectCharForAdjust,
        setIsSideAdjusterOpen,
        setMobileTab,
        setHoveredGlyphInfo,
        isShapedText,
        showRuby,
        rubyScale,
        enableMixedFont,
        resolvedMixedFontCss,
        mixedLatinScale,
        mixedLatinBaselineOffset,
      }),
    [
      testText,
      writingMode,
      showSpaceMarkers,
      showCharBoxes,
      autoBalanceMargins,
      fontScaleMultiplier,
      isPixelProject,
      isLight,
      selectedCharInfo,
      adjustDx,
      adjustDy,
      adjustScaleX,
      adjustScaleY,
      project,
      getGlyphMetric,
      selectCharForAdjust,
      setMobileTab,
      setIsSideAdjusterOpen,
      setHoveredGlyphInfo,
      isShapedText,
      showRuby,
      rubyScale,
      enableMixedFont,
      resolvedMixedFontCss,
      mixedLatinScale,
      mixedLatinBaselineOffset,
    ]
  );

  // Single-size view: render at the settings font size.
  const renderedText = useMemo(() => renderText(fontSize), [renderText, fontSize]);

  const patternId = `notebook-ruling-${writingMode === 'vertical' ? 'v' : 'h'}-${patternIdPrefix}`;

  const containerClassName = isTopMode
    ? `flex-1 min-h-0 overflow-auto overscroll-contain p-3 sm:p-8 select-text relative min-h-[250px] ${
        isLight ? 'bg-[var(--fcs-surface-subtle)]' : 'bg-[var(--fcs-surface-inset)]'
      } ${
        showGenkoGrid
          ? isLight
            ? 'bg-[radial-gradient(#c8ded3_1px,transparent_1px)] [background-size:24px_24px]'
            : 'bg-[radial-gradient(#25362b_1px,transparent_1px)] [background-size:24px_24px]'
          : ''
      }`
    : `order-1 md:order-2 w-full ${
        isMobilePreviewFocused ? 'flex-1 h-full' : 'h-[40vh] sm:h-[44vh] shrink-0'
      } md:h-full md:flex-1 md:shrink min-h-0 flex flex-col overflow-auto overscroll-contain p-2.5 sm:p-8 select-text relative border-b md:border-b-0 ${
        isLight ? 'bg-[var(--fcs-surface-subtle)]' : 'bg-[var(--fcs-surface-inset)]'
      } ${
        showGenkoGrid
          ? isLight
            ? 'bg-[radial-gradient(#c8ded3_1px,transparent_1px)] [background-size:24px_24px]'
            : 'bg-[radial-gradient(#25362b_1px,transparent_1px)] [background-size:24px_24px]'
          : ''
      }`;

  return (
    <div className={containerClassName}>
      {errorMsg ? (
        <div className="p-4 bg-rose-50 border border-rose-300 rounded text-rose-700 text-xs">
          {errorMsg}
        </div>
      ) : isWaterfall ? (
        <div
          className={`mx-auto flex flex-col ${
            isTopMode
              ? isFullscreen
                ? 'max-w-6xl space-y-8 py-4'
                : 'max-w-4xl space-y-6'
              : 'max-w-5xl space-y-8 py-4'
          }`}
        >
          {isShapedText && (
            <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-900 dark:text-emerald-200 select-none">
              <span className="font-bold">整形表示中: </span>
              <span>1行を1つのテキストとして表示し、カーニングと合字を確認できます。文字のクリック選択とホバー表示はできません。</span>
            </div>
          )}
          {waterfallSizes.map((size) => (
            <div
              key={size}
              className={`flex flex-col space-y-1.5 border-b pb-4 ${
                isLight ? 'border-emerald-200' : 'border-[var(--fcs-border)]'
              }`}
            >
              <span className={`text-[10px] font-mono ${isLight ? 'text-stone-500' : 'text-emerald-500'}`}>
                {size}px
              </span>
              {writingMode === 'vertical' ? (
                <div dir="rtl" className="w-full overflow-x-auto custom-scrollbar">
                  <div
                    dir="ltr"
                    style={{
                      fontFamily: `'${fontFamilyName}', sans-serif`,
                      fontSize: `${size}px`,
                      lineHeight: lineHeight,
                      letterSpacing: `${letterSpacing}em`,
                      textAlign: textAlign,
                      writingMode: 'vertical-rl',
                      textOrientation: 'mixed',
                      height: `${Math.max(220, Math.round(size * 6))}px`,
                      fontFeatureSettings: getFontFeatureSettings('vertical', useTsume),
                    }}
                    className={`whitespace-pre-wrap w-max min-w-full break-normal py-1 ${isLight ? 'text-stone-900' : 'text-emerald-100'}`}
                  >
                    {renderText(size)}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    fontFamily: `'${fontFamilyName}', sans-serif`,
                    fontSize: `${size}px`,
                    lineHeight: lineHeight,
                    letterSpacing: `${letterSpacing}em`,
                    textAlign: textAlign,
                    writingMode: 'horizontal-tb',
                    fontFeatureSettings: getFontFeatureSettings('horizontal', useTsume),
                  }}
                  className={`whitespace-pre-wrap break-words ${isLight ? 'text-stone-900' : 'text-emerald-100'}`}
                >
                  {renderText(size)}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        /* Full-Height Paper Layout for Proofing */
        <div className="w-full flex items-start min-h-full py-1 sm:py-2">
          <div
            ref={paperScrollRef}
            dir={writingMode === 'vertical' ? 'rtl' : undefined}
            className={`transition-colors rounded-lg shadow-sm border p-4 sm:p-12 mx-auto ${
              writingMode === 'vertical'
                ? 'min-w-[280px] sm:min-w-[360px] max-w-full overflow-x-auto overscroll-contain min-h-[calc(100dvh-260px)] md:min-h-[calc(100dvh-220px)]'
                : 'w-full max-w-3xl lg:max-w-4xl min-h-[calc(100dvh-260px)] md:min-h-[calc(100dvh-220px)]'
            } ${
              isLight
                ? 'bg-white border-[var(--fcs-border)]'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
            }`}
          >
            {/* Empty Glyph Feedback Notice */}
            {isShapedText && (
              <div
                dir="ltr"
                className="mb-4 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-2 select-none"
              >
                <span className="font-bold shrink-0">整形表示中:</span>
                <span>1行を1つのテキストとして表示し、カーニングと合字を確認できます。文字のクリック選択とホバー表示はできません。</span>
              </div>
            )}
            {drawnGlyphsCount === 0 && (
              <div
                dir="ltr"
                className="mb-4 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2 select-none"
              >
                <span className="font-bold shrink-0">※ 未描画グリフ補完表示中:</span>
                <span>文字の輪郭を描画すると手書きフォントが反映されます。未描画の文字はブラウザ標準フォントで試し打ち表示されています。</span>
              </div>
            )}

            {/* Notebook Guide Legend Badge */}
            {showNotebookGuides && <NotebookGuideLegend writingMode={writingMode} />}

            <div
              dir="ltr"
              className={`relative ${
                writingMode === 'vertical'
                  ? `w-max min-w-full ${
                      isFullscreen
                        ? 'h-[calc(100dvh-260px)] min-h-[340px]'
                        : isMobileScreen
                          ? isMobilePreviewFocused
                            ? 'h-[calc(100dvh-250px)] min-h-[300px]'
                            : 'h-[220px]'
                          : 'h-[440px] lg:h-[500px]'
                    }`
                  : 'w-full overflow-hidden'
              }`}
            >
              {/* Multi-line Notebook Ruling Layer */}
              {showNotebookGuides && (
                <NotebookRulingLayer
                  patternId={patternId}
                  writingMode={writingMode}
                  fontSize={fontSize}
                  lineHeight={lineHeight}
                  isLight={isLight}
                  canvasMetrics={canvasMetrics}
                />
              )}

              <div
                style={{
                  fontFamily: `'${fontFamilyName}', sans-serif`,
                  fontSize: `${fontSize}px`,
                  lineHeight: lineHeight,
                  letterSpacing: `${letterSpacing}em`,
                  textAlign: textAlign,
                  writingMode: writingMode === 'vertical' ? 'vertical-rl' : 'horizontal-tb',
                  textOrientation: writingMode === 'vertical' ? 'mixed' : undefined,
                  fontFeatureSettings: getFontFeatureSettings(writingMode, useTsume),
                }}
                className={`relative z-10 whitespace-pre-wrap select-text ${
                  isLight ? 'text-stone-900' : 'text-emerald-50'
                } ${writingMode === 'vertical' ? 'h-full w-full break-normal' : 'min-h-[300px] w-full break-words'}`}
              >
                {renderedText}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
