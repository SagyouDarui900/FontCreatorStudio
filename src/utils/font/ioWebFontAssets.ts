import type { FontMetadata, FontProject } from '../../types';
import { inferWeightClassFromStyleName } from './compilerCore';

export type ExportOutputFormat = 'otf' | 'ttf' | 'woff2' | 'web_kit_zip';

/**
 * Sanitize a filename component so path traversal (../, /, \) or illegal characters
 * cannot leak into downloaded file names or ZIP archive entries.
 */
export function sanitizeFontFilenamePart(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return fallback;
  const safe = trimmed
    .replace(/\.\.+/g, '_')
    .replace(/[^a-zA-Z0-9_\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff-]/g, '_')
    .replace(/^_+|_+$/g, '');
  return safe || fallback;
}

/**
 * Build the consistent export filename used by downloads, shares, and @font-face CSS snippets.
 */
export function buildExportFontFilename(
  metadata: Partial<FontMetadata> | undefined,
  format: ExportOutputFormat = 'otf',
  pattern?: string
): string {
  const safeFamily = sanitizeFontFilenamePart(metadata?.familyName, 'CustomFont');
  const safeStyle = sanitizeFontFilenamePart(metadata?.styleName, 'Regular');
  const safeVersion = sanitizeFontFilenamePart(metadata?.version, '1.000');
  const trimmedPattern = pattern?.trim();
  let safeStem: string;
  if (!trimmedPattern || trimmedPattern === '{family}-{style}') {
    safeStem = `${safeFamily}-${safeStyle}`;
  } else {
    const replaced = trimmedPattern
      .replace(/\{family\}/g, safeFamily)
      .replace(/\{style\}/g, safeStyle)
      .replace(/\{version\}/g, safeVersion);
    safeStem = sanitizeFontFilenamePart(replaced, `${safeFamily}-${safeStyle}`);
  }
  if (format === 'web_kit_zip') {
    return `${safeStem}-webfont.zip`;
  }
  return `${safeStem}.${format}`;
}

export function resolveCssWeightAndStyle(metadata: Partial<FontMetadata> | undefined): {
  fontFamily: string;
  escapedFontFamily: string;
  cssFontWeight: string;
  cssFontStyle: string;
} {
  const rawFamily = metadata?.familyName || 'MyFont';
  const fontFamily = rawFamily.replace(/[<>;&{}\r\n'"\\]/g, '').trim() || 'MyFont';
  const escapedFontFamily = fontFamily.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const rawWeight = metadata?.usWeightClass;
  const resolvedWeight =
    typeof rawWeight === 'number' && Number.isFinite(rawWeight)
      ? Math.max(1, Math.min(1000, Math.round(rawWeight)))
      : inferWeightClassFromStyleName(metadata?.styleName);
  const styleLower = (metadata?.styleName || '').toLowerCase();
  const isItalicStyle =
    styleLower.includes('italic') ||
    styleLower.includes('oblique') ||
    (typeof metadata?.italicAngle === 'number' &&
      Number.isFinite(metadata.italicAngle) &&
      Math.abs(metadata.italicAngle) > 0.01);
  const cssFontWeight =
    resolvedWeight === 400 ? 'normal' : resolvedWeight === 700 ? 'bold' : String(resolvedWeight);
  const cssFontStyle = isItalicStyle ? 'italic' : 'normal';
  return { fontFamily, escapedFontFamily, cssFontWeight, cssFontStyle };
}

/**
 * Generate an `@font-face` CSS snippet for the selected format or Web font kit ZIP.
 */
export function buildWebFontFaceCss(
  project: FontProject,
  options?: {
    format?: ExportOutputFormat;
    fallbackFormat?: 'otf' | 'ttf';
    filenamePattern?: string;
    urlPrefix?: string;
  }
): string {
  const format = options?.format ?? 'otf';
  const fallbackFormat = options?.fallbackFormat ?? 'ttf';
  const prefix = options?.urlPrefix ?? (format === 'web_kit_zip' ? './fonts/' : '');
  const { escapedFontFamily, cssFontWeight, cssFontStyle } = resolveCssWeightAndStyle(project.metadata);

  if (format === 'web_kit_zip') {
    const woff2Name = buildExportFontFilename(project.metadata, 'woff2', options?.filenamePattern);
    const fallbackName = buildExportFontFilename(
      project.metadata,
      fallbackFormat,
      options?.filenamePattern
    );
    const fallbackCssFormat = fallbackFormat === 'ttf' ? 'truetype' : 'opentype';
    return `@font-face {
  font-family: '${escapedFontFamily}';
  src: url('${prefix}${encodeURIComponent(woff2Name)}') format('woff2'),
       url('${prefix}${encodeURIComponent(fallbackName)}') format('${fallbackCssFormat}');
  font-weight: ${cssFontWeight};
  font-style: ${cssFontStyle};
  font-display: swap;
}`;
  }

  const singleName = buildExportFontFilename(project.metadata, format, options?.filenamePattern);
  const cssFormat =
    format === 'woff2' ? 'woff2' : format === 'ttf' ? 'truetype' : 'opentype';
  return `@font-face {
  font-family: '${escapedFontFamily}';
  src: url('${prefix}${encodeURIComponent(singleName)}') format('${cssFormat}');
  font-weight: ${cssFontWeight};
  font-style: ${cssFontStyle};
  font-display: swap;
}`;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generate a self-contained HTML specimen page (`demo.html`) included inside the
 * Web font ZIP kit so users can verify `@font-face` locally.
 */
export function buildWebFontDemoHtml(project: FontProject, cssFilename = 'font.css'): string {
  const { fontFamily, escapedFontFamily, cssFontWeight, cssFontStyle } = resolveCssWeightAndStyle(project.metadata);
  const sampleChars = Object.values(project.glyphs || {})
    .filter((g) => {
      if (!g || !g.char || !Number.isFinite(g.unicode)) return false;
      if (g.unicode < 0x20 || g.unicode === 0x7f) return false;
      const hasContours = (g.contours?.length ?? 0) > 0;
      const hasPixel =
        Array.isArray(g.pixelData?.data) && g.pixelData.data.some((d) => d !== 0);
      return hasContours || hasPixel;
    })
    .map((g) => g.char)
    .slice(0, 64)
    .join('');
  const defaultSample =
    sampleChars.length > 0
      ? sampleChars
      : 'あいうえお いろはにほへと 漢字 ABC abc 0123';

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(fontFamily)} - Web Font Demo</title>
  <link rel="stylesheet" href="./${escapeHtmlText(cssFilename)}" />
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      padding: 2rem 1.25rem;
      font-family: system-ui, -apple-system, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      line-height: 1.6;
    }
    .wrap { max-width: 820px; margin: 0 auto; }
    .meta { font-size: 0.875rem; color: #94a3b8; margin-bottom: 1.5rem; }
    .sample-box {
      font-family: '${escapedFontFamily}', sans-serif;
      font-weight: ${cssFontWeight};
      font-style: ${cssFontStyle};
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 1.25rem;
      margin-bottom: 1rem;
      word-break: break-word;
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      font-family: '${escapedFontFamily}', sans-serif;
      font-weight: ${cssFontWeight};
      font-style: ${cssFontStyle};
      font-size: 28px;
      background: #1e293b;
      color: #f8fafc;
      border: 1px solid #475569;
      border-radius: 12px;
      padding: 1rem;
      min-height: 120px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>${escapeHtmlText(fontFamily)} (${escapeHtmlText(project.metadata.styleName || 'Regular')})</h1>
    <p class="meta">収録文字数: ${Object.keys(project.glyphs || {}).length} / Generated Web Font Kit</p>
    <div class="sample-box" style="font-size: 40px;">${escapeHtmlText(defaultSample)}</div>
    <div class="sample-box" style="font-size: 24px;">${escapeHtmlText(defaultSample)}</div>
    <div class="sample-box" style="font-size: 16px;">${escapeHtmlText(defaultSample)}</div>
    <label for="try-text" style="display:block;font-size:0.85rem;margin-bottom:0.5rem;">試し打ちテスト:</label>
    <textarea id="try-text">${escapeHtmlText(defaultSample)}</textarea>
  </div>
</body>
</html>
`;
}
