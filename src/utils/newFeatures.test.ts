import { describe, it, expect } from 'vitest';
import { createDefaultProject } from './font/projectDefaults';
import {
  resolveGlyphStatusForFilter,
  sanitizeGlyphColorLabel,
  sanitizeGlyphStatus,
} from './glyphStatus';
import { diffFontProjects } from './snapshotDiff';
import { runReleaseAudit } from './font/releaseAudit';
import JSZip from 'jszip';
import {
  exportProjectToUfoZip,
  importProjectFromUfoZip,
  UfoImportLimitError,
  ufoGlyphNameToUnicode,
  unicodeToUfoGlyphName,
} from './font/ufoIO';
import { autoAlignContoursForInterpolation } from './font/interpolationAlign';
import {
  computeHandwritingSheetLayout,
  mapQuadPoint,
  normalizeSheetChars,
  splitCharsIntoPages,
} from './handwritingSheet';
import {
  detachSingleComponentRef,
  findReverseComponentReferences,
} from './componentRefs';
import type { PathContour } from '../types';

function makeSquareContour(id: string, x: number, y: number, size: number, ccw = false): PathContour {
  const pts = ccw
    ? [
        { x, y },
        { x, y: y + size },
        { x: x + size, y: y + size },
        { x: x + size, y },
      ]
    : [
        { x, y },
        { x: x + size, y },
        { x: x + size, y: y + size },
        { x, y: y + size },
      ];
  return {
    id,
    closed: true,
    nodes: pts.map((p, i) => ({
      id: `${id}_n${i}`,
      x: p.x,
      y: p.y,
      type: 'corner',
      handleIn: null,
      handleOut: null,
    })),
  };
}

describe('glyphStatus helpers', () => {
  it('sanitizes valid and invalid workflow statuses and color labels', () => {
    expect(sanitizeGlyphStatus('review')).toBe('review');
    expect(sanitizeGlyphStatus('invalid')).toBeUndefined();
    expect(sanitizeGlyphColorLabel('purple')).toBe('purple');
    expect(sanitizeGlyphColorLabel('magenta')).toBeUndefined();
    expect(resolveGlyphStatusForFilter(undefined)).toBe('todo');
    expect(
      resolveGlyphStatusForFilter({
        unicode: 0x3042,
        char: 'あ',
        name: 'uni3042',
        advanceWidth: 1000,
        lsb: 50,
        modified: true,
        contours: [makeSquareContour('c1', 100, 100, 300)],
      })
    ).toBe('todo');
  });
});

describe('snapshotDiff', () => {
  it('detects added, removed, and modified glyphs accurately', () => {
    const base = createDefaultProject();
    base.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 50,
      modified: true,
      contours: [makeSquareContour('c1', 100, 100, 400)],
    };
    base.glyphs[0x3044] = {
      unicode: 0x3044,
      char: 'い',
      name: 'uni3044',
      advanceWidth: 1000,
      lsb: 50,
      modified: true,
      contours: [makeSquareContour('c2', 100, 100, 300)],
    };

    const target = createDefaultProject();
    target.glyphs[0x3042] = {
      ...base.glyphs[0x3042],
      advanceWidth: 920,
      status: 'done',
      notes: '調整済み',
    };
    target.glyphs[0x3046] = {
      unicode: 0x3046,
      char: 'う',
      name: 'uni3046',
      advanceWidth: 1000,
      lsb: 50,
      modified: true,
      contours: [makeSquareContour('c3', 150, 150, 300)],
    };

    const diff = diffFontProjects(base, target);
    expect(diff.addedCount).toBe(1);
    expect(diff.removedCount).toBe(1);
    expect(diff.modifiedCount).toBe(1);
    const mod = diff.entries.find((e) => e.unicode === 0x3042);
    expect(mod?.changedFields).toContain('送り幅');
    expect(mod?.changedFields).toContain('進捗');
    expect(mod?.changedFields).toContain('メモ');
  });
});

describe('releaseAudit', () => {
  it('flags empty project and positive descender as errors', () => {
    const proj = createDefaultProject();
    proj.metadata.familyName = '';
    proj.metadata.descender = 50;
    const report = runReleaseAudit(proj);
    expect(report.readyToRelease).toBe(false);
    expect(report.errorCount).toBeGreaterThanOrEqual(3);
  });

  it('passes cleanly for a valid minimal font project', () => {
    const proj = createDefaultProject();
    proj.metadata.familyName = 'MyHandwriting';
    proj.metadata.styleName = 'Regular';
    proj.metadata.version = '1.000';
    proj.metadata.ascender = 800;
    proj.metadata.descender = -200;
    proj.metadata.copyright = 'Copyright 2026';
    proj.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 50,
      modified: true,
      status: 'done',
      contours: [makeSquareContour('c1', 100, 100, 500)],
    };
    const report = runReleaseAudit(proj);
    expect(report.errorCount).toBe(0);
    expect(report.readyToRelease).toBe(true);
    expect(report.drawnGlyphCount).toBe(1);
  });
});

describe('ufoIO roundtrip', () => {
  it('maps unicode to UFO glyph names and back', () => {
    expect(unicodeToUfoGlyphName(0x0020)).toBe('space');
    expect(ufoGlyphNameToUnicode('space')).toBe(0x0020);
    expect(unicodeToUfoGlyphName(0x3042)).toBe('uni3042');
    expect(ufoGlyphNameToUnicode('uni3042')).toBe(0x3042);
  });

  it('roundtrips metadata, glyphs, notes, and kerning via .ufo.zip', async () => {
    const proj = createDefaultProject();
    proj.metadata.familyName = 'TestUfoFont';
    proj.metadata.styleName = 'Bold';
    proj.metadata.unitsPerEm = 1000;
    proj.metadata.ascender = 800;
    proj.metadata.descender = -200;
    proj.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 960,
      lsb: 40,
      modified: true,
      notes: 'メモ <テスト> & 確認',
      contours: [makeSquareContour('c1', 100, 120, 400)],
    };
    proj.kerning = { '12354_12354': -40 };

    const exported = await exportProjectToUfoZip(proj);
    expect(exported.glyphCount).toBe(1);
    expect(exported.filename).toBe('TestUfoFont.ufo.zip');

    const imported = await importProjectFromUfoZip(await exported.blob.arrayBuffer());
    expect(imported.glyphCount).toBe(1);
    expect(imported.kerningCount).toBe(1);
    expect(imported.project.metadata.familyName).toBe('TestUfoFont');
    expect(imported.project.metadata.styleName).toBe('Bold');
    expect(imported.project.glyphs[0x3042]?.advanceWidth).toBe(960);
    expect(imported.project.glyphs[0x3042]?.notes).toBe('メモ <テスト> & 確認');
    expect(imported.project.kerning?.['12354_12354']).toBe(-40);
  });

  it('rejects archives exceeding entry count, glif count, single-file, or total uncompressed limits', async () => {
    const zip = new JSZip();
    zip.file('Test.ufo/fontinfo.plist', '<plist><dict><key>familyName</key><string>Bomb</string></dict></plist>');
    zip.file(
      'Test.ufo/glyphs/uni0041.glif',
      `<glyph name="uni0041" format="2"><unicode hex="0041"/><note>${'A'.repeat(2048)}</note></glyph>`
    );
    zip.file(
      'Test.ufo/glyphs/uni0042.glif',
      `<glyph name="uni0042" format="2"><unicode hex="0042"/><note>${'B'.repeat(2048)}</note></glyph>`
    );
    const buf = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });

    await expect(importProjectFromUfoZip(buf, { maxEntries: 2 })).rejects.toBeInstanceOf(
      UfoImportLimitError
    );
    await expect(importProjectFromUfoZip(buf, { maxGlifs: 1 })).rejects.toBeInstanceOf(
      UfoImportLimitError
    );
    await expect(importProjectFromUfoZip(buf, { maxSingleFileBytes: 512 })).rejects.toBeInstanceOf(
      UfoImportLimitError
    );
    await expect(
      importProjectFromUfoZip(buf, { maxTotalUncompressedBytes: 3000 })
    ).rejects.toBeInstanceOf(UfoImportLimitError);
  });

  it('parses plist XML with nested dicts, comments, and kerning groups reliably', async () => {
    const zip = new JSZip();
    zip.file(
      'Test.ufo/fontinfo.plist',
      `<?xml version="1.0" encoding="UTF-8"?>
      <!-- comment -->
      <plist version="1.0"><dict>
        <key>familyName</key><string>Nested &amp; Bold</string>
        <key>unitsPerEm</key><integer>1000</integer>
        <key>postscriptBlueValues</key><array><integer>-20</integer><integer>0</integer></array>
      </dict></plist>`
    );
    zip.file(
      'Test.ufo/groups.plist',
      `<plist><dict><key>public.kern1.A</key><array><string>uni0041</string></array></dict></plist>`
    );
    zip.file(
      'Test.ufo/kerning.plist',
      `<plist><dict><key>public.kern1.A</key><dict><key>uni0041</key><integer>-35</integer></dict></dict></plist>`
    );
    zip.file(
      'Test.ufo/glyphs/uni0041.glif',
      `<glyph name="uni0041" format="2"><unicode hex="0041"/><advance width="700"/></glyph>`
    );
    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const imported = await importProjectFromUfoZip(buf);
    expect(imported.project.metadata.familyName).toBe('Nested & Bold');
    expect(imported.project.kerning?.['65_65']).toBe(-35);
  });
});

describe('interpolationAlign', () => {
  it('reorders contours, flips opposite winding, and rotates start node', () => {
    const refA = makeSquareContour('r1', 100, 100, 200, false);
    const refB = makeSquareContour('r2', 500, 100, 200, false);

    // Opposite order, opposite winding, rotated start index
    const tgtB = makeSquareContour('t2', 500, 100, 200, true);
    const tgtA = makeSquareContour('t1', 100, 100, 200, true);
    tgtA.nodes = [...tgtA.nodes.slice(2), ...tgtA.nodes.slice(0, 2)];

    const result = autoAlignContoursForInterpolation([refA, refB], [tgtB, tgtA]);
    expect(result.compatible).toBe(true);
    expect(result.reordered).toBe(true);
    expect(result.windingFlippedCount).toBe(2);
    expect(result.contours[0].nodes[0].x).toBe(100);
    expect(result.contours[0].nodes[0].y).toBe(100);
  });

  it('resamples mismatched node counts when allowResample is enabled', () => {
    const ref = makeSquareContour('r', 100, 100, 300);
    const tgt: PathContour = {
      id: 't',
      closed: true,
      nodes: [
        { id: 't0', x: 100, y: 100, type: 'corner', handleIn: null, handleOut: null },
        { id: 't1', x: 400, y: 100, type: 'corner', handleIn: null, handleOut: null },
        { id: 't2', x: 400, y: 400, type: 'corner', handleIn: null, handleOut: null },
      ],
    };

    const strict = autoAlignContoursForInterpolation([ref], [tgt]);
    expect(strict.compatible).toBe(false);

    const resampled = autoAlignContoursForInterpolation([ref], [tgt], { allowResample: true });
    expect(resampled.compatible).toBe(true);
    expect(resampled.resampledCount).toBe(1);
    expect(resampled.contours[0].nodes.length).toBe(4);
  });
});

describe('handwritingSheet', () => {
  it('deduplicates chars, paginates cleanly, and maps quad corners', () => {
    expect(normalizeSheetChars('あ い う あ \nえ')).toEqual(['あ', 'い', 'う', 'え']);
    expect(splitCharsIntoPages(Array.from('abcdefghij'), 4).map((p) => p.length)).toEqual([4, 4, 2]);
    const layout = computeHandwritingSheetLayout(5, 6);
    expect(layout.cells.length).toBe(30);
    const p = mapQuadPoint(
      { tl: { x: 10, y: 20 }, tr: { x: 110, y: 20 }, br: { x: 110, y: 220 }, bl: { x: 10, y: 220 } },
      0.5,
      0.5
    );
    expect(p).toEqual({ x: 60, y: 120 });
  });

  it('filters out non-data-image URLs in buildPrintableSheetHtml', async () => {
    const { buildPrintableSheetHtml } = await import('./handwritingSheet');
    const html = buildPrintableSheetHtml(
      [
        'data:image/png;base64,iVBORw0KGgo=',
        'javascript:alert(1)',
        'https://example.com/x.png',
        '" onerror="alert(1)',
      ],
      'Sheet'
    );
    expect(html).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('https://example.com');
    expect(html).not.toContain('onerror=');
  });
});

describe('componentRefs bidirectional helpers', () => {
  it('lists reverse references and detaches a single ref', () => {
    const proj = createDefaultProject();
    const ref = {
      id: 'ref1',
      sourceType: 'glyph' as const,
      sourceId: String(0x6728),
      contourIds: ['c1'],
      offset: { x: 0, y: 0 },
      scale: { x: 1, y: 1 },
    };
    proj.glyphs[0x6797] = {
      unicode: 0x6797,
      char: '林',
      name: 'uni6797',
      advanceWidth: 1000,
      lsb: 50,
      modified: true,
      contours: [makeSquareContour('c1', 100, 100, 200)],
      componentRefs: [ref],
    };
    const rev = findReverseComponentReferences(proj, 'glyph', String(0x6728));
    expect(rev).toHaveLength(1);
    expect(rev[0].label).toBe('林');
    expect(detachSingleComponentRef([ref], 'ref1')).toBeUndefined();
  });
});
