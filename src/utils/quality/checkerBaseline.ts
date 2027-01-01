import type { QualityIssue } from './types';
import { SMALL_KANA_UNICODES } from '../font/constants';

// Helper: Check if character has expected descender in Latin
const LATIN_DESCENDERS = new Set(['g', 'j', 'p', 'q', 'y', 'ç']);

// Helper: Check if character is small kana (legitimately smaller and off-center)
const SMALL_KANA_CODES = SMALL_KANA_UNICODES;

// Helper: Symbols, marks, and punctuation that naturally float or have variable baseline
const EXCLUDED_BASELINE_FLOAT_CODES = new Set([
  // Japanese marks & diacritics
  0x309b, 0x309c, // ゛, ゜
  0x309d, 0x309e, // ゝ, ゞ
  0x30fd, 0x30fe, // ヽ, ヾ
  0x30fc, 0x30fb, 0x30a0, // ー, ・, ゠
  // Punctuation, brackets, quotes
  0x3001, 0x3002, 0x3003, 0x3005, 0x3008, 0x3009, 0x300a, 0x300b, 0x300c, 0x300d, 0x300e, 0x300f,
  0x3010, 0x3011, 0x3012, 0x3014, 0x3015, 0x301c, 0xff5e,
]);

export interface BaselineCheckParams {
  bbox: { minY: number; maxY: number; height: number };
  unicode: number;
  ivsKey?: string;
  rawChar: string;
  char: string;
  glyphName: string;
  idSuffix: string;
  baselineY: number;
  upm: number;
  px: (value: number) => number;
  isPixelOnly: boolean;
}

export function checkBaselineDeviations(params: BaselineCheckParams): QualityIssue[] {
  const {
    bbox,
    unicode,
    ivsKey,
    rawChar,
    char,
    glyphName,
    idSuffix,
    baselineY,
    upm,
    px,
    isPixelOnly,
  } = params;

  const issues: QualityIssue[] = [];
  const isAscii = unicode >= 0x0020 && unicode <= 0x007e;
  const isDescenderChar = LATIN_DESCENDERS.has(rawChar);
  const isSmallKana = SMALL_KANA_CODES.has(unicode);
  const isExcludedFloat = EXCLUDED_BASELINE_FLOAT_CODES.has(unicode);
  const isFullwidth =
    (unicode >= 0x4e00 && unicode <= 0x9fff) ||
    (unicode >= 0x3040 && unicode <= 0x30ff) ||
    (unicode >= 0x3400 && unicode <= 0x4dbf);

  if (bbox.minY < -px(40)) {
    issues.push({
      id: `bound-top-${idSuffix}`,
      unicode,
      ...(ivsKey ? { ivsKey } : {}),
      char,
      glyphName,
      type: 'baseline_deviation',
      severity: 'warning',
      title: '仮想ボディ上端（アセンダ）はみ出し',
      description: `輪郭の上端 (Y=${Math.round(bbox.minY)}) が em-box 上限 (Y=0) を超えています。複数行組版で行間クリッピングが発生します。`,
      recommendation: 'メトリクスパネルで高さを縮小するか、ベースラインへ収まるよう下へ移動してください。',
      details: {
        currentBaselineY: Math.round(bbox.maxY),
        targetBaselineY: baselineY,
        deviationPx: Math.round(-bbox.minY),
        deviationType: 'overflow_top',
      },
      canAutoFix: !isPixelOnly,
      autoFixType: 'align_baseline',
    });
  }

  const overflowBottomLimitY = Math.max(px(1030), baselineY + px(230));
  const fullwidthFloatLimitY = baselineY - px(120);
  const fullwidthDropLimitY = baselineY + px(120);
  const latinDescenderFloatLimitY = baselineY - px(40);
  const latinFloatLimitY = baselineY - px(120);
  const latinDropLimitY = baselineY + px(70);

  if (bbox.maxY > overflowBottomLimitY) {
    issues.push({
      id: `bound-btm-${idSuffix}`,
      unicode,
      ...(ivsKey ? { ivsKey } : {}),
      char,
      glyphName,
      type: 'baseline_deviation',
      severity: 'warning',
      title: '仮想ボディ下端（ディセンダ）はみ出し',
      description: `輪郭の下端 (Y=${Math.round(bbox.maxY)}) がフォント枠の床面 (Y=${upm}) を超えています。`,
      recommendation: 'ベースラインに合わせて文字全体を上に引き上げてください。',
      details: {
        currentBaselineY: Math.round(bbox.maxY),
        targetBaselineY: baselineY,
        deviationPx: Math.round(bbox.maxY - upm),
        deviationType: 'overflow_bottom',
      },
      canAutoFix: !isPixelOnly,
      autoFixType: 'align_baseline',
    });
  }

  if (isFullwidth && !isSmallKana && !isExcludedFloat && bbox.height > px(120)) {
    if (bbox.maxY < fullwidthFloatLimitY) {
      issues.push({
        id: `base-float-${idSuffix}`,
        unicode,
        ...(ivsKey ? { ivsKey } : {}),
        char,
        glyphName,
        type: 'baseline_deviation',
        severity: 'warning',
        title: '文字がベースラインから浮いています',
        description: `文字「${char}」の下端が Y=${Math.round(bbox.maxY)} の位置にあり、基準下端（標準目安: ${Math.round(baselineY - px(20))}〜${Math.round(baselineY + px(40))}）より上方に配置されています。`,
        recommendation: '「自動整列」でベースライン基準位置に移動するか、キャンバスで配置を調整してください。',
        details: {
          currentBaselineY: Math.round(bbox.maxY),
          targetBaselineY: baselineY,
          deviationPx: Math.round(baselineY - bbox.maxY),
          deviationType: 'floating',
        },
        canAutoFix: !isPixelOnly,
        autoFixType: 'align_baseline',
      });
    } else if (bbox.maxY > fullwidthDropLimitY) {
      issues.push({
        id: `base-drop-${idSuffix}`,
        unicode,
        ...(ivsKey ? { ivsKey } : {}),
        char,
        glyphName,
        type: 'baseline_deviation',
        severity: 'warning',
        title: '文字がベースラインを過度に下回っています',
        description: `文字「${char}」の下端が Y=${Math.round(bbox.maxY)} とベースライン (Y=${baselineY}) を深く突き抜けています。`,
        recommendation: '「自動整列」でベースライン位置に下端を合わせるか、全体を上に移動してください。',
        details: {
          currentBaselineY: Math.round(bbox.maxY),
          targetBaselineY: baselineY,
          deviationPx: Math.round(bbox.maxY - baselineY),
          deviationType: 'dropped',
        },
        canAutoFix: !isPixelOnly,
        autoFixType: 'align_baseline',
      });
    }
  }

  if (isAscii && rawChar.match(/[a-zA-Z0-9]/)) {
    if (isDescenderChar) {
      if (bbox.maxY < latinDescenderFloatLimitY) {
        issues.push({
          id: `base-desc-float-${idSuffix}`,
          unicode,
          ...(ivsKey ? { ivsKey } : {}),
          char,
          glyphName,
          type: 'baseline_deviation',
          severity: 'warning',
          title: 'ディセンダ（降下部分）の不足',
          description: `欧文文字「${char}」はディセンダ（下向きの突き出し）を持つべき文字ですが、下端が Y=${Math.round(bbox.maxY)} とベースラインより上に浮いています。`,
          recommendation: `ベースライン (Y=${baselineY}) を適度に下回るように作図してください。`,
          details: {
            currentBaselineY: Math.round(bbox.maxY),
            targetBaselineY: baselineY + px(120),
            deviationPx: Math.round(baselineY + px(120) - bbox.maxY),
            deviationType: 'floating',
          },
          canAutoFix: false,
        });
      }
    } else {
      if (bbox.maxY < latinFloatLimitY) {
        issues.push({
          id: `base-latin-float-${idSuffix}`,
          unicode,
          ...(ivsKey ? { ivsKey } : {}),
          char,
          glyphName,
          type: 'baseline_deviation',
          severity: 'warning',
          title: '欧文文字のベースライン浮遊',
          description: `欧文文字「${char}」の下端 (Y=${Math.round(bbox.maxY)}) がベースライン (Y=${baselineY}) から大きく浮いています。`,
          recommendation: `「自動整列」で下端をベースライン Y=${baselineY} に設置してください。`,
          details: {
            currentBaselineY: Math.round(bbox.maxY),
            targetBaselineY: baselineY,
            deviationPx: Math.round(baselineY - bbox.maxY),
            deviationType: 'floating',
          },
          canAutoFix: !isPixelOnly,
          autoFixType: 'align_baseline',
        });
      } else if (bbox.maxY > latinDropLimitY) {
        issues.push({
          id: `base-latin-drop-${idSuffix}`,
          unicode,
          ...(ivsKey ? { ivsKey } : {}),
          char,
          glyphName,
          type: 'baseline_deviation',
          severity: 'warning',
          title: '欧文文字の不適切なベースライン突破',
          description: `文字「${char}」はディセンダを持たない文字ですが、下端が Y=${Math.round(bbox.maxY)} とベースライン (Y=${baselineY}) より沈んでいます。`,
          recommendation: '「自動整列」で下端をベースラインに合わせてください。',
          details: {
            currentBaselineY: Math.round(bbox.maxY),
            targetBaselineY: baselineY,
            deviationPx: Math.round(bbox.maxY - baselineY),
            deviationType: 'dropped',
          },
          canAutoFix: !isPixelOnly,
          autoFixType: 'align_baseline',
        });
      }
    }
  }

  return issues;
}
