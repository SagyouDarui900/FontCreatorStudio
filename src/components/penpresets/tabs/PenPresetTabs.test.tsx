// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserPenPreset } from '../../../types';
import { TaperTab } from './TaperTab';
import { ShapeTab } from './ShapeTab';
import { RandomTab } from './RandomTab';
import { SettingsTab } from './SettingsTab';
import { DynamicTab } from './DynamicTab';
import { BasicTab } from './BasicTab';
import { TextureTab } from './TextureTab';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()!();
});

function render(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(node);
  });
  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };
  cleanups.push(cleanup);
  return { container, cleanup };
}

function defaultPreset(): UserPenPreset {
  return {
    id: 'default-brush',
    name: '標準毛筆ペン',
    isCustom: false,
    brushStyle: 'brush',
    brushWidth: 38,
    pressureSensitivity: 'high',
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: true,
    autoUnionBrush: true,
    smoothingIntensity: 55,
    taperStartLength: 0,
    taperEndLength: 0,
    taperStartWidth: 100,
    taperEndWidth: 100,
    taperStartOpacity: 100,
    taperEndOpacity: 100,
    taperStartTime: 100,
    taperEndTime: 100,
    forceTaper: false,
    forceTaperEnd: false,
    taperTipShape: 'round',
    nibAngle: 0,
    nibAspectRatio: 0,
    nibFollowDirection: false,
    nibSpacing: 1,
    constantWidth: false,
    antiAlias: true,
    jitterPosition: 0,
    jitterConstrainPerp: true,
    jitterSize: 0,
    jitterOpacity: 0,
    jitterAngle: 0,
    jitterSpacing: 0,
    speedWidthFactor: 0,
    speedOpacityFactor: 0,
    speedFeatherFactor: 0,
    pressureWidthFactor: 0,
    pressureOpacityFactor: 0,
    pressureFeatherFactor: 0,
    stabilizationMethod: 'pre',
    speedStabilization: 0,
    legacyStabilization: false,
    inkBleed: 0,
    axisSlant: 0,
    edgeRoughness: 0,
    tipSharpness: 0,
    pressureGamma: 1.0,
  };
}

function tabProps() {
  return {
    workingPreset: defaultPreset(),
    setWorkingPreset: vi.fn() as React.Dispatch<React.SetStateAction<UserPenPreset>>,
  };
}

describe('pen preset tabs show the round-C editors', () => {
  it('TaperTab shows the entry and exit time editors', () => {
    const { container } = render(<TaperTab {...tabProps()} />);
    expect(container.textContent).toContain('入りの時間');
    expect(container.textContent).toContain('抜きの時間');
    expect(container.textContent).not.toContain('時間による入り抜きは描画に反映されません');
  });

  it('ShapeTab shows the nib spacing editor', () => {
    const { container } = render(<ShapeTab {...tabProps()} />);
    expect(container.textContent).toContain('筆先間隔');
    expect(container.textContent).not.toContain('筆先間隔はベクター輪郭に反映されません');
  });

  it('RandomTab shows the spacing jitter editor', () => {
    const { container } = render(<RandomTab {...tabProps()} />);
    expect(container.textContent).toContain('間隔ランダム');
    expect(container.textContent).not.toContain('間隔ランダムはベクター輪郭に反映されません');
  });

  it('SettingsTab shows the stabilization method, fast-stroke strength, and legacy toggle', () => {
    const { container } = render(<SettingsTab {...tabProps()} />);
    expect(container.textContent).toContain('事前補正');
    expect(container.textContent).toContain('事後補正');
    expect(container.textContent).toContain('高速時補正強度');
    expect(container.textContent).toContain('旧方式の事前補正');
    expect(container.textContent).not.toContain('補正方法・高速時補正強度・旧方式の事前補正は描画に反映されません');
  });

  it('DynamicTab still notes that speed and pressure opacity are not reflected', () => {
    const { container } = render(<DynamicTab {...tabProps()} />);
    expect(container.textContent).not.toContain('速度:不透明度');
    expect(container.textContent).not.toContain('筆圧:不透明度');
    expect(container.textContent).toContain('速度・筆圧による不透明度変化はベクター輪郭に反映されません');
  });
});

describe('pen preset tabs show the round-D editors', () => {
  it('BasicTab shows the min and max width editors', () => {
    const { container } = render(<BasicTab {...tabProps()} />);
    expect(container.textContent).toContain('最小太さ');
    expect(container.textContent).toContain('最大太さ');
  });

  it('ShapeTab shows the line cap and line join selectors and the round-B gap editors', () => {
    const { container } = render(<ShapeTab {...tabProps()} />);
    expect(container.textContent).toContain('線端の形状');
    expect(container.textContent).toContain('丸 (ラウンド)');
    expect(container.textContent).toContain('四角 (スクエア)');
    expect(container.textContent).toContain('切りっぱなし');
    expect(container.textContent).toContain('角の接合');
    expect(container.textContent).toContain('尖らせる');
    expect(container.textContent).toContain('丸める');
    expect(container.textContent).toContain('切り落とす');
    expect(container.textContent).toContain('二重線の間隔');
    expect(container.textContent).toContain('点線の間隔');
    expect(container.textContent).toContain('ラウンドBで追加');
  });

  it('TaperTab shows the taper curve selector', () => {
    const { container } = render(<TaperTab {...tabProps()} />);
    expect(container.textContent).toContain('入り抜きのカーブ');
    expect(container.textContent).toContain('緩やか');
  });

  it('TextureTab shows the ink pooling and roughness grain editors', () => {
    const { container } = render(<TextureTab {...tabProps()} />);
    expect(container.textContent).toContain('墨だまりの強さ');
    expect(container.textContent).toContain('荒れの粒の大きさ');
  });

  it('DynamicTab shows the brush flex editor', () => {
    const { container } = render(<DynamicTab {...tabProps()} />);
    expect(container.textContent).toContain('筆のしなり');
  });
});

describe('M13 sharp-style controls are disabled', () => {
  const sharpNote = '角筆・多角形ペン・角丸筆では描画に反映されません';

  it('ShapeTab disables the nib, spacing and cap/join controls for sharp styles', () => {
    const { container } = render(
      <ShapeTab {...tabProps()} isSharpStyle={true} />
    );
    expect(container.textContent).toContain(sharpNote);
    // Nib angle slider is disabled.
    const ranges = Array.from(container.querySelectorAll('input[type="range"]'));
    expect(ranges.length).toBeGreaterThan(0);
    expect(ranges.every((r) => (r as HTMLInputElement).disabled)).toBe(true);
    // Line-cap buttons are disabled.
    const capButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('丸 (ラウンド)')
    );
    expect(capButton).toBeDefined();
    expect((capButton as HTMLButtonElement).disabled).toBe(true);
    expect(capButton?.getAttribute('title')).toBe(sharpNote);
  });

  it('ShapeTab leaves the same controls enabled for other styles', () => {
    const { container } = render(<ShapeTab {...tabProps()} />);
    expect(container.textContent).not.toContain(sharpNote);
    const ranges = Array.from(container.querySelectorAll('input[type="range"]'));
    expect(ranges.some((r) => !(r as HTMLInputElement).disabled)).toBe(true);
  });

  it('SettingsTab disables the stabilizer controls for sharp styles', () => {
    const { container } = render(
      <SettingsTab {...tabProps()} isSharpStyle={true} />
    );
    expect(container.textContent).toContain(sharpNote);
    const switches = Array.from(container.querySelectorAll('button[role="switch"]'));
    // autoSmoothBrush, legacyStabilization and smoothPreserveCorners
    // are disabled; autoUnionBrush stays enabled.
    const disabled = switches.filter((b) => (b as HTMLButtonElement).disabled);
    expect(disabled.length).toBe(3);
  });

  it('TaperTab disables the time and force-taper controls for sharp styles', () => {
    const { container } = render(
      <TaperTab {...tabProps()} isSharpStyle={true} />
    );
    const switches = Array.from(container.querySelectorAll('button[role="switch"]'));
    expect(switches.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  });

  it('DynamicTab and RandomTab disable only the speed / angle / spacing controls', () => {
    const dynamic = render(<DynamicTab {...tabProps()} isSharpStyle={true} />);
    const dynamicRanges = Array.from(
      dynamic.container.querySelectorAll('input[type="range"]')
    );
    // speedWidthFactor and speedFeatherFactor disabled; the three
    // pressure / brushFlex sliders stay enabled.
    expect(dynamicRanges.filter((r) => (r as HTMLInputElement).disabled).length).toBe(2);
    const random = render(<RandomTab {...tabProps()} isSharpStyle={true} />);
    const randomRanges = Array.from(
      random.container.querySelectorAll('input[type="range"]')
    );
    // jitterAngle and jitterSpacing disabled; the other three stay enabled.
    expect(randomRanges.filter((r) => (r as HTMLInputElement).disabled).length).toBe(2);
  });
});

describe('L11 tab fallbacks match the drawing defaults', () => {
  function sparsePreset(): UserPenPreset {
    return {
      id: 'sparse',
      name: 'sparse',
      brushStyle: 'brush',
      brushWidth: 38,
      pressureSensitivity: 'high',
      autoSmoothBrush: true,
      smoothStrength: 'standard',
      smoothPreserveCorners: true,
      autoUnionBrush: true,
    } as UserPenPreset;
  }

  it('TaperTab falls back to taper widths 100 / lengths 0 and forceTaper false', () => {
    const { container } = render(
      <TaperTab workingPreset={sparsePreset()} setWorkingPreset={vi.fn() as any} />
    );
    const values = Array.from(container.querySelectorAll('input[type="range"]')).map(
      (r) => (r as HTMLInputElement).value
    );
    // Order: start width, end width, start length, end length,
    // start opacity, end opacity, start time, end time.
    expect(values).toEqual(['100', '100', '0', '0', '100', '100', '100', '100']);
    const switches = Array.from(container.querySelectorAll('button[role="switch"]'));
    expect(switches).toHaveLength(2);
    expect(switches[0].getAttribute('aria-checked')).toBe('false');
    expect(switches[1].getAttribute('aria-checked')).toBe('false');
  });

  it('ShapeTab falls back to nibAngle 0', () => {
    const { container } = render(
      <ShapeTab workingPreset={sparsePreset()} setWorkingPreset={vi.fn() as any} />
    );
    const values = Array.from(container.querySelectorAll('input[type="range"]')).map(
      (r) => (r as HTMLInputElement).value
    );
    // Order: nibAspectRatio, nibAngle, nibSpacing, doubleLineGap, dottedSpacing.
    expect(values).toEqual(['0', '0', '1', '0', '0']);
  });
});

describe('M14 switching to double_line / dotted sets the style default gap', () => {
  it('sets doubleLineGap to 30 when switching from a brush preset with gap 0', async () => {
    const { TypeTab } = await import('./TypeTab');
    const setWorkingPreset = vi.fn();
    const { container } = render(
      <TypeTab
        workingPreset={{ ...defaultPreset(), doubleLineGap: 0, dottedSpacing: 0 }}
        setWorkingPreset={setWorkingPreset as any}
      />
    );
    const doubleButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('二重線ペン')
    );
    expect(doubleButton).toBeDefined();
    act(() => {
      doubleButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(setWorkingPreset).toHaveBeenCalledTimes(1);
    const updater = setWorkingPreset.mock.calls[0][0] as (
      prev: UserPenPreset
    ) => UserPenPreset;
    const next = updater({ ...defaultPreset(), doubleLineGap: 0 } as UserPenPreset);
    expect(next.brushStyle).toBe('double_line');
    expect(next.doubleLineGap).toBe(30);

    const dottedButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('点線ペン')
    );
    act(() => {
      dottedButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const dottedUpdater = setWorkingPreset.mock.calls[1][0] as (
      prev: UserPenPreset
    ) => UserPenPreset;
    const dottedNext = dottedUpdater({ ...defaultPreset(), dottedSpacing: 0 } as UserPenPreset);
    expect(dottedNext.brushStyle).toBe('dotted');
    expect(dottedNext.dottedSpacing).toBe(30);
  });

  it('keeps an explicit non-zero gap when switching styles', async () => {
    const { TypeTab } = await import('./TypeTab');
    const setWorkingPreset = vi.fn();
    const { container } = render(
      <TypeTab
        workingPreset={{ ...defaultPreset(), doubleLineGap: 50 }}
        setWorkingPreset={setWorkingPreset as any}
      />
    );
    const doubleButton = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('二重線ペン')
    );
    act(() => {
      doubleButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const updater = setWorkingPreset.mock.calls[0][0] as (
      prev: UserPenPreset
    ) => UserPenPreset;
    expect(updater({ ...defaultPreset(), doubleLineGap: 50 } as UserPenPreset).doubleLineGap).toBe(50);
  });
});
