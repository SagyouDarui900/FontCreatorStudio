import { useEffect, useRef } from 'react';
import { GlyphData, PathContour, ToolMode, UserPreferences } from '../types';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { matchesShortcutAction } from '../utils/userPreferences';

export interface UseAppShortcutsOptions {
  isAnyModalOpen: boolean;
  handleUndo: () => void;
  handleRedo: () => void;
  handleQuickSaveCurrentGlyph: () => void;
  handleCopyGlyph: (unicode: number) => void;
  handlePasteGlyph: (unicode: number) => void;
  selectedUnicode: number;
  currentGlyph: GlyphData;
  clipboardContours: PathContour[] | null;
  /** True when the clipboard holds anything (contours or pixel data). */
  hasClipboard?: boolean;
  handleSelectPrevGlyph: () => void;
  handleSelectNextGlyph: () => void;
  toggleZenMode: () => void;
  setToolMode: (mode: ToolMode) => void;
  handleAutoSpaceCurrentGlyph?: () => void;
  handleSimplifyCurrentGlyph?: () => void;
  /** Open the shortcuts/help modal (bound to the '?' key by default). */
  onOpenShortcutsHelp?: () => void;
  /** Optional explicit shortcut preferences override (e.g. for unit tests). */
  preferencesOverride?: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>;
}

const TOOL_SHORTCUT_ACTIONS: readonly { actionId: Parameters<typeof matchesShortcutAction>[2]; mode: ToolMode }[] = [
  { actionId: 'tool_select', mode: 'select' },
  { actionId: 'tool_node', mode: 'node' },
  { actionId: 'tool_pen', mode: 'pen' },
  { actionId: 'tool_brush', mode: 'brush' },
  { actionId: 'tool_eraser', mode: 'eraser' },
  { actionId: 'tool_rect', mode: 'rect' },
  { actionId: 'tool_ellipse', mode: 'ellipse' },
  { actionId: 'tool_ruler', mode: 'ruler' },
];

export function useAppShortcuts(options: UseAppShortcutsOptions) {
  const optionsRef = useRef<UseAppShortcutsOptions>(options);
  optionsRef.current = options;

  const { preferences } = useUserPreferences();
  const prefsRef = useRef(preferences);
  prefsRef.current = options.preferencesOverride
    ? { ...preferences, ...options.preferencesOverride }
    : preferences;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.defaultPrevented) return;
      const {
        isAnyModalOpen,
        handleUndo,
        handleRedo,
        handleQuickSaveCurrentGlyph,
        handleCopyGlyph,
        handlePasteGlyph,
        selectedUnicode,
        currentGlyph,
        clipboardContours,
        hasClipboard,
        handleSelectPrevGlyph,
        handleSelectNextGlyph,
        toggleZenMode,
        setToolMode,
        handleAutoSpaceCurrentGlyph,
        handleSimplifyCurrentGlyph,
        onOpenShortcutsHelp,
      } = optionsRef.current;

      const activeElement = document.activeElement;
      const isInput =
        activeElement &&
        (activeElement.tagName === 'INPUT' ||
          activeElement.tagName === 'TEXTAREA' ||
          activeElement.tagName === 'SELECT' ||
          activeElement.getAttribute('contenteditable') === 'true');

      if (isInput) return;
      if (isAnyModalOpen) return;

      const prefs = prefsRef.current;

      if (matchesShortcutAction(e, prefs, 'undo')) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (matchesShortcutAction(e, prefs, 'redo')) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (matchesShortcutAction(e, prefs, 'save_glyph')) {
        e.preventDefault();
        handleQuickSaveCurrentGlyph();
        return;
      }

      if (matchesShortcutAction(e, prefs, 'auto_space')) {
        e.preventDefault();
        handleAutoSpaceCurrentGlyph?.();
        return;
      }

      if (matchesShortcutAction(e, prefs, 'simplify_path')) {
        e.preventDefault();
        handleSimplifyCurrentGlyph?.();
        return;
      }

      if (matchesShortcutAction(e, prefs, 'copy_glyph')) {
        const hasPixelData = currentGlyph.pixelData?.data?.some((d) => d !== 0);
        if ((currentGlyph.contours && currentGlyph.contours.length > 0) || hasPixelData) {
          e.preventDefault();
          handleCopyGlyph(selectedUnicode);
        }
        return;
      }

      if (matchesShortcutAction(e, prefs, 'paste_glyph')) {
        const hasAnyClipboard = hasClipboard ?? (clipboardContours && clipboardContours.length > 0);
        if (hasAnyClipboard) {
          e.preventDefault();
          handlePasteGlyph(selectedUnicode);
        }
        return;
      }

      if (matchesShortcutAction(e, prefs, 'prev_glyph')) {
        e.preventDefault();
        handleSelectPrevGlyph();
        return;
      }

      if (matchesShortcutAction(e, prefs, 'next_glyph')) {
        e.preventDefault();
        handleSelectNextGlyph();
        return;
      }

      if (!e.repeat && matchesShortcutAction(e, prefs, 'toggle_full_canvas')) {
        e.preventDefault();
        toggleZenMode();
        return;
      }

      if (!e.repeat && matchesShortcutAction(e, prefs, 'open_help')) {
        e.preventDefault();
        onOpenShortcutsHelp?.();
        return;
      }

      if (!e.repeat) {
        for (const item of TOOL_SHORTCUT_ACTIONS) {
          if (matchesShortcutAction(e, prefs, item.actionId)) {
            setToolMode(item.mode);
            return;
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
