// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOM_GUIDELINES_STORAGE_PREFIX,
  DEFAULT_TOOL_ORDER,
  DEFAULT_USER_PREFERENCES,
  PORTABLE_LOCAL_KEY_LIST,
  SHORTCUT_ACTION_META,
  applyPortableLocalSettings,
  buildPreferencesExportBundle,
  clearPortableLocalSettings,
  findShortcutConflict,
  getShortcutComboMap,
  keyboardEventToCombo,
  matchesShortcutAction,
  matchesShortcutCombo,
  resolveShortcutCombo,
  parsePreferencesImportBundle,
  resolveActiveInputProfileConfig,
  sanitizeUserPreferences,
} from './userPreferences';
import { STORAGE_KEYS, getStorageItem } from './storageKeys';
import { UserPreferencesProvider, useUserPreferences } from '../contexts/UserPreferencesContext';
import { useAppShortcuts } from '../hooks/useAppShortcuts';
import { useCanvasLocalPrefs } from '../components/canvas/hooks/useCanvasLocalPrefs';
import { useCanvasEraser } from '../components/canvas/hooks/useCanvasEraser';
import { buildExportFontFilename } from './font/io';
import { PreferencesModal } from '../components/PreferencesModal';
import { ModalProvider } from '../contexts/ModalContext';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('Phase 2 customization schema, export/reset, shortcuts, and UI persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('sanitizes all new preferences and coerces legacy pen mode values cleanly', () => {
    const sanitized = sanitizeUserPreferences({
      uiFontFamily: 'noto_serif',
      uiFontSizePx: 24, // clamped to 20
      allowMobileToolbarDock: true,
      toolbarButtonSize: 'large',
      startupGridDrawer: 'open',
      startupMetricsDrawer: true,
      startupRadicalsDrawer: true,
      startupZoomMode: 'width',
      defaultPenMode: 'poly',
      defaultNodeStyle: 'selected_only',
      defaultShowNodes: false,
      toolOrder: ['brush', 'eraser'], // incomplete -> filled with remaining tools
      hiddenShapes: ['star', 'heart'],
      canvasGridColor: '#ff00aa',
      canvasBgColor: 'invalid-color',
      zoomStepFactor: 1.5,
      minZoom: 0.25,
      maxZoom: 16,
      fitPaddingCompact: 32,
      fitPaddingWide: 64,
      defaultBrushWidth: 52,
      defaultEraserSize: 48,
      eraserSizeStep: 6,
      touchLoupeSize: 160,
      exportFilenamePattern: '{family}-{style}-v{version}',
      toastDurationMs: 5000,
      toastMaxCount: 5,
      autoSaveEnabled: false,
      autoSaveIntervalMs: 5000,
      maxHistoryGlyphs: 220,
      maxHistoryBytesMb: 64,
      maxProjectHistoryEntries: 80,
      inputProfile: 'custom',
      customInputProfile: {
        pressureSensitivity: 'low',
        smoothingIntensity: 85,
        palmRejectionMode: 'strict_pen_only',
        showTouchLoupe: false,
        wheelBehavior: 'zoom',
        enableTwoFingerUndo: false,
        enableThreeFingerRedo: true,
      },
    });

    expect(sanitized.uiFontFamily).toBe('noto_serif');
    expect(sanitized.uiFontSizePx).toBe(20);
    expect(sanitized.allowMobileToolbarDock).toBe(true);
    expect(sanitized.toolbarButtonSize).toBe('large');
    expect(sanitized.startupGridDrawer).toBe('open');
    expect(sanitized.startupMetricsDrawer).toBe(true);
    expect(sanitized.startupRadicalsDrawer).toBe(true);
    expect(sanitized.startupZoomMode).toBe('width');
    expect(sanitized.defaultPenMode).toBe('corner');
    expect(sanitized.defaultNodeStyle).toBe('selected_only');
    expect(sanitized.defaultShowNodes).toBe(false);
    expect(sanitized.toolOrder.slice(0, 2)).toEqual(['brush', 'eraser']);
    expect(sanitized.toolOrder).toHaveLength(DEFAULT_TOOL_ORDER.length);
    expect(sanitized.hiddenShapes).toEqual(['star', 'heart']);
    expect(sanitized.canvasGridColor).toBe('#ff00aa');
    expect(sanitized.canvasBgColor).toBe('');
    expect(sanitized.zoomStepFactor).toBe(1.5);
    expect(sanitized.minZoom).toBe(0.25);
    expect(sanitized.maxZoom).toBe(16);
    expect(sanitized.defaultBrushWidth).toBe(52);
    expect(sanitized.defaultEraserSize).toBe(48);
    expect(sanitized.eraserSizeStep).toBe(6);
    expect(sanitized.touchLoupeSize).toBe(160);
    expect(sanitized.exportFilenamePattern).toBe('{family}-{style}-v{version}');
    expect(sanitized.autoSaveEnabled).toBe(false);
    expect(sanitized.maxHistoryGlyphs).toBe(220);
    expect(sanitized.maxHistoryBytesMb).toBe(64);
    expect(sanitized.maxProjectHistoryEntries).toBe(80);
    expect(resolveActiveInputProfileConfig(sanitized)).toEqual({
      pressureSensitivity: 'low',
      smoothingIntensity: 85,
      palmRejectionMode: 'strict_pen_only',
      showTouchLoupe: false,
      wheelBehavior: 'zoom',
      enableTwoFingerUndo: false,
      enableThreeFingerRedo: true,
    });
  });

  it('includes editing actions in SHORTCUT_ACTION_META and detects conflicts across remapped shortcuts (H1/H2)', () => {
    const ids = new Set(SHORTCUT_ACTION_META.map((m) => m.id));
    expect(ids.has('undo')).toBe(true);
    expect(ids.has('redo')).toBe(true);
    expect(ids.has('save_glyph')).toBe(true);
    expect(ids.has('copy_glyph')).toBe(true);
    expect(ids.has('paste_glyph')).toBe(true);

    const prefs = sanitizeUserPreferences({
      shortcutPreset: 'custom',
      customShortcuts: {
        tool_brush: 'k',
        undo: 'ctrl+u',
      },
    });
    const evBrush = new KeyboardEvent('keydown', { key: 'k' });
    const evUndo = new KeyboardEvent('keydown', { key: 'u', ctrlKey: true });
    expect(matchesShortcutAction(evBrush, prefs, 'tool_brush')).toBe(true);
    expect(matchesShortcutAction(evUndo, prefs, 'undo')).toBe(true);
    expect(findShortcutConflict(prefs, 'ctrl+u', 'redo')?.id).toBe('undo');
    expect(findShortcutConflict(prefs, 'ctrl+u', 'undo')).toBeNull();
  });

  it('resolves all shortcut combos once per preferences object and matches aliases through the precomputed map (cause 11)', () => {
    const prefs = sanitizeUserPreferences({
      shortcutPreset: 'custom',
      customShortcuts: {
        tool_brush: 'k',
        undo: 'ctrl+u',
      },
    });

    // Same preferences object -> same cached map; a new object rebuilds.
    const mapA = getShortcutComboMap(prefs);
    expect(getShortcutComboMap(prefs)).toBe(mapA);
    expect(mapA.get('tool_brush')).toBe('k');
    expect(mapA.get('undo')).toBe('ctrl+u');
    expect(mapA.get('redo')).toBe(resolveShortcutCombo(prefs, 'redo'));
    const otherPrefs = sanitizeUserPreferences({ shortcutPreset: 'default' });
    expect(getShortcutComboMap(otherPrefs)).not.toBe(mapA);
    expect(getShortcutComboMap(otherPrefs).get('undo')).toBe('ctrl+z');

    // matchesShortcutCombo with a once-computed event combo agrees with
    // matchesShortcutAction, including the JIS / US alias handling.
    const defaultPrefs = sanitizeUserPreferences({ shortcutPreset: 'default' });
    const defaultMap = getShortcutComboMap(defaultPrefs);
    const check = (ev: KeyboardEvent, actionId: 'zoom_in' | 'delete_selected' | 'redo') => {
      const eventCombo = keyboardEventToCombo(ev);
      const viaMap = matchesShortcutCombo(ev, eventCombo, defaultMap.get(actionId) ?? '');
      expect(viaMap).toBe(matchesShortcutAction(ev, defaultPrefs, actionId));
      return viaMap;
    };
    expect(check(new KeyboardEvent('keydown', { key: '+', shiftKey: true }), 'zoom_in')).toBe(true);
    expect(check(new KeyboardEvent('keydown', { key: 'Backspace' }), 'delete_selected')).toBe(true);
    expect(check(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }), 'redo')).toBe(true);
    expect(check(new KeyboardEvent('keydown', { key: 'q' }), 'zoom_in')).toBe(false);
  });

  it('exports/imports portable local keys + custom guidelines and supports two-tier reset (M8/L13)', () => {
    localStorage.setItem(STORAGE_KEYS.THEME_MODE.primary, 'nord');
    localStorage.setItem(STORAGE_KEYS.PEN_MODE.primary, 'corner');
    localStorage.setItem(STORAGE_KEYS.ERASER_SIZE.primary, '64');
    localStorage.setItem(`${CUSTOM_GUIDELINES_STORAGE_PREFIX}proj_1`, '[{"id":"g1","type":"h","position":250}]');

    const bundle = buildPreferencesExportBundle(DEFAULT_USER_PREFERENCES);
    expect(PORTABLE_LOCAL_KEY_LIST.length).toBeGreaterThanOrEqual(27);
    expect(bundle.localSettings?.[STORAGE_KEYS.THEME_MODE.primary]).toBe('nord');
    expect(bundle.localSettings?.[STORAGE_KEYS.PEN_MODE.primary]).toBe('corner');
    expect(bundle.localSettings?.[STORAGE_KEYS.ERASER_SIZE.primary]).toBe('64');
    expect(bundle.localSettings?.[`${CUSTOM_GUIDELINES_STORAGE_PREFIX}proj_1`]).toBe('[{"id":"g1","type":"h","position":250}]');

    localStorage.clear();
    const parsed = parsePreferencesImportBundle(JSON.stringify(bundle));
    applyPortableLocalSettings(parsed.localSettings);
    expect(localStorage.getItem(STORAGE_KEYS.THEME_MODE.primary)).toBe('nord');
    expect(localStorage.getItem(`${CUSTOM_GUIDELINES_STORAGE_PREFIX}proj_1`)).toBe('[{"id":"g1","type":"h","position":250}]');

    clearPortableLocalSettings();
    expect(localStorage.getItem(STORAGE_KEYS.THEME_MODE.primary)).toBeNull();
    expect(localStorage.getItem(`${CUSTOM_GUIDELINES_STORAGE_PREFIX}proj_1`)).toBeNull();
  });

  it('parsePreferencesImportBundle strips prototype-pollution keys and rejects oversized payloads', () => {
    const rawWithProto =
      '{"format":"fontcreator-preferences-v1","preferences":{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"uiComplexity":"detailed"},"localSettings":{"__proto__":"evil","' +
      STORAGE_KEYS.THEME_MODE.primary +
      '":"nord"}}';

    const parsed = parsePreferencesImportBundle(rawWithProto);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed.localSettings, '__proto__')).toBe(false);
    expect(parsed.preferences.uiComplexity).toBe('detailed');
    expect(parsed.localSettings[STORAGE_KEYS.THEME_MODE.primary]).toBe('nord');

    const oversized = `"${'a'.repeat(5 * 1024 * 1024 + 16)}"`;
    expect(() => parsePreferencesImportBundle(oversized)).toThrow(/サイズが大きすぎます/);
  });

  it('two-tier reset in UserPreferencesContext distinguishes resetPreferences vs resetAllSettings (M8)', () => {
    localStorage.setItem(STORAGE_KEYS.THEME_MODE.primary, 'sepia');
    localStorage.setItem(STORAGE_KEYS.GRID_SETTINGS.primary, '{"gridSize":50}');

    let ctxValue!: ReturnType<typeof useUserPreferences>;
    function Harness() {
      ctxValue = useUserPreferences();
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <Harness />
        </UserPreferencesProvider>
      );
    });

    act(() => {
      ctxValue.updatePreferences({ uiComplexity: 'detailed' });
    });
    expect(ctxValue.preferences.uiComplexity).toBe('detailed');

    // Tier 1: keeps theme & grid settings
    act(() => {
      ctxValue.resetPreferences();
    });
    expect(ctxValue.preferences.uiComplexity).toBe('standard');
    expect(getStorageItem(STORAGE_KEYS.THEME_MODE)).toBe('sepia');
    expect(getStorageItem(STORAGE_KEYS.GRID_SETTINGS)).toBe('{"gridSize":50}');

    // Tier 2: clears theme & grid settings too
    act(() => {
      ctxValue.resetAllSettings();
    });
    expect(getStorageItem(STORAGE_KEYS.THEME_MODE)).toBeNull();
    expect(getStorageItem(STORAGE_KEYS.GRID_SETTINGS)).toBeNull();

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('useAppShortcuts honors custom remapped tool, undo, redo, save, copy, and paste shortcuts (H1/H2)', () => {
    const customPrefs = sanitizeUserPreferences({
      shortcutPreset: 'custom',
      customShortcuts: {
        tool_brush: 'k',
        undo: 'ctrl+u',
        redo: 'ctrl+y',
        save_glyph: 'alt+s',
        copy_glyph: 'ctrl+shift+c',
        paste_glyph: 'ctrl+shift+v',
      },
    });
    localStorage.setItem(STORAGE_KEYS.USER_PREFERENCES.primary, JSON.stringify(customPrefs));

    const handleUndo = vi.fn();
    const handleRedo = vi.fn();
    const handleQuickSaveCurrentGlyph = vi.fn();
    const handleCopyGlyph = vi.fn();
    const handlePasteGlyph = vi.fn();
    const setToolMode = vi.fn();

    function Harness() {
      useAppShortcuts({
        isAnyModalOpen: false,
        handleUndo,
        handleRedo,
        handleQuickSaveCurrentGlyph,
        handleCopyGlyph,
        handlePasteGlyph,
        selectedUnicode: 0x3042,
        currentGlyph: {
          unicode: 0x3042,
          char: 'あ',
          name: 'uni3042',
          contours: [{ id: 'c0', closed: true, nodes: [] }],
          advanceWidth: 1000,
          lsb: 0,
        },
        clipboardContours: [{ id: 'c1', closed: true, nodes: [] }],
        hasClipboard: true,
        handleSelectPrevGlyph: vi.fn(),
        handleSelectNextGlyph: vi.fn(),
        toggleZenMode: vi.fn(),
        setToolMode,
      });
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <Harness />
        </UserPreferencesProvider>
      );
    });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', ctrlKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', altKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, shiftKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, shiftKey: true, bubbles: true }));
    });

    expect(setToolMode).toHaveBeenCalledWith('brush');
    expect(handleUndo).toHaveBeenCalledTimes(1);
    expect(handleRedo).toHaveBeenCalledTimes(1);
    expect(handleQuickSaveCurrentGlyph).toHaveBeenCalledTimes(1);
    expect(handleCopyGlyph).toHaveBeenCalledWith(0x3042);
    expect(handlePasteGlyph).toHaveBeenCalledWith(0x3042);

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('useCanvasLocalPrefs and useCanvasEraser initialize from UserPreferences and persist changes to localStorage (M4/L6)', () => {
    localStorage.setItem(
      STORAGE_KEYS.USER_PREFERENCES.primary,
      JSON.stringify(
        sanitizeUserPreferences({
          defaultPenMode: 'corner',
          defaultShowNodes: false,
          defaultNodeStyle: 'full',
          defaultEraserSize: 54,
        })
      )
    );

    let localPrefs!: ReturnType<typeof useCanvasLocalPrefs>;
    let eraserState!: ReturnType<typeof useCanvasEraser>;

    function Harness() {
      localPrefs = useCanvasLocalPrefs({});
      eraserState = useCanvasEraser({
        toolMode: 'eraser',
        contours: [],
        contoursRef: { current: [] },
        onChangeContours: vi.fn(),
        showCanvasToast: vi.fn(),
        setSelectedContourIds: vi.fn(),
        setSelectedContourId: vi.fn(),
        setSelectedNodeId: vi.fn(),
      });
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <Harness />
        </UserPreferencesProvider>
      );
    });

    expect(localPrefs.penMode).toBe('corner');
    expect(localPrefs.showNodes).toBe(false);
    expect(localPrefs.nodeStyle).toBe('full');
    expect(eraserState.eraserSize).toBe(54);

    act(() => {
      localPrefs.setPenMode('bezier');
      localPrefs.setShowNodes(true);
      localPrefs.setNodeStyle('selected_only');
      eraserState.setEraserSize(72);
    });

    expect(getStorageItem(STORAGE_KEYS.PEN_MODE)).toBe('bezier');
    expect(getStorageItem(STORAGE_KEYS.SHOW_NODES)).toBe('true');
    expect(getStorageItem(STORAGE_KEYS.NODE_STYLE)).toBe('selected_only');
    expect(getStorageItem(STORAGE_KEYS.ERASER_SIZE)).toBe('72');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('fcs_local_prefs_changed handlers ignore events for unrelated keys (cause 10)', () => {
    localStorage.setItem(STORAGE_KEYS.PALM_REJECTION_MODE.primary, 'auto');
    localStorage.setItem(STORAGE_KEYS.ERASER_SIZE.primary, '54');

    let localPrefs!: ReturnType<typeof useCanvasLocalPrefs>;
    let eraserState!: ReturnType<typeof useCanvasEraser>;

    function Harness() {
      localPrefs = useCanvasLocalPrefs({});
      eraserState = useCanvasEraser({
        toolMode: 'eraser',
        contours: [],
        contoursRef: { current: [] },
        onChangeContours: vi.fn(),
        showCanvasToast: vi.fn(),
        setSelectedContourIds: vi.fn(),
        setSelectedContourId: vi.fn(),
        setSelectedNodeId: vi.fn(),
      });
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <Harness />
        </UserPreferencesProvider>
      );
    });

    expect(localPrefs.palmRejectionMode).toBe('auto');
    expect(eraserState.eraserSize).toBe(54);

    // Stored values change, but the event names unrelated keys:
    // neither handler may re-read storage.
    localStorage.setItem(STORAGE_KEYS.PALM_REJECTION_MODE.primary, 'off');
    localStorage.setItem(STORAGE_KEYS.ERASER_SIZE.primary, '72');
    act(() => {
      window.dispatchEvent(
        new CustomEvent('fcs_local_prefs_changed', { detail: { keys: ['some_other_key'] } })
      );
    });
    expect(localPrefs.palmRejectionMode).toBe('auto');
    expect(eraserState.eraserSize).toBe(54);

    // The same values with the matching keys sync both handlers.
    act(() => {
      window.dispatchEvent(
        new CustomEvent('fcs_local_prefs_changed', {
          detail: {
            keys: [STORAGE_KEYS.PALM_REJECTION_MODE.primary, STORAGE_KEYS.ERASER_SIZE.primary],
          },
        })
      );
    });
    expect(localPrefs.palmRejectionMode).toBe('off');
    expect(eraserState.eraserSize).toBe(72);

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('PreferencesModal commits the accent color and font size once, when the interaction ends (cause 8)', () => {
    localStorage.setItem(
      STORAGE_KEYS.USER_PREFERENCES.primary,
      JSON.stringify(
        sanitizeUserPreferences({
          useCustomAccentColor: true,
          customAccentColor: '#059669',
          uiFontSizePx: 16,
        })
      )
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <ModalProvider>
            <PreferencesModal
              isOpen={true}
              onClose={vi.fn()}
              theme="light"
              onChangeTheme={vi.fn()}
              toolbarPosition="top"
              onChangeToolbarPosition={vi.fn()}
            />
          </ModalProvider>
        </UserPreferencesProvider>
      );
    });

    const readPrefs = () =>
      JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_PREFERENCES.primary) ?? '{}') as {
        customAccentColor?: string;
        uiFontSizePx?: number;
      };
    const setInputValue = (el: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    // Font-size slider: repeated drags only move the draft.
    const slider = document.body.querySelector(
      'input[aria-label="UI 基本文字サイズ"]'
    ) as HTMLInputElement;
    expect(slider).not.toBeNull();
    act(() => {
      setInputValue(slider, '18');
    });
    act(() => {
      setInputValue(slider, '19');
    });
    expect(slider.value).toBe('19');
    expect(readPrefs().uiFontSizePx).toBe(16);
    // Releasing the slider commits once.
    act(() => {
      slider.dispatchEvent(new Event('pointerup', { bubbles: true }));
    });
    expect(readPrefs().uiFontSizePx).toBe(19);

    // Accent color picker: repeated picks only move the draft.
    const colorInput = document.body.querySelector(
      'input[aria-label="カスタムアクセント色"]'
    ) as HTMLInputElement;
    expect(colorInput).not.toBeNull();
    act(() => {
      setInputValue(colorInput, '#ff0000');
    });
    act(() => {
      setInputValue(colorInput, '#00ff00');
    });
    expect(colorInput.value).toBe('#00ff00');
    expect(readPrefs().customAccentColor).toBe('#059669');
    // Closing the picker (native change event) commits once.
    act(() => {
      colorInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(readPrefs().customAccentColor).toBe('#00ff00');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('buildExportFontFilename expands {family}, {style}, and {version} placeholders safely (M7)', () => {
    expect(
      buildExportFontFilename(
        { familyName: 'KazeMincho', styleName: 'Bold', version: '2.100' },
        'ttf',
        '{family}-{style}-v{version}'
      )
    ).toBe('KazeMincho-Bold-v2_100.ttf');
    expect(
      buildExportFontFilename(
        { familyName: 'KazeSans', styleName: 'Light', version: '2026' },
        'otf',
        '{family}_v{version}_{style}'
      )
    ).toBe('KazeSans_v2026_Light.otf');
  });

  it('PreferencesModal renders all 5 tabs and Phase 2 customization controls cleanly', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <UserPreferencesProvider>
          <ModalProvider>
            <PreferencesModal
              isOpen={true}
              onClose={vi.fn()}
              theme="light"
              onChangeTheme={vi.fn()}
              toolbarPosition="top"
              onChangeToolbarPosition={vi.fn()}
            />
          </ModalProvider>
        </UserPreferencesProvider>
      );
    });

    const tabs = Array.from(document.body.querySelectorAll('[role="tab"]'));
    expect(tabs.map((t) => t.textContent)).toEqual([
      '画面・配置',
      '操作・キー',
      'キャンバス表示',
      'マイセット・定型',
      '保存・復元',
    ]);

    // Check layout tab controls (theme system, bottom dock, sidebar widths, tool order)
    expect(document.body.textContent).toContain('システム連動');
    expect(document.body.textContent).toContain('文字一覧サイドバー幅');
    expect(document.body.textContent).toContain('ツールバー項目の並び替え・表示 / 非表示');

    // Switch to Tab 2 (input) and verify custom profile card
    act(() => {
      (tabs[1] as HTMLElement).click();
    });
    expect(document.body.textContent).toContain('カスタム（自由設定）');

    // Switch to Tab 3 (canvas) and verify pen/node defaults & custom canvas colors
    act(() => {
      (tabs[2] as HTMLElement).click();
    });
    expect(document.body.textContent).toContain('ペン・ノード表示の初期設定');
    expect(document.body.textContent).toContain('キャンバス配色の個別上書き');

    // Switch to Tab 4 (workflow) and verify filename template
    act(() => {
      (tabs[3] as HTMLElement).click();
    });
    expect(document.body.textContent).toContain('フォント書き出しファイル名の命名規則');

    // Switch to Tab 5 (backup) and verify two-tier reset & auto-save/history controls
    act(() => {
      (tabs[4] as HTMLElement).click();
    });
    expect(document.body.textContent).toContain('環境設定のみ初期値に戻す');
    expect(document.body.textContent).toContain('すべてのローカル設定を初期化');
    expect(document.body.textContent).toContain('プロジェクトの自動保存を有効にする');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('exports, imports, and clears user pen presets and sticky brush configs, and sanitizes imported custom guidelines', () => {
    localStorage.setItem(STORAGE_KEYS.USER_PEN_PRESETS.primary, '[{"id":"u1","name":"Custom"}]');
    localStorage.setItem(STORAGE_KEYS.STICKY_BRUSH_CONFIGS.primary, '{"brush":{"brushWidth":48}}');
    localStorage.setItem(
      `${CUSTOM_GUIDELINES_STORAGE_PREFIX}p1`,
      '[{"id":"g1","type":"h","position":250},{"bad":true}]'
    );

    const bundle = buildPreferencesExportBundle(DEFAULT_USER_PREFERENCES);
    expect(bundle.localSettings?.[STORAGE_KEYS.USER_PEN_PRESETS.primary]).toBe(
      '[{"id":"u1","name":"Custom"}]'
    );
    expect(bundle.localSettings?.[STORAGE_KEYS.STICKY_BRUSH_CONFIGS.primary]).toBe(
      '{"brush":{"brushWidth":48}}'
    );

    // Malformed custom guideline entry is dropped while valid entries are sanitized
    bundle.localSettings![`${CUSTOM_GUIDELINES_STORAGE_PREFIX}bad`] = '{not-json';
    const parsed = parsePreferencesImportBundle(JSON.stringify(bundle));
    expect(parsed.localSettings[`${CUSTOM_GUIDELINES_STORAGE_PREFIX}bad`]).toBeUndefined();
    expect(JSON.parse(parsed.localSettings[`${CUSTOM_GUIDELINES_STORAGE_PREFIX}p1`])).toEqual([
      { id: 'g1', type: 'h', position: 250 },
    ]);

    localStorage.clear();
    applyPortableLocalSettings(parsed.localSettings);
    expect(localStorage.getItem(STORAGE_KEYS.USER_PEN_PRESETS.primary)).toBe(
      '[{"id":"u1","name":"Custom"}]'
    );
    expect(localStorage.getItem(STORAGE_KEYS.STICKY_BRUSH_CONFIGS.primary)).toBe(
      '{"brush":{"brushWidth":48}}'
    );

    clearPortableLocalSettings();
    expect(localStorage.getItem(STORAGE_KEYS.USER_PEN_PRESETS.primary)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.STICKY_BRUSH_CONFIGS.primary)).toBeNull();
    expect(localStorage.getItem(`${CUSTOM_GUIDELINES_STORAGE_PREFIX}p1`)).toBeNull();
  });

  it('detects shortcut conflicts against built-in aliases', () => {
    const defaultPrefs = sanitizeUserPreferences({ shortcutPreset: 'default' });
    expect(findShortcutConflict(defaultPrefs, 'backspace', 'tool_brush')?.id).toBe('delete_selected');
    expect(findShortcutConflict(defaultPrefs, 'ctrl+y', 'tool_brush')?.id).toBe('redo');
    expect(findShortcutConflict(defaultPrefs, 'alt+o', 'tool_brush')?.id).toBe('toggle_outline');
    expect(findShortcutConflict(defaultPrefs, '+', 'tool_brush')?.id).toBe('zoom_in');
    // Remapping the same action to its own alias does not self-conflict
    expect(findShortcutConflict(defaultPrefs, 'ctrl+y', 'redo')).toBeNull();
  });

  it('syncs outline mode, guide assist, bottom bar collapse, and auto-resolve overlap on fcs_local_prefs_changed', () => {
    const onChangeOutlineOnly = vi.fn();
    let localPrefs!: ReturnType<typeof useCanvasLocalPrefs>;

    function Harness() {
      localPrefs = useCanvasLocalPrefs({ onChangeOutlineOnly });
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <Harness />
        </UserPreferencesProvider>
      );
    });

    localStorage.setItem(STORAGE_KEYS.OUTLINE_MODE.primary, 'true');
    localStorage.setItem(STORAGE_KEYS.GUIDE_ASSIST_OPEN.primary, 'true');
    localStorage.setItem(STORAGE_KEYS.BOTTOM_BAR_COLLAPSED.primary, 'true');
    localStorage.setItem(STORAGE_KEYS.AUTO_RESOLVE_BRUSH_OVERLAP.primary, 'false');

    act(() => {
      window.dispatchEvent(new CustomEvent('fcs_local_prefs_changed'));
    });

    expect(localPrefs.isOutlineMode).toBe(true);
    expect(onChangeOutlineOnly).toHaveBeenCalledWith(true);
    expect(localPrefs.showGuideAssist).toBe(true);
    expect(localPrefs.isBottomBarCollapsed).toBe(true);
    expect(localPrefs.autoResolveBrushOverlap).toBe(false);

    localStorage.clear();
    act(() => {
      window.dispatchEvent(new CustomEvent('fcs_local_prefs_changed', { detail: { resetAll: true } }));
    });
    expect(localPrefs.isOutlineMode).toBe(false);
    expect(onChangeOutlineOnly).toHaveBeenLastCalledWith(false);
    expect(localPrefs.showGuideAssist).toBe(false);
    expect(localPrefs.isBottomBarCollapsed).toBe(false);
    expect(localPrefs.autoResolveBrushOverlap).toBe(true);

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('prevents hiding the last visible primary tool in LayoutPrefsTab', () => {
    const onShowToast = vi.fn();
    localStorage.setItem(
      STORAGE_KEYS.USER_PREFERENCES.primary,
      JSON.stringify(
        sanitizeUserPreferences({
          hiddenTools: ['node', 'pen', 'brush', 'eraser', 'fill', 'shape', 'ruler', 'hand'],
        })
      )
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <ModalProvider>
            <PreferencesModal
              isOpen={true}
              onClose={vi.fn()}
              theme="light"
              onChangeTheme={vi.fn()}
              onShowToast={onShowToast}
              toolbarPosition="top"
              onChangeToolbarPosition={vi.fn()}
            />
          </ModalProvider>
        </UserPreferencesProvider>
      );
    });

    // The remaining visible primary tool checkbox is '選択'
    const checkboxes = Array.from(document.body.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[];
    const selectCheckbox = checkboxes.find((cb) => cb.closest('label')?.textContent?.includes('選択'));
    expect(selectCheckbox).toBeDefined();
    expect(selectCheckbox!.checked).toBe(true);

    act(() => {
      selectCheckbox!.click();
    });

    expect(onShowToast).toHaveBeenCalledWith(
      '少なくとも1つの主要ツールを表示したままにする必要があります',
      'warning'
    );
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_PREFERENCES.primary) ?? '{}') as {
      hiddenTools?: string[];
    };
    expect(stored.hiddenTools).not.toContain('select');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('includes brush stabilizer, show centroid, and radicals expand keys in portable settings export/import', () => {
    localStorage.setItem(STORAGE_KEYS.BRUSH_STABILIZER.primary, '45');
    localStorage.setItem(STORAGE_KEYS.SHOW_CENTROID.primary, 'true');
    localStorage.setItem(STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED.primary, 'true');
    localStorage.setItem(STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED.primary, 'false');
    localStorage.setItem(STORAGE_KEYS.RADICALS_FILTERS_EXPANDED.primary, 'true');

    const bundle = buildPreferencesExportBundle(DEFAULT_USER_PREFERENCES);
    expect(bundle.localSettings?.[STORAGE_KEYS.BRUSH_STABILIZER.primary]).toBe('45');
    expect(bundle.localSettings?.[STORAGE_KEYS.SHOW_CENTROID.primary]).toBe('true');
    expect(bundle.localSettings?.[STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED.primary]).toBe('true');
    expect(bundle.localSettings?.[STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED.primary]).toBe('false');
    expect(bundle.localSettings?.[STORAGE_KEYS.RADICALS_FILTERS_EXPANDED.primary]).toBe('true');

    localStorage.clear();
    const parsed = parsePreferencesImportBundle(JSON.stringify(bundle));
    applyPortableLocalSettings(parsed.localSettings);
    expect(localStorage.getItem(STORAGE_KEYS.BRUSH_STABILIZER.primary)).toBe('45');
    expect(localStorage.getItem(STORAGE_KEYS.SHOW_CENTROID.primary)).toBe('true');
    expect(localStorage.getItem(STORAGE_KEYS.RADICALS_FILTERS_EXPANDED.primary)).toBe('true');
  });

  it('commits pending fontSizeDraft when PreferencesModal closes without pointerup and reverts preset shortcuts to active preset', () => {
    localStorage.setItem(
      STORAGE_KEYS.USER_PREFERENCES.primary,
      JSON.stringify(
        sanitizeUserPreferences({
          uiFontSizePx: 16,
          shortcutPreset: 'illustrator',
          customShortcuts: {
            tool_select: 'q', // overridden from illustrator 'v' (default is 's')
            tool_hand: 'h', // matches illustrator preset
          },
        })
      )
    );

    const onClose = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <ModalProvider>
            <PreferencesModal
              isOpen={true}
              onClose={onClose}
              theme="light"
              onChangeTheme={vi.fn()}
              toolbarPosition="top"
              onChangeToolbarPosition={vi.fn()}
            />
          </ModalProvider>
        </UserPreferencesProvider>
      );
    });

    // Move font size slider without pointerup, then click 閉じる
    const slider = document.body.querySelector('input[aria-label="UI 基本文字サイズ"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(slider, '18');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const closeBtn = document.body.querySelector(
      'button[aria-label="閉じる"]'
    ) as HTMLButtonElement;
    act(() => {
      closeBtn.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    const afterClosePrefs = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.USER_PREFERENCES.primary) ?? '{}'
    ) as { uiFontSizePx?: number };
    expect(afterClosePrefs.uiFontSizePx).toBe(18);

    // Switch to 操作・キー tab and verify preset-aware revert
    const inputTab = Array.from(document.body.querySelectorAll('[role="tab"]')).find((t) =>
      t.textContent?.includes('操作・キー')
    ) as HTMLButtonElement;
    act(() => {
      inputTab.click();
    });

    // Only tool_select ('選択ツール') differs from illustrator preset, not tool_hand ('ハンドツール')
    expect(document.body.querySelector('button[aria-label="選択ツールを既定値に戻す"]')).not.toBeNull();
    expect(document.body.querySelector('button[aria-label="ハンドツール（パン）を既定値に戻す"]')).toBeNull();

    const revertBtn = document.body.querySelector(
      'button[aria-label="選択ツールを既定値に戻す"]'
    ) as HTMLButtonElement;
    act(() => {
      revertBtn.click();
    });
    const afterRevertPrefs = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.USER_PREFERENCES.primary) ?? '{}'
    ) as { customShortcuts?: Record<string, string> };
    // Reverted back to illustrator preset 'v', not default 's'
    expect(afterRevertPrefs.customShortcuts?.tool_select).toBe('v');

    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
