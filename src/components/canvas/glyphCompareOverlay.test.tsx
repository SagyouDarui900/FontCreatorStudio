// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { GlyphComparisonLayer } from './GlyphComparisonLayer';
import { GlyphCompareModal } from '../GlyphCompareModal';
import { CanvasStatusBar } from './overlays/CanvasStatusBar';
import { CanvasFloatingOverlays } from './overlays/CanvasFloatingOverlays';
import { UserPreferencesProvider } from '../../contexts/UserPreferencesContext';
import { FontProject, GlyphOverlaySettings, GridSettings, TraceSettings } from '../../types';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { formatOverlayReferenceLabel } from '../../utils/glyphOverlay';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeSquareContour(id: string, x1 = 200, y1 = 200, x2 = 800, y2 = 800) {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-1`, x: x1, y: y1, type: 'corner' as const, handleIn: null, handleOut: null },
      { id: `${id}-2`, x: x2, y: y1, type: 'corner' as const, handleIn: null, handleOut: null },
      { id: `${id}-3`, x: x2, y: y2, type: 'corner' as const, handleIn: null, handleOut: null },
      { id: `${id}-4`, x: x1, y: y2, type: 'corner' as const, handleIn: null, handleOut: null },
    ],
  };
}

function makeProject(glyphEntries: Array<{ unicode: number; char: string; contours: ReturnType<typeof makeSquareContour>[] }>): FontProject {
  const glyphs: FontProject['glyphs'] = {};
  for (const entry of glyphEntries) {
    glyphs[entry.unicode] = {
      unicode: entry.unicode,
      char: entry.char,
      name: `uni${entry.unicode.toString(16).toUpperCase()}`,
      advanceWidth: 1000,
      lsb: 50,
      contours: entry.contours,
    };
  }
  return {
    id: 'proj-compare-test',
    name: 'CompareTest',
    metadata: {
      familyName: 'CompareTest',
      styleName: 'Regular',
      designer: 'Tester',
      copyright: 'Copyright (c) 2026 Tester',
      version: '1.000',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs,
    kerning: {},
    createdAt: 1000,
    updatedAt: 1000,
  };
}

const baseOverlay: GlyphOverlaySettings = {
  enabled: true,
  referenceChar: '日',
  referenceUnicode: 0x65e5,
  opacity: 0.45,
  color: '#0284c7',
  renderMode: 'outline',
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  showMetrics: false,
};

describe('GlyphCompareOverlay & Compare Modal strict reference resolution', () => {
  it('GlyphComparisonLayer does not silently fall back to an unrelated glyph when the requested reference is undrawn', () => {
    const project = makeProject([
      { unicode: 0x3042, char: 'あ', contours: [makeSquareContour('c-a')] },
    ]);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <svg>
          <GlyphComparisonLayer
            overlaySettings={{
              ...baseOverlay,
              enabled: true,
              referenceChar: '日',
              referenceUnicode: 0x65e5,
            }}
            project={project}
            isLight={true}
            activeChar="う"
            activeUnicode={0x3046}
            unitsPerEm={1000}
          />
        </svg>
      );
    });

    expect(container.querySelector('.glyph-comparison-layer')).toBeNull();

    act(() => {
      root.render(
        <svg>
          <GlyphComparisonLayer
            overlaySettings={{
              ...baseOverlay,
              enabled: true,
              referenceChar: 'あ',
              referenceUnicode: 0x3042,
            }}
            project={project}
            isLight={true}
            activeChar="う"
            activeUnicode={0x3046}
            unitsPerEm={1000}
          />
        </svg>
      );
    });

    expect(container.querySelector('.glyph-comparison-layer')).not.toBeNull();

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('GlyphCompareModal explicitly selects a drawn non-active glyph when the current reference is undrawn, and does not pick the active glyph itself', () => {
    const projectWithOther = makeProject([
      { unicode: 0x3042, char: 'あ', contours: [makeSquareContour('c-a')] },
      { unicode: 0x3046, char: 'う', contours: [] },
    ]);

    const Harness: React.FC<{ project: FontProject; activeChar: string; activeUnicode: number }> = ({
      project,
      activeChar,
      activeUnicode,
    }) => {
      const [overlay, setOverlay] = React.useState<GlyphOverlaySettings>({
        ...baseOverlay,
        enabled: false,
        referenceChar: '日',
        referenceUnicode: 0x65e5,
      });
      return (
        <GlyphCompareModal
          isOpen={true}
          onClose={vi.fn()}
          project={project}
          activeChar={activeChar}
          activeUnicode={activeUnicode}
          overlaySettings={overlay}
          onChangeOverlaySettings={setOverlay}
          theme="light"
        />
      );
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    // Editing 'う' when 'あ' is drawn and '日' is undrawn -> picks 'あ' explicitly
    act(() => {
      root.render(<Harness project={projectWithOther} activeChar="う" activeUnicode={0x3046} />);
    });
    expect(container.textContent).toContain('選択中: 「あ」');

    act(() => {
      root.unmount();
    });

    // Editing 'あ' when ONLY 'あ' is drawn and '日' is undrawn -> does NOT auto-select 'あ' itself
    const projectOnlyActive = makeProject([
      { unicode: 0x3042, char: 'あ', contours: [makeSquareContour('c-a')] },
    ]);
    const root2 = createRoot(container);
    act(() => {
      root2.render(<Harness project={projectOnlyActive} activeChar="あ" activeUnicode={0x3042} />);
    });
    expect(container.textContent).toContain('選択中: 「日」');
    expect(container.textContent).toContain('(未作成)');
    expect(container.textContent).toContain('「日」は未作成です');

    act(() => {
      root2.unmount();
    });
    container.remove();
  });

  it('CanvasStatusBar and CanvasFloatingOverlays show the active compare glyph and dismiss in one click', () => {
    const onDisableStatus = vi.fn();
    const onOpenModal = vi.fn();
    const traceSettings: TraceSettings = {
      enabled: false,
      type: 'char',
      text: '',
      fontFamily: 'sans-serif',
      fontSize: 500,
      opacity: 0.3,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    };
    const gridSettings: GridSettings = {
      showGrid: true,
      gridSize: DEFAULT_GRID_SIZE,
      gridOpacity: DEFAULT_GRID_OPACITY,
      snapToGrid: false,
      showMetrics: true,
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <UserPreferencesProvider>
          <CanvasFloatingOverlays
            isMobileFocusMode={false}
            setIsMobileFocusMode={vi.fn()}
            toolMode="brush"
            isSpacePressed={false}
            isLight={true}
            theme="light"
            upm={1000}
            traceSettings={traceSettings}
            handleResetTracePosition={vi.fn()}
            handleResetTraceAll={vi.fn()}
            showCanvasToast={vi.fn()}
            touchLoupeState={{ visible: false, screenX: 0, screenY: 0, canvasPos: null }}
            contours={[]}
            isOutlineMode={false}
            canvasToast={null}
            handleToggleNodeType={vi.fn()}
            isMobileAuxMenuOpen={false}
            setIsMobileAuxMenuOpen={vi.fn()}
            resetView={vi.fn()}
            handleZoomStep={vi.fn()}
            zoom={1}
            onChangeGridSettings={vi.fn()}
            gridSettings={gridSettings}
            palmRejectionMode="auto"
            handleSetPalmRejectionMode={vi.fn()}
            pressureSensitivity="normal"
            handleClearAllContours={vi.fn()}
            setOutlineOnly={vi.fn()}
            onOpenGlyphCompareModal={onOpenModal}
            onDisableGlyphCompare={onDisableStatus}
            hasRenderedCompareOverlay={true}
            overlaySettings={{ ...baseOverlay, enabled: true, referenceChar: 'あ', referenceUnicode: 0x3042 }}
            isZenMode={false}
            selectedContourIds={[]}
            handleMergeSelectedContours={vi.fn()}
            showMobilePartSheet={false}
            setShowMobilePartSheet={vi.fn()}
            handleDuplicateSelected={vi.fn()}
            handleDeleteSelected={vi.fn()}
            setSelectedContourIds={vi.fn()}
            setSelectedNodeId={vi.fn()}
            handleFlipHSelected={vi.fn()}
            handleFlipVSelected={vi.fn()}
            handleRotateSelected={vi.fn()}
            handleSlantSelected={vi.fn()}
            handleScaleSelected={vi.fn()}
            handleSmoothStrokeSelected={vi.fn()}
            handleSimplifySelected={vi.fn()}
            showMobileBrushSheet={false}
            setShowMobileBrushSheet={vi.fn()}
            brushWidth={40}
            smoothingIntensity={50}
            brushStraightMode={false}
            setBrushStraightMode={vi.fn()}
            brushStyle="brush"
            showMobileGuidesSheet={false}
            setShowMobileGuidesSheet={vi.fn()}
            nodeStyle="clean"
            setNodeStyle={vi.fn()}
            showNodes={true}
            setShowNodes={vi.fn()}
            customGuidelines={[]}
            setCustomGuidelines={vi.fn()}
            lockGuidelines={false}
            setLockGuidelines={vi.fn()}
          />
          <CanvasStatusBar
            theme="light"
            isLight={true}
            toolMode="brush"
            isSpacePressed={false}
            activeChar="う"
            selectedUnicode={0x3046}
            setIsMobileAuxMenuOpen={vi.fn()}
            resetView={vi.fn()}
            handleZoomStep={vi.fn()}
            zoom={1}
            showCanvasToast={vi.fn()}
            palmRejectionMode="auto"
            handleSetPalmRejectionMode={vi.fn()}
            traceSettings={traceSettings}
            handleResetTracePosition={vi.fn()}
            contours={[]}
            isOutlineMode={false}
            setOutlineOnly={vi.fn()}
            onOpenGlyphCompareModal={onOpenModal}
            onDisableGlyphCompare={onDisableStatus}
            isCompareReferenceDrawn={true}
            overlaySettings={{ ...baseOverlay, enabled: true, referenceChar: 'あ', referenceUnicode: 0x3042 }}
            showGuideAssist={false}
            handleToggleGuideAssist={vi.fn()}
          />
        </UserPreferencesProvider>
      );
    });

    expect(container.textContent).toContain('比較表示中: あ');
    expect(container.textContent).toContain('比較:あ');

    const closeButtons = Array.from(
      container.querySelectorAll('button[aria-label="重ね合わせ比較をOFFにする"]')
    ) as HTMLButtonElement[];
    expect(closeButtons.length).toBe(2);

    act(() => {
      closeButtons[0].click();
      closeButtons[1].click();
    });
    expect(onDisableStatus).toHaveBeenCalledTimes(2);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('formatOverlayReferenceLabel safely handles invalid referenceUnicode values without throwing RangeError', () => {
    expect(formatOverlayReferenceLabel({ referenceChar: '', referenceUnicode: -1 })).toBe('比較');
    expect(formatOverlayReferenceLabel({ referenceChar: '', referenceUnicode: 0x110000 })).toBe('比較');
    expect(formatOverlayReferenceLabel({ referenceChar: '', referenceUnicode: Number.NaN })).toBe('比較');
    expect(formatOverlayReferenceLabel({ referenceChar: '', referenceUnicode: 1.5 })).toBe('比較');
    expect(formatOverlayReferenceLabel({ referenceChar: '', referenceUnicode: 0x3042 })).toBe('あ');
  });
});
