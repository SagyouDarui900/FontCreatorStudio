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
import { detachModifiedComponentRefs } from '../utils/componentRefs';
import { countFilledPixelGlyphs } from '../utils/glyphCompletion';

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
        const existing = prev.glyphs[selectedUnicode] || {
          unicode: selectedUnicode,
          char: selectedChar,
          name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: prev.metadata?.unitsPerEm || 1000,
          lsb: 50,
          contours: [],
        };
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

      const resolveNextRefs = (prevGlyph: GlyphData): GlyphComponentRef[] | undefined => {
        if (field !== 'contours') return prevGlyph.componentRefs;
        if (options?.componentRefs !== undefined) {
          return options.componentRefs.length > 0 ? options.componentRefs : undefined;
        }
        if (options?.preserveComponentRefs) {
          return prevGlyph.componentRefs;
        }
        if (prevGlyph.componentRefs && prevGlyph.componentRefs.length > 0) {
          return detachModifiedComponentRefs(
            prevGlyph.contours || [],
            (value as PathContour[]) || [],
            prevGlyph.componentRefs
          ).componentRefs;
        }
        return prevGlyph.componentRefs;
      };

      const applyGlyphPatch = (target: GlyphData, nextRefs: GlyphComponentRef[] | undefined): GlyphData => {
        const next: GlyphData = {
          ...target,
          [field]: value,
          modified: true,
        };
        if (field === 'contours') {
          if (nextRefs && nextRefs.length > 0) {
            next.componentRefs = nextRefs;
          } else {
            delete next.componentRefs;
          }
          delete next.pixelData;
          delete next.vectorContoursBackup;
        }
        return next;
      };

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
          const existing = prev.glyphs[selectedUnicode] || {
            unicode: selectedUnicode,
            char: selectedChar,
            name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
            advanceWidth: prev.metadata?.unitsPerEm || 1000,
            lsb: 50,
            contours: [],
            modified: false,
          };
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
          const existing = prev.glyphs[selectedUnicode] || {
            unicode: selectedUnicode,
            char: selectedChar,
            name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
            advanceWidth: prev.metadata?.unitsPerEm || 1000,
            lsb: 50,
            contours: [],
            modified: false,
          };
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
      patchCurrentGlyphWithFields((prevGlyph) => {
        const next: GlyphData = { ...prevGlyph, modified: true };
        if ('vertAdvanceHeight' in patch) {
          if (typeof patch.vertAdvanceHeight === 'number' && Number.isFinite(patch.vertAdvanceHeight) && patch.vertAdvanceHeight > 0) {
            next.vertAdvanceHeight = Math.round(patch.vertAdvanceHeight);
          } else {
            delete next.vertAdvanceHeight;
          }
        }
        if ('vertTopSideBearing' in patch) {
          if (typeof patch.vertTopSideBearing === 'number' && Number.isFinite(patch.vertTopSideBearing)) {
            next.vertTopSideBearing = Math.round(patch.vertTopSideBearing);
          } else {
            delete next.vertTopSideBearing;
          }
        }
        if ('vertOriginY' in patch) {
          if (typeof patch.vertOriginY === 'number' && Number.isFinite(patch.vertOriginY)) {
            next.vertOriginY = Math.round(patch.vertOriginY);
          } else {
            delete next.vertOriginY;
          }
        }
        return next;
      }, options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateAnchors = useCallback(
    (anchors: GlyphAnchor[], options?: { skipHistory?: boolean }) => {
      patchCurrentGlyphWithFields((prevGlyph) => {
        const next: GlyphData = { ...prevGlyph, modified: true };
        if (anchors.length > 0) {
          next.anchors = anchors;
        } else {
          delete next.anchors;
        }
        return next;
      }, options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateDraftLayers = useCallback(
    (draftLayers: DraftLayer[], options?: { skipHistory?: boolean }) => {
      patchCurrentGlyphWithFields((prevGlyph) => {
        const next: GlyphData = { ...prevGlyph, modified: true };
        if (draftLayers.length > 0) {
          next.draftLayers = draftLayers;
        } else {
          delete next.draftLayers;
        }
        return next;
      }, options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateGlyphMeta = useCallback(
    (
      patch: { status?: GlyphStatus; colorLabel?: GlyphColorLabel | null; notes?: string; tags?: string[] },
      options?: { skipHistory?: boolean }
    ) => {
      patchCurrentGlyphWithFields((prevGlyph) => {
        const next: GlyphData = { ...prevGlyph, modified: true };
        if ('status' in patch) {
          if (patch.status) {
            next.status = patch.status;
          } else {
            delete next.status;
          }
        }
        if ('colorLabel' in patch) {
          if (patch.colorLabel) {
            next.colorLabel = patch.colorLabel;
          } else {
            delete next.colorLabel;
          }
        }
        if ('notes' in patch) {
          const trimmed = typeof patch.notes === 'string' ? patch.notes.slice(0, 2000) : '';
          if (trimmed.length > 0) {
            next.notes = trimmed;
          } else {
            delete next.notes;
          }
        }
        if ('tags' in patch) {
          const cleaned = Array.isArray(patch.tags)
            ? Array.from(
                new Set(
                  patch.tags
                    .map((t) => (typeof t === 'string' ? t.trim().slice(0, 24) : ''))
                    .filter((t) => t.length > 0)
                )
              ).slice(0, 20)
            : [];
          if (cleaned.length > 0) {
            next.tags = cleaned;
          } else {
            delete next.tags;
          }
        }
        return next;
      }, options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateContoursAndLsb = useCallback(
    (newContours: PathContour[], newLsb: number, options?: ContourUpdateOptions) => {
      if (checkIsLockedAndNotify()) return;
      if (!options?.skipHistory) {
        commitHistory();
      }

      const resolveNextRefs = (prevGlyph: GlyphData): GlyphComponentRef[] | undefined => {
        if (options?.componentRefs !== undefined) {
          return options.componentRefs.length > 0 ? options.componentRefs : undefined;
        }
        if (options?.preserveComponentRefs) {
          return prevGlyph.componentRefs;
        }
        if (prevGlyph.componentRefs && prevGlyph.componentRefs.length > 0) {
          return detachModifiedComponentRefs(
            prevGlyph.contours || [],
            newContours || [],
            prevGlyph.componentRefs
          ).componentRefs;
        }
        return prevGlyph.componentRefs;
      };

      const applyPatch = (target: GlyphData, nextRefs: GlyphComponentRef[] | undefined): GlyphData => {
        const next: GlyphData = {
          ...target,
          contours: newContours,
          lsb: newLsb,
          modified: true,
        };
        if (nextRefs && nextRefs.length > 0) {
          next.componentRefs = nextRefs;
        } else {
          delete next.componentRefs;
        }
        delete next.pixelData;
        delete next.vectorContoursBackup;
        return next;
      };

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
          const existing = prev.glyphs[selectedUnicode] || {
            unicode: selectedUnicode,
            char: selectedChar,
            name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
            advanceWidth: prev.metadata?.unitsPerEm || 1000,
            lsb: 50,
            contours: [],
            modified: false,
          };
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
