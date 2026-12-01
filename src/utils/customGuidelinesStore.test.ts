// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { CustomGuideline } from '../types';
import {
  MAX_CUSTOM_GUIDELINES,
  getCustomGuidelinesStorageKey,
  loadCustomGuidelines,
  saveCustomGuidelines,
  sanitizeCustomGuidelines,
} from './customGuidelinesStore';

const hGuide: CustomGuideline = { id: 'h1', type: 'h', position: 300 };
const vGuide: CustomGuideline = { id: 'v1', type: 'v', position: 500 };
const diagGuide: CustomGuideline = {
  id: 'd1',
  type: 'diagonal',
  position: 0,
  p1: { x: 100, y: 100 },
  p2: { x: 200, y: 200 },
  angle: 45,
};

beforeEach(() => {
  localStorage.clear();
});

describe('customGuidelinesStore (H1/L1)', () => {
  it('uses a per-project key so projects do not leak into each other', () => {
    expect(getCustomGuidelinesStorageKey('proj-a')).toBe('fcs_custom_guidelines:proj-a');
    expect(getCustomGuidelinesStorageKey('proj-a')).not.toBe(
      getCustomGuidelinesStorageKey('proj-b')
    );
  });

  it('round-trips guides per project id and isolates projects', () => {
    saveCustomGuidelines('proj-a', [hGuide, diagGuide]);
    saveCustomGuidelines('proj-b', [vGuide]);
    expect(loadCustomGuidelines('proj-a')).toEqual([hGuide, diagGuide]);
    expect(loadCustomGuidelines('proj-b')).toEqual([vGuide]);
    expect(loadCustomGuidelines('proj-c')).toEqual([]);
  });

  it('returns [] for missing, corrupt, or non-array stored data', () => {
    expect(loadCustomGuidelines('none')).toEqual([]);
    localStorage.setItem(getCustomGuidelinesStorageKey('bad'), '{not json');
    expect(loadCustomGuidelines('bad')).toEqual([]);
    localStorage.setItem(getCustomGuidelinesStorageKey('bad2'), '"just a string"');
    expect(loadCustomGuidelines('bad2')).toEqual([]);
    expect(loadCustomGuidelines('')).toEqual([]);
  });

  it('sanitize drops malformed entries and caps the list at MAX_CUSTOM_GUIDELINES', () => {
    const many: CustomGuideline[] = Array.from(
      { length: MAX_CUSTOM_GUIDELINES + 5 },
      (_, i) => ({ id: `g${i}`, type: 'h' as const, position: i })
    );
    const sanitized = sanitizeCustomGuidelines([
      hGuide,
      { id: '', type: 'h', position: 1 },
      { id: 'bad-type', type: 'circle', position: 1 },
      { id: 'nan', type: 'v', position: Number.NaN },
      { id: 'no-pos', type: 'v' },
      { id: 'bad-p1', type: 'diagonal', position: 0, p1: { x: 1 } },
      ...many,
    ]);
    expect(sanitized).toHaveLength(MAX_CUSTOM_GUIDELINES);
    expect(sanitized[0]).toEqual(hGuide);
    // The diagonal with a malformed p1 keeps its id/type/position but drops p1.
    expect(sanitized[1]).toEqual({ id: 'bad-p1', type: 'diagonal', position: 0 });
  });

  it('save stores sanitized data (over-long lists are capped on disk)', () => {
    const many: CustomGuideline[] = Array.from(
      { length: MAX_CUSTOM_GUIDELINES + 3 },
      (_, i) => ({ id: `g${i}`, type: 'h' as const, position: i })
    );
    saveCustomGuidelines('proj-a', many);
    expect(loadCustomGuidelines('proj-a')).toHaveLength(MAX_CUSTOM_GUIDELINES);
  });
});
