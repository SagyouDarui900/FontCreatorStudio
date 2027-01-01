import React, { useState, useRef, useCallback, useEffect } from 'react';
import type { ToolMode } from '../../types';
import type { TouchLoupeState } from './nodeEditingTypes';

export function useNodeSelectionState(toolMode: ToolMode) {
  // Selection & Node Editing State
  const [selectedContourIds, setSelectedContourIds] = useState<string[]>([]);
  const selectedContourIdsRef = useRef<string[]>(selectedContourIds);
  selectedContourIdsRef.current = selectedContourIds;
  const selectedContourId = selectedContourIds.length > 0 ? selectedContourIds[0] : null;
  const setSelectedContourId = useCallback((idOrUpdater: React.SetStateAction<string | null>) => {
    setSelectedContourIds((prev) => {
      const current = prev.length > 0 ? prev[0] : null;
      const next =
        typeof idOrUpdater === 'function'
          ? (idOrUpdater as (prev: string | null) => string | null)(current)
          : idOrUpdater;
      if (!next) {
        return prev.length === 0 ? prev : [];
      }
      if (prev.length === 1 && prev[0] === next) {
        return prev;
      }
      return [next];
    });
  }, []);

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const selectedNodeIdsRef = useRef<string[]>(selectedNodeIds);
  selectedNodeIdsRef.current = selectedNodeIds;
  const selectedNodeId = selectedNodeIds.length > 0 ? selectedNodeIds[selectedNodeIds.length - 1] : null;
  const setSelectedNodeId = useCallback((idOrUpdater: React.SetStateAction<string | null>) => {
    setSelectedNodeIds((prev) => {
      const current = prev.length > 0 ? prev[prev.length - 1] : null;
      const next =
        typeof idOrUpdater === 'function'
          ? (idOrUpdater as (prev: string | null) => string | null)(current)
          : idOrUpdater;
      if (!next) {
        return prev.length === 0 ? prev : [];
      }
      if (prev.length === 1 && prev[0] === next) {
        return prev;
      }
      return [next];
    });
  }, []);
  const [selectedHandleType, setSelectedHandleType] = useState<'node' | 'handleIn' | 'handleOut' | null>(null);

  // Mobile / Tablet Touch Precision Magnifier Loupe state
  const [touchLoupeState, setTouchLoupeState] = useState<TouchLoupeState>({
    visible: false,
    screenX: 0,
    screenY: 0,
    canvasPos: null,
  });

  // External contour selection listener (e.g. from radical insertion)
  useEffect(() => {
    const handleExternalSelect = (e: Event) => {
      const customEvent = e as CustomEvent<{ ids?: string[] }>;
      if (customEvent.detail && Array.isArray(customEvent.detail.ids) && customEvent.detail.ids.length > 0) {
        setSelectedContourIds(customEvent.detail.ids);
        setSelectedNodeIds([]);
        setSelectedHandleType(null);
      }
    };
    const handleDeselectAll = () => {
      setSelectedContourIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedNodeIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedHandleType((prev) => (prev === null ? prev : null));
    };
    window.addEventListener('font_editor_select_contours', handleExternalSelect);
    window.addEventListener('font_editor_deselect_all', handleDeselectAll);
    return () => {
      window.removeEventListener('font_editor_select_contours', handleExternalSelect);
      window.removeEventListener('font_editor_deselect_all', handleDeselectAll);
    };
  }, []);

  // When switching tool modes away from selection / node / pen handle editing, automatically clear contour selections
  useEffect(() => {
    if (toolMode !== 'select' && toolMode !== 'node' && toolMode !== 'pen') {
      setSelectedContourIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedNodeIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedHandleType((prev) => (prev === null ? prev : null));
    }
  }, [toolMode]);

  // Clear all node & contour selection
  const clearNodeSelection = useCallback(() => {
    setSelectedContourIds((prev) => (prev.length === 0 ? prev : []));
    setSelectedNodeIds((prev) => (prev.length === 0 ? prev : []));
    setSelectedHandleType((prev) => (prev === null ? prev : null));
  }, []);

  return {
    selectedContourIds,
    setSelectedContourIds,
    selectedContourIdsRef,
    selectedContourId,
    setSelectedContourId,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedNodeIdsRef,
    selectedNodeId,
    setSelectedNodeId,
    selectedHandleType,
    setSelectedHandleType,
    touchLoupeState,
    setTouchLoupeState,
    clearNodeSelection,
  };
}
