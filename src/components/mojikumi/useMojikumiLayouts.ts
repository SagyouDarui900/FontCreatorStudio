import { useMemo } from 'react';
import type { FontProject, MojikumiConfig } from '../../types';
import {
  PRESET_BETA,
  PRESET_TSUME,
  calculateTypesettingDimensions,
  simulateTypesetting,
} from '../../utils/mojikumiEngine';
import {
  buildTypesettingAdvanceOptions,
  resolveMojikumiPaltEnabled,
} from './mojikumiAdvanceOptions';

interface UseMojikumiLayoutsParams {
  project: FontProject;
  layoutMode: string;
  fontSource: 'custom' | 'mincho' | 'gothic';
  deferredCustomText: string;
  currentConfig: MojikumiConfig;
  fontSizeQ: number;
  lineFeedH: number;
  charsPerLine: number;
  lineCount: number;
  isVertical: boolean;
}

export function useMojikumiLayouts({
  project,
  layoutMode,
  fontSource,
  deferredCustomText,
  currentConfig,
  fontSizeQ,
  lineFeedH,
  charsPerLine,
  lineCount,
  isVertical,
}: UseMojikumiLayoutsParams) {
  const effectiveCharsPerLine = layoutMode === 'manuscript' ? 20 : charsPerLine;

  const dimensions = useMemo(() => {
    return calculateTypesettingDimensions(fontSizeQ, lineFeedH, effectiveCharsPerLine, lineCount, isVertical);
  }, [fontSizeQ, lineFeedH, effectiveCharsPerLine, lineCount, isVertical]);

  // M26: palt for the preview follows the project's OpenType palt
  // setting, not the mojikumi preset, so the preview and the export agree.
  const previewUsePalt = useMemo(
    () => resolveMojikumiPaltEnabled(project),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.openTypeFeatures]
  );

  // M21: the layouts use the deferred text, so typing only re-runs the
  // synchronous simulateTypesetting (4 times in compare mode) after React
  // settles instead of on every keystroke. The textarea itself stays
  // controlled by the raw customText, so typing echo is not delayed.
  // M27: real advance widths / kerning from the project, in em units.
  // Only apply custom glyph metrics when previewing the custom project font;
  // system fonts ('mincho' / 'gothic') use standard metric defaults.
  const advanceOptions = useMemo(
    () =>
      fontSource === 'custom'
        ? buildTypesettingAdvanceOptions(project, { isVertical })
        : undefined,
    [fontSource, project, isVertical]
  );

  const currentLayout = useMemo(() => {
    return simulateTypesetting(deferredCustomText, effectiveCharsPerLine, currentConfig, {
      isVertical,
      usePalt: previewUsePalt,
      trackingEm: 0,
      ...advanceOptions,
    });
  }, [deferredCustomText, effectiveCharsPerLine, currentConfig, isVertical, advanceOptions, previewUsePalt]);

  // In 3様式比較 mode, each column represents its own documented typography style:
  // ベタ組み = full-width solid (palt OFF), ツメ組み = proportional (palt ON),
  // アケ組み = solid with +0.15em tracking.
  const compareSolidAdvanceOptions = useMemo(
    () =>
      layoutMode === 'compare3' && fontSource === 'custom'
        ? buildTypesettingAdvanceOptions(project, { isVertical, usePalt: false })
        : undefined,
    [layoutMode, fontSource, project, isVertical]
  );

  const compareTsumeAdvanceOptions = useMemo(
    () =>
      layoutMode === 'compare3' && fontSource === 'custom'
        ? buildTypesettingAdvanceOptions(project, { isVertical, usePalt: true })
        : undefined,
    [layoutMode, fontSource, project, isVertical]
  );

  const betaLayout = useMemo(() => {
    if (layoutMode !== 'compare3') return currentLayout;
    const betaConfig: MojikumiConfig = {
      ...currentConfig,
      preset: 'beta',
      table: PRESET_BETA,
    };
    return simulateTypesetting(deferredCustomText, charsPerLine, betaConfig, {
      isVertical,
      usePalt: false,
      trackingEm: 0,
      ...compareSolidAdvanceOptions,
    });
  }, [layoutMode, currentLayout, deferredCustomText, charsPerLine, currentConfig, isVertical, compareSolidAdvanceOptions]);

  const tsumeLayout = useMemo(() => {
    if (layoutMode !== 'compare3') return currentLayout;
    const tsumeConfig: MojikumiConfig = {
      ...currentConfig,
      preset: 'tsume',
      table: PRESET_TSUME,
    };
    return simulateTypesetting(deferredCustomText, charsPerLine, tsumeConfig, {
      isVertical,
      usePalt: true,
      trackingEm: 0,
      ...compareTsumeAdvanceOptions,
    });
  }, [layoutMode, currentLayout, deferredCustomText, charsPerLine, currentConfig, isVertical, compareTsumeAdvanceOptions]);

  const akeLayout = useMemo(() => {
    if (layoutMode !== 'compare3') return currentLayout;
    const akeConfig: MojikumiConfig = {
      ...currentConfig,
      preset: 'beta',
      table: PRESET_BETA,
    };
    return simulateTypesetting(deferredCustomText, charsPerLine, akeConfig, {
      isVertical,
      usePalt: false,
      trackingEm: 0.15,
      ...compareSolidAdvanceOptions,
    });
  }, [layoutMode, currentLayout, deferredCustomText, charsPerLine, currentConfig, isVertical, compareSolidAdvanceOptions]);

  return {
    dimensions,
    currentLayout,
    betaLayout,
    tsumeLayout,
    akeLayout,
  };
}
