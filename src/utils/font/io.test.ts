// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { compileFont } from './compilerCore';
import { extractSfntTableBytes } from './cmapTable';
import JSZip from 'jszip';
import {
  buildExportFontFilename,
  buildFontSubsetProject,
  buildWebFontFaceCss,
  buildWebFontKitZip,
  compileToWoff2,
  downloadFont,
  downloadFontArtifact,
  loadFontFromFile,
  MAX_IMPORT_FONT_BYTES,
  prewarmWebFontExport,
  sanitizeFontFilenamePart,
  shareOrDownloadFont,
} from './io';
import { FontProject } from '../../types';

function makeMinimalProject(familyName = 'RoundtripCJK', styleName = 'Regular'): FontProject {
  return {
    id: 'roundtrip-cjk',
    name: familyName,
    metadata: {
      familyName,
      styleName,
      designer: 'Tester',
      copyright: 'Copyright (c) 2026',
      license: 'OFL-1.1',
      licenseUrl: 'https://openfontlicense.org/',
      version: '1.000',
      unitsPerEm: 1000,
      ascender: 880,
      descender: -120,
      lineGap: 0,
      capHeight: 740,
      xHeight: 520,
    },
    glyphs: {
      65: {
        unicode: 65,
        char: 'A',
        name: 'A',
        advanceWidth: 800,
        lsb: 100,
        contours: [
          {
            id: 'box',
            closed: true,
            nodes: [
              { id: 'n1', x: 100, y: 140, type: 'corner' },
              { id: 'n2', x: 600, y: 140, type: 'corner' },
              { id: 'n3', x: 600, y: 880, type: 'corner' },
              { id: 'n4', x: 100, y: 880, type: 'corner' },
            ],
          },
        ],
      },
    },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('loadFontFromFile & export I/O safety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves custom CJK ascender/descender and screen-space glyph positions across OTF round-trip', async () => {
    const project = makeMinimalProject();
    const { buffer } = compileFont(project, {
      scaleFactor: 1.0,
      balanceSideBearings: false,
      skipBlobUrl: true,
    });
    const mockFile = {
      name: 'RoundtripCJK.otf',
      size: buffer.byteLength,
      arrayBuffer: async () => buffer,
    } as unknown as File;

    const imported = await loadFontFromFile(mockFile);

    expect(imported.metadata.unitsPerEm).toBe(1000);
    expect(imported.metadata.ascender).toBe(880);
    expect(imported.metadata.descender).toBe(-120);
    expect(imported.metadata.capHeight).toBe(740);
    expect(imported.metadata.xHeight).toBe(520);

    const glyphA = imported.glyphs[65];
    expect(glyphA).toBeDefined();
    expect(glyphA.advanceWidth).toBe(800);

    const xs = glyphA.contours.flatMap((c) => c.nodes.map((n) => Math.round(n.x)));
    const ys = glyphA.contours.flatMap((c) => c.nodes.map((n) => Math.round(n.y)));
    expect(Math.min(...xs)).toBe(100);
    expect(Math.max(...xs)).toBe(600);
    expect(Math.min(...ys)).toBe(140);
    expect(Math.max(...ys)).toBe(880);
  });

  it('sanitizes path traversal and illegal characters from export filenames', () => {
    expect(sanitizeFontFilenamePart('../../evil/font', 'CustomFont')).toBe('evil_font');
    expect(sanitizeFontFilenamePart('   ', 'Fallback')).toBe('Fallback');
    expect(buildExportFontFilename({ familyName: '../My\\Font', styleName: 'Bold/Italic' }, 'otf')).toBe(
      'My_Font-Bold_Italic.otf'
    );
  });

  it('returns method cancelled when Web Share is aborted by the user (AbortError)', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'
    );
    const abortErr = Object.assign(new Error('Share aborted'), { name: 'AbortError' });
    const shareSpy = vi.fn().mockRejectedValue(abortErr);
    Object.defineProperty(navigator, 'share', { value: shareSpy, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const res = await shareOrDownloadFont(makeMinimalProject('MyFont', 'Regular'), 'otf', {
      skipBlobUrl: true,
    });

    expect(res).toEqual({ method: 'cancelled', filename: 'MyFont-Regular.otf', warnings: [] });
    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('returns compile warnings from shareOrDownloadFont and downloadFont', async () => {
    // An empty IVS variant produces a compile warning; it must reach
    // the caller through both export entry points instead of being
    // discarded.
    const project = makeMinimalProject('WarnFont', 'Regular');
    (project as any).ivsVariants = {
      '12354_E0100': {
        id: '12354_E0100',
        baseUnicode: 12354,
        selectorCode: 0xe0100,
        glyph: {
          unicode: 12354,
          char: 'あ',
          name: 'uni3042.uE0100',
          advanceWidth: 1000,
          lsb: 50,
          contours: [],
          modified: true,
        },
        updatedAt: 0,
      },
    };
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-font');
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const shared = await shareOrDownloadFont(project, 'otf', { skipBlobUrl: true });
    expect(shared.warnings.length).toBeGreaterThan(0);
    expect(shared.warnings[0]).toMatch(/IVS異体字/);
    const downloaded = downloadFont(project, 'otf', { skipBlobUrl: true });
    expect(downloaded.warnings).toEqual(shared.warnings);
    expect(clickSpy).toHaveBeenCalled();
  });

  it('rejects oversized font files exceeding MAX_IMPORT_FONT_BYTES', async () => {
    const oversizedFile = {
      name: 'huge.otf',
      size: MAX_IMPORT_FONT_BYTES + 1,
      arrayBuffer: vi.fn(),
    } as unknown as File;

    await expect(loadFontFromFile(oversizedFile)).rejects.toThrow(/ファイルサイズが大きすぎます/);
    expect((oversizedFile.arrayBuffer as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it('preserves styleName, usWeightClass, usWidthClass, vendorId, and post flags across OTF round-trip', async () => {
    const project = makeMinimalProject('FamilyRoundtrip', 'SemiBold');
    project.metadata.usWeightClass = 600;
    project.metadata.usWidthClass = 7;
    project.metadata.vendorId = 'OTST';
    project.metadata.italicAngle = -12;
    project.metadata.isFixedPitch = true;

    const { buffer } = compileFont(project, {
      scaleFactor: 1.0,
      balanceSideBearings: false,
      skipBlobUrl: true,
    });
    const mockFile = {
      name: 'FamilyRoundtrip-SemiBold.otf',
      size: buffer.byteLength,
      arrayBuffer: async () => buffer,
    } as unknown as File;

    const imported = await loadFontFromFile(mockFile);
    expect(imported.metadata.familyName).toBe('FamilyRoundtrip');
    expect(imported.metadata.styleName).toBe('SemiBold');
    expect(imported.metadata.usWeightClass).toBe(600);
    expect(imported.metadata.usWidthClass).toBe(7);
    expect(imported.metadata.vendorId).toBe('OTST');
    expect(imported.metadata.italicAngle).toBe(-12);
    expect(imported.metadata.isFixedPitch).toBe(true);
  });

  it('compresses compiled TTF into WOFF2 with valid wOF2 magic bytes', async () => {
    const project = makeMinimalProject('WebFontTest', 'Regular');
    const { buffer } = compileFont(project, {
      format: 'ttf',
      scaleFactor: 1.0,
      balanceSideBearings: false,
      skipBlobUrl: true,
    });

    const woff2 = await compileToWoff2(buffer);
    const bytes = new Uint8Array(woff2);
    expect(bytes[0]).toBe(0x77); // 'w'
    expect(bytes[1]).toBe(0x4f); // 'O'
    expect(bytes[2]).toBe(0x46); // 'F'
    expect(bytes[3]).toBe(0x32); // '2'
    expect(woff2.byteLength).toBeGreaterThan(20);
  });

  it('subsets glyphs and kerning cleanly for kana_alnum and custom_text modes', () => {
    const base = makeMinimalProject('SubsetFont', 'Regular');
    const squareContours = base.glyphs[65].contours;
    base.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 50,
      contours: JSON.parse(JSON.stringify(squareContours)),
    };
    base.glyphs[0x6f22] = {
      unicode: 0x6f22,
      char: '漢',
      name: 'uni6F22',
      advanceWidth: 1000,
      lsb: 50,
      contours: JSON.parse(JSON.stringify(squareContours)),
    };
    base.kerning = {
      '65,12354': -20, // A + あ (kept in kana_alnum)
      '65,28450': -30, // A + 漢 (dropped in kana_alnum)
    };

    const kanaAlnum = buildFontSubsetProject(base, 'kana_alnum');
    expect(Object.keys(kanaAlnum.glyphs).map(Number).sort((a, b) => a - b)).toEqual([65, 0x3042]);
    expect(kanaAlnum.kerning).toEqual({ '65,12354': -20 });

    const custom = buildFontSubsetProject(base, 'custom_text', '漢');
    expect(Object.keys(custom.glyphs).map(Number)).toEqual([0x6f22]);
    expect(custom.kerning).toEqual({});
  });

  it('builds a Web font kit ZIP containing WOFF2, fallback TTF, font.css, and demo.html', async () => {
    const project = makeMinimalProject('WebKitFont', 'Bold');
    const kit = await buildWebFontKitZip(project, {
      scaleFactor: 1.0,
      balanceSideBearings: false,
    });

    expect(kit.filename).toBe('WebKitFont-Bold-webfont.zip');
    expect(kit.entries).toEqual([
      'fonts/WebKitFont-Bold.woff2',
      'fonts/WebKitFont-Bold.ttf',
      'font.css',
      'demo.html',
    ]);

    const loaded = await JSZip.loadAsync(kit.zipBuffer);
    const woff2Bytes = await loaded.file('fonts/WebKitFont-Bold.woff2')?.async('uint8array');
    expect(woff2Bytes?.slice(0, 4)).toEqual(new Uint8Array([0x77, 0x4f, 0x46, 0x32]));
    const fallbackBytes = await loaded.file('fonts/WebKitFont-Bold.ttf')?.async('uint8array');
    expect(fallbackBytes && fallbackBytes.byteLength).toBeGreaterThan(0);

    const css = await loaded.file('font.css')?.async('string');
    expect(css).toContain("font-family: 'WebKitFont'");
    expect(css).toContain("url('./fonts/WebKitFont-Bold.woff2') format('woff2')");
    expect(css).toContain("url('./fonts/WebKitFont-Bold.ttf') format('truetype')");

    const html = await loaded.file('demo.html')?.async('string');
    expect(html).toContain('<link rel="stylesheet" href="./font.css"');
    expect(html).toContain('WebKitFont');
  });

  it('builds accurate @font-face CSS and downloads woff2 via downloadFontArtifact', async () => {
    const project = makeMinimalProject('CssFont', 'Regular');
    expect(buildWebFontFaceCss(project, { format: 'woff2' })).toContain(
      "src: url('CssFont-Regular.woff2') format('woff2');"
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-font');
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const res = await downloadFontArtifact(project, 'woff2', {
      scaleFactor: 1.0,
      balanceSideBearings: false,
    });
    expect(res.filename).toBe('CssFont-Regular.woff2');
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('drops enabled ligatures during subsetting when substituteUnicode is included without all inputChars', () => {
    const project = makeMinimalProject('LigSubset', 'Regular');
    const box = project.glyphs[65].contours;
    project.glyphs[0x66] = {
      unicode: 0x66,
      char: 'f',
      name: 'f',
      advanceWidth: 500,
      lsb: 40,
      contours: JSON.parse(JSON.stringify(box)),
    };
    project.glyphs[0x69] = {
      unicode: 0x69,
      char: 'i',
      name: 'i',
      advanceWidth: 500,
      lsb: 40,
      contours: JSON.parse(JSON.stringify(box)),
    };
    project.glyphs[0xfb01] = {
      unicode: 0xfb01,
      char: 'ﬁ',
      name: 'fi',
      advanceWidth: 800,
      lsb: 40,
      contours: JSON.parse(JSON.stringify(box)),
    };
    project.openTypeFeatures = {
      enabled: true,
      customKerningPairs: [],
      verticalWriting: { enabled: false, defaultVertAdvance: 1000, vertOriginY: 880, substitutions: [] },
      ligatures: [
        {
          id: 'lig-fi',
          name: 'fi',
          type: 'liga',
          inputChars: ['f', 'i'],
          substituteUnicode: 0xfb01,
          enabled: true,
        },
      ],
    };

    // Custom text includes only substitute 'ﬁ' (not 'f' and 'i'): rule must be filtered out
    const onlySub = buildFontSubsetProject(project, 'custom_text', '\ufb01');
    expect(onlySub.openTypeFeatures?.ligatures).toHaveLength(0);

    // Custom text includes 'f' and 'i': substitute is auto-included and rule is retained
    const withInputs = buildFontSubsetProject(project, 'custom_text', 'fi');
    expect(withInputs.glyphs[0xfb01]).toBeDefined();
    expect(withInputs.openTypeFeatures?.ligatures).toHaveLength(1);

    // Disabled ligatures are preserved as disabled even if their glyphs are outside the subset
    project.openTypeFeatures.ligatures.push({
      id: 'lig-disabled',
      name: 'fl',
      type: 'liga',
      inputChars: ['f', 'l'],
      substituteUnicode: 0xfb02,
      enabled: false,
    });
    const preservedDisabled = buildFontSubsetProject(project, 'custom_text', 'A');
    expect(preservedDisabled.openTypeFeatures?.ligatures.some((l) => l.id === 'lig-disabled')).toBe(true);
  });

  it('prewarmWebFontExport initiates module warm-up cleanly without throwing', () => {
    expect(() => prewarmWebFontExport('otf')).not.toThrow();
    expect(() => prewarmWebFontExport('woff2')).not.toThrow();
    expect(() => prewarmWebFontExport('web_kit_zip')).not.toThrow();
  });

  it('filters glyphs cleanly for joyo, jis1, and jis2 subset presets', () => {
    const project = makeMinimalProject('KanjiSubset', 'Regular');
    const box = project.glyphs[65].contours;
    // 'あ' (U+3042 - kana), '亜' (U+4E9C - Joyo & JIS1), '曖' (U+66D6 - Joyo & JIS2 / not JIS1), '𠮟' or rare CJK '朤' (U+6724 - not Joyo/JIS1/JIS2)
    for (const [uni, ch] of [
      [0x3042, 'あ'],
      [0x4e9c, '亜'],
      [0x66d6, '曖'],
      [0x6724, '朤'],
    ] as const) {
      project.glyphs[uni] = {
        unicode: uni,
        char: ch,
        name: `uni${uni.toString(16).toUpperCase()}`,
        advanceWidth: 1000,
        lsb: 50,
        contours: JSON.parse(JSON.stringify(box)),
      };
    }

    const joyoProj = buildFontSubsetProject(project, 'joyo');
    expect(joyoProj.glyphs[0x3042]).toBeDefined();
    expect(joyoProj.glyphs[0x4e9c]).toBeDefined();
    expect(joyoProj.glyphs[0x6724]).toBeUndefined();

    const jis1Proj = buildFontSubsetProject(project, 'jis1');
    expect(jis1Proj.glyphs[0x4e9c]).toBeDefined();
    expect(jis1Proj.glyphs[0x66d6]).toBeUndefined();
    expect(jis1Proj.glyphs[0x6724]).toBeUndefined();

    const jis2Proj = buildFontSubsetProject(project, 'jis2');
    expect(jis2Proj.glyphs[0x4e9c]).toBeDefined();
    expect(jis2Proj.glyphs[0x66d6]).toBeDefined();
    expect(jis2Proj.glyphs[0x6724]).toBeUndefined();
  });

  it('respects includeLegacyKern and ttfTolerance compile options', () => {
    const project = makeMinimalProject('KernTol', 'Regular');
    project.kerning = { 'A,A': -80 };

    const withKern = compileFont(project, {
      scaleFactor: 1.0,
      balanceSideBearings: false,
      skipBlobUrl: true,
      format: 'ttf',
      ttfTolerance: 0.25,
      includeLegacyKern: true,
    });
    expect(extractSfntTableBytes(withKern.buffer, 'kern')).not.toBeNull();

    const withoutKern = compileFont(project, {
      scaleFactor: 1.0,
      balanceSideBearings: false,
      skipBlobUrl: true,
      format: 'ttf',
      ttfTolerance: 1.5,
      includeLegacyKern: false,
    });
    expect(extractSfntTableBytes(withoutKern.buffer, 'kern')).toBeNull();
  });
});
