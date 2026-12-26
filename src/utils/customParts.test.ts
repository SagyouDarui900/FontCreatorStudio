import { describe, it, expect } from 'vitest';
import { cloneContours, makeUniquePartName } from './customParts';
import type { PathContour } from '../types';

describe('makeUniquePartName', () => {
  it('returns the base name when it is not taken', () => {
    expect(makeUniquePartName('あパーツ', ['いパーツ', 'うパーツ'])).toBe('あパーツ');
  });

  it('appends 2 when the base name is taken', () => {
    expect(makeUniquePartName('あパーツ', ['あパーツ'])).toBe('あパーツ 2');
  });

  it('increments the suffix until an unused number is found', () => {
    expect(makeUniquePartName('あパーツ', ['あパーツ', 'あパーツ 2', 'あパーツ 3'])).toBe('あパーツ 4');
  });

  it('uses the first unused number when a middle number is free', () => {
    expect(makeUniquePartName('あパーツ', ['あパーツ', 'あパーツ 3'])).toBe('あパーツ 2');
  });

  it('falls back to 新規パーツ when the base name is empty', () => {
    expect(makeUniquePartName('', [])).toBe('新規パーツ');
    expect(makeUniquePartName('   ', ['新規パーツ'])).toBe('新規パーツ 2');
  });

  it('trims surrounding whitespace from the base name', () => {
    expect(makeUniquePartName('  あパーツ  ', [])).toBe('あパーツ');
  });

  it('gives 新規パーツ 2 when 新規パーツ already exists', () => {
    expect(makeUniquePartName('新規パーツ', ['新規パーツ'])).toBe('新規パーツ 2');
  });
});

describe('cloneContours', () => {
  it('deep-clones nodes, handles, and spiroMeta without sharing references', () => {
    const src: PathContour[] = [
      {
        id: 'c1',
        closed: true,
        nodes: [
          {
            id: 'n1',
            x: 10,
            y: 20,
            type: 'smooth',
            handleIn: { x: 5, y: 15 },
            handleOut: null,
          },
        ],
        spiroMeta: {
          enabled: true,
          points: [{ id: 's1', x: 10, y: 20, type: 'g4' }],
        },
      },
    ];
    const cloned = cloneContours(src);
    expect(cloned).toEqual(src);
    expect(cloned).not.toBe(src);
    expect(cloned[0]).not.toBe(src[0]);
    expect(cloned[0].nodes[0].handleIn).not.toBe(src[0].nodes[0].handleIn);
    expect(cloned[0].spiroMeta?.points[0]).not.toBe(src[0].spiroMeta?.points[0]);
  });

  it('returns an empty array for empty/null input', () => {
    expect(cloneContours([])).toEqual([]);
    expect(cloneContours(null)).toEqual([]);
    expect(cloneContours(undefined)).toEqual([]);
  });
});
