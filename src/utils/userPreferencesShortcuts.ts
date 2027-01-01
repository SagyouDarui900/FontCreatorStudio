import type {
  CustomShortcutMap,
  ShortcutActionId,
  ShortcutPresetId,
  UserPreferences,
} from '../types';

export interface ShortcutActionMeta {
  id: ShortcutActionId;
  label: string;
  category: 'tools' | 'view' | 'drawing' | 'nav' | 'edit';
  defaultCombo: string;
}

export const SHORTCUT_ACTION_META: ShortcutActionMeta[] = [
  { id: 'tool_select', label: '選択ツール', category: 'tools', defaultCombo: 'v' },
  { id: 'tool_node', label: 'ノード編集ツール', category: 'tools', defaultCombo: 'a' },
  { id: 'tool_pen', label: 'ペンツール', category: 'tools', defaultCombo: 'p' },
  { id: 'tool_brush', label: '筆ブラシツール', category: 'tools', defaultCombo: 'b' },
  { id: 'tool_eraser', label: '消しゴムツール', category: 'tools', defaultCombo: 'e' },
  { id: 'tool_fill', label: '塗りつぶしツール', category: 'tools', defaultCombo: 'k' },
  { id: 'tool_rect', label: '長方形ツール', category: 'tools', defaultCombo: 'r' },
  { id: 'tool_ellipse', label: '楕円ツール', category: 'tools', defaultCombo: 'o' },
  { id: 'tool_ruler', label: '定規ツール', category: 'tools', defaultCombo: 'm' },

  { id: 'undo', label: '元に戻す', category: 'edit', defaultCombo: 'ctrl+z' },
  { id: 'redo', label: 'やり直す', category: 'edit', defaultCombo: 'ctrl+shift+z' },
  { id: 'save_glyph', label: '作業をブラウザ保存', category: 'edit', defaultCombo: 'ctrl+s' },
  { id: 'copy_glyph', label: '輪郭をコピー', category: 'edit', defaultCombo: 'ctrl+c' },
  { id: 'paste_glyph', label: '輪郭を貼り付け', category: 'edit', defaultCombo: 'ctrl+v' },
  { id: 'cancel_action', label: '操作中止 / 選択解除', category: 'edit', defaultCombo: 'escape' },

  { id: 'simplify_path', label: 'パスの単純化', category: 'drawing', defaultCombo: 'alt+s' },
  { id: 'auto_space', label: '左右余白・送り幅を自動設定', category: 'drawing', defaultCombo: 'shift+alt+s' },
  { id: 'smooth_stroke', label: '選択ストロークを平滑化', category: 'drawing', defaultCombo: 'shift+s' },
  { id: 'toggle_node_type', label: '角・スムーズ切替 / ペン直前頂点切替', category: 'drawing', defaultCombo: 'c' },
  { id: 'brush_shrink', label: 'ブラシサイズ縮小', category: 'drawing', defaultCombo: '[' },
  { id: 'brush_grow', label: 'ブラシサイズ拡大', category: 'drawing', defaultCombo: ']' },
  { id: 'eraser_shrink', label: '消しゴムサイズ縮小', category: 'drawing', defaultCombo: 'shift+[' },
  { id: 'eraser_grow', label: '消しゴムサイズ拡大', category: 'drawing', defaultCombo: 'shift+]' },
  { id: 'delete_selected', label: '選択要素 / ペン直前点の削除', category: 'drawing', defaultCombo: 'delete' },
  { id: 'confirm_action', label: 'ペン・定規確定 / 次の文字へ', category: 'drawing', defaultCombo: 'enter' },

  { id: 'toggle_outline', label: '輪郭表示 / 塗りつぶし切替', category: 'view', defaultCombo: 'shift+o' },
  { id: 'toggle_nodes', label: 'ノード・ハンドル表示切替', category: 'view', defaultCombo: 'n' },
  { id: 'toggle_grid', label: '方眼グリッド表示切替', category: 'view', defaultCombo: 'g' },
  { id: 'toggle_crosshair', label: '照準・十字線表示切替', category: 'view', defaultCombo: 'h' },
  { id: 'toggle_full_canvas', label: '全面表示切替（パネル収納）', category: 'view', defaultCombo: 'f' },
  { id: 'pan_hold', label: '一時パン移動（長押し）', category: 'view', defaultCombo: 'space' },
  { id: 'zoom_fit', label: '画面にフィット', category: 'view', defaultCombo: '0' },
  { id: 'zoom_100', label: '等倍表示 (100%)', category: 'view', defaultCombo: '1' },
  { id: 'zoom_width', label: '幅いっぱいに拡大', category: 'view', defaultCombo: 'w' },
  { id: 'zoom_in', label: 'ズームイン', category: 'view', defaultCombo: '=' },
  { id: 'zoom_out', label: 'ズームアウト', category: 'view', defaultCombo: '-' },

  { id: 'prev_glyph', label: '前の文字へ移動', category: 'nav', defaultCombo: 'alt+arrowleft' },
  { id: 'next_glyph', label: '次の文字へ移動', category: 'nav', defaultCombo: 'alt+arrowright' },
  { id: 'open_help', label: '操作ガイド・ショートカット表示', category: 'nav', defaultCombo: '?' },
];

/** actionId -> meta, built once at module load so resolving a combo is a Map lookup, not a linear find per keydown. */
export const SHORTCUT_ACTION_META_BY_ID: ReadonlyMap<ShortcutActionId, ShortcutActionMeta> = new Map(
  SHORTCUT_ACTION_META.map((m) => [m.id, m])
);

export const SHORTCUT_PRESET_MAPS: Record<Exclude<ShortcutPresetId, 'custom'>, CustomShortcutMap> = {
  default: {},
  illustrator: {
    tool_select: 'v',
    tool_node: 'a',
    tool_pen: 'p',
    tool_brush: 'b',
    tool_eraser: 'shift+e',
    tool_fill: 'shift+k',
    tool_rect: 'm',
    tool_ellipse: 'l',
    tool_ruler: 'k',
  },
  clipstudio: {
    tool_select: 'k',
    tool_node: 'y',
    tool_pen: 'p',
    tool_brush: 'b',
    tool_eraser: 'e',
    tool_fill: 'shift+g',
    tool_rect: 'u',
    tool_ellipse: 'o',
    tool_ruler: 'm',
  },
};

export function normalizeShortcutCombo(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned === '+') return '+';
  let key: string;
  let modSlice: string[];
  if (cleaned.endsWith('++')) {
    key = '+';
    modSlice = cleaned
      .slice(0, -2)
      .split('+')
      .map((p) => p.trim())
      .filter(Boolean);
  } else {
    const parts = cleaned.split('+').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return '';
    key = parts[parts.length - 1];
    modSlice = parts.slice(0, -1);
  }
  const mods = new Set(modSlice);
  const ordered: string[] = [];
  if (mods.has('ctrl') || mods.has('cmd') || mods.has('meta') || mods.has('mod')) {
    ordered.push('ctrl');
  }
  if (mods.has('shift')) ordered.push('shift');
  if (mods.has('alt') || mods.has('option')) ordered.push('alt');
  ordered.push(key);
  return ordered.join('+');
}

export function keyboardEventToCombo(e: KeyboardEvent): string {
  const rawKey = e.key === ' ' ? 'space' : e.key.toLowerCase();
  if (['control', 'shift', 'alt', 'meta'].includes(rawKey)) {
    return '';
  }
  // Shifted punctuation characters whose glyph already encodes Shift (?, +)
  // are kept cleanly without duplicating shift+ unless another modifier is held.
  const isIntrinsicShiftPunct = (rawKey === '?' || rawKey === '+') && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('ctrl');
  if (e.shiftKey && !isIntrinsicShiftPunct) parts.push('shift');
  if (e.altKey) parts.push('alt');
  parts.push(rawKey);
  return parts.join('+');
}

export function resolveShortcutCombo(
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  actionId: ShortcutActionId
): string {
  const meta = SHORTCUT_ACTION_META_BY_ID.get(actionId);
  const base = meta?.defaultCombo ?? '';
  if (prefs.shortcutPreset === 'custom') {
    const customVal = prefs.customShortcuts?.[actionId];
    return customVal ? normalizeShortcutCombo(customVal) : base;
  }
  const presetMap = SHORTCUT_PRESET_MAPS[prefs.shortcutPreset] ?? {};
  const presetVal = presetMap[actionId];
  const customOverride = prefs.customShortcuts?.[actionId];
  if (customOverride) return normalizeShortcutCombo(customOverride);
  return presetVal ? normalizeShortcutCombo(presetVal) : base;
}

const shortcutComboMapCache = new WeakMap<
  Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  ReadonlyMap<ShortcutActionId, string>
>();

/**
 * All actionId -> resolved combo pairs for one preferences object,
 * cached by the preferences object identity so a keydown handler can
 * look combos up without re-resolving (and re-normalizing) every
 * action on every key press. A new preferences object (settings
 * change) builds a fresh map once and reuses it until the next change.
 */
export function getShortcutComboMap(
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>
): ReadonlyMap<ShortcutActionId, string> {
  let map = shortcutComboMapCache.get(prefs);
  if (!map) {
    map = new Map(SHORTCUT_ACTION_META.map((m) => [m.id, resolveShortcutCombo(prefs, m.id)]));
    shortcutComboMapCache.set(prefs, map);
  }
  return map;
}

export function matchesShortcutAction(
  e: KeyboardEvent,
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  actionId: ShortcutActionId
): boolean {
  return matchesShortcutCombo(e, keyboardEventToCombo(e), resolveShortcutCombo(prefs, actionId));
}

/**
 * Test one key event against a pre-resolved target combo, with the
 * same JIS / US keyboard alias handling as matchesShortcutAction.
 * Keydown handlers resolve the event combo once and look the target
 * combos up in getShortcutComboMap, then call this per action instead
 * of matchesShortcutAction, so one keydown costs one
 * keyboardEventToCombo call and no per-action meta find.
 */
export function matchesShortcutCombo(
  e: KeyboardEvent,
  eventCombo: string,
  targetCombo: string
): boolean {
  if (!targetCombo) return false;
  if (!eventCombo) return false;
  if (eventCombo === targetCombo) return true;

  const noCtrlOrAlt = !e.ctrlKey && !e.metaKey && !e.altKey;
  // Support JIS / US keyboard variations on built-in punctuation defaults:
  // '=' (default zoom_in) accepts '+' as well
  if (targetCombo === '=' && noCtrlOrAlt && e.key === '+') {
    return true;
  }
  // '-' (default zoom_out) accepts '_' and Shift+Minus on JIS layouts
  if (targetCombo === '-' && noCtrlOrAlt && (e.key === '_' || (e.shiftKey && e.code === 'Minus'))) {
    return true;
  }
  // 'shift+[' / 'shift+]' (default eraser shrink/grow) accepts '{', '}', '「', '」', or BracketLeft/BracketRight
  if (
    targetCombo === 'shift+[' &&
    e.shiftKey &&
    noCtrlOrAlt &&
    (e.key === '{' || e.key === '「' || e.code === 'BracketLeft')
  ) {
    return true;
  }
  if (
    targetCombo === 'shift+]' &&
    e.shiftKey &&
    noCtrlOrAlt &&
    (e.key === '}' || e.key === '」' || e.code === 'BracketRight')
  ) {
    return true;
  }
  // '[' / ']' (brush shrink/grow) on JIS where '[' / ']' can differ by code
  if (targetCombo === '[' && !e.shiftKey && noCtrlOrAlt && e.key === '「') {
    return true;
  }
  if (targetCombo === ']' && !e.shiftKey && noCtrlOrAlt && e.key === '」') {
    return true;
  }
  // '?' even if reported as 'shift+/' or 'shift+?'
  if (targetCombo === '?' && noCtrlOrAlt && e.key === '?') {
    return true;
  }
  // Default Backspace alias for Delete when delete_selected is at its default 'delete'
  if (targetCombo === 'delete' && noCtrlOrAlt && !e.shiftKey && e.key === 'Backspace') {
    return true;
  }
  // Default Ctrl+Y alias for Redo when redo is at its default 'ctrl+shift+z'
  if (targetCombo === 'ctrl+shift+z' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'y') {
    return true;
  }
  // Default Alt+O / Alt+W aliases for toggle_outline when at its default 'shift+o'
  if (
    targetCombo === 'shift+o' &&
    !e.ctrlKey &&
    !e.metaKey &&
    e.altKey &&
    !e.shiftKey &&
    (e.key.toLowerCase() === 'o' || e.key.toLowerCase() === 'w' || e.code === 'KeyO' || e.code === 'KeyW')
  ) {
    return true;
  }

  // Support Alt+S matching Option+S on macOS where e.key may become 'ß' while e.code is 'KeyS'
  if (e.altKey && !e.ctrlKey && !e.metaKey && /^Key[A-Z]$/.test(e.code)) {
    const codeLetter = e.code.slice(3).toLowerCase();
    const fallbackCombo = [e.shiftKey ? 'shift' : null, 'alt', codeLetter]
      .filter(Boolean)
      .join('+');
    if (fallbackCombo === targetCombo) return true;
  }
  return false;
}

const BUILTIN_SHORTCUT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  '=': ['+'],
  '-': ['_'],
  'shift+[': ['{', 'shift+「'],
  'shift+]': ['}', 'shift+」'],
  '[': ['「'],
  ']': ['」'],
  delete: ['backspace'],
  'ctrl+shift+z': ['ctrl+y'],
  'shift+o': ['alt+o', 'alt+w'],
};

function getEquivalentShortcutCombos(combo: string): string[] {
  const aliases = BUILTIN_SHORTCUT_ALIASES[combo];
  return aliases ? [combo, ...aliases] : [combo];
}

export function findShortcutConflict(
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  candidateCombo: string,
  excludingActionId?: ShortcutActionId
): ShortcutActionMeta | null {
  const normalized = normalizeShortcutCombo(candidateCombo);
  if (!normalized) return null;
  const candidateEquivalents = new Set(getEquivalentShortcutCombos(normalized));
  for (const meta of SHORTCUT_ACTION_META) {
    if (meta.id === excludingActionId) continue;
    const resolved = resolveShortcutCombo(prefs, meta.id);
    if (!resolved) continue;
    const resolvedEquivalents = getEquivalentShortcutCombos(resolved);
    if (resolvedEquivalents.some((eq) => candidateEquivalents.has(eq))) {
      return meta;
    }
  }
  return null;
}

export function formatShortcutComboTokens(combo: string): string[] {
  if (!combo) return [];
  const normalized = normalizeShortcutCombo(combo);
  let parts: string[];
  if (normalized === '+') {
    parts = ['+'];
  } else if (normalized.endsWith('++')) {
    parts = [...normalized.slice(0, -2).split('+').filter(Boolean), '+'];
  } else {
    parts = normalized.split('+').filter(Boolean);
  }
  const tokens: string[] = [];
  parts.forEach((part, idx) => {
    if (idx > 0) tokens.push('+');
    if (part === 'ctrl') tokens.push('Ctrl / ⌘');
    else if (part === 'shift') tokens.push('Shift');
    else if (part === 'alt') tokens.push('Alt');
    else if (part === 'arrowleft') tokens.push('←');
    else if (part === 'arrowright') tokens.push('→');
    else if (part === 'arrowup') tokens.push('↑');
    else if (part === 'arrowdown') tokens.push('↓');
    else if (part === 'space') tokens.push('Space');
    else if (part === 'escape') tokens.push('Esc');
    else if (part === 'delete') tokens.push('Delete');
    else if (part === 'enter') tokens.push('Enter');
    else if (part === '=') tokens.push('+');
    else if (part.length === 1) tokens.push(part.toUpperCase());
    else tokens.push(part);
  });
  return tokens;
}

export function formatShortcutComboText(combo: string): string {
  return formatShortcutComboTokens(combo).join(' ');
}
