import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { FontProject } from '../../../types';
import {
  createDefaultTestPreviewPersistedState,
  type TestPreviewPersistedState,
} from '../persistedState';

// A single field of the lifted state. When no lifted state is supplied the
// field falls back to local useState, so the hook also works standalone.
function usePersistedField<S extends object, K extends keyof S>(
  persistedValue: S | undefined,
  persistedOnChange: React.Dispatch<React.SetStateAction<S>> | undefined,
  key: K,
  initial: S[K]
): [S[K], React.Dispatch<React.SetStateAction<S[K]>>] {
  const [internal, setInternal] = useState<S[K]>(initial);
  const setPersisted = useCallback(
    (action: React.SetStateAction<S[K]>) => {
      persistedOnChange?.((prev) => {
        const currentVal = prev[key] ?? initial;
        return {
          ...prev,
          [key]:
            typeof action === 'function'
              ? (action as (prevValue: S[K]) => S[K])(currentVal)
              : action,
        };
      });
    },
    [persistedOnChange, key, initial]
  );
  if (persistedValue === undefined || persistedOnChange === undefined) {
    return [internal, setInternal];
  }
  return [persistedValue[key] ?? initial, setPersisted];
}

export interface UseTestPreviewPersistedFieldsOptions {
  project: FontProject;
  persistedState?: TestPreviewPersistedState;
  onPersistedStateChange?: React.Dispatch<React.SetStateAction<TestPreviewPersistedState>>;
}

export function useTestPreviewPersistedFields({
  project,
  persistedState,
  onPersistedStateChange,
}: UseTestPreviewPersistedFieldsOptions) {
  const persistedDefaults = useMemo(() => createDefaultTestPreviewPersistedState(), []);

  const [testText, setTestText] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'testText',
    persistedDefaults.testText
  );
  const [writingMode, setWritingMode] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'writingMode',
    persistedDefaults.writingMode
  );
  const [fontSize, setFontSize] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'fontSize',
    persistedDefaults.fontSize
  );
  const [lineHeight, setLineHeight] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'lineHeight',
    persistedDefaults.lineHeight
  );
  const [letterSpacing, setLetterSpacing] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'letterSpacing',
    persistedDefaults.letterSpacing
  ); // in em
  const [textAlign, setTextAlign] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'textAlign',
    persistedDefaults.textAlign
  );
  const [useTsume, setUseTsume] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'useTsume',
    persistedDefaults.useTsume
  ); // OpenType palt / proportional
  const [showSpaceMarkers, setShowSpaceMarkers] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'showSpaceMarkers',
    persistedDefaults.showSpaceMarkers
  ); // Highlight 全角/半角空白
  const [showGenkoGrid, setShowGenkoGrid] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'showGenkoGrid',
    persistedDefaults.showGenkoGrid
  ); // 原稿用紙マス目
  const [showCharBoxes, setShowCharBoxes] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'showCharBoxes',
    persistedDefaults.showCharBoxes
  ); // 仮想ボディ枠 (1em)
  const [showNotebookGuides, setShowNotebookGuides] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'showNotebookGuides',
    persistedDefaults.showNotebookGuides
  ); // ノート風ガイド罫線 (ベースライン・中心軸・高さ上限下限)
  const [autoBalanceMargins, setAutoBalanceMargins] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'autoBalanceMargins',
    persistedDefaults.autoBalanceMargins
  ); // デフォルト: ガイド枠の手書き位置優先 (1:1描画位置)
  const [fontScaleMultiplier, setFontScaleMultiplier] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'fontScaleMultiplier',
    persistedDefaults.fontScaleMultiplier
  ); // 1.0x (原寸キャンバス通り) or 1.35x (拡大)
  const [isWaterfall, setIsWaterfall] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'isWaterfall',
    persistedDefaults.isWaterfall
  );
  // Shaped-text display mode (M30): one text node per line so kerning and
  // ligatures shape across characters. Persisted so switching to Mojikumi
  // Studio and back keeps the setting.
  const [isShapedText, setIsShapedText] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'isShapedText',
    persistedDefaults.isShapedText
  );
  const [showRuby, setShowRuby] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'showRuby',
    persistedDefaults.showRuby
  );
  const [rubyScale, setRubyScale] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'rubyScale',
    persistedDefaults.rubyScale
  );
  const [enableMixedFont, setEnableMixedFont] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'enableMixedFont',
    persistedDefaults.enableMixedFont
  );
  const [mixedLatinFontFamily, setMixedLatinFontFamily] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'mixedLatinFontFamily',
    persistedDefaults.mixedLatinFontFamily
  );
  const [mixedLatinScale, setMixedLatinScale] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'mixedLatinScale',
    persistedDefaults.mixedLatinScale
  );
  const [mixedLatinBaselineOffset, setMixedLatinBaselineOffset] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'mixedLatinBaselineOffset',
    persistedDefaults.mixedLatinBaselineOffset
  );

  // Selected character for quick coordinate/scale/aspect adjustment and main editor jump
  const [selectedCharInfo, setSelectedCharInfo] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'selectedCharInfo',
    persistedDefaults.selectedCharInfo
  );
  const [adjustDx, setAdjustDx] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'adjustDx',
    persistedDefaults.adjustDx
  );
  const [adjustDy, setAdjustDy] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'adjustDy',
    persistedDefaults.adjustDy
  );
  const [adjustScaleX, setAdjustScaleX] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'adjustScaleX',
    persistedDefaults.adjustScaleX
  );
  const [adjustScaleY, setAdjustScaleY] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'adjustScaleY',
    persistedDefaults.adjustScaleY
  );
  const [isAspectLocked, setIsAspectLocked] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'isAspectLocked',
    persistedDefaults.isAspectLocked
  );

  // Open by default (L8) so the outline is visible without an extra
  // click. Persisted through usePersistedField: a saved setting wins
  // over this default.
  const [showLivePreviewBox, setShowLivePreviewBox] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'showLivePreviewBox',
    persistedDefaults.showLivePreviewBox
  );

  // Unsaved per-character adjust drafts (M3). Switching characters used
  // to reset the offsets to zero with no warning, discarding unsaved
  // work. The draft for each character is kept in this ref and synced into
  // persistedState.adjustDrafts when lifted state is provided, so switching
  // to Mojikumi Studio and back also preserves drafts for other characters.
  const adjustDraftsRef = useRef(
    new Map<number, { dx: number; dy: number; scaleX: number; scaleY: number }>(
      Object.entries(persistedState?.adjustDrafts || {}).map(([k, v]) => [Number(k), v])
    )
  );

  // Select a character for adjustment, preserving the current character's
  // unsaved draft and restoring the new character's draft (or defaults
  // when it has none). Passing null deselects and still keeps the draft.
  const selectCharForAdjust = (
    info: { char: string; unicode: number; lineIndex: number; charIndex: number } | null
  ) => {
    if (selectedCharInfo) {
      const draft = {
        dx: adjustDx,
        dy: adjustDy,
        scaleX: adjustScaleX,
        scaleY: adjustScaleY,
      };
      adjustDraftsRef.current.set(selectedCharInfo.unicode, draft);
      if (onPersistedStateChange) {
        const savedUnicode = selectedCharInfo.unicode;
        onPersistedStateChange((prev) => ({
          ...prev,
          adjustDrafts: {
            ...(prev.adjustDrafts || {}),
            [savedUnicode]: draft,
          },
        }));
      }
    }
    setSelectedCharInfo(info);
    if (info) {
      const draft =
        adjustDraftsRef.current.get(info.unicode) ?? persistedState?.adjustDrafts?.[info.unicode];
      if (draft) {
        setAdjustDx(draft.dx);
        setAdjustDy(draft.dy);
        setAdjustScaleX(draft.scaleX);
        setAdjustScaleY(draft.scaleY);
      } else {
        setAdjustDx(0);
        setAdjustDy(0);
        setAdjustScaleX(100);
        setAdjustScaleY(100);
      }
    }
  };

  const clearAdjustDraft = (unicode: number) => {
    adjustDraftsRef.current.delete(unicode);
    if (onPersistedStateChange) {
      onPersistedStateChange((prev) => {
        if (!prev.adjustDrafts || !(unicode in prev.adjustDrafts)) return prev;
        const nextDrafts = { ...prev.adjustDrafts };
        delete nextDrafts[unicode];
        return { ...prev, adjustDrafts: nextDrafts };
      });
    }
  };

  // Unicodes that have existed in the project while this hook was
  // mounted (L10). The modal unmounts when it closes, so a ref alone
  // would forget them; the list is also kept in the persisted state,
  // which survives closing and reopening the modal. It only grows with
  // unicodes actually seen in project.glyphs, and AppModalsHost resets
  // the persisted state when a different project is opened.
  const seenGlyphUnicodesRef = useRef(new Set<number>());
  useEffect(() => {
    const current = Object.keys(project.glyphs || {}).map(Number);
    for (const u of current) seenGlyphUnicodesRef.current.add(u);
    if (onPersistedStateChange) {
      onPersistedStateChange((prev) => {
        const known = prev.knownGlyphUnicodes ?? [];
        const next = [...known];
        let added = false;
        for (const u of current) {
          if (!next.includes(u)) {
            next.push(u);
            added = true;
          }
        }
        return added ? { ...prev, knownGlyphUnicodes: next } : prev;
      });
    }
  }, [project.glyphs, onPersistedStateChange]);

  // True when the selected character used to exist in the project but
  // its glyph is gone now (L10). A character that never had a glyph is
  // not in the seen set, so it still shows as an uncreated glyph.
  const isSelectedGlyphDeleted = Boolean(
    selectedCharInfo &&
      !project.glyphs[selectedCharInfo.unicode] &&
      ((persistedState?.knownGlyphUnicodes ?? []).includes(selectedCharInfo.unicode) ||
        seenGlyphUnicodesRef.current.has(selectedCharInfo.unicode))
  );

  return {
    testText,
    setTestText,
    writingMode,
    setWritingMode,
    fontSize,
    setFontSize,
    lineHeight,
    setLineHeight,
    letterSpacing,
    setLetterSpacing,
    textAlign,
    setTextAlign,
    useTsume,
    setUseTsume,
    showSpaceMarkers,
    setShowSpaceMarkers,
    showGenkoGrid,
    setShowGenkoGrid,
    showCharBoxes,
    setShowCharBoxes,
    showNotebookGuides,
    setShowNotebookGuides,
    autoBalanceMargins,
    setAutoBalanceMargins,
    fontScaleMultiplier,
    setFontScaleMultiplier,
    isWaterfall,
    setIsWaterfall,
    isShapedText,
    setIsShapedText,
    showRuby,
    setShowRuby,
    rubyScale,
    setRubyScale,
    enableMixedFont,
    setEnableMixedFont,
    mixedLatinFontFamily,
    setMixedLatinFontFamily,
    mixedLatinScale,
    setMixedLatinScale,
    mixedLatinBaselineOffset,
    setMixedLatinBaselineOffset,
    selectedCharInfo,
    isSelectedGlyphDeleted,
    setSelectedCharInfo,
    selectCharForAdjust,
    clearAdjustDraft,
    adjustDx,
    setAdjustDx,
    adjustDy,
    setAdjustDy,
    adjustScaleX,
    setAdjustScaleX,
    adjustScaleY,
    setAdjustScaleY,
    isAspectLocked,
    setIsAspectLocked,
    showLivePreviewBox,
    setShowLivePreviewBox,
  };
}
