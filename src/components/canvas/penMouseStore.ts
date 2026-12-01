import { useSyncExternalStore } from 'react';
import type { Point } from '../../types';

/**
 * Pen mouse position in font-canvas coordinates, held outside React state.
 *
 * The pen rubber-band needs the pointer position on every pointermove,
 * without the hover store's 0.5-unit threshold and rAF batching and
 * without re-rendering GlyphCanvas (which owns the pen state). The
 * pointer dispatcher writes here immediately on pen pointermove; only
 * ActivePenPreviewLayer subscribes to it.
 */
let penMousePos: Point | null = null;
const listeners = new Set<() => void>();

export function setPenMousePos(pos: Point | null): void {
  if (penMousePos === pos) return;
  if (penMousePos && pos && penMousePos.x === pos.x && penMousePos.y === pos.y) return;
  penMousePos = pos;
  listeners.forEach((listener) => listener());
}

export function getPenMousePos(): Point | null {
  return penMousePos;
}

export function subscribePenMousePos(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePenMousePos(): Point | null {
  return useSyncExternalStore(subscribePenMousePos, getPenMousePos);
}

export interface PenInteractionMeta {
  isDraggingHandle: boolean;
  pointerType: string;
  isClosingPath: boolean;
  isShiftLocked: boolean;
}

const DEFAULT_PEN_META: PenInteractionMeta = {
  isDraggingHandle: false,
  pointerType: 'mouse',
  isClosingPath: false,
  isShiftLocked: false,
};

let penInteractionMeta: PenInteractionMeta = { ...DEFAULT_PEN_META };
const metaListeners = new Set<() => void>();

export function getPenCloseThreshold(zoom: number, pointerType?: string): number {
  const safeZoom = Math.max(0.05, zoom || 1);
  return (pointerType === 'touch' ? 28 : 22) / safeZoom;
}

/**
 * Minimum node count required to close a pen path. A closed contour with
 * fewer nodes has zero area (the path only goes back along the same line),
 * so the exported font shows an empty glyph.
 */
export const PEN_CLOSE_MIN_NODES = 3;

export function getPenReEditThreshold(zoom: number, pointerType?: string): number {
  const safeZoom = Math.max(0.05, zoom || 1);
  return (pointerType === 'touch' ? 18 : 12) / safeZoom;
}

export function setPenInteractionMeta(partial: Partial<PenInteractionMeta>): void {
  const next: PenInteractionMeta = {
    isDraggingHandle: partial.isDraggingHandle ?? penInteractionMeta.isDraggingHandle,
    pointerType: partial.pointerType ?? penInteractionMeta.pointerType,
    isClosingPath: partial.isClosingPath ?? penInteractionMeta.isClosingPath,
    isShiftLocked: partial.isShiftLocked ?? penInteractionMeta.isShiftLocked,
  };
  if (
    next.isDraggingHandle === penInteractionMeta.isDraggingHandle &&
    next.pointerType === penInteractionMeta.pointerType &&
    next.isClosingPath === penInteractionMeta.isClosingPath &&
    next.isShiftLocked === penInteractionMeta.isShiftLocked
  ) {
    return;
  }
  penInteractionMeta = next;
  metaListeners.forEach((listener) => listener());
}

export function resetPenInteractionMeta(): void {
  setPenInteractionMeta(DEFAULT_PEN_META);
}

export function getPenInteractionMeta(): PenInteractionMeta {
  return penInteractionMeta;
}

export function subscribePenInteractionMeta(listener: () => void): () => void {
  metaListeners.add(listener);
  return () => {
    metaListeners.delete(listener);
  };
}

export function usePenInteractionMeta(): PenInteractionMeta {
  return useSyncExternalStore(subscribePenInteractionMeta, getPenInteractionMeta);
}

