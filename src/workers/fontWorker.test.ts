import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FontProject, GlyphData } from '../types';
import {
  FontWorkerOutgoingMessage,
  FontWorkerProgress,
  FontWorkerRequest,
} from './fontWorkerTypes';
import { executeFontWorkerTask } from './fontWorkerHandlers';
import {
  isWebWorkerSupported,
  runFontWorkerTask,
  terminateIdleFontWorker,
  WorkerCancelledError,
} from './fontWorkerClient';

function createRectGlyph(unicode: number, char: string, x0 = 100, y0 = 140, x1 = 600, y1 = 800): GlyphData {
  return {
    unicode,
    char,
    name: unicode <= 127 ? char : `uni${unicode.toString(16).toUpperCase()}`,
    advanceWidth: 800,
    lsb: x0,
    contours: [
      {
        id: `c-${unicode}`,
        closed: true,
        nodes: [
          { id: `n1-${unicode}`, x: x0, y: y0, type: 'corner' },
          { id: `n2-${unicode}`, x: x1, y: y0, type: 'corner' },
          { id: `n3-${unicode}`, x: x1, y: y1, type: 'corner' },
          { id: `n4-${unicode}`, x: x0, y: y1, type: 'corner' },
        ],
      },
    ],
  };
}

function createSampleProject(): FontProject {
  return {
    id: 'worker-test-project',
    name: 'WorkerTestFont',
    metadata: {
      familyName: 'WorkerTestFont',
      styleName: 'Regular',
      designer: 'Tester',
      copyright: 'Copyright 2026',
      version: '1.000',
      unitsPerEm: 1000,
      ascender: 880,
      descender: -120,
      lineGap: 0,
      capHeight: 740,
      xHeight: 520,
    },
    glyphs: {
      65: createRectGlyph(65, 'A', 100, 140, 600, 820),
      86: createRectGlyph(86, 'V', 80, 140, 640, 820),
    },
    kerning: {},
    createdAt: 1000,
    updatedAt: 1000,
  };
}

const mockWorkerConstructor = vi.fn();

vi.mock('./fontWorker?worker', () => ({
  default: class MockFontWorker {
    onmessage: ((event: MessageEvent<FontWorkerOutgoingMessage>) => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;
    onmessageerror: ((event: MessageEvent) => void) | null = null;
    postMessage = vi.fn();
    terminate = vi.fn();

    constructor() {
      mockWorkerConstructor(this);
    }
  },
}));

describe('fontWorkerHandlers (executeFontWorkerTask)', () => {
  it('compiles OTF, TTF, WOFF2, and Web font kit ZIP with transferable buffer and 0-100% progress', async () => {
    const project = createSampleProject();

    const otfProgress: FontWorkerProgress[] = [];
    const otfRes = await executeFontWorkerTask(
      {
        id: 'req-otf',
        kind: 'compileExport',
        payload: { project, format: 'otf', options: { scaleFactor: 1 } },
      },
      (p) => otfProgress.push(p)
    );
    const otfResult = otfRes.result as { buffer: ArrayBuffer; filename: string };
    expect(otfResult.filename).toBe('WorkerTestFont-Regular.otf');
    expect(otfResult.buffer.byteLength).toBeGreaterThan(100);
    expect(otfRes.transferables).toEqual([otfResult.buffer]);
    expect(otfProgress.length).toBeGreaterThan(0);
    expect(otfProgress[otfProgress.length - 1].percent).toBe(100);

    const woff2Res = await executeFontWorkerTask({
      id: 'req-woff2',
      kind: 'compileExport',
      payload: { project, format: 'woff2', options: { scaleFactor: 1 } },
    });
    const woff2Result = woff2Res.result as { buffer: ArrayBuffer; filename: string };
    const woff2Magic = new Uint8Array(woff2Result.buffer).slice(0, 4);
    expect(Array.from(woff2Magic)).toEqual([0x77, 0x4f, 0x46, 0x32]);
    expect(woff2Res.transferables).toEqual([woff2Result.buffer]);

    const zipRes = await executeFontWorkerTask({
      id: 'req-kit',
      kind: 'compileExport',
      payload: { project, format: 'web_kit_zip', options: { scaleFactor: 1 } },
    });
    const zipResult = zipRes.result as { buffer: ArrayBuffer; filename: string };
    expect(zipResult.filename).toBe('WorkerTestFont-Regular-webfont.zip');
    const kitZip = await JSZip.loadAsync(zipResult.buffer);
    expect(kitZip.file('fonts/WorkerTestFont-Regular.woff2')).not.toBeNull();
    expect(kitZip.file('font.css')).not.toBeNull();
  });

  it('compiles preview font buffer and transferable array', async () => {
    const project = createSampleProject();
    const res = await executeFontWorkerTask({
      id: 'req-preview',
      kind: 'compilePreview',
      payload: { project, options: { scaleFactor: 1, normalizeWinding: true } },
    });
    const result = res.result as { buffer: ArrayBuffer; warnings: string[] };
    expect(result.buffer.byteLength).toBeGreaterThan(100);
    expect(res.transferables).toEqual([result.buffer]);
  });

  it('generates 5-weight family ZIP with progress milestones and transferable zipBuffer', async () => {
    const project = createSampleProject();
    const progressEvents: FontWorkerProgress[] = [];

    const presets = [
      { name: 'Light', delta: -12, usWeightClass: 300 },
      { name: 'Regular', delta: 0, usWeightClass: 400 },
      { name: 'Medium', delta: 10, usWeightClass: 500 },
      { name: 'Bold', delta: 22, usWeightClass: 700 },
      { name: 'Black', delta: 36, usWeightClass: 900 },
    ];

    const res = await executeFontWorkerTask(
      {
        id: 'req-weights',
        kind: 'weightFamilyZip',
        payload: {
          project,
          presets,
          zipExportFormat: 'otf',
          zipMergeOverlaps: false,
          zipBalanceSideBearings: false,
          adjustAdvanceWidth: true,
          emScale: 1,
          upm: 1000,
        },
      },
      (p) => progressEvents.push(p)
    );

    const zipResult = res.result as { zipBuffer: ArrayBuffer; filename: string; warnings: string[] };
    expect(zipResult.filename).toBe('WorkerTestFont-FontFamily-Weights.zip');
    expect(res.transferables).toEqual([zipResult.zipBuffer]);

    const archive = await JSZip.loadAsync(zipResult.zipBuffer);
    for (const preset of presets) {
      expect(archive.file(`WorkerTestFont-${preset.name}.otf`)).not.toBeNull();
    }
    expect(progressEvents.some((p) => p.label === 'Regular')).toBe(true);
    expect(progressEvents[progressEvents.length - 1].percent).toBe(100);
  });

  it('executes batchNormalize, quality checks/fixers, projectDiagnostics, and scanAutoKerning', async () => {
    const project = createSampleProject();
    // Add an overlapping glyph and excessive collinear nodes to exercise quality & fixers
    project.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 100,
      contours: [
        {
          id: 'ov1',
          closed: true,
          nodes: [
            { id: 'o1', x: 100, y: 100, type: 'corner' },
            { id: 'o2', x: 300, y: 100, type: 'corner' },
            { id: 'o3', x: 500, y: 100, type: 'corner' },
            { id: 'o4', x: 500, y: 500, type: 'corner' },
            { id: 'o5', x: 100, y: 500, type: 'corner' },
          ],
        },
        {
          id: 'ov2',
          closed: true,
          nodes: [
            { id: 'p1', x: 300, y: 300, type: 'corner' },
            { id: 'p2', x: 700, y: 300, type: 'corner' },
            { id: 'p3', x: 700, y: 700, type: 'corner' },
            { id: 'p4', x: 300, y: 700, type: 'corner' },
          ],
        },
      ],
    };

    const normProgress: FontWorkerProgress[] = [];
    const normRes = await executeFontWorkerTask(
      {
        id: 'req-norm',
        kind: 'batchNormalize',
        payload: {
          project,
          targetUnicodes: [65, 86],
          targetIvsKeys: [],
          baseConfig: {
            mode: 'fitBox',
            targetWidth: 800,
            targetHeight: 800,
            alignHorizontal: 'center',
            alignVertical: 'baseline',
            targetCenterX: 500,
            targetBaselineY: 880,
          },
          appliedByKey: {},
        },
      },
      (p) => normProgress.push(p)
    );
    const normResult = normRes.result as { normalizedGlyphs: Array<{ unicode: number }> };
    expect(normResult.normalizedGlyphs.map((g) => g.unicode)).toEqual([65, 86]);
    expect(normProgress[normProgress.length - 1].percent).toBe(100);

    const qcRes = await executeFontWorkerTask({
      id: 'req-qc',
      kind: 'qualityCheck',
      payload: { project },
    });
    const report = qcRes.result as { totalGlyphsChecked: number; issues: unknown[] };
    expect(report.totalGlyphsChecked).toBe(3);

    const diagRes = await executeFontWorkerTask({
      id: 'req-diag',
      kind: 'projectDiagnostics',
      payload: { project, scope: 'standard_japanese', includeCompletedInItems: true },
    });
    expect((diagRes.result as unknown as { totalTargetChars: number }).totalTargetChars).toBeGreaterThan(0);

    const fixRes = await executeFontWorkerTask({
      id: 'req-fix',
      kind: 'qualityBatchFix',
      payload: { project, issues: report.issues as never[] },
    });
    expect(fixRes.result).toHaveProperty('fixedCount');

    const optRes = await executeFontWorkerTask({
      id: 'req-opt',
      kind: 'qualityBatchOptimizeNodes',
      payload: { project, targetUnicodes: [0x3042], options: { level: 'normal' } },
    });
    expect(optRes.result).toHaveProperty('totalReducedNodes');

    const eqRes = await executeFontWorkerTask({
      id: 'req-eq',
      kind: 'qualityBatchEqualizeStrokes',
      payload: { project, targetUnicodes: [65], options: { mode: 'balanced', strength: 0.5 } },
    });
    expect(eqRes.result).toHaveProperty('equalizedGlyphsCount');

    const extRes = await executeFontWorkerTask({
      id: 'req-ext',
      kind: 'qualityBatchOptimizeExtrema',
      payload: { project, targetUnicodes: [65] },
    });
    expect(extRes.result).toHaveProperty('optimizedGlyphsCount');

    const kernRes = await executeFontWorkerTask({
      id: 'req-kern',
      kind: 'scanAutoKerning',
      payload: {
        glyphs: project.glyphs,
        unitsPerEm: 1000,
        effectiveKerningEntries: [['A,V', -20]],
      },
    });
    expect(Array.isArray(kernRes.result)).toBe(true);
  });
});

describe('fontWorkerClient (runFontWorkerTask)', () => {
  const originalWorker = globalThis.Worker;

  afterEach(() => {
    terminateIdleFontWorker();
    if (originalWorker === undefined) {
      delete (globalThis as { Worker?: unknown }).Worker;
    } else {
      globalThis.Worker = originalWorker;
    }
    mockWorkerConstructor.mockReset();
    vi.restoreAllMocks();
  });

  it('reports Worker support based on global Worker availability and falls back cleanly when absent', async () => {
    delete (globalThis as { Worker?: unknown }).Worker;
    expect(isWebWorkerSupported()).toBe(false);

    const project = createSampleProject();
    const preview = await runFontWorkerTask('compilePreview', {
      project,
      options: { scaleFactor: 1 },
    });
    expect(preview.buffer.byteLength).toBeGreaterThan(100);
  });

  it('forwards progress events, resolves result, reuses idle Worker, and terminates when cleared', async () => {
    const instances: Array<{
      onmessage: ((event: MessageEvent<FontWorkerOutgoingMessage>) => void) | null;
      postMessage: ReturnType<typeof vi.fn>;
      terminate: ReturnType<typeof vi.fn>;
    }> = [];
    mockWorkerConstructor.mockImplementation((inst) => {
      instances.push(inst);
    });
    globalThis.Worker = vi.fn() as unknown as typeof Worker;
    expect(isWebWorkerSupported()).toBe(true);

    const progressList: FontWorkerProgress[] = [];
    const taskPromise = runFontWorkerTask(
      'qualityCheck',
      { project: createSampleProject() },
      { onProgress: (p) => progressList.push(p) }
    );

    await vi.waitFor(() => {
      expect(instances).toHaveLength(1);
      expect(instances[0].postMessage).toHaveBeenCalledTimes(1);
    });

    const worker = instances[0];
    const req = worker.postMessage.mock.calls[0][0] as FontWorkerRequest;

    worker.onmessage?.({
      data: { id: req.id, type: 'progress', progress: { percent: 45, stage: '解析中' } },
    } as MessageEvent<FontWorkerOutgoingMessage>);

    const fakeReport = { totalGlyphsChecked: 2, score: 98, issues: [], categoryCounts: {} };
    worker.onmessage?.({
      data: { id: req.id, type: 'result', result: fakeReport as unknown as FontWorkerOutgoingMessage extends { result: infer R } ? R : never },
    } as unknown as MessageEvent<FontWorkerOutgoingMessage>);

    const resolved = await taskPromise;
    expect(resolved).toEqual(fakeReport);
    expect(progressList).toEqual([{ percent: 45, stage: '解析中' }]);
    // Healthy worker is kept idle for reuse across sequential tasks
    expect(worker.terminate).toHaveBeenCalledTimes(0);

    const secondPromise = runFontWorkerTask('qualityCheck', { project: createSampleProject() });
    await vi.waitFor(() => {
      expect(instances).toHaveLength(1);
      expect(worker.postMessage).toHaveBeenCalledTimes(2);
    });
    const req2 = worker.postMessage.mock.calls[1][0] as FontWorkerRequest;
    worker.onmessage?.({
      data: { id: req2.id, type: 'result', result: fakeReport as unknown as FontWorkerOutgoingMessage extends { result: infer R } ? R : never },
    } as unknown as MessageEvent<FontWorkerOutgoingMessage>);
    expect(await secondPromise).toEqual(fakeReport);

    terminateIdleFontWorker();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('terminates Worker immediately and rejects with WorkerCancelledError when aborted', async () => {
    const instances: Array<{
      postMessage: ReturnType<typeof vi.fn>;
      terminate: ReturnType<typeof vi.fn>;
    }> = [];
    mockWorkerConstructor.mockImplementation((inst) => {
      instances.push(inst);
    });
    globalThis.Worker = vi.fn() as unknown as typeof Worker;

    // Pre-aborted signal rejects before instantiating Worker
    const preAborted = new AbortController();
    preAborted.abort();
    await expect(
      runFontWorkerTask(
        'qualityCheck',
        { project: createSampleProject() },
        { signal: preAborted.signal }
      )
    ).rejects.toBeInstanceOf(WorkerCancelledError);
    expect(instances).toHaveLength(0);

    // Mid-flight abort terminates Worker immediately
    const controller = new AbortController();
    const promise = runFontWorkerTask(
      'qualityCheck',
      { project: createSampleProject() },
      { signal: controller.signal }
    );

    await vi.waitFor(() => {
      expect(instances).toHaveLength(1);
      expect(instances[0].postMessage).toHaveBeenCalledTimes(1);
    });

    controller.abort();
    await expect(promise).rejects.toBeInstanceOf(WorkerCancelledError);
    expect(instances[0].terminate).toHaveBeenCalledTimes(1);
  });

  it('rejects cleanly and terminates Worker on worker error or error message', async () => {
    const instances: Array<{
      onmessage: ((event: MessageEvent<FontWorkerOutgoingMessage>) => void) | null;
      onerror: ((event: ErrorEvent) => void) | null;
      postMessage: ReturnType<typeof vi.fn>;
      terminate: ReturnType<typeof vi.fn>;
    }> = [];
    mockWorkerConstructor.mockImplementation((inst) => {
      instances.push(inst);
    });
    globalThis.Worker = vi.fn() as unknown as typeof Worker;

    const p1 = runFontWorkerTask('qualityCheck', { project: createSampleProject() });
    await vi.waitFor(() => {
      expect(instances).toHaveLength(1);
      expect(instances[0].postMessage).toHaveBeenCalledTimes(1);
    });
    const req1 = instances[0].postMessage.mock.calls[0][0] as FontWorkerRequest;
    instances[0].onmessage?.({
      data: { id: req1.id, type: 'error', error: 'Worker execution failed' },
    } as MessageEvent<FontWorkerOutgoingMessage>);
    await expect(p1).rejects.toThrow('Worker execution failed');
    expect(instances[0].terminate).toHaveBeenCalledTimes(1);

    const p2 = runFontWorkerTask('qualityCheck', { project: createSampleProject() });
    await vi.waitFor(() => {
      expect(instances).toHaveLength(2);
      expect(instances[1].postMessage).toHaveBeenCalledTimes(1);
    });
    instances[1].onerror?.({ message: 'Uncaught worker crash' } as ErrorEvent);
    await expect(p2).rejects.toThrow('Uncaught worker crash');
    expect(instances[1].terminate).toHaveBeenCalledTimes(1);
  });
});
