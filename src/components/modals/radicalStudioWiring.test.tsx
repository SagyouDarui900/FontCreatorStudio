// @vitest-environment jsdom
import React, { createRef } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModalProvider, useModalContext } from '../../contexts/ModalContext';
import { AppModalsHost } from './AppModalsHost';
import { RadicalsDrawer } from '../RadicalsDrawer';
import { ToolsMenuDropdown } from '../header/ToolsMenuDropdown';
import { QualityIssueCard } from '../quality/panels/QualityIssueCard';
import { HeatmapCanvasView } from '../density/HeatmapCanvasView';
import { createDefaultProject } from '../../utils/font/projectDefaults';
import { getThemeClasses } from '../../utils/theme';
import { DEFAULT_PRESSURE_CURVES } from '../../utils/presetData';
import { unionContours } from '../../utils/path';
import type { FontProject, PathContour, TraceSettings } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function createUpm2048Project(): FontProject {
  const base = createDefaultProject();
  return {
    ...base,
    id: 'upm-2048-proj',
    metadata: {
      ...base.metadata,
      unitsPerEm: 2048,
      ascender: 1638,
      descender: -410,
      capHeight: 1434,
      xHeight: 1024,
    },
    glyphs: {
      0x3042: {
        unicode: 0x3042,
        char: 'あ',
        name: 'uni3042',
        advanceWidth: 2048,
        lsb: 100,
        contours: [
          {
            id: 'c1',
            closed: true,
            nodes: [
              { id: 'p1', x: 300, y: 300, type: 'corner' },
              { id: 'p2', x: 1700, y: 300, type: 'corner' },
              { id: 'p3', x: 1700, y: 1600, type: 'corner' },
              { id: 'p4', x: 300, y: 1600, type: 'corner' },
            ],
          },
        ],
      },
    },
  };
}

describe('Code review fixes verification', () => {
  beforeEach(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      return {
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        bezierCurveTo: vi.fn(),
        quadraticCurveTo: vi.fn(),
        closePath: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        scale: vi.fn(),
        setLineDash: vi.fn(),
        fillText: vi.fn(),
        measureText: vi.fn(() => ({ width: 10 })),
        createImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
        putImageData: vi.fn(),
        getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
        drawImage: vi.fn(),
      } as unknown as RenderingContext;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mounts RadicalStudioModal via AppModalsHost when RadicalsDrawer Studio button is clicked and closes on Escape', async () => {
    const project = createDefaultProject();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const traceSettings: TraceSettings = {
      enabled: false,
      type: 'image',
      text: 'あ',
      fontFamily: "'Noto Sans JP', sans-serif",
      fontSize: 800,
      opacity: 0.5,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      rotation: 0,
      contrast: 1,
      brightness: 1,
    };

    function Harness() {
      const { openModal } = useModalContext();
      return (
        <>
          <RadicalsDrawer
            isOpen={true}
            onClose={vi.fn()}
            onInsertRadical={vi.fn()}
            currentContours={[]}
            selectedChar="あ"
            allGlyphs={project.glyphs}
            theme="light"
            ascender={project.metadata.ascender}
            unitsPerEm={project.metadata.unitsPerEm}
            onOpenRadicalStudio={() => openModal('radicalStudio')}
          />
          <AppModalsHost
            project={project}
            setProject={vi.fn()}
            selectedChar="あ"
            selectedUnicode={0x3042}
            onSelectGlyph={vi.fn()}
            theme="light"
            themeClasses={getThemeClasses('light')}
            isLight={true}
            changeTheme={vi.fn()}
            showToast={vi.fn()}
            commitHistory={vi.fn()}
            traceSettings={traceSettings}
            setTraceSettings={vi.fn()}
            overlaySettings={{
              enabled: false,
              referenceChar: '',
              opacity: 0.3,
              color: '#000000',
              renderMode: 'outline',
              offsetX: 0,
              offsetY: 0,
              scale: 1,
              showMetrics: false,
            }}
            setOverlaySettings={vi.fn()}
            onApplySvgContours={vi.fn()}
            onInsertRadical={vi.fn()}
            onBatchInsertRadical={vi.fn()}
            brushStyle="brush"
            brushWidth={36}
            pressureSensitivity="normal"
            pressureCurve={DEFAULT_PRESSURE_CURVES.normal}
            smoothingIntensity={5}
            autoSmoothBrush={true}
            smoothStrength="standard"
            smoothPreserveCorners={true}
            autoUnionBrush={true}
            penPresets={[]}
            setPenPresets={vi.fn()}
            onApplyPenPreset={vi.fn()}
            onChangePressureCurve={vi.fn()}
          />
        </>
      );
    }

    try {
      act(() => {
        root.render(
          <ModalProvider>
            <Harness />
          </ModalProvider>
        );
      });

      const studioBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.getAttribute('title')?.includes('カスタム部首・フォントパーツスタジオを開く')
      );
      expect(studioBtn).toBeDefined();

      act(() => {
        studioBtn!.click();
      });

      // RadicalStudioModal is lazy-loaded; the chunk takes several seconds
      // to load in this environment, longer than vi.waitFor's 1000 ms
      // default and the 5000 ms default test timeout.
      await vi.waitFor(
        () => {
          const dialog = container.querySelector('[role="dialog"][aria-label="部首・作字パーツ工房"]');
          expect(dialog).not.toBeNull();
        },
        { timeout: 20000 }
      );

      // Flush React's scheduled passive useEffect hooks (ModalStackFrame / RadicalStudioModal
      // keydown listeners) before dispatching Escape under heavy parallel suite load.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });

      await vi.waitFor(
        () => {
          const dialog = container.querySelector('[role="dialog"][aria-label="部首・作字パーツ工房"]');
          expect(dialog).toBeNull();
        },
        { timeout: 20000 }
      );
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  }, 30000);

  it('mounts RadicalStudioModal via AppModalsHost when the header Tools menu card is clicked', async () => {
    if (typeof window.matchMedia !== 'function') {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });
    }
    const project = createDefaultProject();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const traceSettings: TraceSettings = {
      enabled: false,
      type: 'image',
      text: 'あ',
      fontFamily: "'Noto Sans JP', sans-serif",
      fontSize: 800,
      opacity: 0.5,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      rotation: 0,
      contrast: 1,
      brightness: 1,
    };

    function Harness() {
      const { openModal } = useModalContext();
      return (
        <>
          <ToolsMenuDropdown
            isOpen
            onToggleOpen={vi.fn()}
            onClose={vi.fn()}
            menuRef={createRef<HTMLDivElement>()}
            isLight
            theme="light"
            onOpenExportModal={vi.fn()}
            onOpenPixelStudio={vi.fn()}
            onOpenRadicalStudio={() => openModal('radicalStudio')}
            onOpenPenPresetsModal={vi.fn()}
            onOpenTraceModal={vi.fn()}
            onOpenSvgModal={vi.fn()}
            onOpenGlyphSynthesisModal={vi.fn()}
            onOpenBatchNormalizeModal={vi.fn()}
            onOpenWeightInterpolationModal={vi.fn()}
            onOpenKerningModal={vi.fn()}
            onOpenQualityModal={vi.fn()}
            onOpenGlyphCompareModal={vi.fn()}
            onOpenOpenTypeFeaturesModal={vi.fn()}
            onOpenMojikumiStudio={vi.fn()}
            onOpenGridFittingModal={vi.fn()}
            onTriggerImportTtf={vi.fn()}
            onTriggerLoadProjectJson={vi.fn()}
            onSaveProjectJson={vi.fn()}
            onOpenFontInfoModal={vi.fn()}
            onOpenStorageManagerModal={vi.fn()}
            onOpenShortcutsModal={vi.fn()}
            onOpenThemeMenu={vi.fn()}
            onStartNewProject={vi.fn()}
          />
          <AppModalsHost
            project={project}
            setProject={vi.fn()}
            selectedChar="あ"
            selectedUnicode={0x3042}
            onSelectGlyph={vi.fn()}
            theme="light"
            themeClasses={getThemeClasses('light')}
            isLight={true}
            changeTheme={vi.fn()}
            showToast={vi.fn()}
            commitHistory={vi.fn()}
            traceSettings={traceSettings}
            setTraceSettings={vi.fn()}
            overlaySettings={{
              enabled: false,
              referenceChar: '',
              opacity: 0.3,
              color: '#000000',
              renderMode: 'outline',
              offsetX: 0,
              offsetY: 0,
              scale: 1,
              showMetrics: false,
            }}
            setOverlaySettings={vi.fn()}
            onApplySvgContours={vi.fn()}
            onInsertRadical={vi.fn()}
            onBatchInsertRadical={vi.fn()}
            brushStyle="brush"
            brushWidth={36}
            pressureSensitivity="normal"
            pressureCurve={DEFAULT_PRESSURE_CURVES.normal}
            smoothingIntensity={5}
            autoSmoothBrush={true}
            smoothStrength="standard"
            smoothPreserveCorners={true}
            autoUnionBrush={true}
            penPresets={[]}
            setPenPresets={vi.fn()}
            onApplyPenPreset={vi.fn()}
            onChangePressureCurve={vi.fn()}
          />
        </>
      );
    }

    try {
      act(() => {
        root.render(
          <ModalProvider>
            <Harness />
          </ModalProvider>
        );
      });

      // The menu is rendered into a portal on document.body.
      const titleEl = Array.from(document.body.querySelectorAll('div')).find(
        (el) => el.textContent === '部首スタジオ'
      );
      expect(titleEl).toBeDefined();
      const card = titleEl!.closest('button');
      expect(card).not.toBeNull();

      act(() => {
        card!.click();
      });

      // RadicalStudioModal is lazy-loaded; the chunk takes several seconds
      // to load in this environment, longer than vi.waitFor's 1000 ms
      // default and the 5000 ms default test timeout.
      await vi.waitFor(
        () => {
          const dialog = container.querySelector('[role="dialog"][aria-label="部首・作字パーツ工房"]');
          expect(dialog).not.toBeNull();
        },
        { timeout: 20000 }
      );
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  }, 30000);

  it('scales QualityIssueCard SVG viewBox and guide metrics to project unitsPerEm', () => {
    const project = createUpm2048Project();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      act(() => {
        root.render(
          <QualityIssueCard
            issue={{
              id: 'i1',
              type: 'path_intersection',
              severity: 'error',
              unicode: 0x3042,
              char: 'あ',
              glyphName: 'uni3042',
              title: '自己交差',
              description: 'テスト',
              canAutoFix: false,
              details: { intersectionPoints: [{ x: 1000, y: 1000 }] },
            }}
            project={project}
            isLight={true}
            onFixIssue={vi.fn()}
            onGoToGlyph={vi.fn()}
            onOpenHeatmap={vi.fn()}
          />
        );
      });

      const svg = container.querySelector('svg');
      expect(svg?.getAttribute('viewBox')).toBe('0 0 2048 2048');
      const lines = Array.from(svg?.querySelectorAll('line') || []);
      expect(lines.some((l) => l.getAttribute('y1') === '1638')).toBe(true);
      expect(lines.some((l) => l.getAttribute('y1') === '204')).toBe(true);
      const circle = svg?.querySelector('circle');
      expect(Number(circle?.getAttribute('r'))).toBeCloseTo(32 * 2.048, 2);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('scales HeatmapCanvasView SVG viewBox and metric labels to project unitsPerEm', () => {
    const project = createUpm2048Project();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      act(() => {
        root.render(
          <HeatmapCanvasView
            isLight={true}
            metadata={project.metadata}
            zoomLevel={1}
            setZoomLevel={vi.fn()}
            showHeatmapNodes={true}
            setShowHeatmapNodes={vi.fn()}
            showHotspots={true}
            setShowHotspots={vi.fn()}
            showMetricsGuides={true}
            setShowMetricsGuides={vi.fn()}
            selectedNode={null}
            setSelectedNode={vi.fn()}
            selectedContourIndex={null}
            setSelectedContourIndex={vi.fn()}
            hoveredContourIndex={null}
            setHoveredContourIndex={vi.fn()}
            contours={project.glyphs[0x3042].contours}
            densityAnalysis={{
              unicode: 0x3042,
              char: 'あ',
              totalNodes: 4,
              totalContours: 1,
              contours: [],
              criticalNodeCount: 0,
              denseNodeCount: 0,
              moderateNodeCount: 0,
              optimalNodeCount: 4,
              overallDensityScore: 10,
              hotspots: [],
            }}
            handleSimplifyContour={vi.fn()}
            handleSimplifyNodeCluster={vi.fn()}
          />
        );
      });

      const svg = container.querySelector('svg.select-none');
      expect(svg?.getAttribute('viewBox')).toBe('0 0 2048 2048');
      expect(container.textContent).toContain('Baseline (1638)');
      expect(container.textContent).toContain('CapHeight (204)');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('does not invoke canvas rasterization for crossing open paths', () => {
    const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');

    const open1: PathContour = {
      id: 'o1',
      closed: false,
      nodes: [
        { id: 'o1n1', x: 100, y: 100, type: 'corner' },
        { id: 'o1n2', x: 300, y: 300, type: 'corner' },
      ],
    };
    const open2: PathContour = {
      id: 'o2',
      closed: false,
      nodes: [
        { id: 'o2n1', x: 300, y: 100, type: 'corner' },
        { id: 'o2n2', x: 100, y: 300, type: 'corner' },
      ],
    };

    const res = unionContours([open1, open2]);
    expect(res).toEqual([open1, open2]);
    // Rasterization fallback creates a canvas with { willReadFrequently: true }.
    const rasterCalls = getContextSpy.mock.calls.filter(
      ([type, opts]) =>
        type === '2d' &&
        typeof opts === 'object' &&
        opts !== null &&
        'willReadFrequently' in opts &&
        opts.willReadFrequently === true
    );
    expect(rasterCalls).toHaveLength(0);
  });
});
