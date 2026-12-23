export interface MixedLatinPreset {
  id: string;
  label: string;
  family: string;
}

export const MIXED_LATIN_FONT_PRESETS: ReadonlyArray<MixedLatinPreset> = [
  {
    id: 'sans-serif',
    label: '欧文 Sans-serif (ゴシック)',
    family: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  },
  {
    id: 'serif',
    label: '欧文 Serif (Georgia / 明朝調)',
    family: 'Georgia, "Times New Roman", Times, serif',
  },
  {
    id: 'monospace',
    label: '欧文 Monospace (等幅)',
    family: '"SFMono-Regular", Consolas, "Liberation Mono", "Courier New", monospace',
  },
  {
    id: 'humanist',
    label: '欧文 Helvetica / Arial',
    family: '"Helvetica Neue", Arial, Helvetica, sans-serif',
  },
  {
    id: 'classical',
    label: '欧文 Palatino (クラシック)',
    family: '"Palatino Linotype", "Book Antiqua", Palatino, serif',
  },
];

export function resolveMixedLatinFontFamily(presetOrFamily: string): string {
  const preset = MIXED_LATIN_FONT_PRESETS.find((p) => p.id === presetOrFamily);
  return preset ? preset.family : presetOrFamily || MIXED_LATIN_FONT_PRESETS[0].family;
}

/**
 * Returns true for Latin / ASCII alphanumeric & punctuation characters
 * (excluding whitespace) used in mixed Japanese + Latin typesetting preview.
 */
export function isMixedLatinChar(ch: string): boolean {
  if (!ch) return false;
  const code = ch.codePointAt(0);
  if (code === undefined) return false;
  // Printable ASCII (excluding space U+0020)
  if (code >= 0x0021 && code <= 0x007e) return true;
  // Latin-1 Supplement letters & Latin Extended-A/B
  if ((code >= 0x00c0 && code <= 0x024f) && code !== 0x00d7 && code !== 0x00f7) return true;
  return false;
}

export type RubySegment =
  | {
      kind: 'text';
      text: string;
      startIndex: number;
    }
  | {
      kind: 'ruby';
      base: string;
      rt: string;
      startIndex: number;
      baseStartIndex: number;
    };

// Combined token regex supporting:
// 1. ｜base《rt》 or |base《rt》
// 2. {base|rt}
// 3. kanji《rt》
// 4. kanji(kana) or kanji（kana）
const RUBY_TOKEN_REGEX =
  /[｜|]([^《\n|｜]+?)《([^》\n]{1,40})》|\{([^{}|\n]+?)\|([^{}\n]{1,40})\}|([\u4E00-\u9FFF\u3400-\u4DBF\u3005\u30F6]+)《([^》\n]{1,40})》|([\u4E00-\u9FFF\u3400-\u4DBF\u3005\u30F6]+)[（(]([\u3041-\u309F\u30A1-\u30FFー・]{1,40})[）)]/g;

export function parseRubyLine(line: string): RubySegment[] {
  if (!line) return [];
  const segments: RubySegment[] = [];
  let lastIndex = 0;
  RUBY_TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = RUBY_TOKEN_REGEX.exec(line)) !== null) {
    const matchStart = match.index;
    if (matchStart > lastIndex) {
      segments.push({
        kind: 'text',
        text: line.slice(lastIndex, matchStart),
        startIndex: lastIndex,
      });
    }

    if (match[1] !== undefined && match[2] !== undefined) {
      segments.push({
        kind: 'ruby',
        base: match[1],
        rt: match[2],
        startIndex: matchStart,
        baseStartIndex: matchStart + 1, // skips leading ｜ or |
      });
    } else if (match[3] !== undefined && match[4] !== undefined) {
      segments.push({
        kind: 'ruby',
        base: match[3],
        rt: match[4],
        startIndex: matchStart,
        baseStartIndex: matchStart + 1, // skips leading {
      });
    } else if (match[5] !== undefined && match[6] !== undefined) {
      segments.push({
        kind: 'ruby',
        base: match[5],
        rt: match[6],
        startIndex: matchStart,
        baseStartIndex: matchStart,
      });
    } else if (match[7] !== undefined && match[8] !== undefined) {
      segments.push({
        kind: 'ruby',
        base: match[7],
        rt: match[8],
        startIndex: matchStart,
        baseStartIndex: matchStart,
      });
    }

    lastIndex = RUBY_TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < line.length) {
    segments.push({
      kind: 'text',
      text: line.slice(lastIndex),
      startIndex: lastIndex,
    });
  }

  return segments;
}
