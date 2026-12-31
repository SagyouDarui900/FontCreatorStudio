import React, { useMemo } from 'react';
import { isLightTheme } from '../../../utils/theme';
import { isEffectivePixelFontProject } from '../../../utils/glyphCompletion';
import { TestPreviewModalProps } from '../types';
import { useIsTopModal } from '../../modals/ModalStackFrame';
// Persisted editing state lives in ./persistedState (no heavy imports) so
// AppModalsHost can hold it without pulling this hook's compileFont
// dependency into the startup bundle. Re-exported here for existing users.
import {
  createDefaultTestPreviewPersistedState,
  type TestPreviewPersistedState,
} from '../persistedState';
export { createDefaultTestPreviewPersistedState, type TestPreviewPersistedState };
import {
  ADJUST_OFFSET_MAX,
  ADJUST_OFFSET_MIN,
  ADJUST_SCALE_MAX,
  ADJUST_SCALE_MIN,
  GLYPH_MARGIN_BALANCE_THRESHOLD,
  VERTICAL_DERIVATION_PAIRS,
  buildPreviewProject,
  clampAdjustOffset,
  clampAdjustScale,
  collectPreviewGlyphUnicodes,
  extractPreviewUnicodes,
  isEquivalentPreviewProject,
  isSameOpenTypeFeatures,
  resolvePreviewAdvanceWidth,
} from './previewProjectUtils';
export {
  ADJUST_OFFSET_MAX,
  ADJUST_OFFSET_MIN,
  ADJUST_SCALE_MAX,
  ADJUST_SCALE_MIN,
  GLYPH_MARGIN_BALANCE_THRESHOLD,
  VERTICAL_DERIVATION_PAIRS,
  buildPreviewProject,
  clampAdjustOffset,
  clampAdjustScale,
  collectPreviewGlyphUnicodes,
  extractPreviewUnicodes,
  isEquivalentPreviewProject,
  isSameOpenTypeFeatures,
  resolvePreviewAdvanceWidth,
};
import { useTestPreviewPersistedFields } from './useTestPreviewPersistedFields';
import { useTestPreviewPanelLayout } from './useTestPreviewPanelLayout';
import { useTestPreviewCompiler } from './useTestPreviewCompiler';
import { useTestPreviewGlyphAdjust } from './useTestPreviewGlyphAdjust';

export function useTestPreviewState(
  props: TestPreviewModalProps & {
    persistedState?: TestPreviewPersistedState;
    onPersistedStateChange?: React.Dispatch<React.SetStateAction<TestPreviewPersistedState>>;
  }
) {
  const {
    isOpen,
    onClose,
    project,
    setProject,
    onSelectGlyphForEdit,
    commitHistory,
    theme,
    onShowToast,
    persistedState,
    onPersistedStateChange,
  } = props;

  // Pixel projects compile with scaleFactor fixed to 1.0 and
  // balanceSideBearings fixed to false (see the compile effect below),
  // so the two toggles must show that they are fixed instead of looking
  // active (M1).
  const isPixelProject = useMemo(() => isEffectivePixelFontProject(project), [project]);
  const isLight = isLightTheme(theme);
  const isTopModal = useIsTopModal();

  const persisted = useTestPreviewPersistedFields({
    project,
    persistedState,
    onPersistedStateChange,
  });

  const layout = useTestPreviewPanelLayout({
    isOpen,
    onClose,
    isTopModal,
    writingMode: persisted.writingMode,
    isWaterfall: persisted.isWaterfall,
  });

  const compiler = useTestPreviewCompiler({
    isOpen,
    project,
    testText: persisted.testText,
    isPixelProject,
    autoBalanceMargins: persisted.autoBalanceMargins,
    fontScaleMultiplier: persisted.fontScaleMultiplier,
  });

  const glyphAdjust = useTestPreviewGlyphAdjust({
    project,
    setProject,
    onClose,
    onSelectGlyphForEdit,
    commitHistory,
    onShowToast,
    selectedCharInfo: persisted.selectedCharInfo,
    adjustDx: persisted.adjustDx,
    setAdjustDx: persisted.setAdjustDx,
    adjustDy: persisted.adjustDy,
    setAdjustDy: persisted.setAdjustDy,
    adjustScaleX: persisted.adjustScaleX,
    setAdjustScaleX: persisted.setAdjustScaleX,
    adjustScaleY: persisted.adjustScaleY,
    setAdjustScaleY: persisted.setAdjustScaleY,
    clearAdjustDraft: persisted.clearAdjustDraft,
  });

  return {
    testText: persisted.testText,
    setTestText: persisted.setTestText,
    writingMode: persisted.writingMode,
    setWritingMode: persisted.setWritingMode,
    fontSize: persisted.fontSize,
    setFontSize: persisted.setFontSize,
    lineHeight: persisted.lineHeight,
    setLineHeight: persisted.setLineHeight,
    letterSpacing: persisted.letterSpacing,
    setLetterSpacing: persisted.setLetterSpacing,
    textAlign: persisted.textAlign,
    setTextAlign: persisted.setTextAlign,
    useTsume: persisted.useTsume,
    setUseTsume: persisted.setUseTsume,
    showSpaceMarkers: persisted.showSpaceMarkers,
    setShowSpaceMarkers: persisted.setShowSpaceMarkers,
    showGenkoGrid: persisted.showGenkoGrid,
    setShowGenkoGrid: persisted.setShowGenkoGrid,
    showCharBoxes: persisted.showCharBoxes,
    setShowCharBoxes: persisted.setShowCharBoxes,
    showNotebookGuides: persisted.showNotebookGuides,
    setShowNotebookGuides: persisted.setShowNotebookGuides,
    autoBalanceMargins: persisted.autoBalanceMargins,
    setAutoBalanceMargins: persisted.setAutoBalanceMargins,
    fontScaleMultiplier: persisted.fontScaleMultiplier,
    setFontScaleMultiplier: persisted.setFontScaleMultiplier,
    isWaterfall: persisted.isWaterfall,
    setIsWaterfall: persisted.setIsWaterfall,
    isShapedText: persisted.isShapedText,
    setIsShapedText: persisted.setIsShapedText,
    showRuby: persisted.showRuby,
    setShowRuby: persisted.setShowRuby,
    rubyScale: persisted.rubyScale,
    setRubyScale: persisted.setRubyScale,
    enableMixedFont: persisted.enableMixedFont,
    setEnableMixedFont: persisted.setEnableMixedFont,
    mixedLatinFontFamily: persisted.mixedLatinFontFamily,
    setMixedLatinFontFamily: persisted.setMixedLatinFontFamily,
    mixedLatinScale: persisted.mixedLatinScale,
    setMixedLatinScale: persisted.setMixedLatinScale,
    mixedLatinBaselineOffset: persisted.mixedLatinBaselineOffset,
    setMixedLatinBaselineOffset: persisted.setMixedLatinBaselineOffset,
    isPixelProject,
    fontFamilyName: compiler.fontFamilyName,
    errorMsg: compiler.errorMsg,
    selectedCharInfo: persisted.selectedCharInfo,
    isSelectedGlyphDeleted: persisted.isSelectedGlyphDeleted,
    setSelectedCharInfo: persisted.setSelectedCharInfo,
    selectCharForAdjust: persisted.selectCharForAdjust,
    adjustDx: persisted.adjustDx,
    setAdjustDx: persisted.setAdjustDx,
    adjustDy: persisted.adjustDy,
    setAdjustDy: persisted.setAdjustDy,
    adjustScaleX: persisted.adjustScaleX,
    setAdjustScaleX: persisted.setAdjustScaleX,
    adjustScaleY: persisted.adjustScaleY,
    setAdjustScaleY: persisted.setAdjustScaleY,
    isAspectLocked: persisted.isAspectLocked,
    setIsAspectLocked: persisted.setIsAspectLocked,
    handleVerticalWheel: layout.handleVerticalWheel,
    isSideAdjusterOpen: layout.isSideAdjusterOpen,
    setIsSideAdjusterOpen: layout.setIsSideAdjusterOpen,
    leftSidebarWidth: layout.leftSidebarWidth,
    setLeftSidebarWidth: layout.setLeftSidebarWidth,
    rightAdjusterWidth: layout.rightAdjusterWidth,
    setRightAdjusterWidth: layout.setRightAdjusterWidth,
    mainContainerRef: layout.mainContainerRef,
    isResizingLeft: layout.isResizingLeft,
    isResizingRight: layout.isResizingRight,
    handleLeftResizePointerDown: layout.handleLeftResizePointerDown,
    handleLeftResizePointerMove: layout.handleLeftResizePointerMove,
    handleLeftResizePointerUp: layout.handleLeftResizePointerUp,
    handleRightResizePointerDown: layout.handleRightResizePointerDown,
    handleRightResizePointerMove: layout.handleRightResizePointerMove,
    handleRightResizePointerUp: layout.handleRightResizePointerUp,
    isDocked: layout.isDocked,
    setIsDocked: layout.setIsDocked,
    floatingPos: layout.floatingPos,
    setFloatingPos: layout.setFloatingPos,
    isDragging: layout.isDragging,
    handleDragStart: layout.handleDragStart,
    handleDragMove: layout.handleDragMove,
    handleDragEnd: layout.handleDragEnd,
    hoveredGlyphInfo: layout.hoveredGlyphInfo,
    setHoveredGlyphInfo: layout.setHoveredGlyphInfo,
    layoutMode: layout.layoutMode,
    setLayoutMode: layout.setLayoutMode,
    isSidebarOpen: layout.isSidebarOpen,
    setIsSidebarOpen: layout.setIsSidebarOpen,
    isTopControlsCollapsed: layout.isTopControlsCollapsed,
    setIsTopControlsCollapsed: layout.setIsTopControlsCollapsed,
    showHintBanner: layout.showHintBanner,
    setShowHintBanner: layout.setShowHintBanner,
    isFullscreen: layout.isFullscreen,
    setIsFullscreen: layout.setIsFullscreen,
    mobileTab: layout.mobileTab,
    setMobileTab: layout.setMobileTab,
    isMobileScreen: layout.isMobileScreen,
    isLight,
    handleBatchCenterAll: glyphAdjust.handleBatchCenterAll,
    getGlyphMetric: glyphAdjust.getGlyphMetric,
    handleApplyTransformToGlyph: glyphAdjust.handleApplyTransformToGlyph,
    handleJumpToMainEditor: glyphAdjust.handleJumpToMainEditor,
    handleAutoCenterGlyph: glyphAdjust.handleAutoCenterGlyph,
    activeGlyph: glyphAdjust.activeGlyph,
    activeGlyphContours: glyphAdjust.activeGlyphContours,
    isPixelOnlyActiveGlyph: glyphAdjust.isPixelOnlyActiveGlyph,
    livePreviewContours: glyphAdjust.livePreviewContours,
    glyphEntries: glyphAdjust.glyphEntries,
    showLivePreviewBox: persisted.showLivePreviewBox,
    setShowLivePreviewBox: persisted.setShowLivePreviewBox,
  };
}

export type TestPreviewState = ReturnType<typeof useTestPreviewState>;
