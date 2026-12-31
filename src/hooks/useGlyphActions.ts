import { useMemo, useRef } from 'react';
import { FontProject } from '../types';
import { UseGlyphActionsOptions } from './glyphActions/clipboardUtils';
import { useGlyphClipboardActions } from './glyphActions/useGlyphClipboardActions';
import { useGlyphEditActions } from './glyphActions/useGlyphEditActions';
import { useGlyphDeriveActions } from './glyphActions/useGlyphDeriveActions';

export { type GlyphClipboard, regenerateContourIds } from './glyphActions/clipboardUtils';

export function useGlyphActions({
  project,
  projectRef,
  setProject,
  selectedUnicode,
  selectedChar,
  setSelectedUnicode,
  setSelectedChar,
  onSelectGlyph,
  activeIvsKey = null,
  activeIvsVariant = null,
  currentGlyph,
  currentGlyphRef,
  commitHistory,
  commitBatchHistory,
  setToolMode,
  onShowToast,
  handleUpdateContours,
}: UseGlyphActionsOptions) {
  const internalProjectRef = useRef<FontProject>(project);
  internalProjectRef.current = project;
  const latestProjectRef = projectRef ?? internalProjectRef;

  const {
    clipboard,
    clipboardContours,
    clipboardKind,
    setClipboardContours,
    handleCopyGlyph,
    handlePasteGlyph,
    handleCopySelectedContours,
    handlePasteClipboardContours,
  } = useGlyphClipboardActions({
    latestProjectRef,
    setProject,
    selectedUnicode,
    selectedChar,
    activeIvsKey,
    activeIvsVariant,
    currentGlyph,
    currentGlyphRef,
    commitHistory,
    onShowToast,
    handleUpdateContours,
  });

  const {
    handleSimplifyCurrentGlyph,
    handleAutoSpaceCurrentGlyph,
    handleClearGlyph,
    handleOptimizeGlyph,
  } = useGlyphEditActions({
    project,
    latestProjectRef,
    setProject,
    selectedUnicode,
    selectedChar,
    setSelectedUnicode,
    setSelectedChar,
    onSelectGlyph,
    activeIvsKey,
    activeIvsVariant,
    currentGlyph,
    currentGlyphRef,
    commitHistory,
    onShowToast,
    handleUpdateContours,
  });

  const {
    handleDuplicateAsSmallKana,
    handleGenerateDakutenTarget,
    handleCopyFromChar,
    handleInsertRadical,
    handleBatchInsertRadical,
  } = useGlyphDeriveActions({
    latestProjectRef,
    setProject,
    selectedUnicode,
    selectedChar,
    setSelectedUnicode,
    setSelectedChar,
    onSelectGlyph,
    activeIvsKey,
    currentGlyph,
    currentGlyphRef,
    commitHistory,
    commitBatchHistory,
    setToolMode,
    onShowToast,
    handleUpdateContours,
  });

  return useMemo(
    () => ({
      clipboard,
      clipboardContours,
      clipboardKind,
      setClipboardContours,
      handleSimplifyCurrentGlyph,
      handleAutoSpaceCurrentGlyph,
      handleClearGlyph,
      handleOptimizeGlyph,
      handleCopyGlyph,
      handlePasteGlyph,
      handleCopySelectedContours,
      handlePasteClipboardContours,
      handleDuplicateAsSmallKana,
      handleGenerateDakutenTarget,
      handleCopyFromChar,
      handleInsertRadical,
      handleBatchInsertRadical,
    }),
    [
      clipboard,
      clipboardContours,
      clipboardKind,
      setClipboardContours,
      handleSimplifyCurrentGlyph,
      handleAutoSpaceCurrentGlyph,
      handleClearGlyph,
      handleOptimizeGlyph,
      handleCopyGlyph,
      handlePasteGlyph,
      handleCopySelectedContours,
      handlePasteClipboardContours,
      handleDuplicateAsSmallKana,
      handleGenerateDakutenTarget,
      handleCopyFromChar,
      handleInsertRadical,
      handleBatchInsertRadical,
    ]
  );
}
