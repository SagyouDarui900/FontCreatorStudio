import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { FontProject, GlyphData, PathContour } from '../../../types';
import { compileFont, balanceProjectGlyphMargins, validateFontProject, stripInvalidPixelData } from '../../../utils/font';
import { createPreviewFontHandle } from '../../../utils/font/previewFontLoader';
import { DEFAULT_ASCENDER, DEFAULT_DESCENDER, DEFAULT_UPM } from '../../../utils/font/constants';
import { pixelGridToContours, normalizePixelGrid } from '../../../utils/pixelFontUtils';
import { getContoursBoundingBox } from '../../../utils/path';
import { commitChangedGlyphHistory } from '../../../utils/historyHelper';
import { isLightTheme } from '../../../utils/theme';
import { isEffectivePixelFontProject } from '../../../utils/glyphCompletion';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../../workers/fontWorkerClient';
import { TestPreviewModalProps } from '../types';
import { transformGlyphContours } from '../previewUtils';
import { useIsTopModal } from '../../modals/ModalStackFrame';
// Persisted editing state lives in ./persistedState (no heavy imports) so
// AppModalsHost can hold it without pulling this hook's compileFont
// dependency into the startup bundle. Re-exported here for existing users.
import {
  createDefaultTestPreviewPersistedState,
  type TestPreviewPersistedState,
} from '../persistedState';
export { createDefaultTestPreviewPersistedState, type TestPreviewPersistedState };
import {
  ADJUST_OFFSET_MAX,
  ADJUST_OFFSET_MIN,
  ADJUST_SCALE_MAX,
  ADJUST_SCALE_MIN,
  GLYPH_MARGIN_BALANCE_THRESHOLD,
  VERTICAL_DERIVATION_PAIRS,
  buildPreviewProject,
  clampAdjustOffset,
  clampAdjustScale,
  collectPreviewGlyphUnicodes,
  extractPreviewUnicodes,
  isEquivalentPreviewProject,
  isSameOpenTypeFeatures,
  resolvePreviewAdvanceWidth,
} from './previewProjectUtils';
export {
  ADJUST_OFFSET_MAX,
  ADJUST_OFFSET_MIN,
  ADJUST_SCALE_MAX,
  ADJUST_SCALE_MIN,
  GLYPH_MARGIN_BALANCE_THRESHOLD,
  VERTICAL_DERIVATION_PAIRS,
  buildPreviewProject,
  clampAdjustOffset,
  clampAdjustScale,
  collectPreviewGlyphUnicodes,
  extractPreviewUnicodes,
  isEquivalentPreviewProject,
  isSameOpenTypeFeatures,
  resolvePreviewAdvanceWidth,
};

// ---------------------------------------------------------------------------
// Preview-only compilation (review item 9).
//
// The compile effect used to depend on the whole `project`, so every edit —
// even moving one node of a glyph that never appears in the preview text —
// re-ran full validation + unionContours + winding normalization +
// opentype.js construction + FontFace loading for every glyph.
//
// The preview only ever renders `testText` (see PreviewCanvas: the only
// string rendered with the compiled font family is the test text, including
// waterfall mode). So the compiled font only needs the glyphs that can
// affect how that text is shaped:
//
// - the characters in the text itself;
// - vertical-writing derivations: compileFont derives a vertical-form glyph
//   from its horizontal source (and registers a `vert` substitution), so
//   when the text contains a derivation source or its vertical target, both
//   glyphs are needed. The pair table below mirrors the hardcoded
//   `verticalDerivations` in `src/utils/font/compilerCore.ts` — keep them
//   in sync. User-configured vertical substitutions are handled the same
//   way from `project.openTypeFeatures`;
// - ligature substitutes: when every input character of an enabled
//   ligature appears in the text, the substitute glyph must be present;
// - kerning: a kern pair only affects rendering when both glyphs are in
//   the text, so pairs touching other glyphs are dropped below. The same
//   holds for the palt-derived pairs compileFont generates internally:
//   they are built from the subset project, and a pair is only registered
//   when both glyphs exist in the compiled font.
//
// Anything else (metadata, unitsPerEm, ascender, pixel settings, palt /
// mojikumi config) is carried over unchanged into the subset project, so a
// project-wide settings change still recompiles — with the subset, not the
// whole project. A full compile is only kept when the subset would cover
// almost all glyphs (>= 80%), where subsetting saves nothing.
// ---------------------------------------------------------------------------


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

export function useTestPreviewState(
  props: TestPreviewModalProps & {
    persistedState?: TestPreviewPersistedState;
    onPersistedStateChange?: React.Dispatch<React.SetStateAction<TestPreviewPersistedState>>;
  }
) {
  const {
    isOpen,
    onClose,
    project,
    setProject,
    onSelectGlyphForEdit,
    commitHistory,
    theme,
    onShowToast,
    persistedState,
    onPersistedStateChange,
  } = props;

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
  // Pixel projects compile with scaleFactor fixed to 1.0 and
  // balanceSideBearings fixed to false (see the compile effect below),
  // so the two toggles must show that they are fixed instead of looking
  // active (M1).
  const isPixelProject = useMemo(() => isEffectivePixelFontProject(project), [project]);
  const [fontFamilyName, setFontFamilyName] = useState<string>('CustomTestFont');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  // Handle mouse wheel scrolling horizontally in vertical writing mode
  const handleVerticalWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (writingMode === 'vertical' && !isWaterfall) {
        const target = e.currentTarget;
        if (
          target.scrollWidth > target.clientWidth &&
          Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.1 &&
          e.deltaY !== 0
        ) {
          // Scroll leftward on wheel-down without inverting direction at scroll bounds
          target.scrollLeft -= e.deltaY;
        }
      }
    },
    [writingMode, isWaterfall]
  );

  // Variable Width & Collapsible Panel States (可変式UI)
  const [isSideAdjusterOpen, setIsSideAdjusterOpen] = useState<boolean>(true);
  const [leftSidebarWidth, setLeftSidebarWidth] = useState<number>(280);
  const [rightAdjusterWidth, setRightAdjusterWidth] = useState<number>(300);

  const mainContainerRef = useRef<HTMLDivElement>(null);
  const [isResizingLeft, setIsResizingLeft] = useState<boolean>(false);
  const [isResizingRight, setIsResizingRight] = useState<boolean>(false);
  // The move handlers must not depend on the state flags (L6): setState
  // is async, so a pointermove arriving before the re-render would read
  // the stale `false` and be dropped. The refs are set synchronously in
  // the pointerdown handlers; the state flags only drive rendering.
  const isResizingLeftRef = useRef<boolean>(false);
  const isResizingRightRef = useRef<boolean>(false);

  const handleLeftResizePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    isResizingLeftRef.current = true;
    setIsResizingLeft(true);
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleLeftResizePointerMove = (e: React.PointerEvent) => {
    if (!isResizingLeftRef.current || !mainContainerRef.current) return;
    const rect = mainContainerRef.current.getBoundingClientRect();
    const newWidth = Math.max(180, Math.min(480, e.clientX - rect.left));
    setLeftSidebarWidth(newWidth);
  };

  const handleLeftResizePointerUp = (e: React.PointerEvent) => {
    if (isResizingLeftRef.current) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      isResizingLeftRef.current = false;
      setIsResizingLeft(false);
    }
  };

  const handleRightResizePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    isResizingRightRef.current = true;
    setIsResizingRight(true);
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleRightResizePointerMove = (e: React.PointerEvent) => {
    if (!isResizingRightRef.current || !mainContainerRef.current) return;
    const rect = mainContainerRef.current.getBoundingClientRect();
    const newWidth = Math.max(200, Math.min(520, rect.right - e.clientX));
    setRightAdjusterWidth(newWidth);
  };

  const handleRightResizePointerUp = (e: React.PointerEvent) => {
    if (isResizingRightRef.current) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      isResizingRightRef.current = false;
      setIsResizingRight(false);
    }
  };

  // Floating / Docked adjustment panel state (default: docked as right sidebar)
  const [isDocked, setIsDocked] = useState<boolean>(true);
  const [floatingPos, setFloatingPos] = useState<{ x: number; y: number }>({ x: 720, y: 60 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ startX: number; startY: number; initialPosX: number; initialPosY: number } | null>(null);
  const previewFontHandleRef = useRef(createPreviewFontHandle('dynamic-preview-font-face'));
  const fontVersionRef = useRef<number>(0);
  const compileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compileAbortRef = useRef<AbortController | null>(null);

  // Clamp a floating-panel position into the main container (L5). The
  // panel is absolutely positioned inside the container, so its
  // coordinates are container-relative, not viewport-relative: clamping
  // against window.innerWidth / innerHeight put it outside the visible
  // area on narrow or centred modals.
  const clampFloatingPos = useCallback(
    (pos: { x: number; y: number }): { x: number; y: number } => {
      const container = mainContainerRef.current;
      const width = container?.clientWidth ?? window.innerWidth;
      const height = container?.clientHeight ?? window.innerHeight;
      const maxX = Math.max(8, width - rightAdjusterWidth - 8);
      const maxY = Math.max(8, height - 200);
      const x = Math.max(8, Math.min(maxX, pos.x));
      const y = Math.max(8, Math.min(maxY, pos.y));
      return x === pos.x && y === pos.y ? pos : { x, y };
    },
    [rightAdjusterWidth]
  );

  // When the panel is undocked, pull the initial position into the
  // container as well: the default { x: 720, y: 60 } can lie outside a
  // narrower container.
  useEffect(() => {
    if (isDocked) return;
    setFloatingPos((prev) => clampFloatingPos(prev));
  }, [isDocked, clampFloatingPos]);

  const handleDragStart = (e: React.PointerEvent) => {
    if (isDocked) return;
    e.preventDefault();
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    isDraggingRef.current = true;
    setIsDragging(true);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialPosX: floatingPos.x,
      initialPosY: floatingPos.y,
    };
  };

  const handleDragMove = (e: React.PointerEvent) => {
    if (!isDraggingRef.current || !dragStartRef.current || isDocked) return;
    const dx = e.clientX - dragStartRef.current.startX;
    const dy = e.clientY - dragStartRef.current.startY;
    setFloatingPos(
      clampFloatingPos({
        x: dragStartRef.current.initialPosX + dx,
        y: dragStartRef.current.initialPosY + dy,
      })
    );
  };

  const handleDragEnd = (e: React.PointerEvent) => {
    if (isDraggingRef.current) {
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      isDraggingRef.current = false;
      setIsDragging(false);
      dragStartRef.current = null;
    }
  };

  // Hovered glyph info for inspection
  const [hoveredGlyphInfo, setHoveredGlyphInfo] = useState<{
    char: string;
    unicode: number;
    adv: number;
    lsb: number;
    rsb: number;
    diff: number;
    zeroWidth: boolean;
  } | null>(null);
  // Layout mode: 'split' (side-by-side with full-height paper, recommended) or 'top' (classic stacked)
  const [layoutMode, setLayoutMode] = useState<'split' | 'top'>('split');
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isTopControlsCollapsed, setIsTopControlsCollapsed] = useState<boolean>(false);
  const [showHintBanner, setShowHintBanner] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'settings' | 'adjust' | 'preview'>('settings');
  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobileScreen(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isLight = isLightTheme(theme);
  const isTopModal = useIsTopModal();

  // Handle keyboard shortcuts (Escape to exit fullscreen / close, F for fullscreen, Z for Zen/collapse)
  useEffect(() => {
    if (!isOpen || !isTopModal) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      // Shortcuts must not fire while a form control has focus (L4):
      // typing in a select would otherwise toggle fullscreen / panels
      // with f / z, and Escape would close the modal while editing.
      // When a control is focused, Escape is left to the control itself
      // (e.g. closing the select dropdown).
      const activeEl = document.activeElement;
      const isFormControlFocused =
        activeEl instanceof HTMLElement &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable);

      if (e.key === 'Escape') {
        if (isFormControlFocused) return;
        if (isFullscreen) {
          e.preventDefault();
          setIsFullscreen(false);
        } else {
          e.preventDefault();
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isFormControlFocused && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      } else if ((e.key === 'z' || e.key === 'Z') && !isFormControlFocused && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (layoutMode === 'split') {
          setIsSidebarOpen((prev) => !prev);
        } else {
          setIsTopControlsCollapsed((prev) => !prev);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, layoutMode, onClose]);

  const cleanupActivePreviewFont = useCallback(() => {
    if (compileTimerRef.current) {
      clearTimeout(compileTimerRef.current);
      compileTimerRef.current = null;
    }
    compileAbortRef.current?.abort();
    compileAbortRef.current = null;
    previewFontHandleRef.current.release();
  }, []);

  // Cleanup font resources when modal closes. The compile error and the
  // family name of the removed preview font are reset too (L2), so a
  // stale error from the previous session is not shown until the next
  // compile (250ms debounce) succeeds.
  useEffect(() => {
    if (!isOpen) {
      cleanupActivePreviewFont();
      setErrorMsg(null);
      setFontFamilyName('CustomTestFont');
    }
  }, [isOpen, cleanupActivePreviewFont]);

  // Cleanup font resources on unmount
  useEffect(() => {
    return () => {
      cleanupActivePreviewFont();
    };
  }, [cleanupActivePreviewFont]);

  // Compile only the glyphs the preview text can show. The candidate is
  // rebuilt only when the project or the text changes (L11): it used to
  // be rebuilt on every render, so every slider drag re-scanned the text
  // and the kerning table. The state below still only adopts it when it
  // is not equivalent to the previous one, so the compile effect does
  // not re-run for edits to glyphs outside the preview text. (Adjusting
  // state during render is the documented React pattern for deriving
  // state from props.)
  const [previewProjectState, setPreviewProjectState] = useState(() => ({
    testText,
    preview: buildPreviewProject(project, testText),
  }));
  const previewProjectCandidate = useMemo(
    () => buildPreviewProject(project, testText),
    [project, testText]
  );
  if (
    previewProjectState.testText !== testText ||
    !isEquivalentPreviewProject(previewProjectState.preview, previewProjectCandidate)
  ) {
    setPreviewProjectState({ testText, preview: previewProjectCandidate });
  }
  const previewProject = previewProjectState.preview;

  // Compile font dynamically in a Web Worker (with sync fallback) and register via FontFace API
  useEffect(() => {
    if (!isOpen) {
      cleanupActivePreviewFont();
      return;
    }

    if (compileTimerRef.current) {
      clearTimeout(compileTimerRef.current);
    }

    const compileVersion = ++fontVersionRef.current;
    // Set when the effect is cleaned up (modal closed or deps changed) so a
    // FontFace load or worker compile that resolves afterwards is discarded
    // instead of leaking its blob URL and style tag.
    let cancelled = false;
    compileTimerRef.current = setTimeout(() => {
      compileTimerRef.current = null;
      compileAbortRef.current?.abort();
      const controller = new AbortController();
      compileAbortRef.current = controller;

      const isCancelled = () =>
        cancelled || controller.signal.aborted || compileVersion !== fontVersionRef.current;

      const handleCompileFailure = (err: unknown, pendingBlobUrl: string | null) => {
        if (pendingBlobUrl) {
          try {
            URL.revokeObjectURL(pendingBlobUrl);
          } catch {}
        }
        if (err instanceof WorkerCancelledError || isCancelled()) {
          return;
        }
        console.error('Error compiling test font:', err);
        cleanupActivePreviewFont();
        setErrorMsg(
          err instanceof Error && err.message
            ? err.message
            : 'フォントの生成中にエラーが発生しました。パスの構造を確認してください。'
        );
      };

      const applyCompiledBlob = (blobUrl: string) => {
        if (isCancelled()) {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {}
          return;
        }
        const newFontName = `CustomTestFont_v${compileVersion}_${Date.now()}`;
        void previewFontHandleRef.current
          .loadFromBlobUrl(blobUrl, newFontName, isCancelled, {
            format: 'opentype',
            onApplied: () => {
              setFontFamilyName(newFontName);
              setErrorMsg(null);
            },
          })
          .catch(() => {
            if (!isCancelled()) {
              cleanupActivePreviewFont();
              setErrorMsg('プレビュー用フォントの読み込みに失敗しました。');
            }
          });
      };

      const compileOptions = {
        scaleFactor: isPixelProject ? 1.0 : fontScaleMultiplier,
        balanceSideBearings: isPixelProject ? false : autoBalanceMargins,
        mergeOverlaps: isPixelProject ? false : true,
        normalizeWinding: true,
      };

      if (isWebWorkerSupported()) {
        void (async () => {
          let pendingBlobUrl: string | null = null;
          try {
            const previewProjectCleaned = stripInvalidPixelData(previewProject).project;
            const validation = validateFontProject(previewProjectCleaned);
            if (!validation.valid) {
              throw new Error(`フォントの検証に失敗しました: ${validation.errors.join(' / ')}`);
            }
            const compiled = await runFontWorkerTask(
              'compilePreview',
              {
                project: previewProjectCleaned,
                options: {
                  ...compileOptions,
                  format: 'otf',
                  skipBlobUrl: true,
                },
              },
              { signal: controller.signal }
            );
            if (isCancelled()) return;
            pendingBlobUrl = URL.createObjectURL(new Blob([compiled.buffer], { type: 'font/otf' }));
            applyCompiledBlob(pendingBlobUrl);
          } catch (err) {
            handleCompileFailure(err, pendingBlobUrl);
          } finally {
            if (compileAbortRef.current === controller) {
              compileAbortRef.current = null;
            }
          }
        })();
      } else {
        let pendingBlobUrl: string | null = null;
        try {
          const previewProjectCleaned = stripInvalidPixelData(previewProject).project;
          const validation = validateFontProject(previewProjectCleaned);
          if (!validation.valid) {
            throw new Error(`フォントの検証に失敗しました: ${validation.errors.join(' / ')}`);
          }
          const { blobUrl } = compileFont(previewProjectCleaned, compileOptions);
          pendingBlobUrl = blobUrl;
          applyCompiledBlob(blobUrl);
        } catch (err) {
          handleCompileFailure(err, pendingBlobUrl);
        } finally {
          if (compileAbortRef.current === controller) {
            compileAbortRef.current = null;
          }
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      if (compileTimerRef.current) {
        clearTimeout(compileTimerRef.current);
        compileTimerRef.current = null;
      }
      compileAbortRef.current?.abort();
      compileAbortRef.current = null;
    };
  }, [isOpen, previewProject, isPixelProject, autoBalanceMargins, fontScaleMultiplier, cleanupActivePreviewFont]);

  // Per-glyph cache for the pixel-grid -> contour conversion (M13).
  // resolveGlyphPreviewContours used to rebuild the contours on every
  // call, so a repeated character in the preview text paid the conversion
  // once per occurrence per render. The entry is valid only while the
  // glyph object and every conversion input (UPM, ascender, descender,
  // advance width, dot shape, merge setting) are unchanged; a glyph edit
  // replaces the glyph object, so the entry is dropped.
  const previewContoursCacheRef = useRef(
    new Map<number, { glyph: GlyphData; sig: string; contours: PathContour[] }>()
  );

  // Derive effective contours including pixel-only glyphs for metrics & preview
  const resolveGlyphPreviewContours = useCallback(
    (g: GlyphData | undefined | null): PathContour[] => {
      if (!g) return [];
      if (g.contours && g.contours.length > 0) return g.contours;
      if (g.pixelData?.data && g.pixelData.width && g.pixelData.height) {
        const pGrid = normalizePixelGrid(g.pixelData.data);
        if (pGrid.some((v) => v === 1)) {
          const upm = project.metadata.unitsPerEm || DEFAULT_UPM;
          const advWidth = resolvePreviewAdvanceWidth(g, upm);
          const dotShape = g.pixelData.shape || project.pixelFontSettings?.dotShape || 'square';
          const mergeContours = project.pixelFontSettings?.mergeContours !== false;
          const sig = [
            upm,
            project.metadata.ascender || DEFAULT_ASCENDER,
            project.metadata.descender || DEFAULT_DESCENDER,
            advWidth,
            dotShape,
            mergeContours,
          ].join('|');
          const cached = previewContoursCacheRef.current.get(g.unicode);
          if (cached && cached.glyph === g && cached.sig === sig) {
            return cached.contours;
          }
          const contours = pixelGridToContours(
            pGrid,
            g.pixelData.width,
            g.pixelData.height,
            upm,
            project.metadata.ascender || DEFAULT_ASCENDER,
            project.metadata.descender || DEFAULT_DESCENDER,
            advWidth,
            dotShape,
            mergeContours
          );
          previewContoursCacheRef.current.set(g.unicode, { glyph: g, sig, contours });
          return contours;
        }
      }
      return [];
    },
    [project.metadata.unitsPerEm, project.metadata.ascender, project.metadata.descender, project.pixelFontSettings?.dotShape, project.pixelFontSettings?.mergeContours]
  );

  // Handle batch centering all glyphs in project
  const handleBatchCenterAll = () => {
    if (!setProject) return;
    const { project: updatedProj, modifiedCount } = balanceProjectGlyphMargins(project);
    if (modifiedCount === 0) {
      onShowToast?.('整列が必要な文字はありませんでした', 'info');
      return;
    }
    // Register history for every glyph the batch changed before
    // applying, so each one can be undone individually.
    commitChangedGlyphHistory(project, updatedProj, (unicode) => commitHistory?.(unicode));
    setProject(updatedProj);
    if (onShowToast) {
      onShowToast(`${modifiedCount} 文字の左右余白を中央に整列しました`, 'success');
    }
  };

  // Per-character cache for glyph metrics (M13). getGlyphMetric is called
  // once per displayed character per render (PreviewCanvas renderedText),
  // and each call recomputed the bounding box. The entry is valid only
  // while the glyph object and the UPM are unchanged; null results (no
  // glyph or no contours) are cached too.
  const glyphMetricCacheRef = useRef(
    new Map<
      string,
      {
        glyph: GlyphData | undefined;
        upm: number;
        metric: { char: string; unicode: number; adv: number; lsb: number; rsb: number; diff: number; zeroWidth: boolean } | null;
      }
    >()
  );

  // Helper to get glyph metric info (L39).
  // (1) A negative advanceWidth falls back to the default, matching the
  // compiler. (2) A glyph with contours but a zero-width bounding box
  // (e.g. a vertical line only) still returns a metric instead of null,
  // so it is not shown as uncreated; `zeroWidth` keeps it visually
  // distinct in PreviewCanvas. (3) The values are computed from the
  // pre-scale, pre-centering outlines: the compiler scales (default
  // 1.35x, clamped per glyph) and optionally balances the margins, which
  // this preview cannot reproduce exactly, so PreviewCanvas labels the
  // numbers as pre-scale values when a transform is active.
  const getGlyphMetric = useCallback(
    (char: string) => {
      const code = char.codePointAt(0) ?? 0;
      const g = project.glyphs[code];
      const upm = project.metadata.unitsPerEm || DEFAULT_UPM;
      const cached = glyphMetricCacheRef.current.get(char);
      if (cached && cached.glyph === g && cached.upm === upm) {
        return cached.metric;
      }
      const contours = resolveGlyphPreviewContours(g);
      if (!g || contours.length === 0) {
        glyphMetricCacheRef.current.set(char, { glyph: g, upm, metric: null });
        return null;
      }
      const bbox = getContoursBoundingBox(contours);
      const adv = resolvePreviewAdvanceWidth(g, upm);
      const lsb = Math.round(bbox.minX);
      const rsb = Math.round(adv - bbox.maxX);
      const diff = lsb - rsb;
      const metric = { char, unicode: code, adv, lsb, rsb, diff, zeroWidth: bbox.width <= 0 };
      glyphMetricCacheRef.current.set(char, { glyph: g, upm, metric });
      return metric;
    },
    [project.glyphs, project.metadata.unitsPerEm, resolveGlyphPreviewContours]
  );

  // Apply vector transform directly to glyph contour in project
  const handleApplyTransformToGlyph = () => {
    if (!selectedCharInfo || !setProject) return;
    const unicode = selectedCharInfo.unicode;
    const g = project.glyphs[unicode];
    if (!g) {
      onShowToast?.(`「${selectedCharInfo.char}」のグリフデータが見つかりません`, 'info');
      return;
    }
    if (g.locked) {
      onShowToast?.(`「${selectedCharInfo.char}」はロックされているため変更できません`, 'error');
      return;
    }
    if (!g.contours || g.contours.length === 0) {
      const isPixelOnly = Boolean(g.pixelData?.data && g.pixelData.data.some((p) => p === 1));
      onShowToast?.(
        isPixelOnly
          ? `「${selectedCharInfo.char}」はドット絵グリフのためドットスタジオまたはメイン編集で調整してください`
          : `「${selectedCharInfo.char}」の輪郭データが見つかりません`,
        'info'
      );
      return;
    }

    const scaleXMult = adjustScaleX / 100;
    const scaleYMult = adjustScaleY / 100;

    const transformedContours = transformGlyphContours(
      g.contours,
      adjustDx,
      adjustDy,
      scaleXMult,
      scaleYMult
    );

    const newBbox = getContoursBoundingBox(transformedContours);
    const newLsb = Math.round(newBbox.minX);

    commitHistory?.(unicode);
    setProject((prev) => {
      const prevG = prev.glyphs[unicode];
      if (!prevG) return prev;
      return {
        ...prev,
        updatedAt: Date.now(),
        glyphs: {
          ...prev.glyphs,
          [unicode]: {
            ...prevG,
            contours: transformedContours,
            lsb: newLsb,
            modified: true,
            updatedAt: Date.now(),
          },
        },
      };
    });

    if (onShowToast) {
      onShowToast(
        `「${selectedCharInfo.char}」のグリフ輪郭（位置 X:${adjustDx}, Y:${adjustDy}, 拡縮 ${adjustScaleX}%×${adjustScaleY}%）を永続保存しました`,
        'success'
      );
    }

    // The saved adjustment is now the glyph data; drop the draft so
    // re-selecting the character starts from the saved state (M3).
    adjustDraftsRef.current.delete(unicode);
    if (onPersistedStateChange) {
      onPersistedStateChange((prev) => {
        if (!prev.adjustDrafts || !(unicode in prev.adjustDrafts)) return prev;
        const nextDrafts = { ...prev.adjustDrafts };
        delete nextDrafts[unicode];
        return { ...prev, adjustDrafts: nextDrafts };
      });
    }
    setAdjustDx(0);
    setAdjustDy(0);
    setAdjustScaleX(100);
    setAdjustScaleY(100);
  };

  const handleJumpToMainEditor = () => {
    if (!selectedCharInfo) return;
    if (onSelectGlyphForEdit) {
      onSelectGlyphForEdit(selectedCharInfo.unicode);
    } else if (onClose) {
      onClose();
    }
  };

  // Center selected character in EM Box (M5). The offset is a preview-only
  // draft until saved with handleApplyTransformToGlyph; the toast says so.
  // The bounding box comes from the effective contours, so dot-only glyphs
  // (whose contours are derived from the pixel grid) can be centered too.
  // Both transformGlyphContours and CSS `translate(...) scale(...)` scale
  // around the center before translating, so the centering offset does NOT
  // depend on adjustScaleX/adjustScaleY. Both offsets are clamped to the
  // slider range (M6).
  const handleAutoCenterGlyph = () => {
    if (!selectedCharInfo || !setProject) return;
    const unicode = selectedCharInfo.unicode;
    const g = project.glyphs[unicode];
    if (!g) return;
    if (g.locked) {
      onShowToast?.(`「${selectedCharInfo.char}」はロックされているため変更できません`, 'error');
      return;
    }
    const contours = resolveGlyphPreviewContours(g);
    if (contours.length === 0) {
      onShowToast?.(`「${selectedCharInfo.char}」の輪郭データが見つかりません`, 'info');
      return;
    }
    const bbox = getContoursBoundingBox(contours);
    if (bbox.width <= 0 || bbox.height <= 0) return;

    const upm = project.metadata.unitsPerEm || DEFAULT_UPM;
    const adv = resolvePreviewAdvanceWidth(g, upm);
    const targetLsb = (adv - bbox.width) / 2;
    const deltaX = clampAdjustOffset(Math.round(targetLsb - bbox.minX));
    const deltaY = clampAdjustOffset(Math.round(bbox.centerY - upm / 2));

    setAdjustDx(deltaX);
    setAdjustDy(deltaY);
    const isPixelOnly = !g.contours || g.contours.length === 0;
    if (onShowToast) {
      onShowToast(
        isPixelOnly
          ? `「${selectedCharInfo.char}」をEM枠中央に自動配置しました。プレビューに反映しましたが、ドット絵グリフのためここから保存できません。`
          : `「${selectedCharInfo.char}」をEM枠中央に自動配置しました。プレビューに反映しました。保存すると確定します。`,
        'info'
      );
    }
  };

// Live SVG Preview calculation for active selected character
  const activeGlyph = selectedCharInfo ? project.glyphs[selectedCharInfo.unicode] : null;
  const activeGlyphContours = useMemo(
    () => resolveGlyphPreviewContours(activeGlyph),
    [activeGlyph, resolveGlyphPreviewContours]
  );
  const isPixelOnlyActiveGlyph = Boolean(
    activeGlyph &&
      (!activeGlyph.contours || activeGlyph.contours.length === 0) &&
      activeGlyphContours.length > 0
  );
  const livePreviewContours = useMemo(() => {
    if (activeGlyphContours.length === 0) return [];
    if (adjustDx === 0 && adjustDy === 0 && adjustScaleX === 100 && adjustScaleY === 100) {
      return activeGlyphContours;
    }
    return transformGlyphContours(
      activeGlyphContours,
      adjustDx,
      adjustDy,
      adjustScaleX / 100,
      adjustScaleY / 100
    );
  }, [activeGlyphContours, adjustDx, adjustDy, adjustScaleX, adjustScaleY]);

  // All available glyph entries in project for dropdown selection.
  // Blank glyphs are included (M12): a space has no visible shape, but
  // its advance width still needs adjusting, so it must be selectable.
  const glyphEntries = useMemo(() => {
    return Object.keys(project.glyphs)
      .map((codeStr) => {
        const u = Number(codeStr);
        const g = project.glyphs[u];
        const ch = g?.char || String.fromCodePoint(u);
        return { unicode: u, char: ch, name: g?.name || ch };
      })
      .filter((item) => item.char && item.char.length > 0);
  }, [project.glyphs]);

  // Open by default (L8) so the outline is visible without an extra
  // click. Persisted through usePersistedField: a saved setting wins
  // over this default.
  const [showLivePreviewBox, setShowLivePreviewBox] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'showLivePreviewBox',
    persistedDefaults.showLivePreviewBox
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
    isPixelProject,
    fontFamilyName,
    errorMsg,
    selectedCharInfo,
    isSelectedGlyphDeleted,
    setSelectedCharInfo,
    selectCharForAdjust,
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
    handleVerticalWheel,
    isSideAdjusterOpen,
    setIsSideAdjusterOpen,
    leftSidebarWidth,
    setLeftSidebarWidth,
    rightAdjusterWidth,
    setRightAdjusterWidth,
    mainContainerRef,
    isResizingLeft,
    isResizingRight,
    handleLeftResizePointerDown,
    handleLeftResizePointerMove,
    handleLeftResizePointerUp,
    handleRightResizePointerDown,
    handleRightResizePointerMove,
    handleRightResizePointerUp,
    isDocked,
    setIsDocked,
    floatingPos,
    setFloatingPos,
    isDragging,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    hoveredGlyphInfo,
    setHoveredGlyphInfo,
    layoutMode,
    setLayoutMode,
    isSidebarOpen,
    setIsSidebarOpen,
    isTopControlsCollapsed,
    setIsTopControlsCollapsed,
    showHintBanner,
    setShowHintBanner,
    isFullscreen,
    setIsFullscreen,
    mobileTab,
    setMobileTab,
    isMobileScreen,
    isLight,
    handleBatchCenterAll,
    getGlyphMetric,
    handleApplyTransformToGlyph,
    handleJumpToMainEditor,
    handleAutoCenterGlyph,
    activeGlyph,
    activeGlyphContours,
    isPixelOnlyActiveGlyph,
    livePreviewContours,
    glyphEntries,
    showLivePreviewBox,
    setShowLivePreviewBox,
  };
}

export type TestPreviewState = ReturnType<typeof useTestPreviewState>;
