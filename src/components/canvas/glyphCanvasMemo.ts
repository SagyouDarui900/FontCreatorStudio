import type { GlyphCanvasProps } from './glyphCanvasTypes';

/** Long-press hold time for the canvas touch context menu (same as the glyph grid card). */
export const CANVAS_LONG_PRESS_MS = 480;
/** Finger movement that cancels a pending canvas long-press. 4 screen px,
 * the same threshold at which a drag becomes a marquee selection, so a
 * drag that starts a marquee can no longer leave the long-press timer
 * running to open the context menu over it. */
export const CANVAS_LONG_PRESS_CANCEL_PX = 4;

/** Pure check: has the finger moved far enough to cancel a pending long-press? */
export function isLongPressMoveCancelled(
  start: { x: number; y: number },
  current: { x: number; y: number }
): boolean {
  return (
    Math.abs(current.x - start.x) > CANVAS_LONG_PRESS_CANCEL_PX ||
    Math.abs(current.y - start.y) > CANVAS_LONG_PRESS_CANCEL_PX
  );
}

/**
 * Shallow-plus-metadata comparator for `React.memo(GlyphCanvas)`.
 * Compares resolved theme values in addition to raw `theme` so OS light/dark
 * flips while `theme === 'system'` still re-render the canvas.
 */
export function areGlyphCanvasPropsEqual(
  prev: GlyphCanvasProps,
  next: GlyphCanvasProps
): boolean {
  if (prev.selectedUnicode !== next.selectedUnicode) return false;
  if (prev.contours !== next.contours) return false;
  if (prev.draftLayers !== next.draftLayers) return false;
  if (prev.onChangeDraftLayers !== next.onChangeDraftLayers) return false;
  if (prev.anchors !== next.anchors) return false;
  if (prev.onChangeAnchors !== next.onChangeAnchors) return false;
  if (prev.toolMode !== next.toolMode) return false;
  if (prev.advanceWidth !== next.advanceWidth) return false;
  if (prev.lsb !== next.lsb) return false;
  if (prev.brushWidth !== next.brushWidth) return false;
  if (prev.brushStyle !== next.brushStyle) return false;
  if (prev.pressureSensitivity !== next.pressureSensitivity) return false;
  if (prev.smoothingIntensity !== next.smoothingIntensity) return false;
  if (prev.stabilizerStrength !== next.stabilizerStrength) return false;
  if (prev.theme !== next.theme) return false;
  if (prev.resolvedTheme !== next.resolvedTheme) return false;
  if (prev.isLight !== next.isLight) return false;
  if (prev.themeClasses !== next.themeClasses) return false;
  if (prev.activeChar !== next.activeChar) return false;
  if (prev.showGridDrawer !== next.showGridDrawer) return false;
  if (prev.showMetricsDrawer !== next.showMetricsDrawer) return false;
  if (prev.showRadicals !== next.showRadicals) return false;
  if (prev.activeIvsKey !== next.activeIvsKey) return false;
  if (prev.showSubToolbar !== next.showSubToolbar) return false;
  if (prev.onToggleSubToolbar !== next.onToggleSubToolbar) return false;
  if (prev.isZenMode !== next.isZenMode) return false;
  if (prev.canUndo !== next.canUndo) return false;
  if (prev.canRedo !== next.canRedo) return false;
  if (prev.isAnyModalOpen !== next.isAnyModalOpen) return false;
  if (prev.gridSettings !== next.gridSettings) return false;
  if (prev.traceSettings !== next.traceSettings) return false;
  if (prev.overlaySettings !== next.overlaySettings) return false;
  if (prev.outlineOnly !== next.outlineOnly) return false;
  if (prev.activePenPreset !== next.activePenPreset) return false;
  if (prev.pressureCurve !== next.pressureCurve) return false;
  if (prev.isGlyphLocked !== next.isGlyphLocked) return false;
  if (prev.hasClipboard !== next.hasClipboard) return false;
  if (prev.autoSmoothBrush !== next.autoSmoothBrush) return false;
  if (prev.smoothStrength !== next.smoothStrength) return false;
  if (prev.smoothPreserveCorners !== next.smoothPreserveCorners) return false;
  if (prev.autoUnionBrush !== next.autoUnionBrush) return false;
  if (prev.onChangeAutoSmoothBrush !== next.onChangeAutoSmoothBrush) return false;
  if (prev.onChangeSmoothStrength !== next.onChangeSmoothStrength) return false;
  if (prev.onChangeSmoothPreserveCorners !== next.onChangeSmoothPreserveCorners) return false;
  if (prev.onChangeAutoUnionBrush !== next.onChangeAutoUnionBrush) return false;
  if (prev.onRegisterResetCanvasPrefs !== next.onRegisterResetCanvasPrefs) return false;
  if (prev.onDiscardLastHistory !== next.onDiscardLastHistory) return false;
  if (prev.onCopyFromChar !== next.onCopyFromChar) return false;
  if (prev.onCopySelectedContours !== next.onCopySelectedContours) return false;
  if (prev.onPasteSelectedContours !== next.onPasteSelectedContours) return false;
  if (prev.onUndo !== next.onUndo) return false;
  if (prev.onRedo !== next.onRedo) return false;
  if (prev.onChangeContours !== next.onChangeContours) return false;
  if (prev.onCommitHistory !== next.onCommitHistory) return false;
  if (prev.onSetToolMode !== next.onSetToolMode) return false;
  if (prev.onSelectPrevGlyph !== next.onSelectPrevGlyph) return false;
  if (prev.onSelectNextGlyph !== next.onSelectNextGlyph) return false;
  if (prev.onSelectPrevUncompletedGlyph !== next.onSelectPrevUncompletedGlyph) return false;
  if (prev.onSelectNextUncompletedGlyph !== next.onSelectNextUncompletedGlyph) return false;
  if (prev.onGenerateDakutenTarget !== next.onGenerateDakutenTarget) return false;
  if (prev.onDuplicateAsSmallKana !== next.onDuplicateAsSmallKana) return false;
  if (prev.onOpenGlyphSynthesisModal !== next.onOpenGlyphSynthesisModal) return false;
  if (prev.onSelectionChange !== next.onSelectionChange) return false;
  if (prev.onChangeGridSettings !== next.onChangeGridSettings) return false;
  if (prev.onChangeTraceSettings !== next.onChangeTraceSettings) return false;
  if (prev.onToggleZenMode !== next.onToggleZenMode) return false;
  if (prev.onToggleGridDrawer !== next.onToggleGridDrawer) return false;
  if (prev.onToggleMetricsDrawer !== next.onToggleMetricsDrawer) return false;
  if (prev.onToggleRadicals !== next.onToggleRadicals) return false;
  if (prev.onOpenPenPresetsModal !== next.onOpenPenPresetsModal) return false;
  if (prev.onOpenGlyphCompareModal !== next.onOpenGlyphCompareModal) return false;
  if (prev.onDisableGlyphCompare !== next.onDisableGlyphCompare) return false;
  if (prev.onChangeBrushStyle !== next.onChangeBrushStyle) return false;
  if (prev.onChangeBrushWidth !== next.onChangeBrushWidth) return false;
  if (prev.onAdjustBrushSize !== next.onAdjustBrushSize) return false;
  if (prev.onChangePressureSensitivity !== next.onChangePressureSensitivity) return false;
  if (prev.onChangeSmoothingIntensity !== next.onChangeSmoothingIntensity) return false;
  if (prev.onChangeStabilizerStrength !== next.onChangeStabilizerStrength) return false;
  if (prev.onChangeOutlineOnly !== next.onChangeOutlineOnly) return false;
  if (prev.onChangeAdvanceWidth !== next.onChangeAdvanceWidth) return false;
  if (prev.onChangeLsb !== next.onChangeLsb) return false;
  if (prev.project?.glyphs !== next.project?.glyphs) return false;
  if (prev.project?.metadata?.unitsPerEm !== next.project?.metadata?.unitsPerEm) return false;
  if (prev.project?.metadata?.ascender !== next.project?.metadata?.ascender) return false;
  if (prev.project?.metadata?.descender !== next.project?.metadata?.descender) return false;
  if (prev.project?.metadata?.capHeight !== next.project?.metadata?.capHeight) return false;
  if (prev.project?.metadata?.xHeight !== next.project?.metadata?.xHeight) return false;
  return true;
}
