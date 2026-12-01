// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getPenMousePos, setPenMousePos, subscribePenMousePos } from './penMouseStore';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from './penMouseStore';

describe('penMouseStore (H12)', () => {
  it('holds the pen position outside React state and notifies subscribers', () => {
    setPenMousePos(null);
    expect(getPenMousePos()).toBeNull();

    let notifications = 0;
    const unsubscribe = subscribePenMousePos(() => {
      notifications += 1;
    });

    setPenMousePos({ x: 100, y: 200 });
    expect(getPenMousePos()).toEqual({ x: 100, y: 200 });
    expect(notifications).toBe(1);

    // Writing the identical position does not notify.
    setPenMousePos({ x: 100, y: 200 });
    expect(notifications).toBe(1);

    setPenMousePos({ x: 101, y: 200 });
    expect(notifications).toBe(2);

    unsubscribe();
    setPenMousePos(null);
    expect(notifications).toBe(2);
    expect(getPenMousePos()).toBeNull();
  });
});

describe('getPenCloseThreshold (L2: shared by the main canvas and the radical studio)', () => {
  it('returns 22 for mouse and 28 for touch at zoom 1', () => {
    expect(getPenCloseThreshold(1, 'mouse')).toBe(22);
    expect(getPenCloseThreshold(1, 'touch')).toBe(28);
    expect(getPenCloseThreshold(1)).toBe(22);
  });

  it('scales inversely with zoom', () => {
    expect(getPenCloseThreshold(2, 'mouse')).toBe(11);
    expect(getPenCloseThreshold(2, 'touch')).toBe(14);
    expect(getPenCloseThreshold(0.5, 'mouse')).toBe(44);
  });

  it('clamps zoom at 0.05, the same floor the main canvas and the radical studio share', () => {
    expect(getPenCloseThreshold(0.01, 'mouse')).toBe(440);
    expect(getPenCloseThreshold(0.01, 'touch')).toBe(560);
    expect(getPenCloseThreshold(0.05, 'mouse')).toBe(440);
  });

  it('requires at least 3 nodes to close a pen path (H2)', () => {
    expect(PEN_CLOSE_MIN_NODES).toBe(3);
  });
});
