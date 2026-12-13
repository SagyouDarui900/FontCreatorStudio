// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPreviewFontHandle } from './previewFontLoader';

describe('previewFontLoader', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.head.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('revokes newly created blobUrl when FontFace load finishes after cancellation', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    let resolveLoad!: (face: unknown) => void;
    class MockFontFace {
      family: string;
      constructor(family: string) {
        this.family = family;
      }
      load() {
        return new Promise((resolve) => {
          resolveLoad = resolve;
        });
      }
    }
    vi.stubGlobal('FontFace', MockFontFace);

    const handle = createPreviewFontHandle('test-preview-style');
    let cancelled = false;
    const loadPromise = handle.loadFromBlobUrl('blob:v1', 'FontA', () => cancelled);

    cancelled = true;
    resolveLoad({ family: 'FontA' });
    const applied = await loadPromise;

    expect(applied).toBe(false);
    expect(revokeSpy).toHaveBeenCalledWith('blob:v1');
  });

  it('revokes blobUrl when FontFace load rejects without dropping previous active font', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    let shouldFail = false;
    const addSpy = vi.fn();
    const deleteSpy = vi.fn();
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { add: addSpy, delete: deleteSpy },
    });

    class MockFontFace {
      family: string;
      constructor(family: string) {
        this.family = family;
      }
      load() {
        return shouldFail ? Promise.reject(new Error('bad font')) : Promise.resolve(this);
      }
    }
    vi.stubGlobal('FontFace', MockFontFace);

    const handle = createPreviewFontHandle('test-preview-style');
    expect(await handle.loadFromBlobUrl('blob:ok', 'FontOk', () => false)).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(1);

    shouldFail = true;
    await expect(handle.loadFromBlobUrl('blob:bad', 'FontBad', () => false)).rejects.toThrow('bad font');
    expect(revokeSpy).toHaveBeenCalledWith('blob:bad');
    expect(deleteSpy).not.toHaveBeenCalled();

    handle.release();
    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:ok');
  });

  it('injects @font-face style tag when FontFace is unavailable and respects cancellation', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.stubGlobal('FontFace', undefined);

    const handle = createPreviewFontHandle('dynamic-test-style');
    expect(await handle.loadFromBlobUrl('blob:canceled', 'FontCancel', () => true)).toBe(false);
    expect(revokeSpy).toHaveBeenCalledWith('blob:canceled');
    expect(document.getElementById('dynamic-test-style')).toBeNull();

    expect(await handle.loadFromBlobUrl('blob:fallback', 'FontFallback', () => false)).toBe(true);
    const styleEl = document.getElementById('dynamic-test-style');
    expect(styleEl).not.toBeNull();
    expect(styleEl!.textContent).toContain('FontFallback');
    expect(styleEl!.textContent).toContain("format('opentype')");

    handle.release();
    expect(document.getElementById('dynamic-test-style')).toBeNull();
    expect(revokeSpy).toHaveBeenCalledWith('blob:fallback');
  });

  it('falls back to PreviewFont when sanitized fontFamilyName is empty', async () => {
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    let seenFamily = '';
    class MockFontFace {
      family: string;
      constructor(family: string) {
        this.family = family;
        seenFamily = family;
      }
      load() {
        return Promise.resolve(this);
      }
    }
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { add: vi.fn(), delete: vi.fn() },
    });
    vi.stubGlobal('FontFace', MockFontFace);

    const handle = createPreviewFontHandle('fallback-name-style');
    expect(await handle.loadFromBlobUrl('blob:sym', `'"\\<>{}; \r\n`, () => false)).toBe(true);
    expect(seenFamily).toBe('PreviewFont');
    handle.release();

    vi.stubGlobal('FontFace', undefined);
    expect(await handle.loadFromBlobUrl('blob:sym2', `'"<>;`, () => false)).toBe(true);
    const styleEl = document.getElementById('fallback-name-style');
    expect(styleEl?.textContent).toContain("font-family: 'PreviewFont';");
    handle.release();
  });
});
