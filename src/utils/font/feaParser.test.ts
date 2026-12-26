import { describe, expect, it } from 'vitest';
import { parseAndValidateFea } from './feaParser';
import { createDefaultProject } from './projectDefaults';

describe('feaParser named lookups and class expansion limits', () => {
  it('executes named lookup blocks referenced inside features and detects cyclic lookup calls', () => {
    const project = createDefaultProject();
    project.glyphs[0x41] = {
      unicode: 0x41,
      char: 'A',
      name: 'A',
      advanceWidth: 700,
      lsb: 40,
      contours: [],
    };
    project.glyphs[0xe001] = {
      unicode: 0xe001,
      char: '',
      name: 'A.alt',
      advanceWidth: 700,
      lsb: 40,
      contours: [],
    };

    const feaText = `
      lookup AltSet {
        sub A by A.alt;
      } AltSet;

      lookup CyclicA {
        lookup CyclicA;
      } CyclicA;

      feature salt {
        lookup AltSet;
        lookup CyclicA;
      } salt;
    `;
    const parsed = parseAndValidateFea(feaText, project);
    expect(parsed.singleSubs).toHaveLength(1);
    expect(parsed.singleSubs[0].featureTag).toBe('salt');
    expect(parsed.singleSubs[0].sub.token).toBe('A');
    expect(parsed.singleSubs[0].by.token).toBe('A.alt');
    expect(parsed.diagnostics.some((d) => d.severity === 'error' && d.message.includes('循環'))).toBe(true);
  });

  it('bounds exponential nested class DAG expansion cleanly with an error diagnostic', () => {
    const project = createDefaultProject();
    project.glyphs[0x41] = {
      unicode: 0x41,
      char: 'A',
      name: 'A',
      advanceWidth: 700,
      lsb: 40,
      contours: [],
    };
    project.glyphs[0x42] = {
      unicode: 0x42,
      char: 'B',
      name: 'B',
      advanceWidth: 700,
      lsb: 40,
      contours: [],
    };

    const lines: string[] = ['@c0 = [A B];'];
    for (let i = 1; i <= 15; i++) {
      lines.push(`@c${i} = [@c${i - 1} @c${i - 1}];`);
    }
    lines.push('feature kern { pos @c15 A -20; } kern;');

    const parsed = parseAndValidateFea(lines.join('\n'), project);
    expect(parsed.diagnostics.some((d) => d.severity === 'error' && d.message.includes('上限'))).toBe(true);
  });
});
