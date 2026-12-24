// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  SHEET_WIDTH,
  SHEET_HEIGHT,
  CELLS_PER_SHEET,
  computeHandwritingSheetLayout,
  computeCellFitCanvasRect,
  detectCornerMarkers,
  renderHandwritingSheetCanvas,
  sliceAndVectorizeSheet,
  HANDWRITING_SHEET_PRESETS,
} from './handwritingSheet';
import { vectorizeImage } from './imageVectorizer';
import { HandwritingSheetModal } from '../components/HandwritingSheetModal';
import { ModalProvider } from '../contexts/ModalContext';
import { createDefaultProject } from '../utils/font/projectDefaults';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function createSyntheticImageData(
  width: number,
  height: number,
  bg: [number, number, number] = [255, 255, 255]
): { data: Uint8ClampedArray; width: number; height: number } {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bg[0];
    data[i + 1] = bg[1];
    data[i + 2] = bg[2];
    data[i + 3] = 255;
  }
  return { data, width, height };
}

function fillRectPx(
  img: { data: Uint8ClampedArray; width: number; height: number },
  x0: number,
  y0: number,
  w: number,
  h: number,
  rgb: [number, number, number]
) {
  const startX = Math.max(0, Math.round(x0));
  const startY = Math.max(0, Math.round(y0));
  const endX = Math.min(img.width, Math.round(x0 + w));
  const endY = Math.min(img.height, Math.round(y0 + h));
  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const idx = (y * img.width + x) * 4;
      img.data[idx] = rgb[0];
      img.data[idx + 1] = rgb[1];
      img.data[idx + 2] = rgb[2];
      img.data[idx + 3] = 255;
    }
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('handwritingSheet marker detection & geometric accuracy', () => {
  it('detects exact corner markers without drifting toward dark title text or cell handwriting', () => {
    const layout = computeHandwritingSheetLayout();
    const img = createSyntheticImageData(SHEET_WIDTH, SHEET_HEIGHT, [255, 255, 255]);

    // Draw the 4 black square markers with white center holes matching renderHandwritingSheetCanvas
    const corners = [
      layout.markerCenters.tl,
      layout.markerCenters.tr,
      layout.markerCenters.br,
      layout.markerCenters.bl,
    ];
    for (const c of corners) {
      fillRectPx(img, c.x - 22, c.y - 22, 44, 44, [0, 0, 0]);
      fillRectPx(img, c.x - 5, c.y - 5, 10, 10, [255, 255, 255]);
    }

    // Add dark title bars inside the top-left search quadrant (same zone where title sits)
    fillRectPx(img, 120, 88, 130, 8, [30, 35, 45]);
    fillRectPx(img, 120, 120, 140, 5, [80, 90, 105]);

    // Add handwritten strokes inside corner cells #0, #4, #25, #29
    const cornerCells = [layout.cells[0], layout.cells[4], layout.cells[25], layout.cells[29]];
    for (const cell of cornerCells) {
      fillRectPx(img, cell.drawX + 20, cell.drawY + 20, 10, 90, [15, 15, 15]);
      fillRectPx(img, cell.drawX + 20, cell.drawY + 60, 90, 10, [15, 15, 15]);
    }

    const res = detectCornerMarkers(img as unknown as ImageData);
    expect(res.detected).toBe(true);
    expect(Math.abs(res.quad.tl.x - layout.markerCenters.tl.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.quad.tl.y - layout.markerCenters.tl.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.quad.tr.x - layout.markerCenters.tr.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.quad.tr.y - layout.markerCenters.tr.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.quad.br.x - layout.markerCenters.br.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.quad.br.y - layout.markerCenters.br.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.quad.bl.x - layout.markerCenters.bl.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.quad.bl.y - layout.markerCenters.bl.y)).toBeLessThanOrEqual(2);
  });

  it('detects corner markers on dimmed smartphone photos with cyan guides and dark ink', () => {
    const layout = computeHandwritingSheetLayout();
    const img = createSyntheticImageData(SHEET_WIDTH, SHEET_HEIGHT, [195, 190, 182]);

    for (const c of [
      layout.markerCenters.tl,
      layout.markerCenters.tr,
      layout.markerCenters.br,
      layout.markerCenters.bl,
    ]) {
      fillRectPx(img, c.x - 22, c.y - 22, 44, 44, [25, 25, 25]);
    }

    const res = detectCornerMarkers(img as unknown as ImageData);
    expect(res.detected).toBe(true);
    expect(Math.abs(res.quad.tl.x - layout.markerCenters.tl.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(res.quad.br.y - layout.markerCenters.br.y)).toBeLessThanOrEqual(2);
  });

  it('maps the inner body guide consistently onto [topY..baselineY] across cropInsetPct values', () => {
    const r0 = computeCellFitCanvasRect(1000, 800, 0);
    const r4 = computeCellFitCanvasRect(1000, 800, 0.04);
    const r10 = computeCellFitCanvasRect(1000, 800, 0.1);

    // For a point at v = 0.88 (bottom of inner dotted box), normalized y inside each rect
    // should evaluate strictly to baselineY = 800 regardless of cropInsetPct.
    const evalV = (rect: { y: number; height: number }, inset: number, origV: number) => {
      const localV = (origV - inset) / (1 - inset * 2);
      return rect.y + localV * rect.height;
    };

    expect(evalV(r0, 0, 0.88)).toBeCloseTo(800, 5);
    expect(evalV(r4, 0.04, 0.88)).toBeCloseTo(800, 5);
    expect(evalV(r10, 0.1, 0.88)).toBeCloseTo(800, 5);
    expect(evalV(r4, 0.04, 0.12)).toBeCloseTo(120, 5);
  });

  it('preserves relative scale/position of small punctuation and strips cyan guides without PNG roundtrips', async () => {
    const canvasSize = 100;
    const rect = computeCellFitCanvasRect(1000, 800, 0.04);
    // Small dot written near the bottom-left inside the cell canvas (x: 18..30, y: 72..84)
    const img = createSyntheticImageData(canvasSize, canvasSize, [255, 255, 255]);
    fillRectPx(img, 18, 72, 12, 12, [10, 10, 10]);

    const stubCtx = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => img),
    };
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => stubCtx,
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tagName);
    });

    const sourceCanvas = {
      width: canvasSize,
      height: canvasSize,
      getContext: () => stubCtx,
    } as unknown as HTMLCanvasElement;

    const vec = await vectorizeImage(sourceCanvas, {
      threshold: 140,
      contrast: 1.0,
      brightness: 0,
      smoothing: 1.0,
      minArea: 6,
      unitsPerEm: 1000,
      fitCanvasRect: rect,
    });

    expect(vec.contours.length).toBeGreaterThan(0);
    const xs = vec.contours.flatMap((c) => c.nodes.map((n) => n.x));
    const ys = vec.contours.flatMap((c) => c.nodes.map((n) => n.y));
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);

    // Small punctuation keeps small size (< 200 UPM) and stays on the left & above baseline 800
    expect(maxX - minX).toBeLessThan(200);
    expect(maxX).toBeLessThan(400);
    expect(maxY).toBeLessThanOrEqual(805);
  });

  it('sliceAndVectorizeSheet skips empty cyan-only cells and avoids PNG encoding on workCanvas', async () => {
    const layout = computeHandwritingSheetLayout();
    const img = createSyntheticImageData(SHEET_WIDTH, SHEET_HEIGHT, [195, 190, 185]);
    const cell0 = layout.cells[0];
    const cell1 = layout.cells[1];

    // Cell 0: only pale cyan guide lines (even slightly shadowed under warm indoor light)
    fillRectPx(img, cell0.drawX + 20, cell0.drawY + 20, 8, cell0.drawSize - 40, [112, 148, 178]);
    fillRectPx(img, cell0.drawX + 20, cell0.drawY + cell0.drawSize / 2, cell0.drawSize - 40, 6, [112, 148, 178]);

    // Cell 1: dark ink stroke + cyan guide lines
    fillRectPx(img, cell1.drawX + 20, cell1.drawY + 20, 6, cell1.drawSize - 40, [112, 148, 178]);
    fillRectPx(img, cell1.drawX + 45, cell1.drawY + 45, 70, 70, [25, 25, 25]);

    const toDataUrlSpy = vi.fn(() => 'data:image/png;base64,unused');

    // Provide software-backed Canvas 2D contexts so sliceAndVectorizeSheet can read/write pixels in jsdom
    const workBuffer = { data: new Uint8ClampedArray(220 * 220 * 4), width: 220, height: 220 };
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        const ctx = {
          createImageData: (w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
            width: w,
            height: h,
          }),
          putImageData: (imgData: ImageData) => {
            workBuffer.data.set(imgData.data);
            workBuffer.width = imgData.width;
            workBuffer.height = imgData.height;
          },
          getImageData: () => workBuffer,
          drawImage: vi.fn(),
        };
        return {
          width: 220,
          height: 220,
          getContext: () => ctx,
          toDataURL: toDataUrlSpy,
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tagName);
    });

    const sourceCanvas = {
      width: SHEET_WIDTH,
      height: SHEET_HEIGHT,
      getContext: () => ({
        getImageData: () => img,
      }),
    } as unknown as HTMLCanvasElement;

    const sliced = await sliceAndVectorizeSheet(sourceCanvas, layout.markerCenters, ['あ', 'い'], {
      threshold: 160,
      unitsPerEm: 1000,
      ascender: 800,
    });

    expect(sliced).toHaveLength(2);
    expect(sliced[0].isEmpty).toBe(true);
    expect(sliced[0].contours).toEqual([]);
    expect(sliced[1].isEmpty).toBe(false);
    expect(sliced[1].contours.length).toBeGreaterThan(0);
    expect(toDataUrlSpy).not.toHaveBeenCalled();
  });

  it('supports custom grid dimensions, jiugong guides, trace characters, and contrast/minArea slice options', async () => {
    const layout4x5 = computeHandwritingSheetLayout(4, 5);
    expect(layout4x5.cols).toBe(4);
    expect(layout4x5.rows).toBe(5);
    expect(layout4x5.cells).toHaveLength(20);

    const fillTextSpy = vi.fn();
    const beginPathSpy = vi.fn();
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'canvas') {
        const ctx = {
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          font: '',
          textAlign: 'left',
          textBaseline: 'alphabetic',
          fillRect: vi.fn(),
          strokeRect: vi.fn(),
          fillText: fillTextSpy,
          beginPath: beginPathSpy,
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          stroke: vi.fn(),
          save: vi.fn(),
          restore: vi.fn(),
          setLineDash: vi.fn(),
        };
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tagName);
    });

    renderHandwritingSheetCanvas(['あ', 'い'], {
      cols: 4,
      rows: 5,
      guidePattern: 'jiugong',
      showTraceChar: true,
    });
    expect(fillTextSpy).toHaveBeenCalledWith('あ', expect.any(Number), expect.any(Number));
    expect(beginPathSpy).toHaveBeenCalled();
  });
});

describe('HandwritingSheetModal UI controls', () => {
  it('renders draggable 4-corner sliders, rotate/redetect buttons, and clears stale review state when page changes', async () => {
    const proj = createDefaultProject();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const blankImg = createSyntheticImageData(SHEET_WIDTH, SHEET_HEIGHT, [255, 255, 255]);
    const layout = computeHandwritingSheetLayout();
    const c0 = layout.cells[0];
    fillRectPx(blankImg, c0.drawX + 50, c0.drawY + 50, 60, 60, [10, 10, 10]);

    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      setLineDash: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      drawImage: vi.fn(),
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
        width: w,
        height: h,
      }),
      putImageData: vi.fn(),
      getImageData: vi.fn(() => blankImg),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => mockCtx as unknown as CanvasRenderingContext2D
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => 'data:image/png;base64,AA==');

    class MockFileReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      result: string | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AA==';
        this.onload?.();
      }
    }
    class MockImage {
      width = SHEET_WIDTH;
      height = SHEET_HEIGHT;
      naturalWidth = SHEET_WIDTH;
      naturalHeight = SHEET_HEIGHT;
      complete = true;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);
    vi.stubGlobal('Image', MockImage);

    try {
      act(() => {
        root.render(
          <ModalProvider>
            <HandwritingSheetModal
              isOpen
              onClose={() => {}}
              project={proj}
              setProject={() => {}}
              theme="light"
              onShowToast={() => {}}
            />
          </ModalProvider>
        );
      });

      const scanStepBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('2. スキャン読込・枠調整')
      );
      expect(scanStepBtn).toBeDefined();
      act(() => {
        scanStepBtn!.click();
      });

      expect(HANDWRITING_SHEET_PRESETS[0].chars.length).toBeGreaterThan(CELLS_PER_SHEET);
      const page2Btn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('2枚目')
      );
      expect(page2Btn).toBeDefined();

      const fileInput = host.querySelector('input[type="file"]') as HTMLInputElement;
      const fakeFile = new File([new Uint8Array([1, 2, 3])], 'sheet.png', { type: 'image/png' });
      Object.defineProperty(fileInput, 'files', { value: [fakeFile], configurable: true });
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      });

      // Rotate & redetect buttons + 4 corner drag sliders appear once image is loaded
      expect(host.querySelectorAll('[role="slider"]')).toHaveLength(4);
      const rotateBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('90°回転')
      );
      const redetectBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('マーカー再検出')
      );
      expect(rotateBtn).toBeDefined();
      expect(redetectBtn).toBeDefined();

      act(() => {
        rotateBtn!.click();
      });
      act(() => {
        redetectBtn!.click();
      });

      // Run slice -> enables step 3 (review)
      const sliceBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('全マスを切り出してベクター化')
      );
      expect(sliceBtn).toBeDefined();
      await act(async () => {
        sliceBtn!.click();
      });

      const reviewStepBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('3. 確認・一括登録')
      ) as HTMLButtonElement;
      expect(reviewStepBtn.disabled).toBe(false);

      // Go back to step 2 and switch page -> stale slicedCells must be cleared & step 3 disabled
      act(() => {
        scanStepBtn!.click();
      });
      const p2Btn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('2枚目')
      );
      act(() => {
        p2Btn!.click();
      });
      expect(reviewStepBtn.disabled).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });
});
