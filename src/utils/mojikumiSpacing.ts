import type { MojikumiRuleItem, MojikumiTable } from '../types';
import { type CharKind, getCharKind, KINSOKU_CHARS } from './mojikumiChars';

export interface FormattedGlyph {
  char: string;
  charIndex: number;
  kind: CharKind;
  baseAdvanceEm?: number;  // 仮想ボディ幅/送り幅 (通常1.0, 半角0.5, ツメ等)
  spacingBeforeEm: number; // 前のアキ (1.0 = 1em)
  spacingAfterEm: number;  // 後のアキ
  isHanging: boolean;      // ぶら下がり
  tateChuYoko?: boolean;   // 縦中横
}

export interface FormattedLine {
  lineIndex: number;
  glyphs: FormattedGlyph[];
  text: string;
  isParagraphStart: boolean;
  isParagraphEnd: boolean;
  totalAdvanceEm: number;
  isOverflown: boolean;
  burasagariCount: number;
}

export interface FormattedLayoutResult {
  lines: FormattedLine[];
  totalChars: number;
  lineCount: number;
  burasagariCount: number;
  averageDensityPercent: number;
}

/**
 * 2文字間のアキ量の許容範囲 (em単位)。M23: 従来は optimal だけを使っていたが、
 * min / max / priority も返す。min は追い込み (H3) の圧縮下限、max は
 * 行長揃え (M23) の拡大上限、priority はその処理順に使う。
 */
export interface PairSpacingRange {
  minEm: number;
  optimalEm: number;
  maxEm: number;
  priority: number;
  ruleKey: keyof MojikumiTable | null;
}

const ZERO_SPACING_RANGE: PairSpacingRange = {
  minEm: 0,
  optimalEm: 0,
  maxEm: 0,
  priority: 0,
  ruleKey: null,
};

function toSpacingRange(rule: MojikumiRuleItem, ruleKey: keyof MojikumiTable): PairSpacingRange {
  return {
    minEm: rule.min / 100,
    optimalEm: rule.optimal / 100,
    maxEm: rule.max / 100,
    priority: rule.priority,
    ruleKey,
  };
}

export function getPairSpacingRange(
  leftKind: CharKind,
  rightKind: CharKind,
  table: MojikumiTable,
  isLineStart: boolean,
  isParagraphStart: boolean
): PairSpacingRange {
  // 行頭処理
  if (isLineStart) {
    if (rightKind === 'start_bracket') {
      return toSpacingRange(
        isParagraphStart ? table.paraStart_to_startBracket : table.lineStart_to_startBracket,
        isParagraphStart ? 'paraStart_to_startBracket' : 'lineStart_to_startBracket'
      );
    }
    if (isParagraphStart) {
      // 段落先頭が既に全角スペースの場合は二重字下げを避ける
      if (rightKind === 'full_space') {
        return ZERO_SPACING_RANGE;
      }
      // M26: 段落先頭の字下げは非約物だけでなく、半角英数字・半角スペース・
      // 句読点など段落先頭に来るすべての文字種に付ける
      return toSpacingRange(table.paraStart_to_nonYakumono, 'paraStart_to_nonYakumono');
    }
    return ZERO_SPACING_RANGE;
  }

  // 行中処理 (leftKind と rightKind の「間」のアキ)
  if (leftKind === 'non_yakumono' && rightKind === 'start_bracket') {
    return toSpacingRange(table.nonYakumono_to_startBracket, 'nonYakumono_to_startBracket');
  } else if (leftKind === 'end_bracket' && rightKind === 'non_yakumono') {
    return toSpacingRange(table.endBracket_to_nonYakumono, 'endBracket_to_nonYakumono');
  } else if (leftKind === 'end_bracket' && rightKind === 'start_bracket') {
    // 終わり括弧と始め括弧の連続
    return toSpacingRange(table.endBracket_to_startBracket, 'endBracket_to_startBracket');
  } else if (leftKind === 'touten' && rightKind === 'start_bracket') {
    return toSpacingRange(table.touten_to_startBracket, 'touten_to_startBracket');
  } else if (leftKind === 'touten' && rightKind === 'non_yakumono') {
    return toSpacingRange(table.touten_to_nonYakumono, 'touten_to_nonYakumono');
  } else if (leftKind === 'kuten' && rightKind === 'start_bracket') {
    return toSpacingRange(table.kuten_to_startBracket, 'kuten_to_startBracket');
  } else if (leftKind === 'kuten' && rightKind === 'non_yakumono') {
    return toSpacingRange(table.kuten_to_nonYakumono, 'kuten_to_nonYakumono');
  } else if (leftKind === 'middle_dot' || rightKind === 'middle_dot') {
    return toSpacingRange(table.middleDot_around, 'middleDot_around');
  } else if (
    (leftKind === 'half_latin' && rightKind === 'non_yakumono') ||
    (leftKind === 'non_yakumono' && rightKind === 'half_latin')
  ) {
    return toSpacingRange(table.halfLatin_around_nonYakumono, 'halfLatin_around_nonYakumono');
  } else if (
    (leftKind === 'half_digit' && rightKind === 'non_yakumono') ||
    (leftKind === 'non_yakumono' && rightKind === 'half_digit')
  ) {
    return toSpacingRange(table.halfDigit_around_nonYakumono, 'halfDigit_around_nonYakumono');
  }

  return ZERO_SPACING_RANGE;
}

/**
 * 2文字間の最適アキ量（em単位）を取得
 */
export function getPairOptimalSpacing(
  leftKind: CharKind,
  rightKind: CharKind,
  table: MojikumiTable,
  isLineStart: boolean,
  isParagraphStart: boolean
): { beforeEm: number; afterEm: number } {
  return {
    beforeEm: getPairSpacingRange(leftKind, rightKind, table, isLineStart, isParagraphStart).optimalEm,
    afterEm: 0,
  };
}

/**
 * 行末字の種類に対応する行末ルール (M23)。該当するルールがなければ null。
 */
function getLineEndRule(
  kind: CharKind,
  table: MojikumiTable
): { rule: MojikumiRuleItem; key: keyof MojikumiTable } | null {
  switch (kind) {
    case 'end_bracket':
      return { rule: table.endBracket_to_lineEnd, key: 'endBracket_to_lineEnd' };
    case 'touten':
      return { rule: table.touten_to_lineEnd, key: 'touten_to_lineEnd' };
    case 'kuten':
      return { rule: table.kuten_to_lineEnd, key: 'kuten_to_lineEnd' };
    case 'middle_dot':
      return { rule: table.middleDot_to_lineEnd, key: 'middleDot_to_lineEnd' };
    default:
      return null;
  }
}

/** 送り幅の下限 (em)。advances に極端に小さい値が指定されても行分割が破綻しないようにする (M27)。 */
export const MIN_ADVANCE_EM = 0.25;
/** 縦中横 1 単位あたりの最大文字数 (M19)。これを超える連続は複数単位に分ける。 */
export const MAX_TATE_CHU_YOKO_RUN = 4;
/** 縦中横 1 単位の送り幅 (em)。単位内の文字数によらず 1em の升に入る。 */
export const TATE_CHU_YOKO_ADVANCE_EM = 1.0;

/**
 * 行分割の単位。縦書き時の縦中横 (M19) は半角英数字の連続を 1 単位として扱う。
 * それ以外は 1 文字が 1 単位。
 */
export interface TextUnit {
  chars: string[];
  charIndex: number; // 段落内での文字位置
  kind: CharKind; // 対向アキ量の判定に使う種類
  tateChuYoko: boolean;
}

function isTateChuYokoChar(ch: string, advances?: Record<string, number>): boolean {
  if (!/^[0-9A-Za-z]$/.test(ch)) return false;
  // advances で全角相当 (0.75em 以上) の送り幅が指定された字は縦中横にしない
  const adv = advances?.[ch];
  if (typeof adv === 'number' && Number.isFinite(adv) && adv >= 0.75) return false;
  return true;
}

export function splitIntoUnits(chars: string[], isVertical: boolean, advances?: Record<string, number>): TextUnit[] {
  const units: TextUnit[] = [];
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (isVertical && isTateChuYokoChar(ch, advances)) {
      let j = i;
      while (j < chars.length && isTateChuYokoChar(chars[j], advances)) j++;
      const run = chars.slice(i, j);
      if (run.length === 1) {
        // 1 字だけの半角英数字は縦中横にしない (縦書きで回転して組む字)
        units.push({ chars: [ch], charIndex: i, kind: getCharKind(ch), tateChuYoko: false });
      } else {
        for (let k = 0; k < run.length; k += MAX_TATE_CHU_YOKO_RUN) {
          const chunk = run.slice(k, k + MAX_TATE_CHU_YOKO_RUN);
          const hasLatin = chunk.some((c) => /^[A-Za-z]$/.test(c));
          units.push({
            chars: chunk,
            charIndex: i + k,
            kind: hasLatin ? 'half_latin' : 'half_digit',
            tateChuYoko: true,
          });
        }
      }
      i = j;
    } else {
      units.push({ chars: [ch], charIndex: i, kind: getCharKind(ch), tateChuYoko: false });
      i++;
    }
  }
  return units;
}

/**
 * 1 単位の送り幅 (M27)。options.advances で指定された文字はその値を
 * (下限 MIN_ADVANCE_EM でクランプして) 使い、指定がない文字は従来の固定値を使う。
 * 縦中横の単位は文字数によらず 1em。
 */
function resolveBaseAdvance(unit: TextUnit, usePalt: boolean, advances?: Record<string, number>): number {
  if (unit.tateChuYoko) return TATE_CHU_YOKO_ADVANCE_EM;
  const ch = unit.chars[0];
  const custom = advances?.[ch];
  if (typeof custom === 'number' && Number.isFinite(custom)) {
    return Math.max(MIN_ADVANCE_EM, custom);
  }
  const kind = unit.kind;
  // L28: 半角ピリオド・カンマは KINSOKU_CHARS の kuten / touten に
  // 含まれるため種類は句読点のままだが、送り幅は半角 (0.5em) とする。
  // 全角の '．' '，' はここに該当せず 1.0em のままである。
  if (ch === '.' || ch === ',') return 0.5;
  if (usePalt) {
    if (kind === 'touten' || kind === 'kuten' || kind === 'start_bracket' || kind === 'end_bracket') {
      return 0.5; // 約物は半角
    } else if (kind === 'middle_dot') {
      return 0.5;
    } else if (kind === 'half_latin' || kind === 'half_digit' || kind === 'half_space') {
      return 0.5;
    } else if (KINSOKU_CHARS.smallKana.includes(ch)) {
      return 0.8;
    } else if (kind === 'full_space') {
      // L27: 全角スペースは palt でも 1.0em のままにする。
      return 1.0;
    } else {
      return 0.95; // 和文もわずかにツメ
    }
  } else if (kind === 'half_latin' || kind === 'half_digit' || kind === 'half_space') {
    return 0.5;
  }
  return 1.0;
}

/** ペアのカーニング (em単位)。キーは "左文字,右文字"。指定がないペアは 0 (M27)。 */
export function getKerningEm(
  kerningEm: Record<string, number> | undefined,
  leftChar: string | undefined,
  rightChar: string
): number {
  if (!kerningEm || leftChar === undefined) return 0;
  const v = kerningEm[`${leftChar},${rightChar}`];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

export interface UnitAdvance {
  baseEm: number;
  beforeEm: number; // ルールの optimal (カーニングを除く)
  kerningEm: number;
  trackingEm: number;
  totalEm: number;
  range: PairSpacingRange;
}

export interface AdvanceContext {
  table: MojikumiTable;
  trackingEm: number;
  usePalt: boolean;
  advances?: Record<string, number>;
  kerningEm?: Record<string, number>;
}

export function computeUnitAdvance(
  unit: TextUnit,
  prevUnit: TextUnit | null,
  isLineStart: boolean,
  isParagraphStart: boolean,
  ctx: AdvanceContext
): UnitAdvance {
  const baseEm = resolveBaseAdvance(unit, ctx.usePalt, ctx.advances);
  const range = prevUnit
    ? getPairSpacingRange(prevUnit.kind, unit.kind, ctx.table, false, false)
    : getPairSpacingRange('non_yakumono', unit.kind, ctx.table, isLineStart, isParagraphStart);
  const beforeEm = range.optimalEm;
  const kerningEm = prevUnit
    ? getKerningEm(ctx.kerningEm, prevUnit.chars[prevUnit.chars.length - 1], unit.chars[0])
    : 0;
  // L25: トラッキングは字と字の間にだけ入る。行頭の単位には付かない。
  // 行末の字の送り幅にトラッキングが含まれないよう、totalEm に入るのは
  // 直前の字との間の分だけである。
  const trackingEm = prevUnit ? ctx.trackingEm : 0;
  return {
    baseEm,
    beforeEm,
    kerningEm,
    trackingEm,
    totalEm: baseEm + beforeEm + kerningEm + trackingEm,
    range,
  };
}

export interface CompressibleGap {
  currentEm: number;
  minEm: number;
  priority: number;
  order: number;
  apply: (valueEm: number) => void;
}

/**
 * 行内のアキを指定量だけ圧縮する (H3 追い込み)。
 * priority の昇順 (1→9、0 は最後) に各アキを min まで縮める。
 * 必要量を満たせない場合は何も変更せず false を返す。
 */
export function tryCompressGaps(gaps: CompressibleGap[], amountEm: number): boolean {
  const sorted = [...gaps].sort((a, b) => {
    const pa = a.priority === 0 ? Number.POSITIVE_INFINITY : a.priority;
    const pb = b.priority === 0 ? Number.POSITIVE_INFINITY : b.priority;
    if (pa !== pb) return pa - pb;
    return a.order - b.order;
  });
  let remaining = amountEm;
  const plan: { gap: CompressibleGap; valueEm: number }[] = [];
  for (const gap of sorted) {
    if (remaining <= 1e-9) break;
    const compressible = Math.max(0, gap.currentEm - gap.minEm);
    const take = Math.min(compressible, remaining);
    if (take > 1e-9) {
      plan.push({ gap, valueEm: gap.currentEm - take });
      remaining -= take;
    }
  }
  if (remaining > 1e-9) return false;
  for (const { gap, valueEm } of plan) gap.apply(valueEm);
  return true;
}

interface ExpandableGap {
  currentEm: number; // ルール分のみ (カーニング・トラッキングを除く)
  maxEm: number;
  priority: number;
  order: number;
  apply: (valueEm: number) => void;
}

/**
 * 行長揃え (M23)。段落の最終行以外の行について、行末の空きをアキ量の
 * 許容範囲 [optimal, max] 内で広げて埋める。priority の昇順 (1→9、0 は最後)
 * に処理し、行末ルール (*_to_lineEnd) も行末字の後のアキとして参加する。
 * 空きが拡大可能なアキの合計を超える行はそのまま短く残る。
 * 戻り値は揃え後の行送り幅。
 */
export function justifyLine(
  lineGlyphs: FormattedGlyph[],
  table: MojikumiTable,
  kerningEm: Record<string, number> | undefined,
  lineAdvanceEm: number,
  safeCharsPerLine: number
): number {
  let slack = safeCharsPerLine - lineAdvanceEm;
  if (lineGlyphs.length === 0 || slack <= 1e-9) return lineAdvanceEm;
  const gaps: ExpandableGap[] = [];
  for (let i = 1; i < lineGlyphs.length; i++) {
    const g = lineGlyphs[i];
    if (g.isHanging) continue;
    const prev = lineGlyphs[i - 1];
    if (prev.isHanging) continue;
    // 縦中横単位の内部文字間は個別送り幅を持たないため対象外
    if (g.tateChuYoko && prev.tateChuYoko && g.baseAdvanceEm === 0) continue;
    const range = getPairSpacingRange(prev.kind, g.kind, table, false, false);
    if (range.maxEm - range.optimalEm <= 1e-9) continue;
    const kern = getKerningEm(kerningEm, prev.char, g.char);
    const ruleNow = g.spacingBeforeEm - kern;
    gaps.push({
      currentEm: ruleNow,
      maxEm: range.maxEm,
      priority: range.priority,
      order: i,
      apply: (valueEm) => {
        g.spacingBeforeEm += valueEm - ruleNow;
      },
    });
  }
  // 行末ルール: 行末字 (ぶら下がり字を除く) の後のアキ。現在は 0。
  let lastIdx = lineGlyphs.length - 1;
  while (lastIdx >= 0 && lineGlyphs[lastIdx].isHanging) lastIdx--;
  if (lastIdx >= 0) {
    const last = lineGlyphs[lastIdx];
    const lineEnd = getLineEndRule(last.kind, table);
    if (lineEnd && lineEnd.rule.max > 0) {
      // L25: 行末の字の spacingAfterEm にトラッキングは含まれないため、
      // 行末ルールの現在値はそのまま使う。
      const afterNow = last.spacingAfterEm;
      gaps.push({
        currentEm: afterNow,
        maxEm: lineEnd.rule.max / 100,
        priority: lineEnd.rule.priority,
        order: lineGlyphs.length,
        apply: (valueEm) => {
          last.spacingAfterEm += valueEm - afterNow;
        },
      });
    }
  }
  gaps.sort((a, b) => {
    const pa = a.priority === 0 ? Number.POSITIVE_INFINITY : a.priority;
    const pb = b.priority === 0 ? Number.POSITIVE_INFINITY : b.priority;
    if (pa !== pb) return pa - pb;
    return a.order - b.order;
  });
  let expanded = 0;
  for (const gap of gaps) {
    if (slack <= 1e-9) break;
    const headroom = Math.max(0, gap.maxEm - gap.currentEm);
    const take = Math.min(headroom, slack);
    if (take > 1e-9) {
      gap.apply(gap.currentEm + take);
      slack -= take;
      expanded += take;
    }
  }
  return lineAdvanceEm + expanded;
}
