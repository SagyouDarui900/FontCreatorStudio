import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { FontProject } from '../../types';
import { DEFAULT_UPM, resolveCanvasMetrics } from '../../utils/font/constants';
import { TestPreviewState, GLYPH_MARGIN_BALANCE_THRESHOLD } from './hooks/useTestPreviewState';
import {
  isMixedLatinChar,
  parseRubyLine,
  resolveMixedLatinFontFamily,
} from './rubyAndMixedUtils';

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
    (mode: 'horizontal' | 'vertical', tsume: boolean): string => {
      const ot = project.openTypeFeatures;
      const otEnabled = ot?.enabled !== false;
      const features = ['"kern" 1', '"liga" 1', '"dlig" 1'];
      if (otEnabled) {
        if ((ot?.ligatures || []).some((l) => l.enabled && l.type === 'rlig')) {
          features.push('"rlig" 1');
        }
        if ((ot?.contextualAlternates || []).some((r) => r.enabled)) {
          features.push('"calt" 1');
        }
        const styleTags = Array.from(
          new Set((ot?.stylisticSets || []).filter((r) => r.enabled).map((r) => r.tag))
        ).filter((tag) => /^(ss(0[1-9]|1[0-9]|20)|hkna|vkna)$/.test(tag));
        for (const tag of styleTags) {
          features.push(`"${tag}" 1`);
        }
      }
      if (mode === 'vertical') {
        features.push('"vert" 1', '"vrt2" 1');
      }
      if (tsume) {
        features.push('"palt" 1', '"pkna" 1');
        if (mode === 'vertical') {
          features.push('"vpal" 1');
        }
      }
      return features.join(', ');
    },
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
    (displayFontSize: number) => {
      // Split on any line ending (L7): pasted CRLF text left the '\r' as
      // a trailing character of each line.
      const lines = testText.split(/\r\n|\n|\r/);
      const upm = project.metadata.unitsPerEm || DEFAULT_UPM;
      const effectiveOffsetScale =
        (displayFontSize / upm) * (isPixelProject ? 1 : fontScaleMultiplier);

      const mixedBaselineStyle: React.CSSProperties =
        mixedLatinBaselineOffset !== 0
          ? writingMode === 'vertical'
            ? { position: 'relative', right: `${-mixedLatinBaselineOffset}em` }
            : { position: 'relative', top: `${-mixedLatinBaselineOffset}em` }
          : {};

      const mixedLatinStyle: React.CSSProperties = {
        fontFamily: resolvedMixedFontCss,
        fontSize: `${mixedLatinScale}em`,
        ...mixedBaselineStyle,
      };

      const buildMixedStyle = (ch: string): React.CSSProperties | undefined => {
        if (!enableMixedFont || !isMixedLatinChar(ch)) return undefined;
        return mixedLatinStyle;
      };

      const renderShapedRun = (runText: string, keyPrefix: string): React.ReactNode => {
        if (!enableMixedFont) return runText;
        const nodes: React.ReactNode[] = [];
        const chars = Array.from(runText);
        let buf = '';
        let bufMixed = false;
        let runIdx = 0;
        for (const ch of chars) {
          const mixed = isMixedLatinChar(ch);
          if (buf.length === 0) {
            buf = ch;
            bufMixed = mixed;
          } else if (bufMixed === mixed) {
            buf += ch;
          } else {
            nodes.push(
              bufMixed ? (
                <span key={`${keyPrefix}-mix-${runIdx++}`} style={mixedLatinStyle}>
                  {buf}
                </span>
              ) : (
                <React.Fragment key={`${keyPrefix}-jp-${runIdx++}`}>{buf}</React.Fragment>
              )
            );
            buf = ch;
            bufMixed = mixed;
          }
        }
        if (buf.length > 0) {
          nodes.push(
            bufMixed ? (
              <span key={`${keyPrefix}-mix-${runIdx}`} style={mixedLatinStyle}>
                {buf}
              </span>
            ) : (
              <React.Fragment key={`${keyPrefix}-jp-${runIdx}`}>{buf}</React.Fragment>
            )
          );
        }
        return nodes;
      };

      const renderInteractiveChars = (
        segmentText: string,
        lIdx: number,
        charIndexOffset: number,
        keyPrefix: string
      ): React.ReactNode[] => {
        const parts: React.ReactNode[] = [];
        const chars: string[] = Array.from(segmentText);

        // Select a space character for adjustment (M12). Space glyphs have
        // no visible shape, but their advance width is still adjustable.
        const handleSpaceClick = (ch: string, code: number, idx: number) => (e: React.MouseEvent) => {
          e.stopPropagation();
          selectCharForAdjust({ char: ch, unicode: code, lineIndex: lIdx, charIndex: idx });
          setIsSideAdjusterOpen(true);
          setMobileTab('adjust');
        };
        const handleSpaceHover = (ch: string) => () => {
          const metric = getGlyphMetric(ch);
          if (metric) setHoveredGlyphInfo(metric);
        };

        for (let localIdx = 0; localIdx < chars.length; localIdx++) {
          const i = charIndexOffset + localIdx;
          const ch = chars[localIdx];
          const code = ch.codePointAt(0) ?? 0;
          const isSelected = selectedCharInfo && selectedCharInfo.unicode === code;
          const mixedStyle = buildMixedStyle(ch);

          if (ch === '　') {
            // 全角空白 U+3000
            if (showSpaceMarkers || showCharBoxes) {
              parts.push(
                <span
                  key={`${keyPrefix}-${i}-fullspace`}
                  onClick={handleSpaceClick(ch, code, i)}
                  onMouseEnter={handleSpaceHover(ch)}
                  onMouseLeave={() => setHoveredGlyphInfo(null)}
                  className={`inline-block relative cursor-pointer ${
                    isLight ? 'bg-amber-100 text-amber-800' : 'bg-amber-950 text-amber-300'
                  } border border-dashed ${isLight ? 'border-amber-400' : 'border-amber-600'}`}
                  style={{ width: '1em', height: '1em', lineHeight: '1em', textAlign: 'center' }}
                  title="全角空白 (U+3000)"
                >
                  <span className="opacity-40 text-[0.6em] select-none">□</span>
                </span>
              );
            } else {
              parts.push(
                <span
                  key={`${keyPrefix}-${i}-fullspace`}
                  onClick={handleSpaceClick(ch, code, i)}
                  onMouseEnter={handleSpaceHover(ch)}
                  onMouseLeave={() => setHoveredGlyphInfo(null)}
                  className="cursor-pointer"
                >
                  {'　'}
                </span>
              );
            }
          } else if (ch === ' ') {
            // 半角空白 U+0020
            if (showSpaceMarkers || showCharBoxes) {
              parts.push(
                <span
                  key={`${keyPrefix}-${i}-halfspace`}
                  onClick={handleSpaceClick(ch, code, i)}
                  onMouseEnter={handleSpaceHover(ch)}
                  onMouseLeave={() => setHoveredGlyphInfo(null)}
                  className={`inline-block relative cursor-pointer ${
                    isLight ? 'bg-sky-100 text-sky-800' : 'bg-sky-950 text-sky-300'
                  } border border-dashed ${isLight ? 'border-sky-400' : 'border-sky-600'}`}
                  style={{ width: '0.5em', height: '1em', lineHeight: '1em', textAlign: 'center' }}
                  title="半角空白 (U+0020)"
                >
                  <span className="opacity-40 text-[0.5em] select-none">␣</span>
                </span>
              );
            } else {
              parts.push(
                <span
                  key={`${keyPrefix}-${i}-halfspace`}
                  onClick={handleSpaceClick(ch, code, i)}
                  onMouseEnter={handleSpaceHover(ch)}
                  onMouseLeave={() => setHoveredGlyphInfo(null)}
                  className="cursor-pointer"
                >
                  {' '}
                </span>
              );
            }
          } else if (ch === '\t') {
            parts.push(
              <span
                key={`${keyPrefix}-${i}-tab`}
                className={`inline-block relative ${
                  showSpaceMarkers || showCharBoxes
                    ? isLight
                      ? 'bg-sky-100 text-sky-800 border border-dashed border-sky-400'
                      : 'bg-sky-950 text-sky-300 border border-dashed border-sky-600'
                    : ''
                }`}
                style={{ width: '1em', height: '1em', lineHeight: '1em', textAlign: 'center' }}
                title="タブ (U+0009)"
              >
                {showSpaceMarkers || showCharBoxes ? (
                  <span className="opacity-40 text-[0.6em] select-none">→</span>
                ) : null}
              </span>
            );
          } else if (showCharBoxes) {
            const metric = getGlyphMetric(ch);
            const storedAdv = project.glyphs[code]?.advanceWidth;
            const adv = metric?.adv ?? (storedAdv && storedAdv > 0 ? storedAdv : code > 255 ? upm : Math.round(upm / 2));
            const advEm = Math.max(0.2, Math.round((adv / upm) * 1000) / 1000);
            const hasCustomTransform =
              isSelected &&
              (adjustDx !== 0 || adjustDy !== 0 || adjustScaleX !== 100 || adjustScaleY !== 100);
            const metricNote =
              !isPixelProject && (fontScaleMultiplier !== 1 || autoBalanceMargins)
                ? '（拡大・中央揃え前の値）'
                : '';

            parts.push(
              <span
                key={`${keyPrefix}-${i}-charbox`}
                onClick={(e) => {
                  e.stopPropagation();
                  selectCharForAdjust({
                    char: ch,
                    unicode: code,
                    lineIndex: lIdx,
                    charIndex: i,
                  });
                  setIsSideAdjusterOpen(true);
                  setMobileTab('adjust');
                }}
                onMouseEnter={() => metric && setHoveredGlyphInfo(metric)}
                onMouseLeave={() => setHoveredGlyphInfo(null)}
                className={`inline-flex items-center justify-center relative border border-dashed transition-colors cursor-pointer select-none ${
                  isSelected
                    ? 'ring-2 ring-emerald-500 bg-emerald-500/25 border-emerald-500 text-emerald-950 dark:text-emerald-100 z-10'
                    : !metric
                    ? isLight
                      ? 'border-stone-400/50 bg-stone-100/40 text-stone-500 hover:border-emerald-500/60 hover:bg-emerald-50/20'
                      : 'border-stone-600/50 bg-stone-900/40 text-stone-400 hover:border-emerald-400/60 hover:bg-emerald-950/20'
                    : metric && Math.abs(metric.diff) > GLYPH_MARGIN_BALANCE_THRESHOLD && !autoBalanceMargins
                    ? 'border-amber-500 bg-amber-500/10 hover:bg-amber-500/25'
                    : isLight
                    ? 'border-emerald-500/40 bg-emerald-50/25 hover:bg-emerald-100/60 hover:border-emerald-500'
                    : 'border-emerald-400/40 bg-emerald-950/25 hover:bg-emerald-900/60 hover:border-emerald-400'
                }`}
                style={{
                  width: writingMode === 'vertical' ? '1em' : `${advEm}em`,
                  minWidth: writingMode === 'vertical' ? '1em' : `${advEm}em`,
                  height: writingMode === 'vertical' ? `${advEm}em` : '1em',
                  minHeight: writingMode === 'vertical' ? `${advEm}em` : '1em',
                  lineHeight: '1em',
                  textAlign: 'center',
                  boxSizing: 'border-box',
                  ...mixedStyle,
                  transform: hasCustomTransform
                    ? `translate(${adjustDx * effectiveOffsetScale}px, ${-adjustDy * effectiveOffsetScale}px) scale(${adjustScaleX / 100}, ${adjustScaleY / 100})`
                    : undefined,
                  transformOrigin: 'center center',
                }}
                title={
                  mixedStyle
                    ? `「${ch}」 (和欧混植プレビュー)`
                    : !metric
                    ? `「${ch}」 (未作成・システムフォールバック / クリックで作字エディタへジャンプ)`
                    : metric.zeroWidth
                    ? `「${ch}」 (縦線のみのグリフ・幅0 / 送り幅:${metric.adv} 左余白:${metric.lsb} 右余白:${metric.rsb} 差:${metric.diff > 0 ? '+' : ''}${metric.diff}${metricNote})`
                    : `「${ch}」 (自作グリフ / 送り幅:${metric.adv} 左余白:${metric.lsb} 右余白:${metric.rsb} 差:${metric.diff > 0 ? '+' : ''}${metric.diff}${metricNote})`
                }
              >
                <span className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-emerald-500/25 pointer-events-none" />
                <span className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-emerald-500/25 pointer-events-none" />
                {ch}
              </span>
            );
          } else {
            const metric = getGlyphMetric(ch);
            const hasCustomTransform =
              isSelected &&
              (adjustDx !== 0 || adjustDy !== 0 || adjustScaleX !== 100 || adjustScaleY !== 100);

            parts.push(
              <span
                key={`${keyPrefix}-${i}-${ch}`}
                onClick={(e) => {
                  e.stopPropagation();
                  selectCharForAdjust({
                    char: ch,
                    unicode: code,
                    lineIndex: lIdx,
                    charIndex: i,
                  });
                  setIsSideAdjusterOpen(true);
                  setMobileTab('adjust');
                }}
                onMouseEnter={() => metric && setHoveredGlyphInfo(metric)}
                onMouseLeave={() => setHoveredGlyphInfo(null)}
                className={`${hasCustomTransform ? 'inline-block ' : 'inline '}relative transition-colors cursor-pointer select-none rounded ${
                  isSelected
                    ? 'ring-2 ring-emerald-500 bg-emerald-500/20 text-emerald-950 dark:text-emerald-100 z-10'
                    : !metric
                    ? 'hover:bg-stone-500/15 hover:ring-1 hover:ring-stone-400/60'
                    : 'hover:bg-emerald-500/15 hover:ring-1 hover:ring-emerald-400/80'
                }`}
                style={{
                  ...mixedStyle,
                  transform: hasCustomTransform
                    ? `translate(${adjustDx * effectiveOffsetScale}px, ${-adjustDy * effectiveOffsetScale}px) scale(${adjustScaleX / 100}, ${adjustScaleY / 100})`
                    : undefined,
                  transformOrigin: 'center center',
                }}
                title={
                  mixedStyle
                    ? `「${ch}」 (和欧混植プレビュー / クリックで調整)`
                    : !metric
                    ? `「${ch}」 (未作成・システムフォールバック / クリックで作字へジャンプ)`
                    : metric.zeroWidth
                    ? `「${ch}」 (縦線のみのグリフ・幅0 / クリックで位置・変形ツール表示)`
                    : `「${ch}」 (自作グリフ / クリックで位置・変形ツール表示)`
                }
              >
                {ch}
              </span>
            );
          }
        }
        return parts;
      };

      return lines.map((line, lIdx) => {
        if (showRuby) {
          const segments = parseRubyLine(line);
          let cursorUtf16 = 0;
          let cursorCp = 0;
          const toCodePointIndex = (utf16Idx: number): number => {
            if (utf16Idx > cursorUtf16) {
              cursorCp += Array.from(line.slice(cursorUtf16, utf16Idx)).length;
              cursorUtf16 = utf16Idx;
            } else if (utf16Idx < cursorUtf16) {
              cursorCp = Array.from(line.slice(0, utf16Idx)).length;
              cursorUtf16 = utf16Idx;
            }
            return cursorCp;
          };

          const rubyRendered = segments.map((seg, segIdx) => {
            if (seg.kind === 'ruby') {
              const baseCpStart = toCodePointIndex(seg.baseStartIndex);
              return (
                <ruby
                  key={`${lIdx}-ruby-${segIdx}`}
                  style={{ rubyPosition: 'over' }}
                >
                  {isShapedText
                    ? renderShapedRun(seg.base, `${lIdx}-rb-${segIdx}`)
                    : renderInteractiveChars(seg.base, lIdx, baseCpStart, `${lIdx}-rb-${segIdx}`)}
                  <rp>(</rp>
                  <rt
                    style={{
                      fontSize: `${rubyScale}em`,
                      lineHeight: 1.1,
                      fontWeight: 'normal',
                    }}
                  >
                    {renderShapedRun(seg.rt, `${lIdx}-rt-${segIdx}`)}
                  </rt>
                  <rp>)</rp>
                </ruby>
              );
            }
            const textCpStart = toCodePointIndex(seg.startIndex);
            return isShapedText ? (
              <React.Fragment key={`${lIdx}-tx-${segIdx}`}>
                {renderShapedRun(seg.text, `${lIdx}-tx-${segIdx}`)}
              </React.Fragment>
            ) : (
              <React.Fragment key={`${lIdx}-tx-${segIdx}`}>
                {renderInteractiveChars(seg.text, lIdx, textCpStart, `${lIdx}-tx-${segIdx}`)}
              </React.Fragment>
            );
          });

          return (
            <div key={lIdx} className="relative group/line">
              <div className="relative z-10">
                {rubyRendered.length > 0 ? rubyRendered : <br />}
              </div>
            </div>
          );
        }

        // Shaped-text mode (M30): one text node per line (or mixed-font runs), so the
        // browser shapes kerning and ligatures across Japanese characters.
        if (isShapedText) {
          return (
            <div key={lIdx} className="relative">
              {line.length > 0 ? renderShapedRun(line, `${lIdx}-shaped`) : <br />}
            </div>
          );
        }

        const parts = renderInteractiveChars(line, lIdx, 0, `${lIdx}`);
        return (
          <div key={lIdx} className="relative group/line">
            <div className="relative z-10">
              {parts.length > 0 ? parts : <br />}
            </div>
          </div>
        );
      });
    },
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
      project.metadata.unitsPerEm,
      project.glyphs,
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
            {showNotebookGuides && (
              <div
                dir="ltr"
                className="mb-3 px-2.5 py-1 rounded bg-stone-100/90 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800 text-[10px] flex flex-wrap items-center gap-3 shrink-0 select-none pointer-events-none opacity-90"
              >
                <span className="font-bold text-stone-700 dark:text-stone-300">ノートガイド凡例:</span>
                {writingMode === 'horizontal' ? (
                  <>
                    <span className="flex items-center space-x-1">
                      <span className="w-3.5 h-0.5 bg-indigo-500 rounded-full"></span>
                      <span>ベースライン (主罫線・実線)</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <span className="w-3.5 h-0.5 border-b-2 border-dashed border-emerald-500"></span>
                      <span>中心軸線 (破線)</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <span className="w-3.5 h-0.5 border-b-2 border-dotted border-sky-400"></span>
                      <span>上限線 Cap (点線)</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <span className="w-3.5 h-0.5 border-b-2 border-dashed border-rose-500"></span>
                      <span>下限線 Base (一点鎖線)</span>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="flex items-center space-x-1">
                      <span className="w-3.5 h-0.5 bg-indigo-500 rounded-full"></span>
                      <span>ベースライン (実線)</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <span className="w-3.5 h-0.5 border-b-2 border-dashed border-emerald-500"></span>
                      <span>縦中心軸線 (破線)</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <span className="w-3.5 h-0.5 border-b-2 border-dotted border-sky-400"></span>
                      <span>キャップ高 (点線)</span>
                    </span>
                    <span className="flex items-center space-x-1">
                      <span className="w-3.5 h-0.5 border-b-2 border-dashed border-rose-500"></span>
                      <span>下限線 (一点鎖線)</span>
                    </span>
                  </>
                )}
              </div>
            )}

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
              {showNotebookGuides && (() => {
                const capRatio = Math.max(0.02, Math.min(0.45, canvasMetrics.capHeightY / canvasMetrics.upm));
                const baselineRatio = Math.max(0.5, Math.min(0.95, canvasMetrics.baselineY / canvasMetrics.upm));
                const descenderRatio = Math.max(
                  baselineRatio + 0.03,
                  Math.min(0.98, canvasMetrics.descenderY / canvasMetrics.upm)
                );
                const topLead = ((lineHeight - 1) * fontSize) / 2;

                return writingMode === 'horizontal' ? (
                  <svg
                    className="absolute inset-0 w-full h-full pointer-events-none select-none"
                    style={{ minHeight: '100%' }}
                  >
                    <defs>
                      <pattern
                        id={patternId}
                        width="100%"
                        height={fontSize * lineHeight}
                        patternUnits="userSpaceOnUse"
                      >
                        {/* Top Cap Line */}
                        <line
                          x1="0"
                          y1={topLead + fontSize * capRatio}
                          x2="100%"
                          y2={topLead + fontSize * capRatio}
                          stroke={isLight ? '#0284c7' : '#38bdf8'}
                          strokeDasharray="3 3"
                          strokeWidth="1"
                          strokeOpacity="0.8"
                        />
                        {/* Center Axis Line */}
                        <line
                          x1="0"
                          y1={(fontSize * lineHeight) / 2}
                          x2="100%"
                          y2={(fontSize * lineHeight) / 2}
                          stroke={isLight ? '#059669' : '#10b981'}
                          strokeDasharray="6 4"
                          strokeWidth="1"
                          strokeOpacity="0.8"
                        />
                        {/* Baseline (Main Ruled Line) */}
                        <line
                          x1="0"
                          y1={topLead + fontSize * baselineRatio}
                          x2="100%"
                          y2={topLead + fontSize * baselineRatio}
                          stroke={isLight ? '#4f46e5' : '#818cf8'}
                          strokeWidth="1.5"
                          strokeOpacity="0.85"
                        />
                        {/* Bottom Descender Line */}
                        <line
                          x1="0"
                          y1={topLead + fontSize * descenderRatio}
                          x2="100%"
                          y2={topLead + fontSize * descenderRatio}
                          stroke={isLight ? '#e11d48' : '#fb7185'}
                          strokeDasharray="8 3 2 3"
                          strokeWidth="1"
                          strokeOpacity="0.8"
                        />
                      </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill={`url(#${patternId})`} />
                  </svg>
                ) : (
                  <svg
                    className="absolute inset-0 w-full h-full pointer-events-none select-none"
                    style={{ minHeight: '100%' }}
                  >
                    <defs>
                      {/* Anchor pattern origin to x="100%" (right edge) to match vertical-rl column progression */}
                      <pattern
                        id={patternId}
                        x="100%"
                        width={fontSize * lineHeight}
                        height="100%"
                        patternUnits="userSpaceOnUse"
                      >
                        {/* Vertical guides from the same metrics as the
                            horizontal guides (L3). Pattern-local x grows
                            rightward, and in vertical-rl the glyph top
                            (cap) is on the right, so a horizontal ratio r
                            (0 = EM top, 1 = EM bottom) maps to
                            topLead + fontSize * (1 - r). */}
                        {/* Descender Line (left edge of the EM box) */}
                        <line
                          x1={topLead + fontSize * (1 - descenderRatio)}
                          y1="0"
                          x2={topLead + fontSize * (1 - descenderRatio)}
                          y2="100%"
                          stroke={isLight ? '#e11d48' : '#fb7185'}
                          strokeDasharray="8 3 2 3"
                          strokeWidth="1"
                          strokeOpacity="0.8"
                        />
                        {/* Vertical Center Axis */}
                        <line
                          x1={(fontSize * lineHeight) / 2}
                          y1="0"
                          x2={(fontSize * lineHeight) / 2}
                          y2="100%"
                          stroke={isLight ? '#059669' : '#10b981'}
                          strokeDasharray="6 4"
                          strokeWidth="1"
                          strokeOpacity="0.8"
                        />
                        {/* Baseline */}
                        <line
                          x1={topLead + fontSize * (1 - baselineRatio)}
                          y1="0"
                          x2={topLead + fontSize * (1 - baselineRatio)}
                          y2="100%"
                          stroke={isLight ? '#4f46e5' : '#818cf8'}
                          strokeWidth="1.5"
                          strokeOpacity="0.85"
                        />
                        {/* Cap Height Line (right edge of the EM box) */}
                        <line
                          x1={topLead + fontSize * (1 - capRatio)}
                          y1="0"
                          x2={topLead + fontSize * (1 - capRatio)}
                          y2="100%"
                          stroke={isLight ? '#0284c7' : '#38bdf8'}
                          strokeDasharray="3 3"
                          strokeWidth="1"
                          strokeOpacity="0.8"
                        />
                      </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill={`url(#${patternId})`} />
                  </svg>
                );
              })()}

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
