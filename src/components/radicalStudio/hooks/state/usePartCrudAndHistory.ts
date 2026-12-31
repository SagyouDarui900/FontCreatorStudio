import React, { useState, useMemo, useCallback } from 'react';
import { CustomPart, PartCategory, PathContour } from '../../../../types';
import { generateId } from '../../../../utils/path';
import { makeUniquePartName } from '../../../../utils/customParts';
import type { ToastAction } from '../../../../components/Toast';
import type { DeletedPartEntry } from './useCustomPartsSync';

export interface UsePartCrudAndHistoryParams {
  activePart: CustomPart | null;
  selectedPartId: string;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  setSelectedPartId: React.Dispatch<React.SetStateAction<string>>;
  partsRef: React.MutableRefObject<CustomPart[]>;
  selectedPartIdRef: React.MutableRefObject<string>;
  deletedPartsMapRef: React.MutableRefObject<Map<string, DeletedPartEntry>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  notify: (
    text: string,
    type?: 'success' | 'info' | 'warning' | 'error',
    action?: ToastAction
  ) => void;
}

export function usePartCrudAndHistory({
  activePart,
  selectedPartId,
  setParts,
  setSelectedPartId,
  partsRef,
  selectedPartIdRef,
  deletedPartsMapRef,
  setSelectedContourId,
  setSelectedNodeId,
  notify,
}: UsePartCrudAndHistoryParams) {
  // Undo / Redo history stacks isolated per part ID
  const [partHistoryMap, setPartHistoryMap] = useState<
    Record<string, { undo: PathContour[][]; redo: PathContour[][] }>
  >({});

  const activeHistoryKey = activePart?.id || selectedPartId || '';
  const undoStack = useMemo(
    () => (activeHistoryKey ? partHistoryMap[activeHistoryKey]?.undo ?? [] : []),
    [partHistoryMap, activeHistoryKey]
  );
  const redoStack = useMemo(
    () => (activeHistoryKey ? partHistoryMap[activeHistoryKey]?.redo ?? [] : []),
    [partHistoryMap, activeHistoryKey]
  );

  const setUndoStack: React.Dispatch<React.SetStateAction<PathContour[][]>> = useCallback(
    (action) => {
      const partId = selectedPartIdRef.current;
      if (!partId) return;
      setPartHistoryMap((prev) => {
        const currentEntry = prev[partId] ?? { undo: [], redo: [] };
        const nextUndo = typeof action === 'function' ? action(currentEntry.undo) : action;
        if (nextUndo === currentEntry.undo) return prev;
        return {
          ...prev,
          [partId]: { undo: nextUndo, redo: currentEntry.redo },
        };
      });
    },
    [selectedPartIdRef]
  );

  const setRedoStack: React.Dispatch<React.SetStateAction<PathContour[][]>> = useCallback(
    (action) => {
      const partId = selectedPartIdRef.current;
      if (!partId) return;
      setPartHistoryMap((prev) => {
        const currentEntry = prev[partId] ?? { undo: [], redo: [] };
        const nextRedo = typeof action === 'function' ? action(currentEntry.redo) : action;
        if (nextRedo === currentEntry.redo) return prev;
        return {
          ...prev,
          [partId]: { undo: currentEntry.undo, redo: nextRedo },
        };
      });
    },
    [selectedPartIdRef]
  );

  // Helper to clear dangling selection IDs after undo/redo restores contours
  const pruneSelectionForContours = useCallback(
    (restoredContours: PathContour[]) => {
      setSelectedContourId((currContourId) => {
        if (!currContourId) return null;
        const found = restoredContours.find((c) => c.id === currContourId);
        if (!found) {
          setSelectedNodeId(null);
          return null;
        }
        setSelectedNodeId((currNodeId) =>
          currNodeId && found.nodes.some((n) => n.id === currNodeId) ? currNodeId : null
        );
        return currContourId;
      });
    },
    [setSelectedContourId, setSelectedNodeId]
  );

  // History management (isolated per part)
  const commitPartChange = useCallback(
    (newContours: PathContour[]) => {
      const currentParts = partsRef.current;
      const target =
        currentParts.find((p) => p && p.id === selectedPartIdRef.current) ||
        currentParts[0] ||
        null;
      if (!target) return;
      const partId = target.id;
      const prevSnapshot = Array.isArray(target.contours) ? target.contours : [];
      const nextParts = currentParts.map((p) =>
        p.id === partId
          ? { ...p, contours: newContours, updatedAt: Date.now() }
          : p
      );
      partsRef.current = nextParts;
      setPartHistoryMap((prev) => {
        const entry = prev[partId] ?? { undo: [], redo: [] };
        return {
          ...prev,
          [partId]: {
            undo: [...entry.undo.slice(-25), prevSnapshot],
            redo: [],
          },
        };
      });
      setParts(nextParts);
    },
    [partsRef, selectedPartIdRef, setParts]
  );

  const handleUndo = useCallback(() => {
    if (!activePart || undoStack.length === 0) return;
    const partId = activePart.id;
    const prevContours = undoStack[undoStack.length - 1];
    const latestPart = partsRef.current.find((p) => p.id === partId) ?? activePart;
    const currentContours = Array.isArray(latestPart.contours) ? latestPart.contours : [];
    const nextParts = partsRef.current.map((p) =>
      p.id === partId
        ? { ...p, contours: prevContours, updatedAt: Date.now() }
        : p
    );
    partsRef.current = nextParts;
    setPartHistoryMap((prev) => {
      const entry = prev[partId] ?? { undo: [], redo: [] };
      if (entry.undo.length === 0) return prev;
      return {
        ...prev,
        [partId]: {
          undo: entry.undo.slice(0, entry.undo.length - 1),
          redo: [...entry.redo.slice(-25), currentContours],
        },
      };
    });
    setParts(nextParts);
    pruneSelectionForContours(prevContours);
  }, [activePart, undoStack, partsRef, setParts, pruneSelectionForContours]);

  const handleRedo = useCallback(() => {
    if (!activePart || redoStack.length === 0) return;
    const partId = activePart.id;
    const nextContours = redoStack[redoStack.length - 1];
    const latestPart = partsRef.current.find((p) => p.id === partId) ?? activePart;
    const currentContours = Array.isArray(latestPart.contours) ? latestPart.contours : [];
    const nextParts = partsRef.current.map((p) =>
      p.id === partId
        ? { ...p, contours: nextContours, updatedAt: Date.now() }
        : p
    );
    partsRef.current = nextParts;
    setPartHistoryMap((prev) => {
      const entry = prev[partId] ?? { undo: [], redo: [] };
      if (entry.redo.length === 0) return prev;
      return {
        ...prev,
        [partId]: {
          undo: [...entry.undo.slice(-25), currentContours],
          redo: entry.redo.slice(0, entry.redo.length - 1),
        },
      };
    });
    setParts(nextParts);
    pruneSelectionForContours(nextContours);
  }, [activePart, redoStack, partsRef, setParts, pruneSelectionForContours]);

  // Create New Part
  const handleCreateNewPart = useCallback(
    (category: PartCategory = 'hen') => {
      const newId = generateId();
      setParts((prev) => {
        const newPart: CustomPart = {
          id: newId,
          name: makeUniquePartName('新規パーツ', prev.map((p) => p.name)),
          category: category === 'all' ? 'hen' : category,
          description: '',
          contours: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        return [newPart, ...prev];
      });
      setSelectedPartId(newId);
      notify('新しいパーツを作成しました', 'success');
    },
    [notify, setParts, setSelectedPartId]
  );

  // Duplicate Part
  const handleDuplicatePart = useCallback(
    (part: CustomPart, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      const newId = generateId();
      const clonedContours: PathContour[] = part.contours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      }));

      const cloned: CustomPart = {
        ...part,
        id: newId,
        name: '',
        contours: clonedContours,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setParts((prev) => {
        const named: CustomPart = {
          ...cloned,
          name: makeUniquePartName(`${part.name} (コピー)`, prev.map((p) => p.name)),
        };
        return [named, ...prev];
      });
      setSelectedPartId(newId);
      notify(`「${part.name}」を複製しました`, 'success');
    },
    [notify, setParts, setSelectedPartId]
  );

  // Part pending deletion confirmation (shown in a confirm dialog by the modal)
  const [pendingDeletePart, setPendingDeletePart] = useState<CustomPart | null>(null);

  const restoreDeletedPart = useCallback(
    (partId: string) => {
      const deleted = deletedPartsMapRef.current.get(partId);
      if (!deleted) return;
      clearTimeout(deleted.timer);
      deletedPartsMapRef.current.delete(partId);
      setParts((prev) => {
        if (prev.some((p) => p.id === deleted.part.id)) return prev;
        const next = [...prev];
        next.splice(Math.min(deleted.index, next.length), 0, deleted.part);
        partsRef.current = next;
        return next;
      });
      setSelectedPartId(deleted.part.id);
      notify(`「${deleted.part.name}」を復元しました`, 'success');
    },
    [deletedPartsMapRef, notify, partsRef, setParts, setSelectedPartId]
  );

  // Request Part deletion: show a confirmation dialog instead of deleting immediately.
  const handleDeletePart = useCallback(
    (id: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      const target = partsRef.current.find((p) => p.id === id);
      if (!target) return;
      setPendingDeletePart(target);
    },
    [partsRef]
  );

  const cancelDeletePart = useCallback(() => {
    setPendingDeletePart(null);
  }, []);

  // Confirm Part deletion. All side effects run outside the setParts updater.
  const confirmDeletePart = useCallback(() => {
    const target = pendingDeletePart;
    if (!target) return;
    setPendingDeletePart(null);
    const currentParts = partsRef.current;
    const index = currentParts.findIndex((p) => p.id === target.id);
    if (index < 0) return;
    const remaining = currentParts.filter((p) => p.id !== target.id);
    partsRef.current = remaining;
    setParts(remaining);
    if (selectedPartIdRef.current === target.id) {
      setSelectedPartId(remaining[0]?.id || '');
    }
    const existingEntry = deletedPartsMapRef.current.get(target.id);
    if (existingEntry) {
      clearTimeout(existingEntry.timer);
    }
    const timer = setTimeout(() => {
      deletedPartsMapRef.current.delete(target.id);
      setPartHistoryMap((prev) => {
        if (!(target.id in prev)) return prev;
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    }, 5000);
    deletedPartsMapRef.current.set(target.id, { part: target, index, timer });
    notify(`「${target.name}」を削除しました`, 'info', {
      label: '取り消す',
      onAction: () => restoreDeletedPart(target.id),
    });
  }, [
    pendingDeletePart,
    partsRef,
    selectedPartIdRef,
    deletedPartsMapRef,
    setParts,
    setSelectedPartId,
    notify,
    restoreDeletedPart,
  ]);

  return {
    undoStack,
    setUndoStack,
    redoStack,
    setRedoStack,
    commitPartChange,
    handleUndo,
    handleRedo,
    handleCreateNewPart,
    handleDuplicatePart,
    handleDeletePart,
    pendingDeletePart,
    confirmDeletePart,
    cancelDeletePart,
  };
}
