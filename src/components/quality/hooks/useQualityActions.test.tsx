// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FontProject, GlyphData } from '../../../types';
import { QualityIssue } from '../../../utils/quality';
import { requestConfirm } from '../../modals/ConfirmDialog';
import { useQualityState } from './useQualityState';
import { useQualityActions } from './useQualityActions';

const mockRequestConfirm = vi.mocked(requestConfirm);

vi.mock('../../modals/ConfirmDialog', () => ({
  requestConfirm: vi.fn(async () => true),
  ConfirmDialog: () => null,
}));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeGlyph(unicode: number, char: string): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase()}`,
    advanceWidth: 1000,
    lsb: 100,
    contours: [
      {
        id: `c${unicode}`,
        closed: true,
        nodes: [
          { id: 'n1', x: 100, y: 200, type: 'corner' },
          { id: 'n2', x: 600, y: 200, type: 'corner' },
          { id: 'n3', x: 600, y: 800, type: 'corner' },
          { id: 'n4', x: 100, y: 800, type: 'corner' },
        ],
      },
    ],
  };
}

function makeProject(glyphs: GlyphData[]): FontProject {
  const map: Record<number, GlyphData> = {};
  for (const g of glyphs) map[g.unicode] = g;
  return {
    id: 'quality-actions-test',
    name: 'QualityActionsTest',
    metadata: {
      familyName: 'QualityActionsTest',
      styleName: 'Regular',
      designer: '',
      copyright: '',
      version: '1.000',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs: map,
    kerning: {},
    createdAt: 1,
    updatedAt: 1,
  } as unknown as FontProject;
}

type ProbeHandle = ReturnType<typeof useQualityActions> & {
  report: ReturnType<typeof useQualityState>['report'];
  diagReport: ReturnType<typeof useQualityState>['diagReport'];
  isScanning: boolean;
  isDiagScanning: boolean;
};

let latest: ProbeHandle | null = null;

function Probe({ project, isOpen }: { project: FontProject; isOpen: boolean }) {
  const state = useQualityState(project, 'light');
  const actions = useQualityActions({
    project,
    setProject: () => {},
    onClose: () => {},
    state,
    isOpen,
  });
  latest = {
    ...actions,
    report: state.report,
    diagReport: state.diagReport,
    isScanning: state.isScanning,
    isDiagScanning: state.isDiagScanning,
  };
  return null;
}

describe('useQualityActions async scan generation (Q-M5)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest = null;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function renderProbe(project: FontProject, isOpen: boolean) {
    act(() => {
      root.render(<Probe project={project} isOpen={isOpen} />);
    });
    if (!latest) throw new Error('Probe did not render');
    return latest;
  }

  it('discards a stale scan when a newer scan starts before it finishes', () => {
    const projectA = makeProject([makeGlyph(0x3042, 'あ')]);
    const projectB = makeProject([
      makeGlyph(0x3042, 'あ'),
      makeGlyph(0x3044, 'い'),
      makeGlyph(0x3046, 'う'),
    ]);
    renderProbe(projectA, true);
    act(() => {
      latest!.runScan();
    });
    // 新しいプロジェクトで再検査を開始する。古いタイマーは破棄される。
    renderProbe(projectB, true);
    act(() => {
      latest!.runScan();
    });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(latest!.report).not.toBeNull();
    expect(latest!.report!.totalGlyphsChecked).toBe(3);
    expect(latest!.isScanning).toBe(false);
  });

  it('does not apply scan results after the modal is closed', () => {
    const project = makeProject([makeGlyph(0x3042, 'あ')]);
    renderProbe(project, true);
    act(() => {
      latest!.runScan();
      latest!.runDiagnostics();
    });
    // 完了前にモーダルを閉じる。
    renderProbe(project, false);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(latest!.report).toBeNull();
    expect(latest!.diagReport).toBeNull();
    expect(latest!.isScanning).toBe(false);
    expect(latest!.isDiagScanning).toBe(false);
  });

  it('applies scan results normally while the modal stays open', () => {
    const project = makeProject([
      makeGlyph(0x3042, 'あ'),
      makeGlyph(0x3044, 'い'),
    ]);
    renderProbe(project, true);
    act(() => {
      latest!.runScan();
      latest!.runDiagnostics();
    });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(latest!.report).not.toBeNull();
    expect(latest!.report!.totalGlyphsChecked).toBe(2);
    expect(latest!.diagReport).not.toBeNull();
    expect(latest!.isScanning).toBe(false);
    expect(latest!.isDiagScanning).toBe(false);
  });
});

type Probe2Handle = ReturnType<typeof useQualityActions>;

let latest2: Probe2Handle | null = null;

function Probe2({
  project,
  setProject,
  onToast,
}: {
  project: FontProject;
  setProject: (p: FontProject) => void;
  onToast: (text: string, type?: string) => void;
}) {
  const state = useQualityState(project, 'light');
  const actions = useQualityActions({
    project,
    setProject: setProject as React.Dispatch<React.SetStateAction<FontProject>>,
    onClose: () => {},
    onShowToast: onToast as (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void,
    commitHistory: vi.fn(),
    commitAtomicBatch: vi.fn(),
    state,
    isOpen: true,
  });
  latest2 = actions;
  return null;
}

function makeOverlappingGlyph(): GlyphData {
  const rect = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
    id,
    closed: true,
    nodes: [
      { id: `${id}-0`, x: x0, y: y0, type: 'corner' as const },
      { id: `${id}-1`, x: x1, y: y0, type: 'corner' as const },
      { id: `${id}-2`, x: x1, y: y1, type: 'corner' as const },
      { id: `${id}-3`, x: x0, y: y1, type: 'corner' as const },
    ],
  });
  return {
    unicode: 0x3042,
    char: 'あ',
    name: 'uni3042',
    advanceWidth: 1000,
    lsb: 100,
    contours: [rect('c1', 100, 100, 500, 500), rect('c2', 300, 300, 700, 700)],
  };
}

function makeIntersectionIssue(): QualityIssue {
  return {
    id: 'intersect-3042',
    unicode: 0x3042,
    char: 'あ',
    glyphName: 'uni3042',
    type: 'path_intersection',
    severity: 'warning',
    title: '一筆書き交差・ストローク重なり（白抜きリスク）',
    description: 'test',
    details: {
      intersectionCount: 2,
      intersectionPoints: [
        { x: 300, y: 300 },
        { x: 500, y: 500 },
      ],
    },
    canAutoFix: true,
    autoFixType: 'merge_intersection',
  };
}

describe('useQualityActions intersection fix confirmation (finding 10)', () => {
  let container: HTMLDivElement;
  let root: Root;
  const setProject = vi.fn();
  const onToast = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    mockRequestConfirm.mockResolvedValue(true);
    setProject.mockClear();
    onToast.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latest2 = null;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function renderProbe2(project: FontProject) {
    act(() => {
      root.render(<Probe2 project={project} setProject={setProject} onToast={onToast} />);
    });
    if (!latest2) throw new Error('Probe2 did not render');
    return latest2;
  }

  it('shows intersection count, contour/node counts and the rasterization warning before a single fix, and applies it when confirmed', async () => {
    const project = makeProject([makeOverlappingGlyph()]);
    renderProbe2(project);
    await act(async () => {
      await latest2!.handleFixIssue(makeIntersectionIssue());
    });
    expect(mockRequestConfirm).toHaveBeenCalledTimes(1);
    const message = mockRequestConfirm.mock.calls[0][0] as string;
    expect(message).toContain('2 箇所');
    expect(message).toContain('対象輪郭 2 個');
    expect(message).toContain('ノード 8 個');
    expect(message).toContain('ラスター化');
    expect(message).toContain('0.1');
    expect(message).toContain('ベジェハンドル');
    expect(setProject).toHaveBeenCalledTimes(1);
    const arg = setProject.mock.calls[0][0] as FontProject | ((prev: FontProject) => FontProject);
    const updated = typeof arg === 'function' ? arg(project) : arg;
    expect(updated.glyphs[0x3042].contours).toHaveLength(1);
  });

  it('does not apply a single fix when the confirmation is cancelled', async () => {
    mockRequestConfirm.mockResolvedValue(false);
    const project = makeProject([makeOverlappingGlyph()]);
    renderProbe2(project);
    await act(async () => {
      await latest2!.handleFixIssue(makeIntersectionIssue());
    });
    expect(mockRequestConfirm).toHaveBeenCalledTimes(1);
    expect(setProject).not.toHaveBeenCalled();
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('キャンセル'), 'info');
  });

  it('confirms the batch intersection fix with aggregate counts and skips it when cancelled', async () => {
    const project = makeProject([makeOverlappingGlyph()]);
    renderProbe2(project);
    act(() => {
      latest2!.runScan();
    });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    await act(async () => {
      await latest2!.handleBatchFix('path_intersection');
    });
    expect(mockRequestConfirm).toHaveBeenCalledTimes(1);
    const message = mockRequestConfirm.mock.calls[0][0] as string;
    expect(message).toContain('1 文字');
    expect(message).toContain('交差合計');
    expect(message).toContain('ラスター化');
    expect(setProject).toHaveBeenCalledTimes(1);

    mockRequestConfirm.mockClear();
    setProject.mockClear();
    mockRequestConfirm.mockResolvedValue(false);
    await act(async () => {
      await latest2!.handleBatchFix('path_intersection');
    });
    expect(mockRequestConfirm).toHaveBeenCalledTimes(1);
    expect(setProject).not.toHaveBeenCalled();
  });
});
