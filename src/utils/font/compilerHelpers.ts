import * as opentype from 'opentype.js';

export type OpenTypeNamePlatform = 'windows' | 'macintosh' | 'unicode';

export type MutableOpenTypeTable = Record<string, unknown>;

export interface MutableOpenTypeFont {
  weightClass?: number;
  italicAngle?: number;
  tables: Record<string, MutableOpenTypeTable>;
  names: Partial<Record<OpenTypeNamePlatform, Record<string, Record<string, string>>>> &
    Record<string, unknown>;
}

export function asMutableOpenTypeFont(font: opentype.Font): MutableOpenTypeFont {
  return font as unknown as MutableOpenTypeFont;
}

/**
 * Convert low-level opentype.js / serialization errors into clear,
 * user-friendly Japanese diagnostics for ExportModal and batch exporters.
 */
export function formatFontCompileError(err: unknown): string {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '').trim();
  if (!rawMessage) {
    return 'フォントデータの生成中に不明なエラーが発生しました。フォント情報や各グリフのパス構成をご確認ください。';
  }

  // Already localized Japanese errors from validation / GSUB / kern / GPOS / self-parse
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(rawMessage)) {
    return rawMessage;
  }

  if (/\b(NaN|Infinity)\b|non-?finite|invalid coordinate/i.test(rawMessage)) {
    return 'パス座標に不正な数値（NaN / Infinity）が含まれているためフォントを生成できません。「品質チェック」で破損データの修復をお試しください。';
  }

  if (/(cff|charstring|subroutine|stack|rangeerror|dataview|offset|too many)/i.test(rawMessage)) {
    return '文字の輪郭（ノード数や複雑さ）がOpenType (CFF) の出力上限または構造制限を超えている可能性があります。「パス最適化 / 単純化」や「品質チェック」をお試しください。';
  }

  if (/(ascii|encoding|name table|names|unitsperem|postscript|cmap)/i.test(rawMessage)) {
    return 'フォント情報（フォント名・UPM・メタデータ）の記述形式が不正です。「フォント情報設定」をご確認ください。';
  }

  return `フォントの生成中にエラーが発生しました（詳細: ${rawMessage}）。「品質チェック」または「フォント情報設定」をご確認ください。`;
}

export interface CompileFontOptions {
  /**
   * Scale factor for exported glyphs.
   * - 1.35: 'standard_jp' (Optimized for Japanese typesetting, AviUtl2, Premiere, Word, where CJK occupies ~88% of em square)
   * - 1.0: 'raw' (Exact 1:1 canvas coordinates)
   * - Custom number: e.g. 1.2, 1.35, 1.5, etc.
   * Default: 1.35
   */
  scaleFactor?: number;
  /**
   * Automatically merge overlapping / intersecting contours into solid outer boundaries.
   * NOTE: TrueType rasterizers (DirectWrite, Windows GDI, FreeType, CoreText) natively render overlapping paths
   * with uniform clockwise winding (Non-Zero Winding) with 100% precision without needing raster boolean union.
   * Default: false (preserves 100% vector curve fidelity)
   */
  mergeOverlaps?: boolean;
  /**
   * Standardize all outer contour windings to TrueType Clockwise orientation.
   * Ensures non-zero winding rasterizers never cancel out intersecting strokes.
   * Default: true
   */
  normalizeWinding?: boolean;
  /**
   * Automatically balance left and right side bearings (LSB == RSB) inside advanceWidth
   * so hand-drawn glyphs are optically centered in their em-box rather than leaning left.
   * Default: true
   */
  balanceSideBearings?: boolean;
  /**
   * When true, skip creating an internal object URL via URL.createObjectURL(blob)
   * to avoid browser memory consumption when only the binary ArrayBuffer is needed.
   * Default: false
   */
  skipBlobUrl?: boolean;
  /**
   * Target font binary format.
   * - 'otf': OpenType with CFF outlines (default)
   * - 'ttf': TrueType with quadratic glyf/loca outlines
   */
  format?: 'otf' | 'ttf';
  /**
   * Cubic-to-quadratic curve conversion error tolerance in FUnits for TTF / WOFF2.
   * Smaller values yield higher precision with more points; larger values reduce file size.
   * Default: 0.5
   */
  ttfTolerance?: number;
  /**
   * Emit legacy SFNT `kern` table alongside OpenType GPOS kerning when kerning pairs exist.
   * Default: true
   */
  includeLegacyKern?: boolean;
  /**
   * Optional progress callback invoked during compilation (0..100).
   */
  onProgress?: (progress: { percent: number; stage: string }) => void;
}

/**
 * String.fromCodePoint throws a RangeError for values outside 0x0-0x10FFFF.
 * Return null instead so one invalid code point never aborts compilation.
 */
export function safeFromCodePoint(code: number): string | null {
  try {
    return String.fromCodePoint(code);
  } catch {
    return null;
  }
}

/**
 * Drop non-finite (NaN / Infinity) Bezier control handles before running
 * bounding-box, scaling, or Paper.js boolean union steps so a single broken
 * handle degrades to the vertex point instead of poisoning geometry.
 */
export function sanitizeNonFiniteContourHandles(contours: import('../../types').PathContour[]): import('../../types').PathContour[] {
  return contours.map((contour) => ({
    ...contour,
    nodes: contour.nodes.map((node) => ({
      ...node,
      handleIn:
        node.handleIn && Number.isFinite(node.handleIn.x) && Number.isFinite(node.handleIn.y)
          ? node.handleIn
          : null,
      handleOut:
        node.handleOut && Number.isFinite(node.handleOut.x) && Number.isFinite(node.handleOut.y)
          ? node.handleOut
          : null,
    })),
  }));
}

/**
 * Sanitize a glyph name for the CFF charset / PostScript name table.
 * Only ASCII letters, digits, '.' and '_' are kept; every other
 * character (spaces, Japanese, parentheses, ...) becomes '_'. A name
 * starting with a digit gets a 'g' prefix, leading dots are stripped,
 * and the result is capped at 63 characters. Returns the fallback
 * (already safe) when nothing usable remains.
 */
export function sanitizePostScriptGlyphName(rawName: string, fallback: string): string {
  let name = rawName.replace(/[^A-Za-z0-9._]/g, '_').replace(/^\.+/, '');
  if (/^[0-9]/.test(name)) {
    name = `g${name}`;
  }
  name = name.slice(0, 63).replace(/\.+$/, '');
  return name.length > 0 ? name : fallback;
}

/**
 * Return a glyph name that is not already in `used`, appending _2,
 * _3, ... when the base name is taken. The base is shortened as needed
 * so the suffixed name stays within 63 characters.
 */
export function uniqueGlyphName(used: Set<string>, base: string): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let suffix = 2;
  for (;;) {
    const suffixText = `_${suffix}`;
    const candidate = `${base.slice(0, 63 - suffixText.length)}${suffixText}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    suffix++;
  }
}

/**
 * FNV-1a 32-bit hash, rendered as 8 lowercase hex digits. Used for the
 * deterministic `uniqueID`: same project content always yields the same
 * value, and no clock or random input is involved.
 */
export function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Horizontal extent of an opentype.js path: the minimum and maximum x
 * over the true curve extremes (opentype.js `Path.getBoundingBox`,
 * which evaluates bezier/quadratic extremes instead of taking the
 * control points). This is the same definition the vertical metrics
 * and the palt/vpal derivation use, so the horizontal and vertical
 * values describe the same ink: a control point outside the curve no
 * longer inflates the hmtx side bearing or winAscent. Returns null
 * for an empty path.
 */
export function getOpenTypePathXBounds(path: opentype.Path): { xMin: number; xMax: number } | null {
  try {
    const bbox = path.getBoundingBox();
    if (Number.isFinite(bbox.x1) && Number.isFinite(bbox.x2)) {
      return { xMin: bbox.x1, xMax: bbox.x2 };
    }
  } catch {
    // Fall through to null below.
  }
  return null;
}

/**
 * Vertical extent of an opentype.js path (font Y, baseline = 0, up is
 * positive), over the true curve extremes (see
 * getOpenTypePathXBounds). Returns null for an empty path. Used for
 * the OS/2 winAscent / winDescent fallbacks, which must cover the
 * outlines actually written.
 */
export function getOpenTypePathYBounds(path: opentype.Path): { yMin: number; yMax: number } | null {
  try {
    const bbox = path.getBoundingBox();
    if (Number.isFinite(bbox.y1) && Number.isFinite(bbox.y2)) {
      return { yMin: bbox.y1, yMax: bbox.y2 };
    }
  } catch {
    // Fall through to null below.
  }
  return null;
}

/**
 * Infer OpenType OS/2 usWeightClass (100-900) from a style/subfamily name.
 * Multi-word/prefixed tokens (ExtraLight, SemiBold, ExtraBold) are matched
 * before Light/Bold so "SemiBold" resolves to 600 rather than 700.
 */
export function inferWeightClassFromStyleName(styleName?: string): number {
  const normalized = (styleName || 'Regular')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  if (!normalized) return 400;
  if (normalized.includes('hairline') || normalized.includes('thin')) return 100;
  if (normalized.includes('extralight') || normalized.includes('ultralight')) return 200;
  if (normalized.includes('light')) return 300;
  if (normalized.includes('semibold') || normalized.includes('demibold')) return 600;
  if (normalized.includes('extrabold') || normalized.includes('ultrabold')) return 800;
  if (normalized.includes('bold')) return 700;
  if (normalized.includes('medium')) return 500;
  if (normalized.includes('heavy') || normalized.includes('black') || normalized.includes('extrablack')) return 900;
  return 400;
}
