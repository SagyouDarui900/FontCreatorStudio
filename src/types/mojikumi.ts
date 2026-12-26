export interface OpenTypeFeatureLigature {
  id: string;
  type: 'liga' | 'dlig' | 'rlig' | 'ccmp';
  name: string;
  inputChars: string[];
  substituteUnicode: number;
  /** Optional internal unencoded glyph ID in project.internalGlyphs */
  substituteInternalGlyphId?: string;
  enabled: boolean;
}

export interface VerticalWritingGlyphSub {
  id: string;
  sourceUnicode: number;
  vertUnicode: number;
  /** Optional internal unencoded glyph ID in project.internalGlyphs */
  vertInternalGlyphId?: string;
  yOffset?: number;
  xOffset?: number;
  vertAdvanceHeight?: number;
  enabled: boolean;
}

export type MojikumiPresetId =
  | 'beta'
  | 'tsume'
  | 'gyomatsu_yakumono_hankan'
  | 'yakumono_hankan'
  | 'gyomatsu_yakumono_zenkaku'
  | 'yakumono_zenkaku'
  | 'gyomatsu_zen_han'
  | 'custom';

export type KinsokuSetId = 'strong' | 'weak' | 'weak_v2' | 'none';
export type BurasagariMode = 'none' | 'standard' | 'forced';
export type KinsokuAdjustMode = 'push_in' | 'push_out';
export type ParagraphIndentPresetId = 'none' | 'visual_half' | 'visual_full' | 'visual_full_half';

export interface MojikumiRuleItem {
  min: number;      // % (e.g. 0 = 0% = beta, 50 = 50% = half em)
  optimal: number;  // %
  max: number;      // %
  priority: number; // 0 to 9 (1-9 processed first in ascending order, 0 processed last)
}

export interface MojikumiTable {
  // 行末設定
  endBracket_to_lineEnd: MojikumiRuleItem;
  touten_to_lineEnd: MojikumiRuleItem;
  kuten_to_lineEnd: MojikumiRuleItem;
  middleDot_to_lineEnd: MojikumiRuleItem;
  // 行頭設定
  paraStart_to_startBracket: MojikumiRuleItem;
  paraStart_to_nonYakumono: MojikumiRuleItem;
  lineStart_to_startBracket: MojikumiRuleItem;
  // 行中設定
  nonYakumono_to_startBracket: MojikumiRuleItem;
  endBracket_to_nonYakumono: MojikumiRuleItem;
  endBracket_to_startBracket: MojikumiRuleItem;
  touten_to_startBracket: MojikumiRuleItem;
  touten_to_nonYakumono: MojikumiRuleItem;
  kuten_to_startBracket: MojikumiRuleItem;
  kuten_to_nonYakumono: MojikumiRuleItem;
  middleDot_around: MojikumiRuleItem;
  // 欧文の前後
  halfLatin_around_nonYakumono: MojikumiRuleItem;
  halfDigit_around_nonYakumono: MojikumiRuleItem;
}

export interface MojikumiConfig {
  preset: MojikumiPresetId;
  table: MojikumiTable;
  kinsoku: KinsokuSetId;
  kinsokuAdjust: KinsokuAdjustMode;
  burasagari: BurasagariMode;
  paragraphIndent: ParagraphIndentPresetId;
}

export interface PaltGlyphMetric {
  unicode: number;
  char: string;
  originalAdvance: number;
  proportionalAdvance: number;
  xPlacement: number;
  deltaAdvance: number;
  opticalMarginLeft: number;
  opticalMarginRight: number;
  enabled: boolean;
}

export interface VpalGlyphMetric {
  unicode: number;
  char: string;
  originalAdvance: number;
  proportionalAdvance: number;
  yPlacement: number;
  deltaAdvance: number;
  opticalMarginTop: number;
  opticalMarginBottom: number;
  enabled: boolean;
}

export interface ProportionalMetricsConfig {
  enabled: boolean;
  autoDerivePalt: boolean;
  autoDeriveVpal: boolean;
  opticalSideBearingPercent: number; // Default 5%
  paltList: PaltGlyphMetric[];
  vpalList: VpalGlyphMetric[];
}

export interface ContextualAltRule {
  id: string;
  name: string;
  /** Target character (e.g. 'あ' or 'a') */
  targetChar: string;
  /**
   * Context trigger:
   * - 'consecutive_repeat': replace 2nd consecutive identical char (and 3rd if secondAlternate is set)
   * - 'after_chars': replace when preceded by any char in contextChars
   * - 'before_chars': replace when followed by any char in contextChars
   */
  trigger: 'consecutive_repeat' | 'after_chars' | 'before_chars';
  /** Context characters for 'after_chars' or 'before_chars' */
  contextChars?: string[];
  /** Primary alternate glyph Unicode code point (0 when using alternateInternalGlyphId) */
  alternateUnicode: number;
  alternateInternalGlyphId?: string;
  /** Optional 2nd alternate for 3-in-a-row cyclic handwriting variation */
  secondAlternateUnicode?: number;
  secondAlternateInternalGlyphId?: string;
  enabled: boolean;
}

export interface StylisticSetRule {
  id: string;
  /** OpenType tag such as 'ss01'..'ss20', 'hkna', 'vkna', 'jp78', 'jp83', 'jp90', 'jp04', 'nlck', 'trad', 'ruby', 'fwid', 'hwid', or 'pwid' */
  tag: string;
  name: string;
  sourceUnicode: number;
  substituteUnicode: number;
  substituteInternalGlyphId?: string;
  enabled: boolean;
}

export interface JapaneseTypoSettings {
  /** Emit OpenType BASE table (icfb/icft/ideo/romn) when Japanese glyphs exist (default: true). */
  embedBaseTable: boolean;
  /** Emit GPOS halt / vhal / chws / vchw punctuation tightening & contextual spacing (default: true). */
  autoHaltChws: boolean;
  /** Auto-compose macOS/Unix NFD combining dakuten/handakuten via GSUB ccmp (default: true). */
  autoNfdCcmp: boolean;
}

export interface HintGaspEntry {
  ppem: number;
  flags: number;
}

export interface HintSettingsConfig {
  psAutoHint: boolean;
  ttHint: boolean;
  blueValues?: number[];
  otherBlues?: number[];
  blueScale?: number;
  blueShift?: number;
  blueFuzz?: number;
  stdHW?: number;
  stdVW?: number;
  stemSnapH?: number[];
  stemSnapV?: number[];
  gaspTable?: HintGaspEntry[];
  ttDropoutMode?: 0 | 1 | 2 | 4 | 5;
  ttGridSnapInstructions?: boolean;
  cvtStems?: number[];
}

export interface OpenTypeFeaturesConfig {
  enabled: boolean;
  verticalWriting: {
    enabled: boolean;
    defaultVertAdvance: number;
    vertOriginY: number;
    substitutions: VerticalWritingGlyphSub[];
  };
  ligatures: OpenTypeFeatureLigature[];
  customKerningPairs: {
    id: string;
    firstUnicode: number;
    secondUnicode: number;
    amount: number;
    enabled: boolean;
  }[];
  /** Handwriting contextual alternation rules (`calt`, GSUB Lookup Type 6) */
  contextualAlternates?: ContextualAltRule[];
  /** Stylistic sets (`ss01`-`ss20`) and Japanese alternates (`hkna`/`vkna`/`jp04`/`jp90`/`ruby`/`fwid`/`hwid`) */
  stylisticSets?: StylisticSetRule[];
  palt?: ProportionalMetricsConfig;
  mojikumi?: MojikumiConfig;
  japaneseTypo?: JapaneseTypoSettings;
  customFeaSource?: string;
  enableCustomFea?: boolean;
  hintSettings?: HintSettingsConfig;
}
