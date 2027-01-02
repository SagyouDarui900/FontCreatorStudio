import { SymbolEntry, dedupeSymbols } from './symbolSetHelpers';

interface VariantSeed {
  char: string;
  note: string;
}

const SURNAME_AND_STANDARD_VARIANT_SEEDS: VariantSeed[] = [
  { char: '髙', note: 'はしご高 (高の異体字・人名)' },
  { char: '﨑', note: '立つ崎 (崎の互換漢字・人名)' },
  { char: '濵', note: '眉浜・はま (浜の異体字・人名)' },
  { char: '彅', note: 'なぎ (薙の異体字・人名)' },
  { char: '塚', note: '点あり塚 (塚の互換漢字・地名人名)' },
  { char: '德', note: '心上横一・とく (徳の旧字/異体字)' },
  { char: '齊', note: 'さい・せい (斉の旧字体・人名)' },
  { char: '齋', note: 'いつき・さい (斎の旧字体・人名)' },
  { char: '邊', note: 'べ・へん (辺の旧字体・人名)' },
  { char: '邉', note: 'べ (辺の異体字・人名)' },
  { char: '眞', note: 'ま・しん (真の旧字体・人名)' },
  { char: '惠', note: 'けい・めぐみ (恵の旧字体・人名)' },
  { char: '壽', note: 'ことぶき・じゅ (寿の旧字体)' },
  { char: '廣', note: 'ひろ (広の旧字体)' },
  { char: '櫻', note: 'さくら (桜の旧字体)' },
  { char: '澤', note: 'さわ (沢の旧字体)' },
  { char: '濱', note: 'はま (浜の旧字体)' },
  { char: '黑', note: 'くろ (黒の旧字体/異体字)' },
  { char: '龍', note: 'りゅう・たつ (竜の旧字体)' },
  { char: '龜', note: 'かめ (亀の旧字体)' },
  { char: '彌', note: 'いや・み (弥の旧字体)' },
  { char: '國', note: 'くに (国の旧字体)' },
  { char: '學', note: 'まなぶ (学の旧字体)' },
  { char: '萬', note: 'よろず・まん (万の旧字体)' },
  { char: '實', note: 'み・みのる (実の旧字体)' },
  { char: '榮', note: 'さかえ・えい (栄の旧字体)' },
  { char: '亞', note: 'あ (亜の旧字体)' },
  { char: '會', note: 'あい・かい (会の旧字体)' },
  { char: '關', note: 'せき (関の旧字体)' },
  { char: '鐵', note: 'てつ (鉄の旧字体)' },
  { char: '鹽', note: 'しお (塩の旧字体)' },
  { char: '絲', note: 'いと (糸の旧字体)' },
  { char: '齒', note: 'は (歯の旧字体)' },
  { char: '齡', note: 'よわい・れい (齢の旧字体)' },
  { char: '體', note: 'からだ (体の旧字体)' },
  { char: '豐', note: 'とよ・ゆたか (豊の旧字体)' },
  { char: '禮', note: 'れい (礼の旧字体)' },
  { char: '歸', note: 'かえる (帰の旧字体)' },
  { char: '覺', note: 'さとる (覚の旧字体)' },
  { char: '觀', note: 'みる・かん (観の旧字体)' },
  { char: '證', note: 'あかし (証の旧字体)' },
  { char: '讀', note: 'よむ (読の旧字体)' },
  { char: '賣', note: 'うる (売の旧字体)' },
  { char: '栁', note: 'やなぎ (柳の異体字・人名)' },
];

// IBM拡張漢字・JIS X 0213 収録の主要な CJK互換漢字
const CJK_COMPAT_CODES: number[] = [
  0xf928, // 廊 (廊)
  0xf929, // 朗 (朗)
  0xf91d, // 欄 (欄)
  0xf970, // 殺 (殺)
  0xf9d0, // 類 (類)
  0xfa0e, // 﨎
  0xfa0f, // 﨏
  0xfa10, // 塚
  0xfa11, // 﨑
  0xfa12, // 晴
  0xfa13, // 﨓
  0xfa14, // 﨔
  0xfa15, // 凞
  0xfa16, // 猪
  0xfa17, // 益
  0xfa18, // 礼
  0xfa19, // 神
  0xfa1a, // 祥
  0xfa1b, // 福
  0xfa1c, // 靖
  0xfa1d, // 精
  0xfa1e, // 羽
  0xfa1f, // 﨟
  0xfa20, // 蘒
  0xfa21, // 﨡
  0xfa22, // 諸
  0xfa23, // 﨣
  0xfa24, // 﨤
  0xfa25, // 逸
  0xfa26, // 都
  0xfa27, // 﨧
  0xfa28, // 﨨
  0xfa29, // 﨩
  0xfa2a, // 飯
  0xfa2b, // 飼
  0xfa2c, // 館
  0xfa2d, // 鶴
];

// JIS X 0213 CJK Compatibility Ideographs (U+FA30..U+FA6D: 62 chars)
for (let code = 0xfa30; code <= 0xfa6d; code++) {
  CJK_COMPAT_CODES.push(code);
}

const RAW_COMPAT_VARIANTS: SymbolEntry[] = [
  ...SURNAME_AND_STANDARD_VARIANT_SEEDS.map(({ char, note }) => ({
    char,
    code: char.codePointAt(0) || 0,
    name: `異体字・人名 ${note}`,
  })),
  ...CJK_COMPAT_CODES.map((code) => {
    const char = String.fromCodePoint(code);
    const unified = char.normalize('NFC');
    const unifiedLabel = unified !== char ? `${unified}の互換漢字` : '互換漢字';
    return {
      char,
      code,
      name: `CJK互換漢字 ${unifiedLabel} (${char})`,
    };
  }),
];

export const COMPAT_VARIANTS_LIST: SymbolEntry[] = dedupeSymbols(RAW_COMPAT_VARIANTS);
