import { describe, expect, it } from 'vitest';
import {
  isMixedLatinChar,
  parseRubyLine,
  resolveMixedLatinFontFamily,
} from './rubyAndMixedUtils';

describe('rubyAndMixedUtils', () => {
  it('parses Aozora, brace, and parenthesized ruby notations into structured segments', () => {
    const segments = parseRubyLine('日本語(にほんご)と｜混植《こんしょく》と{漢|かん}です。');
    expect(segments).toEqual([
      { kind: 'ruby', base: '日本語', rt: 'にほんご', startIndex: 0, baseStartIndex: 0 },
      { kind: 'text', text: 'と', startIndex: 9 },
      { kind: 'ruby', base: '混植', rt: 'こんしょく', startIndex: 10, baseStartIndex: 11 },
      { kind: 'text', text: 'と', startIndex: 20 },
      { kind: 'ruby', base: '漢', rt: 'かん', startIndex: 21, baseStartIndex: 22 },
      { kind: 'text', text: 'です。', startIndex: 27 },
    ]);
  });

  it('detects Latin/ASCII non-whitespace characters for mixed-font styling', () => {
    expect(isMixedLatinChar('A')).toBe(true);
    expect(isMixedLatinChar('z')).toBe(true);
    expect(isMixedLatinChar('9')).toBe(true);
    expect(isMixedLatinChar('é')).toBe(true);
    expect(isMixedLatinChar(' ')).toBe(false);
    expect(isMixedLatinChar('　')).toBe(false);
    expect(isMixedLatinChar('あ')).toBe(false);
    expect(isMixedLatinChar('漢')).toBe(false);
  });

  it('resolves mixed Latin font presets cleanly', () => {
    expect(resolveMixedLatinFontFamily('serif')).toContain('Georgia');
    expect(resolveMixedLatinFontFamily('monospace')).toContain('monospace');
  });
});
