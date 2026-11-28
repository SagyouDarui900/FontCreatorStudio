import { describe, expect, it } from 'vitest';
import { selectNewerStoredProject } from './useProjectStorage';
import { createDefaultProject } from '../utils/font/projectDefaults';
import { FontProject } from '../types';

function makeProject(updatedAt: number): FontProject {
  const p = createDefaultProject();
  return { ...p, updatedAt };
}

describe('selectNewerStoredProject (H5)', () => {
  it('adopts the only available copy', () => {
    expect(selectNewerStoredProject(makeProject(1000), null)).toBe('db');
    expect(selectNewerStoredProject(null, makeProject(1000))).toBe('local');
    expect(selectNewerStoredProject(null, null)).toBeNull();
  });

  it('adopts the LocalStorage copy when it is newer', () => {
    expect(selectNewerStoredProject(makeProject(1000), makeProject(2000))).toBe('local');
  });

  it('adopts the IndexedDB copy when it is newer', () => {
    expect(selectNewerStoredProject(makeProject(2000), makeProject(1000))).toBe('db');
  });

  it('lets IndexedDB win a tie', () => {
    expect(selectNewerStoredProject(makeProject(1000), makeProject(1000))).toBe('db');
  });

  it('treats a missing updatedAt as 0, so it never beats a timestamped copy', () => {
    const noTimestamp = makeProject(1000);
    (noTimestamp as FontProject).updatedAt = undefined as unknown as number;
    expect(selectNewerStoredProject(noTimestamp, makeProject(1000))).toBe('local');
    expect(selectNewerStoredProject(makeProject(1000), noTimestamp)).toBe('db');
  });
});
