import React from 'react';
import { Undo, Redo, Minimize, ArrowRightLeft, X } from 'lucide-react';
import {
  Point,
  ToolMode,
  TraceSettings,
  GridSettings,
  CustomGuideline,
  GlyphOverlaySettings,
  BrushStyle,
  PathContour,
  DraftLayer,
} from '../../../types';
import { ThemeMode, ThemeClasses } from '../../../utils/theme';
import { formatOverlayReferenceLabel } from '../../../utils/glyphOverlay';
import type { AlignDirection, DistributeDirection } from '../../../utils/geometry/alignment';

export interface CanvasFloatingOverlaysProps {
  isMobileFocusMode: boolean;
  setIsMobileFocusMode: (val: boolean) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  toolMode: ToolMode;
  isSpacePressed: boolean;
  isLight: boolean;
  theme: ThemeMode;
  themeClasses?: ThemeClasses;
  upm: number;
  traceSettings?: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  handleResetTracePosition: () => void;
  handleResetTraceAll: () => void;
  onSetToolMode?: (mode: ToolMode) => void;
  returnToolMode?: ToolMode;
  showCanvasToast: (msg: string, sub?: string) => void;
  touchLoupeState: { visible: boolean; screenX: number; screenY: number; canvasPos: Point | null };
  contours: PathContour[];
  isOutlineMode: boolean;
  canvasToast: { message: string; subText?: string; id: number } | null;
  selectedNodeId?: string | null;
  selectedNodeIds?: string[];
  selectedContourId?: string | null;
  handleDeleteSelectedNode?: () => void;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  isGlyphLocked?: boolean;
  isMobileAuxMenuOpen: boolean;
  setIsMobileAuxMenuOpen: (val: boolean) => void;
  resetView: (target?: '100%' | 'fit' | 'width') => void;
  handleZoomStep: (delta: number) => void;
  zoom: number;
  onChangeGridSettings: (settings: GridSettings | ((prev: GridSettings) => GridSettings)) => void;
  gridSettings: GridSettings;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  handleSetPalmRejectionMode: (mode: 'auto' | 'strict_pen_only' | 'off') => void;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (val: 'high' | 'normal' | 'low' | 'off') => void;
  handleClearAllContours: () => void;
  setOutlineOnly: (val: boolean) => void;
  onOpenGlyphCompareModal?: () => void;
  onDisableGlyphCompare?: () => void;
  hasRenderedCompareOverlay?: boolean;
  overlaySettings?: GlyphOverlaySettings;
  onToggleZenMode?: () => void;
  isZenMode: boolean;
  selectedContourIds: string[];
  handleMergeSelectedContours: () => void;
  showMobilePartSheet: boolean;
  setShowMobilePartSheet: (val: boolean) => void;
  handleDuplicateSelected: () => void;
  handleDeleteSelected: () => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId?: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType?: (t: 'node' | 'handleIn' | 'handleOut' | null) => void;
  handleFlipHSelected: () => void;
  handleFlipVSelected: () => void;
  handleRotateSelected: (angleDeg?: number) => void;
  handleSlantSelected: (slantDelta: number) => void;
  handleScaleSelected: (scaleFactor: number) => void;
  handleAlignSelected?: (direction: AlignDirection) => void;
  handleDistributeSelected?: (direction: DistributeDirection) => void;
  handleSmoothStrokeSelected: () => void;
  handleSimplifySelected: () => void;
  handleSubtractSelectedContours?: () => void;
  handleIntersectSelectedContours?: () => void;
  handleConvertToCornersSelected?: () => void;
  handleConvertToSmoothSelected?: () => void;
  handleExpandStrokeSelected?: () => void;
  handleReverseWindingSelected?: () => void;
  handleRegisterSelectedAsCustomPart?: () => void;
  showMobileBrushSheet: boolean;
  setShowMobileBrushSheet: (val: boolean) => void;
  brushWidth: number;
  onChangeBrushWidth?: (w: number) => void;
  smoothingIntensity: number;
  onChangeSmoothingIntensity?: (val: number) => void;
  stabilizerStrength?: number;
  onChangeStabilizerStrength?: (val: number) => void;
  brushStraightMode: boolean;
  setBrushStraightMode: (val: boolean) => void;
  brushStyle: BrushStyle;
  onChangeBrushStyle?: (style: BrushStyle) => void;
  onOpenPenPresetsModal?: () => void;
  showMobileGuidesSheet: boolean;
  setShowMobileGuidesSheet: (val: boolean) => void;
  nodeStyle: 'clean' | 'full' | 'selected_only';
  setNodeStyle: React.Dispatch<React.SetStateAction<'clean' | 'full' | 'selected_only'>>;
  showNodes: boolean;
  setShowNodes: React.Dispatch<React.SetStateAction<boolean>>;
  customGuidelines: CustomGuideline[];
  setCustomGuidelines: React.Dispatch<React.SetStateAction<CustomGuideline[]>>;
  // M14: shared clear-all handler (asks for confirmation; guidelines
  // have no Undo). Returns true when the clear actually happened.
  handleClearAllGuidelines?: () => boolean | Promise<boolean>;
  lockGuidelines: boolean;
  setLockGuidelines: (val: boolean) => void;
  activeChar?: string;
  selectedUnicode?: number;
  onGenerateDakutenTarget?: (targetChar: string, isHandakuten?: boolean) => void;
  onDuplicateAsSmallKana?: (sourceUnicode: number) => void;
  onOpenGlyphSynthesisModal?: () => void;
  onSelectPrevUncompletedGlyph?: () => void;
  onSelectNextUncompletedGlyph?: () => void;
  activePenContour?: PathContour | null;
  penSvgPath?: string;
  showTouchLoupe?: boolean;
  handleToggleTouchLoupe?: () => void;
  simplifyPreviewOpen?: boolean;
  simplifyTolerance?: number;
  onChangeSimplifyTolerance?: (val: number) => void;
  simplifyOriginalNodeCount?: number;
  simplifyReducedNodeCount?: number;
  simplifyTargetContourCount?: number;
  onApplySimplifyPreview?: () => void;
  onCancelSimplifyPreview?: () => void;
  showDraftLayersDrawer?: boolean;
  onCloseDraftLayersDrawer?: () => void;
  draftLayers?: DraftLayer[];
  onChangeDraftLayers?: (layers: DraftLayer[]) => void;
  onDraftChangeMainContours?: (contours: PathContour[]) => void;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

interface MobileFocusExitBarProps {
  overlaySide: 'left' | 'right';
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onExit: () => void;
}

export const MobileFocusExitBar: React.FC<MobileFocusExitBarProps> = ({
  overlaySide,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onExit,
}) => (
  <div
    className={`sm:hidden absolute top-2 ${
      overlaySide === 'left' ? 'left-2' : 'right-2'
    } z-30 flex items-center space-x-1 bg-stone-900/90 px-1.5 py-1 rounded-md border border-white/20 text-white`}
  >
    {onUndo && (
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        className="p-1 rounded hover:bg-white/20 disabled:opacity-30"
        title="1つ戻す"
      >
        <Undo className="w-3.5 h-3.5" />
      </button>
    )}
    {onRedo && (
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        className="p-1 rounded hover:bg-white/20 disabled:opacity-30"
        title="やり直す"
      >
        <Redo className="w-3.5 h-3.5" />
      </button>
    )}
    <div className="w-[1px] h-3 bg-white/30 mx-0.5" />
    <button
      type="button"
      onClick={onExit}
      className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[10px] font-bold text-white"
    >
      <Minimize className="w-3.5 h-3.5" />
      <span>完了</span>
    </button>
  </div>
);

interface CompareOverlayHudChipProps {
  toolMode: ToolMode;
  isLight: boolean;
  overlaySettings: GlyphOverlaySettings;
  onOpenGlyphCompareModal?: () => void;
  onDisableGlyphCompare?: () => void;
}

export const CompareOverlayHudChip: React.FC<CompareOverlayHudChipProps> = ({
  toolMode,
  isLight,
  overlaySettings,
  onOpenGlyphCompareModal,
  onDisableGlyphCompare,
}) => (
  <div
    onPointerDown={(e) => e.stopPropagation()}
    className={`absolute ${
      toolMode === 'trace_adjust' ? 'max-sm:top-[5.25rem] sm:top-8' : 'top-8'
    } left-8 z-20 flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold pointer-events-auto shadow-xs ${
      isLight
        ? 'bg-white/95 border-sky-300 text-sky-900'
        : 'bg-[var(--fcs-surface-inset)]/95 border-sky-700 text-sky-200'
    }`}
  >
    <span
      className="w-2 h-2 rounded-full shrink-0"
      style={{ backgroundColor: overlaySettings.color || (isLight ? '#0284c7' : '#38bdf8') }}
      aria-hidden="true"
    />
    <button
      type="button"
      onClick={onOpenGlyphCompareModal}
      className="flex items-center gap-1 hover:underline cursor-pointer"
      title="グリフ重ね合わせ比較の設定を開く"
    >
      <ArrowRightLeft className="w-3 h-3 shrink-0" />
      <span>比較表示中: {formatOverlayReferenceLabel(overlaySettings)}</span>
    </button>
    {onDisableGlyphCompare && (
      <button
        type="button"
        onClick={onDisableGlyphCompare}
        aria-label="重ね合わせ比較をOFFにする"
        title="重ね合わせ比較をOFFにする"
        className={`ml-0.5 p-0.5 rounded transition-colors cursor-pointer ${
          isLight ? 'hover:bg-sky-100 text-sky-700' : 'hover:bg-sky-900/70 text-sky-300'
        }`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    )}
  </div>
);
