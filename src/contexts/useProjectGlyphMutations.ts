import React, { useCallback } from 'react';
import type {
  DraftLayer,
  FontProject,
  GlyphAnchor,
  GlyphColorLabel,
  GlyphComponentRef,
  GlyphData,
  GlyphStatus,
  IvsGlyphVariant,
  PathContour,
} from '../types';
import type { ContourUpdateOptions, VerticalMetricsPatch } from './projectContextTypes';
import { withProjectDirtyHint } from '../hooks/useProjectStorage';
import { countFilledPixelGlyphs } from '../utils/glyphCompletion';
import {
  applyAnchorsPatch,
  applyDraftLayersPatch,
  applyGlyphContoursAndLsbUpdate,
  applyGlyphFieldUpdate,
  applyGlyphMetaPatch,
  applyVerticalMetricsPatch,
  createDefaultGlyphData,
  resolveNextComponentRefs,
} from './projectGlyphMutationHelpers';

interface UseProjectGlyphMutationsOptions {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  projectRef: React.MutableRefObject<FontProject>;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  selectedUnicode: number;
  selectedChar: string;
  effectiveActiveIvsKey: string | null;
  activeIvsVariant: IvsGlyphVariant | null;
  commitHistory: (targetUnicode?: number) => void;
  scheduleParentGlyphPropagation: (unicode: number, charLabel: string) => void;
  showToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function useProjectGlyphMutations({
  project,
  setProject,
  projectRef,
  currentGlyphRef,
  selectedUnicode,
  selectedChar,
  effectiveActiveIvsKey,
  activeIvsVariant,
  commitHistory,
  scheduleParentGlyphPropagation,
  showToast,
}: UseProjectGlyphMutationsOptions) {
  const isGlyphLocked = effectiveActiveIvsKey
    ? Boolean(activeIvsVariant?.glyph?.locked)
    : Boolean(project.glyphs[selectedUnicode]?.locked);

  const handleToggleLockGlyph = useCallback(() => {
    const nextLocked = !isGlyphLocked;
    if (effectiveActiveIvsKey) {
      withProjectDirtyHint({ ivsKeys: [effectiveActiveIvsKey] }, () => {
        setProject((prev) => {
          const variant = prev.ivsVariants?.[effectiveActiveIvsKey];
          if (!variant) return prev;
          return {
            ...prev,
            ivsVariants: {
              ...prev.ivsVariants,
              [effectiveActiveIvsKey]: {
                ...variant,
                glyph: {
                  ...variant.glyph,
                  locked: nextLocked,
                },
                updatedAt: Date.now(),
              },
            },
            updatedAt: Date.now(),
          };
        });
      });
      showToast(
        nextLocked
          ? `IVS異体字「${selectedChar}」を編集ロックしました`
          : `IVS異体字「${selectedChar}」の編集ロックを解除しました`,
        nextLocked ? 'warning' : 'info'
      );
      return;
    }

    withProjectDirtyHint({ unicodes: [selectedUnicode] }, () => {
      setProject((prev) => {
        const existing =
          prev.glyphs[selectedUnicode] ||
          createDefaultGlyphData(selectedUnicode, selectedChar, prev.metadata?.unitsPerEm, false);
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [selectedUnicode]: {
              ...existing,
              locked: nextLocked,
            },
          },
          updatedAt: Date.now(),
        };
      });
    });
    showToast(
      nextLocked
        ? `文字「${selectedChar}」を編集ロックしました（誤操作・意図しない変更を防止）`
        : `文字「${selectedChar}」の編集ロックを解除しました`,
      nextLocked ? 'warning' : 'info'
    );
  }, [effectiveActiveIvsKey, isGlyphLocked, selectedUnicode, selectedChar, setProject, showToast]);

  const checkIsLockedAndNotify = useCallback((): boolean => {
    const locked = effectiveActiveIvsKey
      ? Boolean(projectRef.current.ivsVariants?.[effectiveActiveIvsKey]?.glyph?.locked)
      : Boolean(projectRef.current.glyphs[selectedUnicode]?.locked);
    if (locked) {
      showToast(
        `文字「${selectedChar}」は編集ロックされています。ヘッダーの鍵アイコンで解除してください。`,
        'warning'
      );
      return true;
    }
    return false;
  }, [effectiveActiveIvsKey, selectedUnicode, selectedChar, showToast, projectRef]);

  const updateCurrentGlyphField = useCallback(
    <K extends 'contours' | 'advanceWidth' | 'lsb'>(
      field: K,
      value: GlyphData[K],
      options?: ContourUpdateOptions
    ) => {
      if (checkIsLockedAndNotify()) return;
      if (!options?.skipHistory) {
        commitHistory();
      }

      const resolveNextRefs = (prevGlyph: GlyphData): GlyphComponentRef[] | undefined =>
        field === 'contours'
          ? resolveNextComponentRefs(prevGlyph, (value as PathContour[]) || [], options)
          : prevGlyph.componentRefs;

      const applyGlyphPatch = (target: GlyphData, nextRefs: GlyphComponentRef[] | undefined): GlyphData =>
        applyGlyphFieldUpdate(target, field, value, nextRefs);

      if (effectiveActiveIvsKey) {
        const currentVariant = projectRef.current.ivsVariants?.[effectiveActiveIvsKey];
        if (!currentVariant) return;
        const latest =
          currentGlyphRef.current.name === currentVariant.glyph.name &&
          currentGlyphRef.current.unicode === currentVariant.baseUnicode
            ? currentGlyphRef.current
            : currentVariant.glyph;
        const nextRefs = resolveNextRefs(latest);
        if (latest[field] !== value || nextRefs !== latest.componentRefs) {
          currentGlyphRef.current = applyGlyphPatch(latest, nextRefs);
        }
        withProjectDirtyHint({ ivsKeys: [effectiveActiveIvsKey] }, () => {
          setProject((prev) => {
            const existingVariant = prev.ivsVariants?.[effectiveActiveIvsKey];
            if (!existingVariant) return prev;
            const variantNextRefs = resolveNextRefs(existingVariant.glyph);
            const clearsStalePixel =
              field === 'contours' &&
              (Boolean(existingVariant.glyph.pixelData) || Boolean(existingVariant.glyph.vectorContoursBackup));
            if (
              existingVariant.glyph[field] === value &&
              variantNextRefs === existingVariant.glyph.componentRefs &&
              !clearsStalePixel
            ) {
              return prev;
            }
            const nextPixelSettings =
              clearsStalePixel &&
              prev.pixelFontSettings?.isPixelFontProject &&
              countFilledPixelGlyphs(prev, { ivsKey: effectiveActiveIvsKey }) === 0
                ? { ...prev.pixelFontSettings, isPixelFontProject: false }
                : prev.pixelFontSettings;
            return {
              ...prev,
              ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
              ivsVariants: {
                ...prev.ivsVariants,
                [effectiveActiveIvsKey]: {
                  ...existingVariant,
                  glyph: applyGlyphPatch(existingVariant.glyph, variantNextRefs),
                  updatedAt: Date.now(),
                },
              },
              updatedAt: Date.now(),
            };
          });
        });
        return;
      }

      const latest =
        currentGlyphRef.current.unicode === selectedUnicode
          ? currentGlyphRef.current
          : projectRef.current.glyphs[selectedUnicode] || currentGlyphRef.current;
      const nextRefs = resolveNextRefs(latest);
      if (latest[field] !== value || nextRefs !== latest.componentRefs) {
        currentGlyphRef.current = applyGlyphPatch(latest, nextRefs);
      }
      withProjectDirtyHint({ unicodes: [selectedUnicode] }, () => {
        setProject((prev) => {
          const existing =
            prev.glyphs[selectedUnicode] ||
            createDefaultGlyphData(selectedUnicode, selectedChar, prev.metadata?.unitsPerEm, true);
          const glyphNextRefs = resolveNextRefs(existing);
          const clearsStalePixel =
            field === 'contours' &&
            (Boolean(existing.pixelData) || Boolean(existing.vectorContoursBackup));
          if (
            existing[field] === value &&
            glyphNextRefs === existing.componentRefs &&
            !clearsStalePixel
          ) return prev;
          const nextPixelSettings =
            clearsStalePixel &&
            prev.pixelFontSettings?.isPixelFontProject &&
            countFilledPixelGlyphs(prev, { unicode: selectedUnicode }) === 0
              ? { ...prev.pixelFontSettings, isPixelFontProject: false }
              : prev.pixelFontSettings;
          return {
            ...prev,
            ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
            glyphs: {
              ...prev.glyphs,
              [selectedUnicode]: applyGlyphPatch(existing, glyphNextRefs),
            },
            updatedAt: Date.now(),
          };
        });
      });

      if (field === 'contours' && !options?.preserveComponentRefs) {
        scheduleParentGlyphPropagation(selectedUnicode, selectedChar);
      }
    },
    [
      effectiveActiveIvsKey,
      checkIsLockedAndNotify,
      projectRef,
      currentGlyphRef,
      selectedUnicode,
      selectedChar,
      commitHistory,
      setProject,
      scheduleParentGlyphPropagation,
    ]
  );

  const handleUpdateContours = useCallback(
    (newContours: PathContour[], options?: ContourUpdateOptions) =>
      updateCurrentGlyphField('contours', newContours, options),
    [updateCurrentGlyphField]
  );

  const handleUpdateAdvanceWidth = useCallback(
    (val: number, options?: { skipHistory?: boolean }) =>
      updateCurrentGlyphField('advanceWidth', val, options),
    [updateCurrentGlyphField]
  );

  const handleUpdateLsb = useCallback(
    (val: number, options?: { skipHistory?: boolean }) =>
      updateCurrentGlyphField('lsb', val, options),
    [updateCurrentGlyphField]
  );

  const patchCurrentGlyphWithFields = useCallback(
    (patchFn: (prevGlyph: GlyphData) => GlyphData, options?: { skipHistory?: boolean }) => {
      if (checkIsLockedAndNotify()) return;
      if (!options?.skipHistory) {
        commitHistory();
      }
      if (effectiveActiveIvsKey) {
        const currentVariant = projectRef.current.ivsVariants?.[effectiveActiveIvsKey];
        if (!currentVariant) return;
        const latest =
          currentGlyphRef.current.name === currentVariant.glyph.name &&
          currentGlyphRef.current.unicode === currentVariant.baseUnicode
            ? currentGlyphRef.current
            : currentVariant.glyph;
        currentGlyphRef.current = patchFn(latest);
        withProjectDirtyHint({ ivsKeys: [effectiveActiveIvsKey] }, () => {
          setProject((prev) => {
            const existingVariant = prev.ivsVariants?.[effectiveActiveIvsKey];
            if (!existingVariant) return prev;
            return {
              ...prev,
              ivsVariants: {
                ...prev.ivsVariants,
                [effectiveActiveIvsKey]: {
                  ...existingVariant,
                  glyph: patchFn(existingVariant.glyph),
                  updatedAt: Date.now(),
                },
              },
              updatedAt: Date.now(),
            };
          });
        });
        return;
      }

      const latest =
        currentGlyphRef.current.unicode === selectedUnicode
          ? currentGlyphRef.current
          : projectRef.current.glyphs[selectedUnicode] || currentGlyphRef.current;
      currentGlyphRef.current = patchFn(latest);
      withProjectDirtyHint({ unicodes: [selectedUnicode] }, () => {
        setProject((prev) => {
          const existing =
            prev.glyphs[selectedUnicode] ||
            createDefaultGlyphData(selectedUnicode, selectedChar, prev.metadata?.unitsPerEm, true);
          return {
            ...prev,
            glyphs: {
              ...prev.glyphs,
              [selectedUnicode]: patchFn(existing),
            },
            updatedAt: Date.now(),
          };
        });
      });
    },
    [checkIsLockedAndNotify, commitHistory, effectiveActiveIvsKey, projectRef, currentGlyphRef, selectedUnicode, selectedChar, setProject]
  );

  const handleUpdateVerticalMetrics = useCallback(
    (patch: VerticalMetricsPatch, options?: { skipHistory?: boolean }) => {
      patchCurrentGlyphWithFields((prevGlyph) => applyVerticalMetricsPatch(prevGlyph, patch), options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateAnchors = useCallback(
    (anchors: GlyphAnchor[], options?: { skipHistory?: boolean }) => {
      patchCurrentGlyphWithFields((prevGlyph) => applyAnchorsPatch(prevGlyph, anchors), options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateDraftLayers = useCallback(
    (draftLayers: DraftLayer[], options?: { skipHistory?: boolean }) => {
      patchCurrentGlyphWithFields((prevGlyph) => applyDraftLayersPatch(prevGlyph, draftLayers), options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateGlyphMeta = useCallback(
    (
      patch: { status?: GlyphStatus; colorLabel?: GlyphColorLabel | null; notes?: string; tags?: string[] },
      options?: { skipHistory?: boolean }
    ) => {
      patchCurrentGlyphWithFields((prevGlyph) => applyGlyphMetaPatch(prevGlyph, patch), options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateContoursAndLsb = useCallback(
    (newContours: PathContour[], newLsb: number, options?: ContourUpdateOptions) => {
      if (checkIsLockedAndNotify()) return;
      if (!options?.skipHistory) {
        commitHistory();
      }

      const resolveNextRefs = (prevGlyph: GlyphData): GlyphComponentRef[] | undefined =>
        resolveNextComponentRefs(prevGlyph, newContours, options);

      const applyPatch = (target: GlyphData, nextRefs: GlyphComponentRef[] | undefined): GlyphData =>
        applyGlyphContoursAndLsbUpdate(target, newContours, newLsb, nextRefs);

      if (effectiveActiveIvsKey) {
        const currentVariant = projectRef.current.ivsVariants?.[effectiveActiveIvsKey];
        if (!currentVariant) return;
        const latest =
          currentGlyphRef.current.name === currentVariant.glyph.name &&
          currentGlyphRef.current.unicode === currentVariant.baseUnicode
            ? currentGlyphRef.current
            : currentVariant.glyph;
        const nextRefs = resolveNextRefs(latest);
        if (
          latest.contours !== newContours ||
          latest.lsb !== newLsb ||
          nextRefs !== latest.componentRefs
        ) {
          currentGlyphRef.current = applyPatch(latest, nextRefs);
        }
        withProjectDirtyHint({ ivsKeys: [effectiveActiveIvsKey] }, () => {
          setProject((prev) => {
            const existingVariant = prev.ivsVariants?.[effectiveActiveIvsKey];
            if (!existingVariant) return prev;
            const variantNextRefs = resolveNextRefs(existingVariant.glyph);
            const clearsStalePixel =
              Boolean(existingVariant.glyph.pixelData) || Boolean(existingVariant.glyph.vectorContoursBackup);
            if (
              existingVariant.glyph.contours === newContours &&
              existingVariant.glyph.lsb === newLsb &&
              variantNextRefs === existingVariant.glyph.componentRefs &&
              !clearsStalePixel
            ) {
              return prev;
            }
            const nextPixelSettings =
              clearsStalePixel &&
              prev.pixelFontSettings?.isPixelFontProject &&
              countFilledPixelGlyphs(prev, { ivsKey: effectiveActiveIvsKey }) === 0
                ? { ...prev.pixelFontSettings, isPixelFontProject: false }
                : prev.pixelFontSettings;
            return {
              ...prev,
              ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
              ivsVariants: {
                ...prev.ivsVariants,
                [effectiveActiveIvsKey]: {
                  ...existingVariant,
                  glyph: applyPatch(existingVariant.glyph, variantNextRefs),
                  updatedAt: Date.now(),
                },
              },
              updatedAt: Date.now(),
            };
          });
        });
        return;
      }

      const latest =
        currentGlyphRef.current.unicode === selectedUnicode
          ? currentGlyphRef.current
          : projectRef.current.glyphs[selectedUnicode] || currentGlyphRef.current;
      const nextRefs = resolveNextRefs(latest);
      if (
        latest.contours !== newContours ||
        latest.lsb !== newLsb ||
        nextRefs !== latest.componentRefs
      ) {
        currentGlyphRef.current = applyPatch(latest, nextRefs);
      }
      withProjectDirtyHint({ unicodes: [selectedUnicode] }, () => {
        setProject((prev) => {
          const existing =
            prev.glyphs[selectedUnicode] ||
            createDefaultGlyphData(selectedUnicode, selectedChar, prev.metadata?.unitsPerEm, true);
          const glyphNextRefs = resolveNextRefs(existing);
          const clearsStalePixel =
            Boolean(existing.pixelData) || Boolean(existing.vectorContoursBackup);
          if (
            existing.contours === newContours &&
            existing.lsb === newLsb &&
            glyphNextRefs === existing.componentRefs &&
            !clearsStalePixel
          ) {
            return prev;
          }
          const nextPixelSettings =
            clearsStalePixel &&
            prev.pixelFontSettings?.isPixelFontProject &&
            countFilledPixelGlyphs(prev, { unicode: selectedUnicode }) === 0
              ? { ...prev.pixelFontSettings, isPixelFontProject: false }
              : prev.pixelFontSettings;
          return {
            ...prev,
            ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
            glyphs: {
              ...prev.glyphs,
              [selectedUnicode]: applyPatch(existing, glyphNextRefs),
            },
            updatedAt: Date.now(),
          };
        });
      });

      if (!options?.preserveComponentRefs) {
        scheduleParentGlyphPropagation(selectedUnicode, selectedChar);
      }
    },
    [
      effectiveActiveIvsKey,
      checkIsLockedAndNotify,
      projectRef,
      currentGlyphRef,
      selectedUnicode,
      selectedChar,
      commitHistory,
      setProject,
      scheduleParentGlyphPropagation,
    ]
  );

  return {
    isGlyphLocked,
    handleToggleLockGlyph,
    handleUpdateContours,
    handleUpdateAdvanceWidth,
    handleUpdateLsb,
    handleUpdateContoursAndLsb,
    handleUpdateVerticalMetrics,
    handleUpdateAnchors,
    handleUpdateDraftLayers,
    handleUpdateGlyphMeta,
  };
}
