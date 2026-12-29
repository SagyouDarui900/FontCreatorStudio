/**
 * Storage keys management for Font Creator Studio (FCS).
 * Provides dual-read fallback: reads the new fcs_* key, falls back to legacy keys,
 * and always writes strictly to the new fcs_* key.
 */

export interface StorageKeyDefinition {
  primary: string;
  legacy?: readonly string[];
}

export const STORAGE_KEYS = {
  OUTLINE_MODE: {
    primary: 'fcs_outline_mode',
    legacy: ['glyph_canvas_outline_mode'],
  },
  GUIDE_ASSIST_OPEN: {
    primary: 'fcs_guide_assist_open',
    legacy: ['mojisaku_guide_assist_open'],
  },
  SHOW_SUBTOOLBAR: {
    primary: 'fcs_show_subtoolbar',
    legacy: ['mojisaku_show_subtoolbar'],
  },
  SHOW_TOUCH_LOUPE: {
    primary: 'fcs_show_touch_loupe',
  },
  AUTO_UNION_BRUSH: {
    primary: 'fcs_auto_union_brush',
    legacy: ['fontforge_auto_union_brush'],
  },
  AUTO_RESOLVE_BRUSH_OVERLAP: {
    primary: 'fcs_auto_resolve_brush_overlap',
    legacy: ['fontforge_auto_resolve_brush_overlap'],
  },
  AUTO_SMOOTH_BRUSH: {
    primary: 'fcs_auto_smooth_brush',
  },
  SMOOTH_STRENGTH: {
    primary: 'fcs_smooth_strength',
  },
  SMOOTH_PRESERVE_CORNERS: {
    primary: 'fcs_smooth_preserve_corners',
  },
  BRUSH_STABILIZER: {
    primary: 'fcs_brush_stabilizer',
  },
  SHOW_CENTROID: {
    primary: 'fcs_show_centroid',
  },
  BRUSH_STYLE: {
    primary: 'fcs_brush_style',
  },
  ACTIVE_PEN_PRESET_ID: {
    primary: 'fcs_active_pen_preset_id',
  },
  ACTIVE_PEN_PRESET: {
    primary: 'fcs_active_pen_preset',
  },
  PALM_REJECTION_MODE: {
    primary: 'fcs_palm_rejection_mode',
    legacy: ['mojisaku_palm_rejection_mode'],
  },
  BOTTOM_BAR_COLLAPSED: {
    primary: 'fcs_bottom_bar_collapsed',
    legacy: ['mojisaku_bottom_bar_collapsed'],
  },
  GLYPH_OVERLAY: {
    primary: 'fcs_glyph_overlay',
    legacy: ['font_editor_glyph_overlay_v1'],
  },
  SIDEBAR_WIDTH: {
    primary: 'fcs_sidebar_width',
    legacy: ['fontforge_sidebar_width'],
  },
  PEN_STROKE_WIDTH: {
    primary: 'fcs_pen_stroke_width',
    legacy: ['glyph_pen_stroke_width'],
  },
  PEN_CAP_STYLE: {
    primary: 'fcs_pen_cap_style',
    legacy: ['glyph_pen_cap_style'],
  },
  THEME_MODE: {
    primary: 'fcs_theme_mode',
    legacy: ['font_editor_theme_mode'],
  },
  TOOLBAR_POSITION: {
    primary: 'fcs_toolbar_position',
    legacy: ['font_editor_toolbar_position'],
  },
  RADICALS_WIDTH: {
    primary: 'fcs_radicals_width',
  },
  RADICALS_DENSITY: {
    primary: 'fcs_radicals_density',
  },
  RADICALS_FONT_STYLE_EXPANDED: {
    primary: 'fcs_radicals_font_style_expanded',
  },
  RADICALS_PLACEMENT_EXPANDED: {
    primary: 'fcs_radicals_placement_expanded',
  },
  RADICALS_FILTERS_EXPANDED: {
    primary: 'fcs_radicals_filters_expanded',
  },
  GRID_SETTINGS: {
    primary: 'fcs_grid_settings',
  },
  PEN_MODE: {
    primary: 'fcs_pen_mode',
  },
  SHOW_NODES: {
    primary: 'fcs_show_nodes',
  },
  NODE_STYLE: {
    primary: 'fcs_node_style',
  },
  ERASER_SIZE: {
    primary: 'fcs_eraser_size',
  },
  EXPORT_SETTINGS: {
    primary: 'fcs_export_settings',
  },
  USER_PREFERENCES: {
    primary: 'fcs_user_preferences_v1',
  },
  USER_PEN_PRESETS: {
    primary: 'mojisaku_user_pen_presets',
  },
  STICKY_BRUSH_CONFIGS: {
    primary: 'mojisaku_sticky_brush_configs',
  },
} as const;

export function getStorageItem(keyDef: StorageKeyDefinition, defaultValue: string | null = null): string | null {
  try {
    const val = localStorage.getItem(keyDef.primary);
    if (val !== null) return val;
    if (keyDef.legacy) {
      for (const legacyKey of keyDef.legacy) {
        const legVal = localStorage.getItem(legacyKey);
        if (legVal !== null) return legVal;
      }
    }
  } catch {
    // localStorage not accessible
  }
  return defaultValue;
}

export function getBooleanStorageItem(keyDef: StorageKeyDefinition, defaultValue: boolean): boolean {
  const val = getStorageItem(keyDef);
  if (val === null) return defaultValue;
  return val === 'true';
}

export function setStorageItem(keyDef: StorageKeyDefinition, value: string): void {
  try {
    localStorage.setItem(keyDef.primary, value);
  } catch {
    // quota exceeded or private mode
  }
}

export function setBooleanStorageItem(keyDef: StorageKeyDefinition, value: boolean): void {
  setStorageItem(keyDef, String(value));
}
