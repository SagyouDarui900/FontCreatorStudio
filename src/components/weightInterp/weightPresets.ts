export type WeightPresetKey =
  | 'thin'
  | 'extralight'
  | 'light'
  | 'regular'
  | 'medium'
  | 'semibold'
  | 'bold'
  | 'extrabold'
  | 'heavy'
  | 'custom';

export type WeightScope = 'all' | 'kanji' | 'kana' | 'latin' | 'current';

export const isWeightScope = (value: string): value is WeightScope =>
  value === 'all' || value === 'kanji' || value === 'kana' || value === 'latin' || value === 'current';

export const isUnicodeInWeightScope = (
  u: number,
  scope: WeightScope,
  selectedUnicode: number
): boolean => {
  switch (scope) {
    case 'all':
      return true;
    case 'current':
      return u === selectedUnicode;
    case 'kana':
      return (
        (u >= 0x3041 && u <= 0x309f) ||
        (u >= 0x30a0 && u <= 0x30ff) ||
        (u >= 0xff66 && u <= 0xff9f)
      );
    case 'kanji':
      return (u >= 0x4e00 && u <= 0x9fff) || (u >= 0x3400 && u <= 0x4dbf);
    case 'latin':
      return (u >= 0x0020 && u <= 0x007e) || (u >= 0x00a0 && u <= 0x024f);
  }
};

export interface WeightPreset {
  key: WeightPresetKey;
  label: string;
  sub: string;
  delta: number;
  styleName: string;
  usWeightClass: number;
}

export const WEIGHT_PRESETS: WeightPreset[] = [
  { key: 'thin', label: 'Thin (極細)', sub: '-40px', delta: -40, styleName: 'Thin', usWeightClass: 100 },
  { key: 'extralight', label: 'ExtraLight (特細)', sub: '-30px', delta: -30, styleName: 'ExtraLight', usWeightClass: 200 },
  { key: 'light', label: 'Light (細字)', sub: '-22px', delta: -22, styleName: 'Light', usWeightClass: 300 },
  { key: 'regular', label: 'Regular (標準)', sub: '±0px', delta: 0, styleName: 'Regular', usWeightClass: 400 },
  { key: 'medium', label: 'Medium (中字)', sub: '+22px', delta: 22, styleName: 'Medium', usWeightClass: 500 },
  { key: 'semibold', label: 'SemiBold (中太)', sub: '+45px', delta: 45, styleName: 'SemiBold', usWeightClass: 600 },
  { key: 'bold', label: 'Bold (太字)', sub: '+70px', delta: 70, styleName: 'Bold', usWeightClass: 700 },
  { key: 'extrabold', label: 'ExtraBold (極太)', sub: '+100px', delta: 100, styleName: 'ExtraBold', usWeightClass: 800 },
  { key: 'heavy', label: 'Heavy (超極太)', sub: '+135px', delta: 135, styleName: 'Heavy', usWeightClass: 900 },
];

export const estimateWeightClassFromDelta = (delta: number): number => {
  let best = WEIGHT_PRESETS[0];
  for (const p of WEIGHT_PRESETS) {
    if (Math.abs(p.delta - delta) < Math.abs(best.delta - delta)) best = p;
  }
  return best.usWeightClass;
};
