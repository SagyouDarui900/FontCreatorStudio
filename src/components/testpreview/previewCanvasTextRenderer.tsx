import React from 'react';
import { FontProject } from '../../types';
import { DEFAULT_UPM } from '../../utils/font/constants';
import {
  GLYPH_MARGIN_BALANCE_THRESHOLD,
  TestPreviewState,
} from './hooks/useTestPreviewState';
import { isMixedLatinChar, parseRubyLine } from './rubyAndMixedUtils';

export function buildFontFeatureSettings(
  openTypeFeatures: FontProject['openTypeFeatures'],
  mode: 'horizontal' | 'vertical',
  tsume: boolean
): string {
  const ot = openTypeFeatures;
  const otEnabled = ot?.enabled !== false;
  const features = otEnabled
    ? ['"kern" 1', '"liga" 1', '"dlig" 1']
    : ['"kern" 0', '"liga" 0', '"dlig" 0'];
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
}

export interface PreviewTextRenderParams {
  displayFontSize: number;
  testText: string;
  project: FontProject;
  writingMode: 'horizontal' | 'vertical';
  showSpaceMarkers: boolean;
  showCharBoxes: boolean;
  autoBalanceMargins: boolean;
  fontScaleMultiplier: number;
  isPixelProject: boolean;
  isLight: boolean;
  selectedCharInfo: TestPreviewState['selectedCharInfo'];
  adjustDx: number;
  adjustDy: number;
  adjustScaleX: number;
  adjustScaleY: number;
  getGlyphMetric: TestPreviewState['getGlyphMetric'];
  selectCharForAdjust: TestPreviewState['selectCharForAdjust'];
  setIsSideAdjusterOpen: TestPreviewState['setIsSideAdjusterOpen'];
  setMobileTab: TestPreviewState['setMobileTab'];
  setHoveredGlyphInfo: TestPreviewState['setHoveredGlyphInfo'];
  isShapedText: boolean;
  showRuby: boolean;
  rubyScale: number;
  enableMixedFont: boolean;
  resolvedMixedFontCss: string;
  mixedLatinScale: number;
  mixedLatinBaselineOffset: number;
}

export function renderPreviewTextLines(params: PreviewTextRenderParams): React.ReactNode {
  const {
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
  } = params;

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
                ? 'ring-2 ring-[var(--fcs-selection-color)] bg-[color-mix(in_srgb,var(--fcs-selection-color)_22%,transparent)] border-[var(--fcs-selection-color)] text-[var(--fcs-text)] z-10'
                : !metric
                ? 'border-[var(--fcs-border-strong)] bg-[color-mix(in_srgb,var(--fcs-text)_6%,transparent)] text-[var(--fcs-text-muted)] hover:border-[var(--fcs-selection-color)] hover:bg-[color-mix(in_srgb,var(--fcs-selection-color)_10%,transparent)]'
                : metric && Math.abs(metric.diff) > GLYPH_MARGIN_BALANCE_THRESHOLD && !autoBalanceMargins
                ? 'border-amber-500 bg-amber-500/10 hover:bg-amber-500/25'
                : 'border-[color-mix(in_srgb,var(--fcs-selection-color)_45%,transparent)] bg-[color-mix(in_srgb,var(--fcs-selection-color)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--fcs-selection-color)_16%,transparent)] hover:border-[var(--fcs-selection-color)]'
            }`}
            style={{
              width: writingMode === 'vertical' ? '1em' : `${advEm}em`,
              minWidth: writingMode === 'vertical' ? '1em' : `${advEm}em`,
              height: writingMode === 'vertical' ? `${advEm}em` : '1em',
              minHeight: writingMode === 'vertical' ? `${advEm}em` : '1em',
              lineHeight: '1em',
              textAlign: 'center',
              boxSizing: 'border-box',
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
            <span className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-current opacity-15 pointer-events-none" />
            <span className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-current opacity-15 pointer-events-none" />
            {mixedStyle ? <span style={mixedStyle}>{ch}</span> : ch}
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
                ? 'ring-2 ring-[var(--fcs-selection-color)] bg-[color-mix(in_srgb,var(--fcs-selection-color)_20%,transparent)] text-[var(--fcs-text)] z-10'
                : !metric
                ? 'hover:bg-[color-mix(in_srgb,var(--fcs-text)_10%,transparent)] hover:ring-1 hover:ring-[var(--fcs-border-strong)]'
                : 'hover:bg-[color-mix(in_srgb,var(--fcs-selection-color)_14%,transparent)] hover:ring-1 hover:ring-[color-mix(in_srgb,var(--fcs-selection-color)_70%,transparent)]'
            }`}
            style={{
              ...mixedStyle,
              verticalAlign: hasCustomTransform ? 'baseline' : undefined,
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
}
