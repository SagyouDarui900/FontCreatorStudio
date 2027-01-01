import type React from 'react';
import { useEffect, useRef } from 'react';
import type { FontProject, KerningGroup } from '../../types';
import { KERNING_PRESET_GROUPS } from '../../utils/metricsHelper';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { parseKerningPairKey } from '../../utils/font/validation';
import { codePairKey } from '../../utils/kerningPairs';
import { formatKerningPairKey } from './kerningModalHelpers';

export interface UseKerningModalEffectsParams {
  isOpen: boolean;
  isTopModal: boolean;
  isFullscreen: boolean;
  setIsFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
  onClose: () => void;
  initialTab?: 'kerning' | 'groups' | 'scan' | 'sidebearing';
  setActiveTab: React.Dispatch<React.SetStateAction<'kerning' | 'groups' | 'scan' | 'sidebearing'>>;
  project: FontProject;
  upm: number;
  kerningPairs: Record<string, number>;
  effectiveKerningByCodePair: Map<string, number>;
  selectedPairKey: string;
  setSelectedPairKey: React.Dispatch<React.SetStateAction<string>>;
  leftKerningGroups: KerningGroup[];
  rightKerningGroups: KerningGroup[];
  selectedLeftGroupId: string;
  setSelectedLeftGroupId: React.Dispatch<React.SetStateAction<string>>;
  selectedRightGroupId: string;
  setSelectedRightGroupId: React.Dispatch<React.SetStateAction<string>>;
  hasCommittedSliderHistoryRef: React.MutableRefObject<boolean>;
  dragCleanupRef: React.MutableRefObject<(() => void) | null>;
  setCustomValue: React.Dispatch<React.SetStateAction<number>>;
  setAutoKernTargetGap: React.Dispatch<React.SetStateAction<number>>;
  setAutoKernMinDelta: React.Dispatch<React.SetStateAction<number>>;
  setNewClassPairAmount: React.Dispatch<React.SetStateAction<number>>;
  setScanThresholdUnits: React.Dispatch<React.SetStateAction<number>>;
  setSbLsb: React.Dispatch<React.SetStateAction<number>>;
  setSbRsb: React.Dispatch<React.SetStateAction<number>>;
  setSbTargetAdvance: React.Dispatch<React.SetStateAction<number>>;
  setSbOffsetDelta: React.Dispatch<React.SetStateAction<number>>;
}

export function useKerningModalEffects({
  isOpen,
  isTopModal,
  isFullscreen,
  setIsFullscreen,
  onClose,
  initialTab,
  setActiveTab,
  project,
  upm,
  kerningPairs,
  effectiveKerningByCodePair,
  selectedPairKey,
  setSelectedPairKey,
  leftKerningGroups,
  rightKerningGroups,
  selectedLeftGroupId,
  setSelectedLeftGroupId,
  selectedRightGroupId,
  setSelectedRightGroupId,
  hasCommittedSliderHistoryRef,
  dragCleanupRef,
  setCustomValue,
  setAutoKernTargetGap,
  setAutoKernMinDelta,
  setNewClassPairAmount,
  setScanThresholdUnits,
  setSbLsb,
  setSbRsb,
  setSbTargetAdvance,
  setSbOffsetDelta,
}: UseKerningModalEffectsParams): void {
  const wasOpenRef = useRef<boolean>(false);
  const prevUpmRef = useRef<number>(upm);

  // Reset drag-session commit flag on pointer release / blur / pair change,
  // and remove any active preview-drag window listeners on unmount.
  useEffect(() => {
    const endSession = () => {
      hasCommittedSliderHistoryRef.current = false;
    };
    window.addEventListener('pointerup', endSession);
    window.addEventListener('pointercancel', endSession);
    window.addEventListener('blur', endSession);
    return () => {
      window.removeEventListener('pointerup', endSession);
      window.removeEventListener('pointercancel', endSession);
      window.removeEventListener('blur', endSession);
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, [dragCleanupRef, hasCommittedSliderHistoryRef]);

  useEffect(() => {
    hasCommittedSliderHistoryRef.current = false;
  }, [selectedPairKey, hasCommittedSliderHistoryRef]);

  // Select first registered pair (if any) when opening modal so we don't land on phantom '「,「'
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
      const keys = Object.keys(kerningPairs);
      const parsedSel = parseKerningPairKey(selectedPairKey);
      const selInEffective =
        parsedSel.left !== null &&
        parsedSel.right !== null &&
        effectiveKerningByCodePair.has(codePairKey(parsedSel.left, parsedSel.right));
      if (keys.length > 0 && !(selectedPairKey in kerningPairs) && !selInEffective) {
        setSelectedPairKey(keys[0]);
      } else if (keys.length === 0 && !selInEffective) {
        // Pick first preset whose characters both have drawable glyphs, else keep current
        for (const group of KERNING_PRESET_GROUPS) {
          const available = group.pairs.find((p) => {
            const lc = p.left.codePointAt(0);
            const rc = p.right.codePointAt(0);
            return Boolean(
              lc &&
                rc &&
                isGlyphCompleted(project.glyphs[lc]) &&
                isGlyphCompleted(project.glyphs[rc])
            );
          });
          if (available) {
            setSelectedPairKey(formatKerningPairKey(available.left, available.right));
            break;
          }
        }
      }
    }
    wasOpenRef.current = isOpen;
  }, [
    isOpen,
    kerningPairs,
    effectiveKerningByCodePair,
    selectedPairKey,
    project.glyphs,
    initialTab,
    setActiveTab,
    setSelectedPairKey,
  ]);

  // Rescale local font-unit inputs when project UPM changes after mount
  useEffect(() => {
    const prevUpm = prevUpmRef.current;
    if (prevUpm > 0 && upm > 0 && prevUpm !== upm) {
      const ratio = upm / prevUpm;
      setCustomValue((v) => Math.round(v * ratio));
      setAutoKernTargetGap((v) => Math.round(v * ratio));
      setAutoKernMinDelta((v) => Math.max(1, Math.round(v * ratio)));
      setNewClassPairAmount((v) => Math.round(v * ratio));
      setScanThresholdUnits((v) => Math.max(1, Math.round(v * ratio)));
      setSbLsb((v) => Math.round(v * ratio));
      setSbRsb((v) => Math.round(v * ratio));
      setSbTargetAdvance((v) => Math.round(v * ratio));
      setSbOffsetDelta((v) => Math.round(v * ratio));
      prevUpmRef.current = upm;
    }
  }, [
    upm,
    setCustomValue,
    setAutoKernTargetGap,
    setAutoKernMinDelta,
    setNewClassPairAmount,
    setScanThresholdUnits,
    setSbLsb,
    setSbRsb,
    setSbTargetAdvance,
    setSbOffsetDelta,
  ]);

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if (
        (e.key === 'f' || e.key === 'F') &&
        !isInput &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose, setIsFullscreen]);

  useEffect(() => {
    if (
      leftKerningGroups.length > 0 &&
      !leftKerningGroups.some((g) => g.id === selectedLeftGroupId)
    ) {
      setSelectedLeftGroupId(leftKerningGroups[0].id);
    }
    if (
      rightKerningGroups.length > 0 &&
      !rightKerningGroups.some((g) => g.id === selectedRightGroupId)
    ) {
      setSelectedRightGroupId(rightKerningGroups[0].id);
    }
  }, [
    leftKerningGroups,
    rightKerningGroups,
    selectedLeftGroupId,
    selectedRightGroupId,
    setSelectedLeftGroupId,
    setSelectedRightGroupId,
  ]);
}
