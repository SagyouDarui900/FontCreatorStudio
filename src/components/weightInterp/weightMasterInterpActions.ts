import React from 'react';
import { FontProject, GlyphData, IvsGlyphVariant, PathContour } from '../../types';
import {
  getContoursBoundingBox,
  alignContoursToReference,
} from '../../utils/path';
import type { WeightToastFn } from './weightApplyActions';

export function executeAutoAlignMasterB(params: {
  glyphAContours: PathContour[];
  glyphBContours: PathContour[];
  masterAUnicode: number;
  masterBUnicode: number;
  glyphB?: GlyphData;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onCommitHistory?: (targetUnicode?: number) => void;
  onShowToast?: WeightToastFn;
}): void {
  const {
    glyphAContours,
    glyphBContours,
    masterAUnicode,
    masterBUnicode,
    glyphB,
    setProject,
    onCommitHistory,
    onShowToast,
  } = params;
  if (!glyphAContours.length || !glyphBContours.length || masterAUnicode === masterBUnicode) return;
  if (glyphB?.locked) {
    onShowToast?.('マスター B の文字はロック保護されているため整列できません', 'warning');
    return;
  }
  const { contours: aligned, changedCount } = alignContoursToReference(glyphAContours, glyphBContours);
  if (changedCount === 0) {
    onShowToast?.('開始点・パスの向きはすでに揃っています', 'info');
    return;
  }
  onCommitHistory?.(masterBUnicode);
  setProject((prev) => {
    const target = prev.glyphs[masterBUnicode];
    if (!target || target.locked) return prev;
    return {
      ...prev,
      glyphs: {
        ...prev.glyphs,
        [masterBUnicode]: {
          ...target,
          contours: aligned,
          pixelData: undefined,
          vectorContoursBackup: undefined,
          componentRefs: undefined,
          modified: true,
        },
      },
      updatedAt: Date.now(),
    };
  });
  onShowToast?.(`マスター B の ${changedCount} 本の輪郭の開始点・向きを自動整列しました`, 'success');
}

export function executeApplyMasterInterp(params: {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  selectedGlyph: GlyphData | null;
  activeIvsKey?: string | null;
  activeIvsVariant: IvsGlyphVariant | null;
  masterAUnicode: number;
  masterBUnicode: number;
  masterInterpContours: PathContour[];
  interpFactor: number;
  glyphA?: GlyphData;
  glyphB?: GlyphData;
  upm: number;
  onCommitHistory?: (targetUnicode?: number) => void;
  onCommitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  onCommitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onMetricsChanged?: (reason: string) => void;
  onShowToast?: WeightToastFn;
  onClose: () => void;
}): void {
  const {
    project,
    setProject,
    selectedUnicode,
    selectedGlyph,
    activeIvsKey,
    activeIvsVariant,
    masterAUnicode,
    masterBUnicode,
    masterInterpContours,
    interpFactor,
    glyphA,
    glyphB,
    upm,
    onCommitHistory,
    onCommitBatchHistory,
    onCommitAtomicBatch,
    onMetricsChanged,
    onShowToast,
    onClose,
  } = params;

  if (masterInterpContours.length === 0 || masterAUnicode === masterBUnicode) return;

  if (activeIvsKey && activeIvsVariant) {
    if (activeIvsVariant.glyph.locked) {
      onShowToast?.('選択中のIVS異体字はロック保護されているため上書きできません', 'warning');
      return;
    }
    if (onCommitAtomicBatch) {
      onCommitAtomicBatch([], [activeIvsKey], { label: 'master-interp-ivs' });
    } else {
      onCommitBatchHistory?.([], [activeIvsKey]);
    }

    const interpBbox = getContoursBoundingBox(masterInterpContours);
    const computedLsb =
      Number.isFinite(interpBbox.minX) && (interpBbox.width > 0 || interpBbox.height > 0)
        ? Math.round(interpBbox.minX)
        : Math.round(upm * 0.05);
    const advA = glyphA?.advanceWidth && glyphA.advanceWidth > 0 ? glyphA.advanceWidth : upm;
    const advB = glyphB?.advanceWidth && glyphB.advanceWidth > 0 ? glyphB.advanceWidth : upm;
    const interpAdvance = Math.max(1, Math.round(advA * (1 - interpFactor) + advB * interpFactor));
    const now = Date.now();

    setProject((prev) => {
      const existing = prev.ivsVariants?.[activeIvsKey];
      if (!existing || existing.glyph.locked) return prev;
      return {
        ...prev,
        ivsVariants: {
          ...prev.ivsVariants,
          [activeIvsKey]: {
            ...existing,
            glyph: {
              ...existing.glyph,
              contours: masterInterpContours,
              advanceWidth: interpAdvance,
              lsb: computedLsb,
              pixelData: undefined,
              vectorContoursBackup: undefined,
              componentRefs: undefined,
              modified: true,
            },
            updatedAt: now,
          },
        },
        updatedAt: now,
      };
    });

    onMetricsChanged?.('palt');
    onShowToast?.(
      `補間結果（${Math.round(interpFactor * 100)}%）を「${activeIvsVariant.glyph.char || String.fromCodePoint(activeIvsVariant.baseUnicode)}(IVS)」に適用しました`,
      'success'
    );
    onClose();
    return;
  }

  if (project.glyphs[selectedUnicode]?.locked) {
    onShowToast?.('選択中の文字はロック保護されているため上書きできません', 'warning');
    return;
  }

  onCommitHistory?.(selectedUnicode);

  const interpBbox = getContoursBoundingBox(masterInterpContours);
  const computedLsb =
    Number.isFinite(interpBbox.minX) && (interpBbox.width > 0 || interpBbox.height > 0)
      ? Math.round(interpBbox.minX)
      : Math.round(upm * 0.05);
  const advA = glyphA?.advanceWidth && glyphA.advanceWidth > 0 ? glyphA.advanceWidth : upm;
  const advB = glyphB?.advanceWidth && glyphB.advanceWidth > 0 ? glyphB.advanceWidth : upm;
  const interpAdvance = Math.max(1, Math.round(advA * (1 - interpFactor) + advB * interpFactor));

  setProject((prev) => {
    const existingGlyph = prev.glyphs[selectedUnicode];
    if (existingGlyph?.locked) return prev;
    return {
      ...prev,
      glyphs: {
        ...prev.glyphs,
        [selectedUnicode]: {
          ...(existingGlyph || {
            unicode: selectedUnicode,
            char: String.fromCodePoint(selectedUnicode),
            name: `uni${selectedUnicode.toString(16).toUpperCase()}`,
            advanceWidth: interpAdvance,
            lsb: computedLsb,
          }),
          contours: masterInterpContours,
          advanceWidth: interpAdvance,
          lsb: computedLsb,
          pixelData: undefined,
          vectorContoursBackup: undefined,
          componentRefs: undefined,
          modified: true,
        },
      },
      updatedAt: Date.now(),
    };
  });

  onMetricsChanged?.('palt');

  onShowToast?.(
    `補間結果（${Math.round(interpFactor * 100)}%）を「${selectedGlyph?.char || String.fromCodePoint(selectedUnicode)}」に適用しました`,
    'success'
  );
  onClose();
}
