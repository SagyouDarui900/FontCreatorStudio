// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  downloadBlob,
  downloadUrl,
  downloadText,
  DOWNLOAD_URL_REVOKE_DELAY_MS,
  MAX_CANVAS_AREA_PX,
  reduceScaleToFitCanvasArea,
  fitsCanvasArea,
} from './download';

describe('download helper (2-1 / 2-2)', () => {
  const createObjectURL = vi.fn(() => 'blob:mock-url');
  const revokeObjectURL = vi.fn();
  const clickSpy = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    clickSpy.mockClear();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clickSpy(this.download);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('appends the anchor to the document before clicking', () => {
    downloadBlob(new Blob(['{}'], { type: 'application/json' }), 'prefs.json');
    const anchor = document.body.querySelector('a');
    expect(anchor).not.toBeNull();
    expect(anchor?.getAttribute('href')).toBe('blob:mock-url');
    expect(anchor?.download).toBe('prefs.json');
    expect(clickSpy).toHaveBeenCalledWith('prefs.json');
  });

  it('revokes the object URL only after the 60,000 ms delay, and removes the anchor', () => {
    expect(DOWNLOAD_URL_REVOKE_DELAY_MS).toBe(60000);
    downloadBlob(new Blob(['{}'], { type: 'application/json' }), 'prefs.json');
    vi.advanceTimersByTime(59999);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(document.body.querySelector('a')).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    expect(document.body.querySelector('a')).toBeNull();
  });

  it('does not revoke data URLs (nothing to revoke)', () => {
    downloadUrl('data:text/json;charset=utf-8,%7B%7D', 'lib.json');
    expect(clickSpy).toHaveBeenCalledWith('lib.json');
    vi.advanceTimersByTime(60000);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(document.body.querySelector('a')).toBeNull();
  });

  it('downloadText creates a blob download with the given filename', () => {
    downloadText('hello', 'note.txt');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledWith('note.txt');
  });
});

describe('canvas area guard (2-6a)', () => {
  it('uses the 16,777,216 px limit', () => {
    expect(MAX_CANVAS_AREA_PX).toBe(16777216);
  });

  it('keeps scale 4 for a 4096x4096 sheet (exactly at the limit)', () => {
    // 4096 glyphs on a 16x16 grid: 64 cols x 64 rows, cell 16*4=64 -> 4096x4096
    expect(reduceScaleToFitCanvasArea(64 * 16, 64 * 16, 4)).toBe(4);
    expect(fitsCanvasArea(64 * 16, 64 * 16, 4)).toBe(true);
  });

  it('halves the scale when 4097 glyphs would exceed the limit', () => {
    // 4097 glyphs: 65 cols x 64 rows -> 4160x4096 at scale 4 (17,039,360 px)
    expect(reduceScaleToFitCanvasArea(65 * 16, 64 * 16, 4)).toBe(2);
    expect(fitsCanvasArea(65 * 16, 64 * 16, 2)).toBe(true);
    expect(fitsCanvasArea(65 * 16, 64 * 16, 4)).toBe(false);
  });

  it('keeps scale 32 for a 128x128 single PNG (exactly 4096x4096)', () => {
    expect(reduceScaleToFitCanvasArea(128, 128, 32)).toBe(32);
  });

  it('returns 1 and reports not fitting when even scale 1 exceeds the limit', () => {
    expect(reduceScaleToFitCanvasArea(5000, 5000, 1)).toBe(1);
    expect(fitsCanvasArea(5000, 5000, 1)).toBe(false);
  });
});
