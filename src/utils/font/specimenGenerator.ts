import { FontProject, GlyphData } from '../../types';
import { contoursToSvgPath, groupContoursForRendering, getContoursBoundingBox } from '../path';
import { resolveGlyphContoursForTools } from '../glyphCompletion';
import { resolveCssWeightAndStyle, sanitizeFontFilenamePart } from './io';
import { downloadBlob } from '../download';
import {
  buildTypeSpecimenCss,
  printTypeSpecimenHtml,
} from './specimenPrintAndStyles';

export { printTypeSpecimenHtml };

export type SpecimenTextPatternId = 'iroha' | 'ihatov' | 'pangram' | 'custom';

export interface SpecimenTextPatternPreset {
  id: Exclude<SpecimenTextPatternId, 'custom'>;
  label: string;
  description: string;
  text: string;
}

export const SPECIMEN_TEXT_PATTERNS: SpecimenTextPatternPreset[] = [
  {
    id: 'iroha',
    label: 'いろは歌',
    description: '仮名47字の伝統的なパングラム',
    text: 'いろはにほへと ちりぬるを わかよたれそ つねならむ うゐのおくやま けふこえて あさきゆめみし ゑひもせす',
  },
  {
    id: 'ihatov',
    label: 'イーハトーヴォ',
    description: '和文・カナ・漢字混植の見本文章',
    text: 'あのイーハトーヴォのすきとおった風、夏でも底に冷たさをもつ青いそら、うつくしい森で飾られたモリーオ市、郊外のぎらぎらひかる草の波。',
  },
  {
    id: 'pangram',
    label: 'The Quick Brown...',
    description: 'A〜Z 全英字＋数字パングラム',
    text: 'The quick brown fox jumps over the lazy dog. 0123456789',
  },
];

export function resolveSpecimenSampleText(
  pattern: SpecimenTextPatternId,
  customText?: string,
  fallbackText?: string
): string {
  if (pattern === 'custom') {
    const trimmedCustom = customText?.trim();
    if (trimmedCustom) return trimmedCustom;
    return fallbackText?.trim() || '';
  }
  const preset = SPECIMEN_TEXT_PATTERNS.find((p) => p.id === pattern);
  return preset ? preset.text : customText?.trim() || fallbackText?.trim() || '';
}

export interface TypeSpecimenOptions {
  fontBuffer?: ArrayBuffer;
  fontFormat?: 'otf' | 'ttf' | 'woff2';
  sampleText?: string;
  pattern?: SpecimenTextPatternId;
  includeVerticalSection?: boolean;
}

export const SPECIMEN_MAX_INLINE_FONT_BYTES = 15 * 1024 * 1024; // 15 MB

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

export function buildTypeSpecimenHtml(
  project: FontProject,
  options: TypeSpecimenOptions = {}
): string {
  const meta = project.metadata;
  const upm = meta?.unitsPerEm && meta.unitsPerEm > 0 ? meta.unitsPerEm : 1000;
  const familyName = meta?.familyName || project.name || 'CustomFont';
  const styleName = meta?.styleName || 'Regular';
  const designer = meta?.designer || '—';
  const version = meta?.version || 'Version 1.000';
  const ascender = typeof meta?.ascender === 'number' && Number.isFinite(meta.ascender) ? meta.ascender : Math.round(upm * 0.8);
  const descender = typeof meta?.descender === 'number' && Number.isFinite(meta.descender) ? meta.descender : Math.round(upm * -0.2);
  const weightClass = typeof meta?.usWeightClass === 'number' && Number.isFinite(meta.usWeightClass) ? meta.usWeightClass : 400;

  const sortedGlyphs = (Object.values(project.glyphs || {}) as GlyphData[])
    .filter((g) => g && typeof g.unicode === 'number' && Number.isFinite(g.unicode))
    .sort((a, b) => a.unicode - b.unicode);

  const drawnEntries = sortedGlyphs
    .map((glyph) => ({
      glyph,
      contours: resolveGlyphContoursForTools(glyph, meta, project.pixelFontSettings),
    }))
    .filter((entry) => entry.contours.length > 0);
  const drawnGlyphs = drawnEntries.map((entry) => entry.glyph);

  const defaultSampleChars = drawnGlyphs
    .map((g) => g.char)
    .filter((c) => Boolean(c && c.trim()))
    .slice(0, 24)
    .join('');
  const patternText =
    options.pattern && options.pattern !== 'custom'
      ? resolveSpecimenSampleText(options.pattern)
      : undefined;
  const sampleText =
    options.sampleText?.trim() ||
    patternText ||
    defaultSampleChars ||
    '永青木あいうえおカキクケコ AaBbCc 012345';

  const hasVerticalFeature = Boolean(project.openTypeFeatures?.verticalWriting?.enabled);
  const hasJapaneseChars = /[\u3040-\u30ff\u4e00-\u9fff]/.test(sampleText);
  const showVertical = options.includeVerticalSection ?? (hasVerticalFeature || hasJapaneseChars);

  const { cssFontWeight, cssFontStyle } = resolveCssWeightAndStyle(meta);

  const isFontTooLargeToEmbed =
    Boolean(options.fontBuffer) &&
    (options.fontBuffer?.byteLength ?? 0) > SPECIMEN_MAX_INLINE_FONT_BYTES;

  const fontFaceCss = (() => {
    if (!options.fontBuffer || options.fontBuffer.byteLength === 0 || isFontTooLargeToEmbed) {
      return '';
    }
    const fmt = options.fontFormat || 'otf';
    const mime =
      fmt === 'woff2' ? 'font/woff2' : fmt === 'ttf' ? 'font/ttf' : 'font/otf';
    const formatHint =
      fmt === 'woff2' ? 'woff2' : fmt === 'ttf' ? 'truetype' : 'opentype';
    const b64 = arrayBufferToBase64(options.fontBuffer);
    return `
      @font-face {
        font-family: 'SpecimenFont';
        src: url('data:${mime};base64,${b64}') format('${formatHint}');
        font-weight: ${cssFontWeight};
        font-style: ${cssFontStyle};
        font-display: swap;
      }
    `;
  })();

  const waterfallSizes = [12, 16, 22, 30, 42, 56];
  const waterfallHtml = waterfallSizes
    .map(
      (pt) => `
      <div class="waterfall-row">
        <span class="size-label">${pt}pt</span>
        <div class="waterfall-sample" style="font-size:${pt}pt;">${escapeHtml(sampleText)}</div>
      </div>`
    )
    .join('\n');

  const glyphCellsHtml = drawnEntries
    .slice(0, 400)
    .map(({ glyph: g, contours }) => {
      const advWidth = typeof g.advanceWidth === 'number' && Number.isFinite(g.advanceWidth) && g.advanceWidth > 0 ? g.advanceWidth : upm;
      const bbox = contours.length > 0 ? getContoursBoundingBox(contours) : null;
      const padX = Math.round(upm * 0.1);
      const padY = Math.round(upm * 0.1);
      const minX = Math.floor(Math.min(0, bbox ? bbox.minX : 0) - padX);
      const minY = Math.floor(Math.min(0, bbox ? bbox.minY : 0) - padY);
      const maxX = Math.ceil(Math.max(upm, advWidth, bbox ? bbox.maxX : upm) + padX);
      const descenderBottomY = ascender - Math.min(0, descender);
      const maxY = Math.ceil(Math.max(upm, ascender, descenderBottomY, bbox ? bbox.maxY : upm) + padY);
      const safeMinX = Number.isFinite(minX) ? minX : 0;
      const safeMinY = Number.isFinite(minY) ? minY : 0;
      const safeMaxX = Number.isFinite(maxX) ? maxX : upm;
      const safeWidth = Number.isFinite(maxX - minX) ? maxX - minX : upm;
      const safeHeight = Number.isFinite(maxY - minY) ? maxY - minY : upm;
      const viewBoxStr = `${safeMinX} ${safeMinY} ${safeWidth} ${safeHeight}`;

      const groups = groupContoursForRendering(contours);
      const paths = groups
        .map((grp) => {
          const fillRule = grp.fillRule === 'evenodd' ? 'evenodd' : 'nonzero';
          return `<path d="${escapeHtml(grp.d)}" fill="#0f172a" fill-rule="${fillRule}" />`;
        })
        .join('');
      const fallbackPath =
        paths || `<path d="${escapeHtml(contoursToSvgPath(contours))}" fill="#0f172a" />`;
      const hex = `U+${g.unicode.toString(16).toUpperCase().padStart(4, '0')}`;
      const ch = escapeHtml(g.char || '');
      return `
      <div class="glyph-cell">
        <div class="glyph-svg-wrap">
          <svg viewBox="${viewBoxStr}" xmlns="http://www.w3.org/2000/svg">
            <line x1="${safeMinX}" y1="${ascender}" x2="${safeMaxX}" y2="${ascender}" stroke="#cbd5e1" stroke-width="${Math.max(2, Math.round(upm * 0.008))}" />
            ${fallbackPath}
          </svg>
        </div>
        <div class="glyph-meta">
          <span class="glyph-char">${ch || hex}</span>
          <span class="glyph-code">${hex}</span>
          <span class="glyph-adv">w:${Math.round(g.advanceWidth || upm)}</span>
        </div>
      </div>`;
    })
    .join('\n');

  const kernCount = Object.keys(project.kerning || {}).length;
  const classRuleCount = (project.kerningClassPairs || []).filter((r) => r.enabled).length;
  const ligaCount = (project.openTypeFeatures?.ligatures || []).filter((l) => l.enabled).length;
  const caltCount = (project.openTypeFeatures?.contextualAlternates || []).filter((c) => c.enabled).length;
  const ssCount = (project.openTypeFeatures?.stylisticSets || []).filter((s) => s.enabled).length;
  const ivsCount = Object.keys(project.ivsVariants || {}).length;

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(familyName)} ${escapeHtml(styleName)} — Type Specimen</title>
  <style>
${buildTypeSpecimenCss(fontFaceCss, cssFontWeight, cssFontStyle)}
  </style>
</head>
<body>
  <div class="page">
    <header>
      <div class="title-block">
        <h1>${escapeHtml(familyName)}</h1>
        <div class="subtitle">${escapeHtml(styleName)} — Type Specimen Sheet</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div>Designer: ${escapeHtml(designer)}</div>
        <div>${escapeHtml(version)}</div>
      </div>
    </header>

    <div class="meta-grid">
      <div class="meta-item"><strong>UPM / Weight</strong><span>${upm} / ${weightClass}</span></div>
      <div class="meta-item"><strong>Ascender / Descender</strong><span>${ascender} / ${descender}</span></div>
      <div class="meta-item"><strong>収録グリフ / IVS</strong><span>${drawnGlyphs.length}字 / ${ivsCount}</span></div>
      <div class="meta-item"><strong>Kern / Class / OT</strong><span>${kernCount}p / ${classRuleCount}c / L${ligaCount} C${caltCount} S${ssCount}</span></div>
    </div>
    ${isFontTooLargeToEmbed ? `<p style="margin:0 0 14px 0;padding:8px 10px;border:1px solid #f59e0b;border-radius:6px;background:#fffbeb;color:#92400e;font-size:11px;">フォントデータが大容量（${Math.round(SPECIMEN_MAX_INLINE_FONT_BYTES / (1024 * 1024))}MB超）のため、HTMLへのフォント埋め込みを省略し、グリフSVGおよびシステム代替フォントで表示しています。</p>` : ''}

    <section>
      <h2>Waterfall Size Samples (横組み見本)</h2>
      ${waterfallHtml}
    </section>

    <section>
      <h2>OpenType Feature Comparison (プロポーショナル詰め・約物比較)</h2>
      <div class="feature-compare-grid">
        <div class="feature-card">
          <div class="feature-card-label">ベタ組 ("palt" 0, "chws" 0, "halt" 0)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'palt' 0, 'chws' 0, 'halt' 0;">${escapeHtml(sampleText)}</div>
        </div>
        <div class="feature-card">
          <div class="feature-card-label">和文詰め ("palt" 1, "chws" 1, "kern" 1)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'palt' 1, 'chws' 1, 'kern' 1;">${escapeHtml(sampleText)}</div>
        </div>
        <div class="feature-card">
          <div class="feature-card-label">半角約物詰め ("halt" 1, "kern" 1)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'halt' 1, 'kern' 1;">「東京、あいう。」・（Abc 123）</div>
        </div>
      </div>
    </section>

    ${showVertical ? `
    <section>
      <h2>Vertical Typesetting Sample (縦書き見本)</h2>
      <div class="vertical-grid">
        <div>
          <div class="feature-card-label">vertical-rl / text-orientation: mixed ("vert" 1, "vchw" 1)</div>
          <div class="vertical-box" style="text-orientation: mixed; font-feature-settings: 'vert' 1, 'vchw' 1;">${escapeHtml(sampleText)}</div>
        </div>
        <div>
          <div class="feature-card-label">vertical-rl / text-orientation: upright ("vert" 1, "vpal" 1, "vhal" 1)</div>
          <div class="vertical-box" style="text-orientation: upright; font-feature-settings: 'vert' 1, 'vpal' 1, 'vhal' 1;">${escapeHtml(sampleText)}</div>
        </div>
      </div>
    </section>` : ''}

    <section>
      <h2>Glyph Repertoire (${drawnGlyphs.length}${drawnGlyphs.length > 400 ? ' / 先頭400字表示' : '字'})</h2>
      <div class="glyph-grid">
        ${glyphCellsHtml}
      </div>
    </section>
  </div>
</body>
</html>`;
}


export function downloadTypeSpecimenHtml(
  project: FontProject,
  options: TypeSpecimenOptions = {}
): string {
  const html = buildTypeSpecimenHtml(project, options);
  const safeName = sanitizeFontFilenamePart(project.metadata?.familyName, 'CustomFont');
  const safeStyle = sanitizeFontFilenamePart(project.metadata?.styleName, 'Regular');
  const filename = `${safeName}-${safeStyle}-specimen.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(blob, filename);
  return filename;
}
