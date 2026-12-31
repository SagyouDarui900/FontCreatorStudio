import type { MojikumiConfig } from '../types';
import { applyParagraphIndentPreset } from './mojikumiPresets';
import {
  getLineEndProhibitedChars,
  getLineStartProhibitedChars,
  isBurasagariChar,
  KINSOKU_CHARS,
} from './mojikumiChars';
import {
  type AdvanceContext,
  type CompressibleGap,
  computeUnitAdvance,
  type FormattedGlyph,
  type FormattedLayoutResult,
  type FormattedLine,
  getKerningEm,
  getPairSpacingRange,
  justifyLine,
  splitIntoUnits,
  type TextUnit,
  tryCompressGaps,
  type UnitAdvance,
} from './mojikumiSpacing';

export {
  PRESET_GYOMATSU_YAKUMONO_HANKAN,
  PRESET_BETA,
  PRESET_TSUME,
  PRESET_GYOMATSU_ZEN_HAN,
  PRESET_YAKUMONO_HANKAN,
  PRESET_GYOMATSU_YAKUMONO_ZENKAKU,
  PRESET_YAKUMONO_ZENKAKU,
  MOJIKUMI_PRESETS,
  applyParagraphIndentPreset,
} from './mojikumiPresets';

export {
  KINSOKU_CHARS,
  getLineStartProhibitedChars,
  getLineEndProhibitedChars,
  BURASAGARI_CHARS,
  isBurasagariChar,
  getCharKind,
  calculateTypesettingDimensions,
  type CharKind,
  type TypesettingDimensions,
} from './mojikumiChars';

export {
  getPairSpacingRange,
  getPairOptimalSpacing,
  MIN_ADVANCE_EM,
  MAX_TATE_CHU_YOKO_RUN,
  TATE_CHU_YOKO_ADVANCE_EM,
  getKerningEm,
  type FormattedGlyph,
  type FormattedLine,
  type FormattedLayoutResult,
  type PairSpacingRange,
} from './mojikumiSpacing';

/**
 * テキストを指定の文字組み設定と禁則・ぶら下がりで組版整形シミュレート
 */
export function simulateTypesetting(
  text: string,
  charsPerLine: number,
  config: MojikumiConfig,
  options?: {
    isVertical?: boolean;
    trackingEm?: number; // トラッキング (アケ組み用: +0.1em 〜 +0.25em)
    usePalt?: boolean; // プロポーショナルメトリクス (ツメ組み用)
    advances?: Record<string, number>; // M27: 文字ごとの送り幅 (em単位)。指定がない文字は従来の固定値を使う
    kerningEm?: Record<string, number>; // M27: ペアのカーニング (em単位)。キーは "左文字,右文字"。指定がないペアは 0
  }
): FormattedLayoutResult {
  const table = applyParagraphIndentPreset(config.table, config.paragraphIndent);
  const startProhibited = getLineStartProhibitedChars(config.kinsoku);
  const endProhibited = getLineEndProhibitedChars(config.kinsoku);
  const burasagariMode = config.burasagari;
  const trackingEm = options?.trackingEm ?? 0;
  const usePalt = options?.usePalt ?? false;
  const isVertical = options?.isVertical ?? false;
  // Safety guard against <= 0 or NaN charsPerLine to prevent infinite loops
  const safeCharsPerLine = Math.max(1, Math.floor(charsPerLine || 1));
  const ctx: AdvanceContext = {
    table,
    trackingEm,
    usePalt,
    advances: options?.advances,
    kerningEm: options?.kerningEm,
  };

  // L24: 改行で分割する前に \r を除去する。CRLF (\r\n) と LF (\n) の
  // 両方に対応し、単独の \r も改行として扱う。\r を残すと 1em の
  // 不可視グリフになり、改行位置がずれる。
  const paragraphs = text.split(/\r\n|\r|\n/);
  const lines: FormattedLine[] = [];
  let totalBurasagari = 0;
  let totalCharCount = 0;

  for (const para of paragraphs) {
    const chars = Array.from(para);
    if (chars.length === 0) {
      lines.push({
        lineIndex: lines.length,
        glyphs: [],
        text: '',
        isParagraphStart: true,
        isParagraphEnd: true,
        totalAdvanceEm: 0,
        isOverflown: false,
        burasagariCount: 0,
      });
      continue;
    }

    const units = splitIntoUnits(chars, isVertical, options?.advances);
    let unitCursor = 0;
    let isParaStart = true;

    while (unitCursor < units.length) {
      const currentLineGlyphs: FormattedGlyph[] = [];
      // 行内の各単位のグリフ数。追い出しは単位単位で行う。
      const currentLineUnitLens: number[] = [];
      let currentAdvanceEm = 0;
      let lineBurasagari = 0;
      // 行内で最後に配置した、ぶら下がりでない単位。次の単位の前アキと
      // カーニングの左側に使う。ぶら下がり字は版面外のため左側にしない。
      let prevUnitInLine: TextUnit | null = null;

      // 行内に 1 単位を配置する。ぶら下がり字は送り幅に加算しない。
      // 縦中横の単位は先頭グリフが 1em の送り幅を持ち、残りのグリフは 0 とする。
      // L25: トラッキングは字と字の間にだけ入るため、配置する単位の
      // spacingAfterEm には付けず、直前のぶら下がりでない字の
      // spacingAfterEm に付ける。行末の字の spacingAfterEm は 0 のままになる。
      const placeUnit = (unit: TextUnit, adv: UnitAdvance, isHanging: boolean) => {
        if (!isHanging && adv.trackingEm !== 0) {
          for (let i = currentLineGlyphs.length - 1; i >= 0; i--) {
            const prev = currentLineGlyphs[i];
            if (!prev.isHanging) {
              prev.spacingAfterEm = adv.trackingEm;
              break;
            }
          }
        }
        unit.chars.forEach((ch, idx) => {
          currentLineGlyphs.push({
            char: ch,
            charIndex: totalCharCount + unit.charIndex + idx,
            kind: unit.kind,
            baseAdvanceEm: idx === 0 ? adv.baseEm : 0,
            spacingBeforeEm: idx === 0 ? adv.beforeEm + adv.kerningEm : 0,
            spacingAfterEm: 0,
            isHanging,
            tateChuYoko: unit.tateChuYoko ? true : undefined,
          });
        });
        currentLineUnitLens.push(unit.chars.length);
        if (!isHanging) currentAdvanceEm += adv.totalEm;
      };

      // 行内の圧縮可能なアキ (H3 追い込み用)。先頭字の字下げと
      // ぶら下がり字の前アキは圧縮対象にしない。
      const collectLineGaps = (): CompressibleGap[] => {
        const gaps: CompressibleGap[] = [];
        for (let i = 1; i < currentLineGlyphs.length; i++) {
          const g = currentLineGlyphs[i];
          if (g.isHanging) continue;
          const prev = currentLineGlyphs[i - 1];
          if (prev.isHanging) continue;
          // 縦中横単位の内部文字間は個別送り幅を持たないため対象外
          if (g.tateChuYoko && prev.tateChuYoko && g.baseAdvanceEm === 0) continue;
          const range = getPairSpacingRange(prev.kind, g.kind, table, false, false);
          const kern = getKerningEm(ctx.kerningEm, prev.char, g.char);
          gaps.push({
            currentEm: g.spacingBeforeEm,
            minEm: range.minEm + kern,
            priority: range.priority,
            order: i,
            apply: (valueEm) => {
              const delta = g.spacingBeforeEm - valueEm;
              g.spacingBeforeEm = valueEm;
              currentAdvanceEm -= delta;
            },
          });
        }
        return gaps;
      };

      // 追い込み (H3): 行内のアキを圧縮して、現在の単位と次の単位を行内に収める。
      // 圧縮量の上限は各ルールの min。収まらなければ false を返し、呼び出し側は
      // 追い出しにフォールバックする。失敗時はアキを変更しない。
      const attemptPushIn = (adv: UnitAdvance, nextTotalEm: number): boolean => {
        const deficit = currentAdvanceEm + adv.totalEm + nextTotalEm - (safeCharsPerLine + 0.05);
        if (deficit <= 1e-9) return true;
        const gaps = collectLineGaps();
        gaps.push({
          currentEm: adv.beforeEm + adv.kerningEm,
          minEm: adv.range.minEm + adv.kerningEm,
          priority: adv.range.priority,
          order: currentLineGlyphs.length,
          apply: (valueEm) => {
            const delta = adv.beforeEm + adv.kerningEm - valueEm;
            adv.beforeEm -= delta;
            adv.totalEm -= delta;
          },
        });
        return tryCompressGaps(gaps, deficit);
      };

      // 行末の 1 単位を追い出す。縦中横の単位はまとめて出す。
      // ぶら下がり字は送り幅に加算されていないため currentAdvanceEm から引かない。
      // L25: 追い出した単位の配置時に直前の字に付けたトラッキングも戻す。
      // 新しい行末の字にトラッキングは残らない。
      const popLastUnit = (): void => {
        const len = currentLineUnitLens.pop();
        if (len === undefined) return;
        for (let n = 0; n < len; n++) {
          const g = currentLineGlyphs.pop();
          if (!g) break;
          if (g.isHanging) {
            lineBurasagari--;
            totalBurasagari--;
          } else {
            currentAdvanceEm = Math.max(
              0,
              currentAdvanceEm - ((g.baseAdvanceEm ?? 0) + (g.spacingBeforeEm || 0) + (g.spacingAfterEm || 0))
            );
          }
        }
        for (let i = currentLineGlyphs.length - 1; i >= 0; i--) {
          const g = currentLineGlyphs[i];
          if (!g.isHanging) {
            if (g.spacingAfterEm !== 0) {
              currentAdvanceEm = Math.max(0, currentAdvanceEm - g.spacingAfterEm);
              g.spacingAfterEm = 0;
            }
            break;
          }
        }
        unitCursor--;
      };

      while (unitCursor < units.length) {
        const unit = units[unitCursor];
        const isLineEmpty = currentLineGlyphs.length === 0;
        const adv = computeUnitAdvance(unit, prevUnitInLine, isLineEmpty, isParaStart, ctx);
        const isSingleCharUnit = !unit.tateChuYoko && unit.chars.length === 1;

        // If the line is empty, we MUST place at least one unit to guarantee forward progress
        if (isLineEmpty) {
          placeUnit(unit, adv, false);
          unitCursor++;
          prevUnitInLine = unit;
          continue;
        }

        // 行長判定 (2単位目以降で判定)。既にぶら下がり字がある場合は、
        // 連続するぶら下がり対象 (例: 。」) 以外は狭い文字でも同じ行に続けない。
        const wouldExceed = currentAdvanceEm + adv.totalEm > safeCharsPerLine + 0.05;
        const mustEndAfterHang = lineBurasagari > 0;

        if (wouldExceed || mustEndAfterHang) {
          // ぶら下がり判定 (H4, M25 standard)。半角混在やツメ組みでも正確に
          // なるよう送り幅で判定する。ぶら下がった後は行を終えず次の単位を
          // 処理し、連続するぶら下がり対象 (例: 。」) もまとめてぶら下げる。
          if (
            burasagariMode !== 'none' &&
            isSingleCharUnit &&
            isBurasagariChar(unit.chars[0])
          ) {
            const ch = unit.chars[0];
            const isEndBracket = KINSOKU_CHARS.endBrackets.includes(ch);
            const prevGlyph = currentLineGlyphs[currentLineGlyphs.length - 1];
            // 先頭のぶら下がり: standard は行がほぼ満杯のときだけ、forced は
            // 満杯でなくてもぶら下げる。連続分は直前がぶら下がり字で
            // 現在が閉じ括弧のときにぶら下げる (1 行 1 字の制限を連続処理に置き換えた)。
            const firstHang =
              lineBurasagari === 0 &&
              (burasagariMode === 'forced' || currentAdvanceEm >= safeCharsPerLine - 1.5);
            const runHang =
              lineBurasagari > 0 && prevGlyph?.isHanging === true && isEndBracket;
            if (firstHang || runHang) {
              placeUnit(unit, adv, true);
              unitCursor++;
              lineBurasagari++;
              totalBurasagari++;
              continue;
            }
          }

          // 禁則処理: 追い込みを試み、だめなら追い出す
          // (既にぶら下がり済みの行へは追い込まない)
          let pushInSucceeded = false;
          const isEndProhibitedUnit = isSingleCharUnit && endProhibited.has(unit.chars[0]);
          const isStartProhibitedUnit = isSingleCharUnit && startProhibited.has(unit.chars[0]);
          if (!mustEndAfterHang && config.kinsoku !== 'none' && config.kinsokuAdjust === 'push_in') {
            if (isEndProhibitedUnit) {
              const nextUnit = units[unitCursor + 1];
              if (nextUnit) {
                const nextAdv = computeUnitAdvance(nextUnit, unit, false, false, ctx);
                pushInSucceeded = attemptPushIn(adv, nextAdv.totalEm);
              }
            } else if (isStartProhibitedUnit) {
              pushInSucceeded = attemptPushIn(adv, 0);
            }
          }
          if (!pushInSucceeded) {
            // 禁則処理: 連続する行頭禁則文字 (例: 。」) や追い出し後の末尾行末禁則 (例: 「) も連鎖的に追い出す。
            // 追い込みで収まらなかった場合のフォールバックもここで行う。
            if (config.kinsoku !== 'none') {
              while (currentLineUnitLens.length > 1) {
                const nextHead = units[unitCursor].chars[0];
                const tailGlyph = currentLineGlyphs[currentLineGlyphs.length - 1];
                const shouldPushStart = startProhibited.has(nextHead);
                const shouldPushEnd = Boolean(tailGlyph && endProhibited.has(tailGlyph.char));
                if (!shouldPushStart && !shouldPushEnd) break;
                popLastUnit();
              }
            }
            break; // 次の行へ
          }
          // 追い込み成功: そのまま配置へ進む
        }

        // 行末禁則チェック (M24: 次単位の実際の送り幅で判定。H3: push_in なら追い込む)
        // 現単位が行末禁則で、かつ続く単位が行内に収まらず現単位が行末に残る場合
        if (
          config.kinsoku !== 'none' &&
          isSingleCharUnit &&
          endProhibited.has(unit.chars[0]) &&
          unitCursor < units.length - 1
        ) {
          const nextUnit = units[unitCursor + 1];
          const nextAdv = computeUnitAdvance(nextUnit, unit, false, false, ctx);
          if (currentAdvanceEm + adv.totalEm + nextAdv.totalEm > safeCharsPerLine + 0.05) {
            let pushInOk = false;
            if (config.kinsokuAdjust === 'push_in') {
              // 追い込み優先: 行内のアキを圧縮して現単位と次単位を収める。
              // 収まらなければ追い出しと同じく現単位を次行へ回す。
              pushInOk = attemptPushIn(adv, nextAdv.totalEm);
            }
            if (!pushInOk) {
              // 追い出し: 現単位を次行へ回す。行末に始め括弧が残らないよう、
              // 末尾の行末禁則文字 (例: 既に置かれた「) も連鎖的に追い出す。
              // (追い込まずに改行するだけだと、行末が「で終わる違反が残る。)
              while (currentLineUnitLens.length > 1) {
                const tailGlyph = currentLineGlyphs[currentLineGlyphs.length - 1];
                if (!tailGlyph || !endProhibited.has(tailGlyph.char)) break;
                popLastUnit();
              }
              break;
            }
          }
        }

        // M25 forced: 行末に来るぶら下がり字は、収まる場合でもぶら下げる。
        // (standard はあふれた場合だけぶら下げる。上記の wouldExceed 分岐で処理済み。)
        if (
          burasagariMode === 'forced' &&
          isSingleCharUnit &&
          isBurasagariChar(unit.chars[0])
        ) {
          const nextUnit = units[unitCursor + 1];
          let endsLine: boolean;
          if (!nextUnit) {
            endsLine = true; // 段落末尾: 行末に来る
          } else {
            const nextAdv = computeUnitAdvance(nextUnit, unit, false, false, ctx);
            endsLine = currentAdvanceEm + adv.totalEm + nextAdv.totalEm > safeCharsPerLine + 0.05;
          }
          if (endsLine) {
            placeUnit(unit, adv, true);
            unitCursor++;
            lineBurasagari++;
            totalBurasagari++;
            continue;
          }
        }

        placeUnit(unit, adv, false);
        unitCursor++;
        prevUnitInLine = unit;
      }

      const isParaEnd = unitCursor >= units.length;
      let lineAdvanceEm = currentAdvanceEm;
      if (!isParaEnd && currentLineGlyphs.length > 0) {
        // M23: 段落の最終行以外は行長揃えで空きを埋める
        lineAdvanceEm = justifyLine(
          currentLineGlyphs,
          table,
          ctx.kerningEm,
          currentAdvanceEm,
          safeCharsPerLine
        );
      }
      lines.push({
        lineIndex: lines.length,
        glyphs: currentLineGlyphs,
        text: currentLineGlyphs.map((g) => g.char).join(''),
        isParagraphStart: isParaStart,
        isParagraphEnd: isParaEnd,
        totalAdvanceEm: lineAdvanceEm,
        isOverflown: lineAdvanceEm > safeCharsPerLine + 0.05 && lineBurasagari === 0,
        burasagariCount: lineBurasagari,
      });

      isParaStart = false;
    }

    totalCharCount += chars.length;
  }

  // L22: 平均密度は字数ベースではなく送り幅ベースで計算する。各行の
  // totalAdvanceEm (ぶら下がり字を除く実際の送り幅の合計) を行長で
  // 割る。半角文字は 0.5em のため、字数で割ると密度が過小になった。
  // 空段落による空行は組まれた行ではないため分母に入れない。あふれた行で
  // 100% を超えないよう上限を 100% とする。
  const nonEmptyLines = lines.filter((l) => l.glyphs.length > 0);
  const averageDensity =
    nonEmptyLines.length > 0
      ? Math.min(
          100,
          (nonEmptyLines.reduce((acc, l) => acc + l.totalAdvanceEm, 0) /
            (nonEmptyLines.length * safeCharsPerLine)) *
            100
        )
      : 0;

  return {
    lines,
    totalChars: totalCharCount,
    lineCount: lines.length,
    burasagariCount: totalBurasagari,
    averageDensityPercent: Math.round(averageDensity * 10) / 10,
  };
}
