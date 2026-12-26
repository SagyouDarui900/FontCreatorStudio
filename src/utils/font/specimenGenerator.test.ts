// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { FontProject, GlyphData } from '../../types';
import {
  buildTypeSpecimenHtml,
  downloadTypeSpecimenHtml,
  printTypeSpecimenHtml,
  SPECIMEN_TEXT_PATTERNS,
  resolveSpecimenSampleText,
} from './specimenGenerator';

function makeGlyph(unicode: number, char: string): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 100,
    contours: [
      {
        id: `c-${unicode}`,
        closed: true,
        nodes: [
          { id: 'n1', x: 100, y: 150, type: 'corner' },
          { id: 'n2', x: 800, y: 150, type: 'corner' },
          { id: 'n3', x: 800, y: 800, type: 'corner' },
          { id: 'n4', x: 100, y: 800, type: 'corner' },
        ],
      },
    ],
  };
}

function makeProject(overrides?: Partial<FontProject['metadata']>): FontProject {
  return {
    id: 'specimen-test',
    name: 'SpecimenTest',
    metadata: {
      familyName: 'Specimen<Script>',
      styleName: 'Regular',
      designer: 'Tester & Co',
      copyright: 'Copyright 2026',
      license: 'OFL',
      licenseUrl: '',
      version: 'Version 1.200',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
      usWeightClass: 400,
      ...overrides,
    },
    glyphs: {
      0x0041: makeGlyph(0x0041, 'A'),
      0x3042: makeGlyph(0x3042, 'あ'),
    },
    kerning: { '65_12354': -20 },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('specimenGenerator', () => {
  it('builds escaped A4 specimen HTML with waterfall sizes, SVG repertoire, and vertical sample', () => {
    const html = buildTypeSpecimenHtml(makeProject(), {
      sampleText: 'あA <test>',
      includeVerticalSection: true,
    });

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Specimen&lt;Script&gt;');
    expect(html).toContain('Tester &amp; Co');
    expect(html).toContain('あA &lt;test&gt;');
    expect(html).not.toContain('Specimen<Script>');
    expect(html).toContain('12pt');
    expect(html).toContain('56pt');
    expect(html).toContain('writing-mode: vertical-rl');
    expect(html).toContain('U+0041');
    expect(html).toContain('U+3042');
    expect(html).toContain('<svg viewBox="-100 -100 1200 1200"');
    expect(html).toContain('<line x1="-100" y1="800" x2="1100" y2="800"');
  });

  it('expands SVG viewBox for wide advanceWidth and deep descender without clipping', () => {
    const proj = makeProject({ ascender: 800, descender: -350 });
    proj.glyphs[0x0057] = {
      unicode: 0x0057,
      char: 'W',
      name: 'W',
      advanceWidth: 1400,
      lsb: 50,
      contours: [
        {
          id: 'c-w',
          closed: true,
          nodes: [
            { id: 'n1', x: 50, y: 100, type: 'corner' },
            { id: 'n2', x: 1350, y: 100, type: 'corner' },
            { id: 'n3', x: 1350, y: 1120, type: 'corner' },
            { id: 'n4', x: 50, y: 1120, type: 'corner' },
          ],
        },
      ],
    };
    const html = buildTypeSpecimenHtml(proj, { sampleText: 'W' });
    // minX = -100, minY = -100, maxX = 1400 + 100 = 1500, maxY = max(1000, 1150, 1120) + 100 = 1250
    expect(html).toContain('<svg viewBox="-100 -100 1600 1350"');
    expect(html).toContain('<line x1="-100" y1="800" x2="1500" y2="800"');
  });

  it('embeds base64 @font-face when fontBuffer is supplied and omits vertical block when disabled', () => {
    const sampleBytes = new Uint8Array([0x4f, 0x54, 0x54, 0x4f, 0x00, 0x01]).buffer;
    const html = buildTypeSpecimenHtml(makeProject({ familyName: 'CleanFont' }), {
      fontBuffer: sampleBytes,
      fontFormat: 'woff2',
      sampleText: 'ABC',
      includeVerticalSection: false,
    });

    expect(html).toContain('@font-face');
    expect(html).toContain("data:font/woff2;base64,");
    expect(html).toContain("format('woff2')");
    expect(html).not.toContain('Vertical Typesetting Sample');
  });

  it('prints via hidden iframe srcdoc without window.open and cleans up after afterprint', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const printSpy = vi.fn();
    const origCreateElement = document.createElement.bind(document);
    let createdIframe: HTMLIFrameElement | null = null;
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
      const el = origCreateElement(tagName, options);
      if (tagName.toLowerCase() === 'iframe') {
        createdIframe = el as HTMLIFrameElement;
        Object.defineProperty(createdIframe, 'contentWindow', {
          configurable: true,
          value: {
            document: { fonts: { ready: Promise.resolve() } },
            print: printSpy,
            focus: vi.fn(),
            addEventListener: (_ev: string, cb: () => void) => {
              setTimeout(cb, 0);
            },
          },
        });
      }
      return el;
    }) as typeof document.createElement);

    const html = buildTypeSpecimenHtml(makeProject({ familyName: 'PrintFont' }), {
      sampleText: 'あ',
    });

    const promise = printTypeSpecimenHtml(html);
    expect(createdIframe).not.toBeNull();
    expect(createdIframe!.getAttribute('aria-hidden')).toBe('true');
    const sandbox = createdIframe!.getAttribute('sandbox') || '';
    expect(sandbox).toContain('allow-modals');
    expect(sandbox).toContain('allow-same-origin');
    expect(sandbox).not.toContain('allow-scripts');

    createdIframe!.dispatchEvent(new Event('load'));
    const ok = await promise;
    expect(ok).toBe(true);
    expect(printSpy).toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();

    await new Promise((r) => setTimeout(r, 15));
    expect(document.body.querySelector('iframe')).toBeNull();
  });

  it('downloads specimen HTML with sanitized filename', () => {
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => 'blob:specimen-test');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const filename = downloadTypeSpecimenHtml(makeProject({ familyName: 'My Font/01' }), {
      sampleText: 'あA',
    });

    expect(filename).toMatch(/^My_Font_01-Regular-specimen\.html$/);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toBeDefined();
  });

  it('resolves iroha, ihatov, pangram, and custom specimen text patterns', () => {
    expect(SPECIMEN_TEXT_PATTERNS.map((p) => p.id)).toEqual(['iroha', 'ihatov', 'pangram']);

    expect(resolveSpecimenSampleText('iroha')).toContain('いろはにほへと');
    expect(resolveSpecimenSampleText('ihatov')).toContain('あのイーハトーヴォのすきとおった風');
    expect(resolveSpecimenSampleText('pangram')).toContain('The quick brown fox jumps over the lazy dog.');
    expect(resolveSpecimenSampleText('custom', '  任意の文章サンプル  ', 'fallback')).toBe(
      '任意の文章サンプル'
    );
    expect(resolveSpecimenSampleText('custom', '   ', 'fallback')).toBe('fallback');

    const ihatovHtml = buildTypeSpecimenHtml(makeProject(), { pattern: 'ihatov' });
    expect(ihatovHtml).toContain('あのイーハトーヴォのすきとおった風');
    expect(ihatovHtml).toContain('Vertical Typesetting Sample');

    const pangramHtml = buildTypeSpecimenHtml(makeProject(), { pattern: 'pangram' });
    expect(pangramHtml).toContain('The quick brown fox jumps over the lazy dog.');
  });
});
