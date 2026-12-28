import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  loadUserPenPresets,
  saveUserPenPresets,
  isValidPenPresetShape,
  validateImportedPenPresets,
  makeUniquePresetName,
  clampBrushWidth,
  DEFAULT_PEN_PRESETS,
  DEFAULT_BRUSH_CONFIGS,
  getBrushMenuDisplayWidth,
  loadStickyBrushConfigs,
  saveStickyBrushConfig,
  getStyleDefaultLineGap,
  getStyleDefaultDottedSpacing,
} from './presetData';
import { PEN_PRESETS } from './path/pressure';
import type { UserPenPreset } from '../types';

const PRESETS_KEY = 'mojisaku_user_pen_presets';

function createMemoryLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string): string | null => store.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      store.set(key, value);
    },
    removeItem: (key: string): void => {
      store.delete(key);
    },
    clear: (): void => {
      store.clear();
    },
  };
}

function makePreset(id: string, name: string, brushWidth = 38): UserPenPreset {
  return {
    id,
    name,
    isCustom: true,
    brushStyle: 'brush',
    brushWidth,
    pressureSensitivity: 'high',
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
  };
}

describe('presetData - pen preset validation and storage', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    (globalThis as Record<string, unknown>).localStorage = createMemoryLocalStorage();
  });

  afterEach(() => {
    warnSpy.mockRestore();
    delete (globalThis as Record<string, unknown>).localStorage;
  });

  it('clamps brush width to 4-150', () => {
    expect(clampBrushWidth(1)).toBe(4);
    expect(clampBrushWidth(200)).toBe(150);
    expect(clampBrushWidth(38)).toBe(38);
    expect(clampBrushWidth(NaN)).toBe(38);
  });

  it('rejects non-object, missing id, and missing name preset shapes', () => {
    expect(isValidPenPresetShape(null)).toBe(false);
    expect(isValidPenPresetShape('preset')).toBe(false);
    expect(isValidPenPresetShape({ name: 'x' })).toBe(false);
    expect(isValidPenPresetShape({ id: 'a' })).toBe(false);
    expect(isValidPenPresetShape({ id: 1, name: 'x' })).toBe(false);
    expect(isValidPenPresetShape(makePreset('a', 'x'))).toBe(true);
  });

  it('validates imported presets, drops invalid entries, and remaps duplicate ids', () => {
    const { valid, invalidCount, remappedCount } = validateImportedPenPresets(
      [
        makePreset('a', 'A', 300),
        { id: 'b' },
        'not-an-object',
        makePreset('a', 'A duplicate'),
      ],
      new Set(['a'])
    );
    expect(invalidCount).toBe(2);
    expect(remappedCount).toBe(2);
    expect(valid).toHaveLength(2);
    expect(valid[0].brushWidth).toBe(150);
    expect(new Set(valid.map((p) => p.id)).size).toBe(2);
  });

  it('keeps a saved empty preset list instead of restoring defaults', () => {
    expect(saveUserPenPresets([])).toBe(true);
    expect(loadUserPenPresets()).toEqual([]);
  });

  it('returns default presets when no preset key is saved', () => {
    expect(loadUserPenPresets()).toEqual(DEFAULT_PEN_PRESETS);
  });

  it('drops invalid entries when loading saved presets', () => {
    const storage = (globalThis as Record<string, unknown>).localStorage as {
      setItem: (key: string, value: string) => void;
    };
    storage.setItem(PRESETS_KEY, JSON.stringify([makePreset('a', 'A'), { id: 'b' }, null]));
    const loaded = loadUserPenPresets();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe('a');
  });

  it('clamps the round-C fields of imported presets to their ranges', () => {
    const { valid } = validateImportedPenPresets(
      [
        {
          ...makePreset('a', 'A'),
          taperStartTime: 150,
          taperEndTime: -5,
          nibSpacing: 0,
          jitterSpacing: 200,
          stabilizationMethod: 'sideways',
          speedStabilization: 140,
          legacyStabilization: 'yes',
          speedOpacityFactor: -150,
          pressureOpacityFactor: 120,
        },
      ],
      new Set()
    );
    expect(valid).toHaveLength(1);
    const p = valid[0];
    expect(p.taperStartTime).toBe(100);
    expect(p.taperEndTime).toBe(0);
    expect(p.nibSpacing).toBe(1);
    expect(p.jitterSpacing).toBe(100);
    expect(p.stabilizationMethod).toBe('pre');
    expect(p.speedStabilization).toBe(100);
    expect(p.legacyStabilization).toBe(false);
    expect(p.speedOpacityFactor).toBe(-100);
    expect(p.pressureOpacityFactor).toBe(100);
  });

  it('leaves absent round-C fields absent when importing', () => {
    const { valid } = validateImportedPenPresets([makePreset('b', 'B')], new Set());
    expect(valid).toHaveLength(1);
    expect(valid[0].taperStartTime).toBeUndefined();
    expect(valid[0].nibSpacing).toBeUndefined();
    expect(valid[0].stabilizationMethod).toBeUndefined();
  });

  it('clamps the round-D fields of imported presets to their ranges', () => {
    const { valid } = validateImportedPenPresets(
      [
        {
          ...makePreset('a', 'A'),
          lineCap: 'diagonal',
          lineJoin: 'curved',
          taperCurve: 'wavy',
          minWidth: -10,
          maxWidth: 300,
          inkPooling: 150,
          roughnessScale: -20,
          brushFlex: 250,
          doubleLineGap: 120,
          dottedSpacing: -5,
        },
      ],
      new Set()
    );
    expect(valid).toHaveLength(1);
    const p = valid[0];
    expect(p.lineCap).toBe('round');
    expect(p.lineJoin).toBe('miter');
    expect(p.taperCurve).toBe('linear');
    expect(p.minWidth).toBe(0);
    expect(p.maxWidth).toBe(150);
    expect(p.inkPooling).toBe(100);
    expect(p.roughnessScale).toBe(0);
    expect(p.brushFlex).toBe(100);
    expect(p.doubleLineGap).toBe(100);
    expect(p.dottedSpacing).toBe(0);
  });

  it('keeps valid round-D field values when importing', () => {
    const { valid } = validateImportedPenPresets(
      [
        {
          ...makePreset('a', 'A'),
          lineCap: 'square',
          lineJoin: 'bevel',
          taperCurve: 'steep',
          minWidth: 10,
          maxWidth: 80,
          inkPooling: 40,
          roughnessScale: 70,
          brushFlex: 30,
          doubleLineGap: 25,
          dottedSpacing: 35,
        },
      ],
      new Set()
    );
    expect(valid).toHaveLength(1);
    const p = valid[0];
    expect(p.lineCap).toBe('square');
    expect(p.lineJoin).toBe('bevel');
    expect(p.taperCurve).toBe('steep');
    expect(p.minWidth).toBe(10);
    expect(p.maxWidth).toBe(80);
    expect(p.inkPooling).toBe(40);
    expect(p.roughnessScale).toBe(70);
    expect(p.brushFlex).toBe(30);
    expect(p.doubleLineGap).toBe(25);
    expect(p.dottedSpacing).toBe(35);
  });

  it('leaves absent round-D fields absent when importing', () => {
    const { valid } = validateImportedPenPresets([makePreset('b', 'B')], new Set());
    expect(valid).toHaveLength(1);
    expect(valid[0].lineCap).toBeUndefined();
    expect(valid[0].lineJoin).toBeUndefined();
    expect(valid[0].taperCurve).toBeUndefined();
    expect(valid[0].minWidth).toBeUndefined();
    expect(valid[0].maxWidth).toBeUndefined();
    expect(valid[0].inkPooling).toBeUndefined();
    expect(valid[0].roughnessScale).toBeUndefined();
    expect(valid[0].brushFlex).toBeUndefined();
    expect(valid[0].doubleLineGap).toBeUndefined();
    expect(valid[0].dottedSpacing).toBeUndefined();
  });

  it('numbers duplicate preset names', () => {
    const names = new Set(['カスタムペン', 'カスタムペン 2']);
    expect(makeUniquePresetName('カスタムペン', names)).toBe('カスタムペン 3');
    expect(makeUniquePresetName('新しい名前', names)).toBe('新しい名前');
  });

  it('covers all 25 brush styles with unique ids and PEN_PRESETS default widths', () => {
    expect(DEFAULT_PEN_PRESETS).toHaveLength(25);
    const ids = DEFAULT_PEN_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const byStyle = new Map(DEFAULT_PEN_PRESETS.map((p) => [p.brushStyle, p]));
    const expectedStyles = [
      'mincho_nib',
      'g_pen',
      'reisho_chisel',
      'marker',
      'ballpoint',
      'chalk',
      'highlighter',
      'pixel_dot',
      'polygon',
      'wobbly',
      'double_line',
      'dotted',
      'bristle',
      'reed',
      'round_nib',
      'fine_brush',
    ] as const;
    for (const style of expectedStyles) {
      const preset = byStyle.get(style);
      expect(preset).toBeDefined();
      const penInfo = PEN_PRESETS.find((p) => p.id === style);
      expect(penInfo).toBeDefined();
      expect(preset!.brushWidth).toBe(penInfo!.defaultWidth);
    }
    for (const preset of DEFAULT_PEN_PRESETS) {
      expect(preset.autoUnionBrush).toBe(false);
    }
    for (const config of Object.values(DEFAULT_BRUSH_CONFIGS)) {
      expect(config.autoUnionBrush).toBe(false);
    }
  });
});

describe('M10 brush menu display width', () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>).localStorage = createMemoryLocalStorage();
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>).localStorage;
  });

  it('shows the sticky width that selecting the style applies, not PEN_PRESETS.defaultWidth', () => {
    // PEN_PRESETS says brush 45 / signpen 38, but the sticky default
    // (and the width handleChangeBrushStyle restores) is 42 / 22.
    expect(getBrushMenuDisplayWidth('brush')).toBe(42);
    expect(getBrushMenuDisplayWidth('signpen')).toBe(22);
    expect(getBrushMenuDisplayWidth('sumi')).toBe(54);
    expect(getBrushMenuDisplayWidth('sharp')).toBe(36);
    expect(getBrushMenuDisplayWidth('marker')).toBe(32);
  });

  it('follows a saved sticky width after the user changes it', () => {
    saveStickyBrushConfig('brush', { brushWidth: 60 });
    expect(getBrushMenuDisplayWidth('brush')).toBe(60);
    expect(getBrushMenuDisplayWidth('signpen')).toBe(22);
  });
});

describe('M14 style default line gaps', () => {
  it('returns 30 for double_line / dotted and 0 for other styles', () => {
    expect(getStyleDefaultLineGap('double_line')).toBe(30);
    expect(getStyleDefaultLineGap('brush')).toBe(0);
    expect(getStyleDefaultDottedSpacing('dotted')).toBe(30);
    expect(getStyleDefaultDottedSpacing('brush')).toBe(0);
  });
});

describe('custom pen sanitization regression tests', () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>).localStorage = createMemoryLocalStorage();
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>).localStorage;
  });

  it('fills safe defaults for minimal imported presets and marks custom presets editable', () => {
    const { valid } = validateImportedPenPresets(
      [{ id: 'minimal-1', name: '最小プリセット', brushWidth: 20 }],
      new Set()
    );
    expect(valid).toHaveLength(1);
    const p = valid[0];
    expect(p.isCustom).toBe(true);
    expect(p.brushStyle).toBe('brush');
    expect(p.brushWidth).toBe(20);
    expect(p.pressureSensitivity).toBe('high');
    expect(p.autoSmoothBrush).toBe(true);
    expect(p.smoothStrength).toBe('standard');
    expect(p.smoothPreserveCorners).toBe(true);
    expect(p.autoUnionBrush).toBe(false);
  });

  it('clamps extended taper, shape, jitter, dynamic, texture, and curve fields on import', () => {
    const { valid } = validateImportedPenPresets(
      [
        {
          ...makePreset('ext-1', 'Ext'),
          brushStyle: 'not_a_real_style',
          pressureSensitivity: 'ultra',
          smoothStrength: 'extreme',
          smoothingIntensity: 180,
          taperStartLength: -10,
          taperEndWidth: 200,
          nibAngle: 300,
          nibAspectRatio: -5,
          jitterSize: 150,
          speedWidthFactor: -250,
          inkBleed: 120,
          axisSlant: 90,
          edgeRoughness: -15,
          tipSharpness: 140,
          pressureGamma: 9,
          taperTipShape: 'flat',
          pressureCurve: {
            enabled: true,
            p1: { x: -1, y: 2 },
            p2: { x: 'bad', y: 0.5 },
            minThreshold: 0.8,
            maxThreshold: 0.2,
            presetId: 'unknown',
          },
        },
      ],
      new Set()
    );
    const p = valid[0];
    expect(p.brushStyle).toBe('brush');
    expect(p.pressureSensitivity).toBe('high');
    expect(p.smoothStrength).toBe('standard');
    expect(p.smoothingIntensity).toBe(100);
    expect(p.taperStartLength).toBe(0);
    expect(p.taperEndWidth).toBe(100);
    expect(p.nibAngle).toBe(180);
    expect(p.nibAspectRatio).toBe(0);
    expect(p.jitterSize).toBe(100);
    expect(p.speedWidthFactor).toBe(-100);
    expect(p.inkBleed).toBe(100);
    expect(p.axisSlant).toBe(45);
    expect(p.edgeRoughness).toBe(0);
    expect(p.tipSharpness).toBe(100);
    expect(p.pressureGamma).toBe(2.5);
    expect(p.taperTipShape).toBe('round');
    expect(p.pressureCurve).toEqual({
      enabled: true,
      p1: { x: 0, y: 1 },
      p2: { x: 0.67, y: 0.5 },
      minThreshold: 0.8,
      maxThreshold: 0.81,
      presetId: 'custom',
    });
  });

  it('validates corrupted sticky brush configs on load', () => {
    const storage = (globalThis as Record<string, unknown>).localStorage as {
      setItem: (key: string, value: string) => void;
    };
    storage.setItem(
      'mojisaku_sticky_brush_configs',
      JSON.stringify({
        brush: {
          brushWidth: 999,
          pressureSensitivity: 'invalid',
          smoothStrength: 'invalid',
          smoothingIntensity: 250,
          autoSmoothBrush: 'yes',
        },
      })
    );
    const configs = loadStickyBrushConfigs();
    expect(configs.brush.brushWidth).toBe(150);
    expect(configs.brush.pressureSensitivity).toBe(DEFAULT_BRUSH_CONFIGS.brush.pressureSensitivity);
    expect(configs.brush.smoothStrength).toBe(DEFAULT_BRUSH_CONFIGS.brush.smoothStrength);
    expect(configs.brush.smoothingIntensity).toBe(100);
    expect(configs.brush.autoSmoothBrush).toBe(DEFAULT_BRUSH_CONFIGS.brush.autoSmoothBrush);
  });
});
