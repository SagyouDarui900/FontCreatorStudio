import React, { useRef } from 'react';
import {
  CustomPart,
  PathContour,
  RadicalPlacement,
  FontProject,
  RadicalLinkSource,
} from '../../../types';
import { FontStyleOption } from '../../../utils/radicalExtractor';
import { convertUpmYToStudioSpace } from '../RadicalCanvasArea';
import { resolveBaselineY } from '../../../utils/font/constants';
import { useRadicalNodeContourOps } from './operations/useRadicalNodeContourOps';
import { useRadicalPlacementOps } from './operations/useRadicalPlacementOps';
import { useRadicalPresetLibraryOps } from './operations/useRadicalPresetLibraryOps';
import { useRadicalTransformOps } from './operations/useRadicalTransformOps';

interface UseRadicalOperationsProps {
  activePart: CustomPart | null;
  parts: CustomPart[];
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  selectedPartId: string;
  setSelectedPartId: (id: string) => void;
  selectedContourId: string | null;
  setSelectedContourId: (id: string | null) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  commitPartChange: (contours: PathContour[]) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  setActivePenContour: (contour: PathContour | null) => void;
  linkAsComponent?: boolean;
  selectedChar: string;
  selectedUnicode: number;
  insertPlacement: RadicalPlacement;
  batchCharsInput: string;
  selectedBatchChars: string[];
  selectedFontStyle: FontStyleOption;
  insertingPresetId: string | null;
  setInsertingPresetId: (id: string | null) => void;
  setIsLoadingPreset: (val: boolean) => void;
  setIsImportingAll: (val: boolean) => void;
  setShowExtractModal: (val: boolean) => void;
  setLeftSidebarTab: (tab: 'presets' | 'kanji_db' | 'custom') => void;
  onInsertToCurrentGlyph: (contours: PathContour[], linkSource?: RadicalLinkSource) => void;
  onBatchInsertToGlyphs?: (contours: PathContour[], targetChars: string[], linkSource?: RadicalLinkSource) => void;
  onClose: () => void;
  project: FontProject;
}

export function useRadicalOperations({
  activePart,
  parts,
  setParts,
  setSelectedPartId,
  selectedContourId,
  setSelectedContourId,
  selectedNodeId,
  setSelectedNodeId,
  commitPartChange,
  notify,
  activeBrushPathRef,
  setActivePenContour,
  linkAsComponent = false,
  selectedChar,
  selectedUnicode,
  insertPlacement,
  batchCharsInput,
  selectedBatchChars,
  selectedFontStyle,
  insertingPresetId,
  setInsertingPresetId,
  setIsLoadingPreset,
  setIsImportingAll,
  setShowExtractModal,
  setLeftSidebarTab,
  onInsertToCurrentGlyph,
  onBatchInsertToGlyphs,
  onClose,
  project,
}: UseRadicalOperationsProps) {
  const activePartIdRef = useRef<string | null>(activePart?.id ?? null);
  activePartIdRef.current = activePart?.id ?? null;
  // Baseline from the project ascender; placement and extraction never
  // extend contours below it.
  const baselineY = resolveBaselineY(project.metadata?.ascender, project.metadata?.unitsPerEm);
  const unitsPerEm = project.metadata?.unitsPerEm;
  const studioBaselineY = convertUpmYToStudioSpace(baselineY, unitsPerEm);

  const nodeContourOps = useRadicalNodeContourOps({
    activePart,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    commitPartChange,
    notify,
    activeBrushPathRef,
  });

  const placementOps = useRadicalPlacementOps({
    activePart,
    setParts,
    setSelectedPartId,
    notify,
    linkAsComponent,
    selectedChar,
    selectedUnicode,
    insertPlacement,
    batchCharsInput,
    selectedBatchChars,
    selectedFontStyle,
    setShowExtractModal,
    setLeftSidebarTab,
    onInsertToCurrentGlyph,
    onBatchInsertToGlyphs,
    onClose,
    project,
    baselineY,
    unitsPerEm,
  });

  const presetLibraryOps = useRadicalPresetLibraryOps({
    activePart,
    activePartIdRef,
    parts,
    setParts,
    setSelectedPartId,
    commitPartChange,
    notify,
    selectedChar,
    selectedFontStyle,
    insertingPresetId,
    setInsertingPresetId,
    setIsLoadingPreset,
    setIsImportingAll,
    onInsertToCurrentGlyph,
    onClose,
    baselineY,
    unitsPerEm,
    studioBaselineY,
  });

  const transformOps = useRadicalTransformOps({
    activePart,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    commitPartChange,
    notify,
    activeBrushPathRef,
    setActivePenContour,
    studioBaselineY,
  });

  return {
    ...presetLibraryOps,
    ...nodeContourOps,
    ...placementOps,
    ...transformOps,
  };
}
