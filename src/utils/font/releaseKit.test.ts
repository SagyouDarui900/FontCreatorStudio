// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { FontProject } from '../../types';
import {
  buildReleaseDistributionZip,
  generateLicenseText,
  generateReadmeText,
} from './releaseKit';

vi.mock('./io', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./io')>();
  return {
    ...actual,
    compileToWoff2: async (buf: ArrayBuffer) => buf.slice(0, Math.min(buf.byteLength, 32)),
  };
});

function makeProject(): FontProject {
  return {
    id: 'rel-1',
    name: 'TestRelease',
    metadata: {
      familyName: 'TestRelease',
      styleName: 'Regular',
      designer: 'Atelier',
      copyright: 'Atelier Studio',
      license: 'SIL OFL 1.1',
      licenseUrl: 'https://openfontlicense.org/',
      version: 'Version 1.200',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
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
            id: 'c1',
            closed: true,
            nodes: [
              { id: 'n1', x: 100, y: 150, type: 'corner' },
              { id: 'n2', x: 650, y: 150, type: 'corner' },
              { id: 'n3', x: 650, y: 750, type: 'corner' },
              { id: 'n4', x: 100, y: 750, type: 'corner' },
            ],
          },
        ],
      },
    },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('releaseKit', () => {
  it('generates OFL 1.1, MIT, Apache 2.0, and custom license texts cleanly', () => {
    const p = makeProject();
    const ofl = generateLicenseText(p, {
      licenseId: 'ofl-1.1',
      copyrightHolder: 'Atelier',
      reservedFontName: 'TestRFN',
      year: 2026,
    });
    expect(ofl).toContain('Copyright (c) 2026, Atelier');
    expect(ofl).toContain('Reserved Font Name TestRFN');
    expect(ofl).toContain('SIL OPEN FONT LICENSE Version 1.1');

    const mit = generateLicenseText(p, { licenseId: 'mit', copyrightHolder: 'Atelier', year: 2026 });
    expect(mit).toContain('MIT License');
    expect(mit).toContain('Copyright (c) 2026 Atelier');

    const apache = generateLicenseText(p, { licenseId: 'apache-2.0', copyrightHolder: 'Atelier', year: 2026 });
    expect(apache).toContain('Apache License');
    expect(apache).toContain('Copyright 2026 Atelier');

    const custom = generateLicenseText(p, {
      licenseId: 'custom',
      customLicenseText: '商用利用OK・再配布禁止',
    });
    expect(custom).toBe('商用利用OK・再配布禁止');
  });

  it('generates README text listing version, designer, and packaged files', () => {
    const readme = generateReadmeText(
      makeProject(),
      { licenseId: 'mit', readmeNote: '初回リリースです。' },
      ['fonts/TestRelease-Regular.ttf', 'LICENSE.txt']
    );
    expect(readme).toContain('# TestRelease (Regular)');
    expect(readme).toContain('Version 1.200');
    expect(readme).toContain('fonts/TestRelease-Regular.ttf');
    expect(readme).toContain('初回リリースです。');
  });

  it('builds a complete release distribution ZIP with fonts, LICENSE.txt, README.txt, specimen, and webfont.css', async () => {
    const res = await buildReleaseDistributionZip(makeProject(), {
      licenseId: 'ofl-1.1',
      copyrightHolder: 'Atelier Studio',
      includeTtf: true,
      includeOtf: true,
      includeWoff2: true,
      includeSpecimen: true,
    });

    expect(res.filename).toBe('TestRelease-Regular-release.zip');
    expect(res.files).toEqual(
      expect.arrayContaining([
        'fonts/TestRelease-Regular.ttf',
        'fonts/TestRelease-Regular.otf',
        'fonts/TestRelease-Regular.woff2',
        'webfont.css',
        'specimen.html',
        'LICENSE.txt',
        'README.txt',
      ])
    );

    const zip = await JSZip.loadAsync(res.blob);
    const licenseEntry = await zip.file('TestRelease-Regular/LICENSE.txt')?.async('string');
    const cssEntry = await zip.file('TestRelease-Regular/webfont.css')?.async('string');
    expect(licenseEntry).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(cssEntry).toContain("@font-face");
  });

  it('throws if WOFF2-only packaging fails rather than silently emitting a fontless ZIP', async () => {
    await expect(
      buildReleaseDistributionZip(
        makeProject(),
        {
          licenseId: 'mit',
          includeTtf: false,
          includeOtf: false,
          includeWoff2: true,
        },
        {
          compileWoff2Buffer: async () => {
            throw new Error('WOFF2 encode failed');
          },
        }
      )
    ).rejects.toThrow('WOFF2');
  });
});
