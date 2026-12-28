// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { AdjacentGlyphsLayer } from './AdjacentGlyphsLayer';
import { clearLiveViewport, setLiveViewport } from './viewportStore';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('AdjacentGlyphsLayer zoom normalization (L7)', () => {
  it('keeps the neighbour labels a constant screen size at high zoom', () => {
    clearLiveViewport();
    setLiveViewport(4, { x: 0, y: 0 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <svg>
          <AdjacentGlyphsLayer isLight={true} advanceWidth={1000} unitsPerEm={1000} />
        </svg>
      );
    });

    const labels = Array.from(container.querySelectorAll('text'));
    expect(labels.length).toBe(2);
    // The font size is a calc() on --fcs-live-inv-zoom (written directly
    // to the <svg> by useLiveZoomCssVars), so the labels keep their
    // screen size at any zoom without a zoom prop or a subscription.
    labels.forEach((label) => {
      expect((label as SVGTextElement).style.fontSize).toBe(
        'calc(var(--fcs-live-inv-zoom, 1) * 24px)'
      );
    });

    // A live-zoom change must not re-render the layer: it holds no
    // subscription and takes no zoom prop, so the rendered output is
    // identical after the store moves.
    const before = container.innerHTML;
    act(() => {
      setLiveViewport(0.5, { x: 100, y: 100 });
    });
    expect(container.innerHTML).toBe(before);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });
});
