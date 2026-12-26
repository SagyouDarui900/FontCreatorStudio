import { FontProject, GlyphData } from '../../types';
import { getContoursBoundingBox } from '../path';
import { resolveGlyphStatusForFilter } from '../glyphStatus';
import { parseKerningPairKey } from './validation';
import { JOUYOU_KANJI_2136 } from '../../data/jisKanjiSets';
import { JIS_LEVEL_1_KANJI } from '../../data/jisLevel1';
import { JIS_LEVEL_2_KANJI } from '../../data/jisLevel2';

function hasDrawnGlyphContent(g: GlyphData | undefined): boolean {
  if (!g) return false;
  if ((g.contours?.length ?? 0) > 0) return true;
  return Array.isArray(g.pixelData?.data) && g.pixelData.data.some((d) => d !== 0);
}

export type ReleaseAuditSeverity = 'error' | 'warning' | 'info';

export type ReleaseAuditAction =
  | { type: 'glyph'; unicode: number; label: string }
  | { type: 'modal'; modalId: 'fontInfo' | 'kerning' | 'quality'; label: string };

export interface ReleaseAuditItem {
  id: string;
  severity: ReleaseAuditSeverity;
  category: string;
  title: string;
  detail: string;
  action?: ReleaseAuditAction;
}

export interface JapaneseCoverageSummary {
  hiraganaDrawn: number;
  hiraganaTotal: number;
  katakanaDrawn: number;
  katakanaTotal: number;
  punctuationDrawn: number;
  punctuationTotal: number;
  joyoDrawn: number;
  joyoTotal: number;
  jis1Drawn: number;
  jis1Total: number;
  jis2Drawn: number;
  jis2Total: number;
  aj1CoreDrawn: number;
  aj1CoreTotal: number;
  aj1CorePercent: number;
}

export interface ReleaseAuditReport {
  items: ReleaseAuditItem[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
  readyToRelease: boolean;
  drawnGlyphCount: number;
  draftOrReviewCount: number;
  japaneseCoverageSummary?: JapaneseCoverageSummary;
}

function formatU(unicode: number): string {
  return `U+${unicode.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Deterministic pre-release automated audit tailored for Japanese and handwriting fonts.
 */
export function runReleaseAudit(project: FontProject): ReleaseAuditReport {
  const items: ReleaseAuditItem[] = [];
  const meta = project.metadata;
  const upm = meta?.unitsPerEm || 1000;
  const glyphs = project.glyphs || {};

  // 1. Metadata checks
  if (!meta?.familyName?.trim()) {
    items.push({
      id: 'meta-family',
      severity: 'error',
      category: 'フォント情報',
      title: 'フォントファミリー名が未設定です',
      detail: 'OSやアプリで正しく認識されるよう、フォント情報でファミリー名を入力してください。',
      action: { type: 'modal', modalId: 'fontInfo', label: 'フォント情報を開く' },
    });
  }

  if (!meta?.styleName?.trim()) {
    items.push({
      id: 'meta-style',
      severity: 'warning',
      category: 'フォント情報',
      title: 'スタイル名（Regular等）が未設定です',
      detail: '通常は Regular / Medium / Bold などのスタイル名を設定します。',
      action: { type: 'modal', modalId: 'fontInfo', label: 'フォント情報を開く' },
    });
  }

  if (!meta?.version?.trim()) {
    items.push({
      id: 'meta-version',
      severity: 'warning',
      category: 'フォント情報',
      title: 'バージョン番号が未設定です',
      detail: '配布時の更新管理のため「1.000」のようなバージョン表記を推奨します。',
      action: { type: 'modal', modalId: 'fontInfo', label: 'フォント情報を開く' },
    });
  }

  if (!meta?.license?.trim() && !meta?.copyright?.trim()) {
    items.push({
      id: 'meta-license',
      severity: 'info',
      category: '権利情報',
      title: '著作権・ライセンス表記が未入力です',
      detail: '公開・配布する場合は SIL OFL 等のライセンスや著作者名の記入をおすすめします。',
      action: { type: 'modal', modalId: 'fontInfo', label: 'フォント情報を開く' },
    });
  }

  // 2. Metrics consistency checks
  const ascender = typeof meta?.ascender === 'number' ? meta.ascender : Math.round(upm * 0.8);
  const descender = typeof meta?.descender === 'number' ? meta.descender : -Math.round(upm * 0.2);

  if (ascender <= 0) {
    items.push({
      id: 'metrics-ascender',
      severity: 'error',
      category: 'メトリクス',
      title: `アセンダ (${ascender}) が 0 以下です`,
      detail: '文字の上端が正しく表示されません。正の値（例: 800〜880）を設定してください。',
      action: { type: 'modal', modalId: 'fontInfo', label: 'メトリクス修正' },
    });
  }

  if (descender > 0) {
    items.push({
      id: 'metrics-descender',
      severity: 'error',
      category: 'メトリクス',
      title: `ディセンダ (${descender}) が正の値です`,
      detail: 'OpenType仕様ではディセンダは通常 0 以下の負値（例: -120〜-200）で指定します。',
      action: { type: 'modal', modalId: 'fontInfo', label: 'メトリクス修正' },
    });
  }

  const verticalSpan = ascender - descender;
  if (verticalSpan > 0 && Math.abs(verticalSpan - upm) > upm * 0.35) {
    items.push({
      id: 'metrics-span',
      severity: 'warning',
      category: 'メトリクス',
      title: `アセンダ−ディセンダ (${verticalSpan}) が UPM (${upm}) と大きく乖離しています`,
      detail: '行間が極端に広くなったり狭くなったりする可能性があります。',
      action: { type: 'modal', modalId: 'fontInfo', label: 'メトリクス確認' },
    });
  }

  // 3. Glyph-level checks
  let drawnGlyphCount = 0;
  let draftCount = 0;
  let reviewCount = 0;
  let extremeCoordCount = 0;
  let firstExtremeUnicode: number | null = null;
  let zeroWidthGlyphCount = 0;
  let firstZeroWidthUnicode: number | null = null;

  for (const [key, g] of Object.entries(glyphs)) {
    const unicode = Number(key);
    if (!g || !Number.isFinite(unicode)) continue;
    const hasContours = (g.contours?.length ?? 0) > 0;
    if (!hasDrawnGlyphContent(g)) continue;
    drawnGlyphCount++;

    const st = resolveGlyphStatusForFilter(g);
    if (st === 'draft') draftCount++;
    else if (st === 'review') reviewCount++;

    const adv = g.advanceWidth ?? upm;
    if (adv <= 0) {
      zeroWidthGlyphCount++;
      if (firstZeroWidthUnicode === null) firstZeroWidthUnicode = unicode;
    }

    if (hasContours) {
      const bbox = getContoursBoundingBox(g.contours);
      if (
        bbox.minX < -upm * 1.5 ||
        bbox.maxX > upm * 2.5 ||
        bbox.minY < -upm * 1.5 ||
        bbox.maxY > upm * 2.5
      ) {
        extremeCoordCount++;
        if (firstExtremeUnicode === null) firstExtremeUnicode = unicode;
      }
    }
  }

  if (drawnGlyphCount === 0) {
    items.push({
      id: 'glyphs-empty',
      severity: 'error',
      category: 'グリフ',
      title: '作字済みのグリフがありません',
      detail: '少なくとも1文字以上を描画してから書き出してください。',
    });
  }

  if (zeroWidthGlyphCount > 0 && firstZeroWidthUnicode !== null) {
    items.push({
      id: 'glyphs-zero-width',
      severity: 'warning',
      category: 'グリフ',
      title: `送り幅が 0 以下のグリフが ${zeroWidthGlyphCount}字あります`,
      detail: '意図しない重なり表示の原因になることがあります。',
      action: {
        type: 'glyph',
        unicode: firstZeroWidthUnicode,
        label: `「${glyphs[firstZeroWidthUnicode]?.char || formatU(firstZeroWidthUnicode)}」を開く`,
      },
    });
  }

  if (extremeCoordCount > 0 && firstExtremeUnicode !== null) {
    items.push({
      id: 'glyphs-extreme-coords',
      severity: 'warning',
      category: 'アウトライン',
      title: `枠外に大きく飛び出した座標のグリフが ${extremeCoordCount}字あります`,
      detail: '不要なゴミ点や極端なハンドルが残っていないか確認してください。',
      action: {
        type: 'glyph',
        unicode: firstExtremeUnicode,
        label: `「${glyphs[firstExtremeUnicode]?.char || formatU(firstExtremeUnicode)}」を確認`,
      },
    });
  }

  // 4. Space glyphs check
  const spaceHalf = glyphs[0x0020];
  if (spaceHalf && typeof spaceHalf.advanceWidth === 'number' && spaceHalf.advanceWidth <= 0) {
    items.push({
      id: 'space-half',
      severity: 'error',
      category: 'スペース',
      title: '半角スペース (U+0020) の送り幅が 0 以下です',
      detail: '単語間が潰れてしまいます。UPMの 25〜40% 程度を推奨します。',
      action: { type: 'glyph', unicode: 0x0020, label: 'U+0020 を開く' },
    });
  }

  const spaceFull = glyphs[0x3000];
  if (spaceFull && typeof spaceFull.advanceWidth === 'number' && spaceFull.advanceWidth <= 0) {
    items.push({
      id: 'space-full',
      severity: 'warning',
      category: 'スペース',
      title: '全角スペース (U+3000) の送り幅が 0 以下です',
      detail: `通常は UPM (${upm}) と同じ幅に設定します。`,
      action: { type: 'glyph', unicode: 0x3000, label: 'U+3000 を開く' },
    });
  }

  // 5. Dangling kerning pair check
  const kerningEntries = Object.entries(project.kerning || {});
  if (kerningEntries.length > 0) {
    let danglingCount = 0;
    for (const [pairKey] of kerningEntries) {
      const { left: u1, right: u2 } = parseKerningPairKey(pairKey);
      if (u1 !== null && u2 !== null) {
        const has1 = hasDrawnGlyphContent(glyphs[u1]);
        const has2 = hasDrawnGlyphContent(glyphs[u2]);
        if (!has1 || !has2) danglingCount++;
      }
    }
    if (danglingCount > 0) {
      items.push({
        id: 'kerning-dangling',
        severity: 'info',
        category: 'カーニング',
        title: `未作字の文字を参照するカーニングペアが ${danglingCount}件あります`,
        detail: '書き出しには影響しませんが、必要に応じて整理できます。',
        action: { type: 'modal', modalId: 'kerning', label: 'カーニングを開く' },
      });
    }
  }

  // 6.5 Japanese charset & Adobe-Japan1-3 core coverage diagnostics (non-blocking info)
  const CORE_JP_PUNCTUATION = [
    0x3001, 0x3002, 0x300c, 0x300d, 0x300e, 0x300f, 0xff08, 0xff09, 0x30fb, 0x30fc,
    0x2026, 0xff01, 0xff1f, 0x3000,
  ];
  let hiraganaDrawn = 0;
  for (let cp = 0x3041; cp <= 0x3096; cp++) {
    if (hasDrawnGlyphContent(glyphs[cp])) hiraganaDrawn++;
  }
  const hiraganaTotal = 0x3096 - 0x3041 + 1; // 86

  let katakanaDrawn = 0;
  for (let cp = 0x30a1; cp <= 0x30fa; cp++) {
    if (hasDrawnGlyphContent(glyphs[cp])) katakanaDrawn++;
  }
  const katakanaTotal = 0x30fa - 0x30a1 + 1; // 90

  let punctuationDrawn = 0;
  for (const cp of CORE_JP_PUNCTUATION) {
    if (hasDrawnGlyphContent(glyphs[cp])) punctuationDrawn++;
  }
  const punctuationTotal = CORE_JP_PUNCTUATION.length;

  let asciiAlnumDrawn = 0;
  for (const [start, end] of [
    [0x0030, 0x0039],
    [0x0041, 0x005a],
    [0x0061, 0x007a],
  ] as const) {
    for (let cp = start; cp <= end; cp++) {
      if (hasDrawnGlyphContent(glyphs[cp])) asciiAlnumDrawn++;
    }
  }
  const asciiAlnumTotal = 62;

  let joyoDrawn = 0;
  for (const ch of JOUYOU_KANJI_2136) {
    const cp = ch.codePointAt(0);
    if (cp && hasDrawnGlyphContent(glyphs[cp])) joyoDrawn++;
  }
  let jis1Drawn = 0;
  for (const ch of JIS_LEVEL_1_KANJI) {
    const cp = ch.codePointAt(0);
    if (cp && hasDrawnGlyphContent(glyphs[cp])) jis1Drawn++;
  }
  let jis2Drawn = 0;
  for (const ch of JIS_LEVEL_2_KANJI) {
    const cp = ch.codePointAt(0);
    if (cp && hasDrawnGlyphContent(glyphs[cp])) jis2Drawn++;
  }

  const aj1CoreDrawn = hiraganaDrawn + katakanaDrawn + punctuationDrawn + asciiAlnumDrawn + jis1Drawn;
  const aj1CoreTotal = hiraganaTotal + katakanaTotal + punctuationTotal + asciiAlnumTotal + JIS_LEVEL_1_KANJI.length;
  const aj1CorePercent = aj1CoreTotal > 0 ? Math.round((aj1CoreDrawn / aj1CoreTotal) * 1000) / 10 : 0;

  const japaneseCoverageSummary: JapaneseCoverageSummary = {
    hiraganaDrawn,
    hiraganaTotal,
    katakanaDrawn,
    katakanaTotal,
    punctuationDrawn,
    punctuationTotal,
    joyoDrawn,
    joyoTotal: JOUYOU_KANJI_2136.length,
    jis1Drawn,
    jis1Total: JIS_LEVEL_1_KANJI.length,
    jis2Drawn,
    jis2Total: JIS_LEVEL_2_KANJI.length,
    aj1CoreDrawn,
    aj1CoreTotal,
    aj1CorePercent,
  };

  if (hiraganaDrawn > 0 || katakanaDrawn > 0 || jis1Drawn > 0) {
    items.push({
      id: 'japanese-coverage-summary',
      severity: 'info',
      category: '日本語文字セット',
      title: `JIS第1・AJ1-3基礎充足率 ${aj1CorePercent}%（かな ${hiraganaDrawn + katakanaDrawn}/${hiraganaTotal + katakanaTotal}・常用 ${joyoDrawn}/${JOUYOU_KANJI_2136.length}）`,
      detail: `ひらがな ${hiraganaDrawn}/${hiraganaTotal}、カタカナ ${katakanaDrawn}/${katakanaTotal}、和文約物 ${punctuationDrawn}/${punctuationTotal}、JIS第1水準 ${jis1Drawn}/${JIS_LEVEL_1_KANJI.length}、JIS第2水準 ${jis2Drawn}/${JIS_LEVEL_2_KANJI.length} を収録しています。`,
    });
  }

  // 7. Workflow status summary
  if (reviewCount > 0) {
    items.push({
      id: 'status-review',
      severity: 'info',
      category: '進捗管理',
      title: `「調整中」ステータスのグリフが ${reviewCount}字残っています`,
      detail: '公開前にグリフ一覧の進捗フィルターで最終確認できます。',
    });
  }
  if (draftCount > 0) {
    items.push({
      id: 'status-draft',
      severity: 'info',
      category: '進捗管理',
      title: `「下書き」ステータスのグリフが ${draftCount}字あります`,
      detail: '未確認の文字がある場合はグリフ一覧の「下」フィルターで確認できます。',
    });
  }

  const errorCount = items.filter((i) => i.severity === 'error').length;
  const warningCount = items.filter((i) => i.severity === 'warning').length;
  const infoCount = items.filter((i) => i.severity === 'info').length;

  return {
    items,
    errorCount,
    warningCount,
    infoCount,
    readyToRelease: errorCount === 0,
    drawnGlyphCount,
    draftOrReviewCount: draftCount + reviewCount,
    japaneseCoverageSummary,
  };
}
