import React from 'react';
import { SpiroPointType, ToolMode } from '../../../types';
import { ShapeParameters } from '../../../utils/path';
import { NodeModeSubToolbar } from './NodeModeSubToolbar';
import { ShapeModeSubToolbar } from './ShapeModeSubToolbar';

interface NodeAndShapeSubToolbarProps {
  toolMode: ToolMode;
  nodeStyle: 'full' | 'clean' | 'selected_only';
  setNodeStyle: (s: 'full' | 'clean' | 'selected_only') => void;
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  selectedContourId: string | null;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  handleAddNodeToSelected?: () => void;
  handleDeleteSelectedNode: () => void;
  isGlyphLocked?: boolean;
  isShapeTool: boolean;
  isShiftLockRatio: boolean;
  setIsShiftLockRatio: React.Dispatch<React.SetStateAction<boolean>>;
  isAltFromCenter: boolean;
  setIsAltFromCenter: React.Dispatch<React.SetStateAction<boolean>>;
  shapeParams?: ShapeParameters;
  setShapeParams?: React.Dispatch<React.SetStateAction<ShapeParameters>>;
  showCanvasToast: (msg: string, sub?: string) => void;
  isLight: boolean;
  showTouchLoupe?: boolean;
  handleToggleTouchLoupe?: () => void;
  brushWidth?: number;
  onChangeBrushWidth?: (w: number) => void;
  onOpenSimplifyPreview?: () => void;
  hasContours?: boolean;
  selectedSpiroPointType?: SpiroPointType | null;
  handleCycleSpiroPointType?: (contourId?: string, nodeId?: string) => void;
}

export const NodeAndShapeSubToolbar: React.FC<NodeAndShapeSubToolbarProps> = ({
  toolMode,
  nodeStyle,
  setNodeStyle,
  selectedNodeId,
  selectedNodeIds = [],
  selectedContourId,
  handleToggleNodeType,
  handleAddNodeToSelected,
  handleDeleteSelectedNode,
  isGlyphLocked = false,
  isShapeTool,
  isShiftLockRatio,
  setIsShiftLockRatio,
  isAltFromCenter,
  setIsAltFromCenter,
  shapeParams,
  setShapeParams,
  showCanvasToast,
  isLight,
  showTouchLoupe = true,
  handleToggleTouchLoupe,
  onOpenSimplifyPreview,
  hasContours = false,
  selectedSpiroPointType = null,
  handleCycleSpiroPointType,
}) => {
  const selectedNodeCount =
    selectedNodeIds.length > 0 ? selectedNodeIds.length : selectedNodeId ? 1 : 0;

  return (
    <>
      {toolMode === 'node' && (
        <NodeModeSubToolbar
          nodeStyle={nodeStyle}
          setNodeStyle={setNodeStyle}
          selectedNodeId={selectedNodeId}
          selectedNodeCount={selectedNodeCount}
          selectedContourId={selectedContourId}
          handleToggleNodeType={handleToggleNodeType}
          handleAddNodeToSelected={handleAddNodeToSelected}
          handleDeleteSelectedNode={handleDeleteSelectedNode}
          isGlyphLocked={isGlyphLocked}
          isLight={isLight}
          showTouchLoupe={showTouchLoupe}
          handleToggleTouchLoupe={handleToggleTouchLoupe}
          onOpenSimplifyPreview={onOpenSimplifyPreview}
          hasContours={hasContours}
          selectedSpiroPointType={selectedSpiroPointType}
          handleCycleSpiroPointType={handleCycleSpiroPointType}
        />
      )}

      {isShapeTool && (
        <ShapeModeSubToolbar
          toolMode={toolMode}
          isShiftLockRatio={isShiftLockRatio}
          setIsShiftLockRatio={setIsShiftLockRatio}
          isAltFromCenter={isAltFromCenter}
          setIsAltFromCenter={setIsAltFromCenter}
          shapeParams={shapeParams}
          setShapeParams={setShapeParams}
          showCanvasToast={showCanvasToast}
        />
      )}
    </>
  );
};
