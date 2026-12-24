// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { CanvasRulersLayer, buildRulerTickPaths } from './CanvasRulersLayer';
import { clearLiveViewport, setLiveViewport } from './viewportStore';
import { setHoverCanvasPos } from './hoverStore';

describe('buildRulerTickPaths', () => {
  it('builds horizontal major/minor tick lines at the same positions as the old per-tick lines', () => {
    const { major, minor } = buildRulerTickPaths(
      [
        { value: 0, minor: 100 },
        { value: 200, minor: 300 },
      ],
      40,
      0.5,
      false,
      800
    );
    // Major ticks run from RULER_SIZE-10 (18) to RULER_SIZE (28).
    expect(major).toBe('M40 18V28M140 18V28');
    // Minor ticks run from RULER_SIZE-5 (23) to RULER_SIZE (28).
    expect(minor).toBe('M90 23V28M190 23V28');
  });

  it('builds vertical major/minor tick lines', () => {
    const { major, minor } = buildRulerTickPaths(
      [
        { value: 0, minor: 100 },
        { value: 200, minor: 300 },
      ],
      40,
      0.5,
      true,
      600
    );
    expect(major).toBe('M18 40H28M18 140H28');
    expect(minor).toBe('M23 90H28M23 190H28');
  });

  it('omits minor ticks outside the visible range and returns empty paths for no ticks', () => {
    const outOfRange = buildRulerTickPaths([{ value: 0, minor: -100 }], 40, 0.5, false, 800);
    // Minor position 40 + (-100 * 0.5) = -10 is left of the ruler bar.
    expect(outOfRange.major).toBe('M40 18V28');
    expect(outOfRange.minor).toBe('');
    expect(buildRulerTickPaths([], 40, 0.5, false, 800)).toEqual({ major: '', minor: '' });
  });

  it('mirrors vertical tick lines and includes left-edge horizontal minor ticks when verticalRulerSide is right', () => {
    const vert = buildRulerTickPaths(
      [
        { value: 0, minor: 100 },
        { value: 200, minor: 300 },
      ],
      40,
      0.5,
      true,
      600,
      'right'
    );
    expect(vert.major).toBe('M0 40H10M0 140H10');
    expect(vert.minor).toBe('M0 90H5M0 190H5');

    const horiz = buildRulerTickPaths([{ value: 0, minor: 20 }], 0, 0.5, false, 800 - 28, 'right');
    // Minor position 0 + 20 * 0.5 = 10 is visible on the top ruler when vertical ruler is on the right.
    expect(horiz.minor).toBe('M10 23V28');
  });
});

describe('CanvasRulersLayer tick paths', () => {
  it('renders tick lines as two path strings per axis and keeps the number labels', () => {
    clearLiveViewport();
    setLiveViewport(0.5, { x: 40, y: 40 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <svg>
          <CanvasRulersLayer showRulers={true} isLight={true} unitsPerEm={1000} width={800} height={600} />
        </svg>
      );
    });

    const topPaths = Array.from(container.querySelectorAll('g[clip-path$="-topRulerClip)"] path'));
    expect(topPaths.length).toBe(2);
    // Value 0 -> sx 40, value 200 -> sx 140 (40 + 200 * 0.5).
    expect(topPaths[0].getAttribute('d')).toContain('M40 18V28');
    expect(topPaths[0].getAttribute('d')).toContain('M140 18V28');
    expect(topPaths[0].getAttribute('stroke')).toBe('#64748b');
    // Minor of value 0 is 100 -> 40 + 100 * 0.5 = 90.
    expect(topPaths[1].getAttribute('d')).toContain('M90 23V28');
    expect(topPaths[1].getAttribute('stroke')).toBe('#cbd5e1');

    const leftPaths = Array.from(container.querySelectorAll('g[clip-path$="-leftRulerClip)"] path'));
    expect(leftPaths.length).toBe(2);

    // No per-tick <g> wrappers or <line> tick elements remain; the only
    // <line> in each clip group is the hover indicator.
    const topLines = container.querySelectorAll('g[clip-path$="-topRulerClip)"] line');
    expect(topLines.length).toBe(1);
    expect(topLines[0].getAttribute('stroke')).toBe('#ef4444');

    // Number labels are still text elements with the same values.
    const topTexts = Array.from(container.querySelectorAll('g[clip-path$="-topRulerClip)"] text')).map((t) =>
      Number(t.textContent)
    );
    expect(topTexts).toContain(0);
    expect(topTexts).toContain(200);
    expect(topTexts).not.toContain(50);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });
});

describe('CanvasRulersLayer hover subscription (cause 6)', () => {
  it('keeps the hover markers tracking the latest pan/zoom without re-subscribing', () => {
    clearLiveViewport();
    setLiveViewport(0.5, { x: 40, y: 40 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <svg>
          <CanvasRulersLayer showRulers={true} isLight={true} unitsPerEm={1000} width={800} height={600} />
        </svg>
      );
    });

    const hoverXLine = () =>
      container.querySelector('g[clip-path$="-topRulerClip)"] line') as SVGLineElement | null;

    // Move the viewport (pan/zoom change) after mount: the hover effect
    // no longer re-runs on pan/zoom, so the single subscription from
    // mount must read the new viewport through viewRef.
    act(() => {
      setLiveViewport(1, { x: 100, y: 100 });
    });
    act(() => {
      setHoverCanvasPos({ x: 50, y: 50 });
    });

    // sx = pan.x + pos.x * zoom = 100 + 50 * 1 = 150.
    expect(hoverXLine()?.getAttribute('x1')).toBe('150');
    expect(hoverXLine()?.style.display).toBe('');

    act(() => {
      setHoverCanvasPos(null);
    });
    expect(hoverXLine()?.style.display).toBe('none');

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('positions the vertical ruler and corner cap on the right edge when verticalRulerSide is right', () => {
    clearLiveViewport();
    setLiveViewport(0.5, { x: 40, y: 40 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <svg>
          <CanvasRulersLayer
            showRulers={true}
            isLight={true}
            unitsPerEm={1000}
            width={800}
            height={600}
            verticalRulerSide="right"
          />
        </svg>
      );
    });

    const topRect = container.querySelector('clipPath[id$="-topRulerClip"] rect');
    expect(topRect?.getAttribute('x')).toBe('0');
    expect(topRect?.getAttribute('width')).toBe('772');

    const rects = Array.from(container.querySelectorAll('g.canvas-rulers-layer > rect'));
    // Vertical bar and corner intersection cap should sit at width - 28 (772).
    expect(rects[1]?.getAttribute('x')).toBe('772');
    expect(rects[2]?.getAttribute('x')).toBe('772');

    const translatedGroup = container.querySelector('g[transform="translate(772, 0)"]');
    expect(translatedGroup).not.toBeNull();
    const vertPath = translatedGroup?.querySelector('path');
    expect(vertPath?.getAttribute('d')).toContain('M0 40H10');
    const vertLabel = translatedGroup?.querySelector('text');
    expect(vertLabel?.getAttribute('text-anchor')).toBe('end');
    expect(vertLabel?.getAttribute('x')).toBe('25');

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });
});
