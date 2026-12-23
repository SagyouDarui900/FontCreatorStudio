import { useEffect, useRef } from 'react';
import { GlyphData, PathContour, ShortcutActionId, ToolMode, UserPreferences } from '../types';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { getShortcutComboMap, keyboardEventToCombo, matchesShortcutCombo } from '../utils/userPreferences';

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

const TOOL_SHORTCUT_ACTIONS: readonly { actionId: ShortcutActionId; mode: ToolMode }[] = [
  { actionId: 'tool_select', mode: 'select' },
  { actionId: 'tool_node', mode: 'node' },
  { actionId: 'tool_pen', mode: 'pen' },
  { actionId: 'tool_brush', mode: 'brush' },
  { actionId: 'tool_eraser', mode: 'eraser' },
  { actionId: 'tool_fill', mode: 'fill' },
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
      const isEditableElement = (el: Element | null): boolean => {
        if (!el) return false;
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') {
          return true;
        }
        if ((el as HTMLElement).isContentEditable) return true;
        const ce = el.getAttribute('contenteditable');
        if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
        return Boolean(el.closest?.('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'));
      };
      const isInput = isEditableElement(activeElement);

      if (isInput) return;
      if (isAnyModalOpen) return;

      const prefs = prefsRef.current;

      // One keydown costs one event-combo computation and one combo-map
      // lookup per action (see useCanvasShortcuts for the same pattern).
      const eventCombo = keyboardEventToCombo(e);
      const combos = getShortcutComboMap(prefs);
      const matches = (actionId: ShortcutActionId) =>
        matchesShortcutCombo(e, eventCombo, combos.get(actionId) ?? '');

      if (matches('undo')) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (matches('redo')) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (!e.repeat && matches('save_glyph')) {
        e.preventDefault();
        handleQuickSaveCurrentGlyph();
        return;
      }

      if (!e.repeat && matches('auto_space')) {
        e.preventDefault();
        handleAutoSpaceCurrentGlyph?.();
        return;
      }

      if (!e.repeat && matches('simplify_path')) {
        e.preventDefault();
        handleSimplifyCurrentGlyph?.();
        return;
      }

      if (!e.repeat && matches('copy_glyph')) {
        const hasPixelData = currentGlyph.pixelData?.data?.some((d) => d !== 0);
        if ((currentGlyph.contours && currentGlyph.contours.length > 0) || hasPixelData) {
          e.preventDefault();
          handleCopyGlyph(selectedUnicode);
        }
        return;
      }

      if (!e.repeat && matches('paste_glyph')) {
        const hasAnyClipboard = hasClipboard ?? (clipboardContours && clipboardContours.length > 0);
        if (hasAnyClipboard) {
          e.preventDefault();
          handlePasteGlyph(selectedUnicode);
        }
        return;
      }

      if (matches('prev_glyph')) {
        e.preventDefault();
        handleSelectPrevGlyph();
        return;
      }

      if (matches('next_glyph')) {
        e.preventDefault();
        handleSelectNextGlyph();
        return;
      }

      if (!e.repeat && matches('toggle_full_canvas')) {
        e.preventDefault();
        toggleZenMode();
        return;
      }

      if (!e.repeat && matches('open_help')) {
        e.preventDefault();
        onOpenShortcutsHelp?.();
        return;
      }

      if (!e.repeat) {
        for (const item of TOOL_SHORTCUT_ACTIONS) {
          if (matches(item.actionId)) {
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
