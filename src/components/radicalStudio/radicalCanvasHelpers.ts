import type React from 'react';
import type {
  CustomPart,
  PathContour,
  Point,
  StrokePoint,
  ToolMode,
  BrushStyle,
  PressureCurveConfig,
  PenPresetInfo,
  UserPenPreset,
} from '../../types';
import { buildBrushContour, BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import { DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';

export function areContoursEqual(a: PathContour[], b: PathContour[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ca = a[i];
    const cb = b[i];
    if (ca === cb) continue;
    if (ca.id !== cb.id || ca.closed !== cb.closed || ca.nodes.length !== cb.nodes.length) {
      return false;
    }
    for (let j = 0; j < ca.nodes.length; j++) {
      const na = ca.nodes[j];
      const nb = cb.nodes[j];
      if (na === nb) continue;
      if (
        na.id !== nb.id ||
        na.x !== nb.x ||
        na.y !== nb.y ||
        na.type !== nb.type ||
        (na.handleIn?.x ?? null) !== (nb.handleIn?.x ?? null) ||
        (na.handleIn?.y ?? null) !== (nb.handleIn?.y ?? null) ||
        (na.handleOut?.x ?? null) !== (nb.handleOut?.x ?? null) ||
        (na.handleOut?.y ?? null) !== (nb.handleOut?.y ?? null)
      ) {
        return false;
      }
    }
  }
  return true;
}

export const RADICAL_MIN_ZOOM = 0.15;
export const RADICAL_MAX_ZOOM = 5.0;

export interface UseRadicalCanvasProps {
  activePart: CustomPart | null;
  commitPartChange: (contours: PathContour[]) => void;
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  brushStyle: BrushStyle;
  brushWidth: number;
  isStraightMode: boolean;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  // H1: the remaining brush settings shared with the main canvas.
  pressureCurve?: PressureCurveConfig | null;
  smoothingIntensity?: number;
  autoSmoothBrush?: boolean;
  smoothStrength?: 'light' | 'standard' | 'strong' | 'mild';
  activePenPreset?: PenPresetInfo | UserPenPreset | null;
  eraserMode: 'stroke' | 'cut' | 'node';
  eraserRadius: number;
  isEraserStraightMode?: boolean;
  isAutoUnionMode: boolean;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  pan: Point;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  isSpacePressed: boolean;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  selectedContourId: string | null;
  setSelectedContourId: (id: string | null) => void;
  activeSnapLines: { x: number | null; y: number | null };
  setActiveSnapLines: React.Dispatch<React.SetStateAction<{ x: number | null; y: number | null }>>;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  isSnapEnabled: boolean;
  showGrid: boolean;
  /** Grid interval in studio space; the main canvas gridSize (M22). */
  gridSize?: number;
  setUndoStack: React.Dispatch<React.SetStateAction<PathContour[][]>>;
  setRedoStack: React.Dispatch<React.SetStateAction<PathContour[][]>>;
}

/**
 * H1: the radical studio builds brush outlines with the same function
 * the main canvas uses (`buildBrushContour` in useBrushDrawing).
 */
export function buildRadicalBrushContour(pts: StrokePoint[], cfg: BrushStrokeConfig): PathContour {
  return buildBrushContour(pts, cfg);
}

export interface StudioSnapOptions {
  isSnapEnabled: boolean;
  showGrid: boolean;
  /** Grid snap interval in studio space; the main canvas gridSize (M22). */
  gridSize?: number;
}

/**
 * Magnetic guide & grid snapping for the radical studio (M22, L19).
 */
export function snapStudioPointToGuides(
  pos: Point,
  snapDist = 12,
  options: StudioSnapOptions
): { point: Point; snapX: number | null; snapY: number | null } {
  const { isSnapEnabled, showGrid } = options;
  const gridSize =
    typeof options.gridSize === 'number' &&
    Number.isFinite(options.gridSize) &&
    options.gridSize > 0
      ? options.gridSize
      : DEFAULT_GRID_SIZE;
  if (!isSnapEnabled) {
    return { point: pos, snapX: null, snapY: null };
  }

  const keyXLines = [500, 460, 540, 333, 667];
  const keyYLines = [500, 380, 620, 333, 667];

  let snappedX = pos.x;
  let activeSnapX: number | null = null;
  let minDistX = snapDist;

  for (const lx of keyXLines) {
    const d = Math.abs(pos.x - lx);
    if (d < minDistX) {
      minDistX = d;
      snappedX = lx;
      activeSnapX = lx;
    }
  }

  if (activeSnapX === null && showGrid) {
    const gridX = Math.round((pos.x - 500) / gridSize) * gridSize + 500;
    if (Math.abs(pos.x - gridX) < snapDist) {
      snappedX = gridX;
      activeSnapX = gridX;
    }
  }

  let snappedY = pos.y;
  let activeSnapY: number | null = null;
  let minDistY = snapDist;

  for (const ly of keyYLines) {
    const d = Math.abs(pos.y - ly);
    if (d < minDistY) {
      minDistY = d;
      snappedY = ly;
      activeSnapY = ly;
    }
  }

  if (activeSnapY === null && showGrid) {
    const gridY = Math.round((pos.y - 500) / gridSize) * gridSize + 500;
    if (Math.abs(pos.y - gridY) < snapDist) {
      snappedY = gridY;
      activeSnapY = gridY;
    }
  }

  return {
    point: { x: snappedX, y: snappedY },
    snapX: activeSnapX,
    snapY: activeSnapY,
  };
}
