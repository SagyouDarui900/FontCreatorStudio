// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { BatchNormalizeModal } from './BatchNormalizeModal';
import { ModalProvider } from '../contexts/ModalContext';
import { createDefaultProject } from '../utils/font/projectDefaults';
import { FontProject, GlyphData, PathContour } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeSquare(id: string, x1: number, y1: number, x2: number, y2: number): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-1`, x: x1, y: y1, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-2`, x: x2, y: y1, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-3`, x: x2, y: y2, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-4`, x: x1, y: y2, type: 'corner', handleIn: null, handleOut: null },
    ],
  };
}

function makeTestProject(): FontProject {
  const base = createDefaultProject();
  const glyphs: Record<number, GlyphData> = {
    0x3042: {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 300,
      contours: [makeSquare('c-a', 300, 300, 700, 700)],
    },
    0x3044: {
      unicode: 0x3044,
      char: 'い',
      name: 'uni3044',
      advanceWidth: 1000,
      lsb: 300,
      locked: true,
      contours: [makeSquare('c-i', 300, 300, 700, 700)],
    },
  };
  return { ...base, glyphs };
}

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
  proto?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('BatchNormalizeModal expanded geometric transforms', () => {
  it('applies relative X/Y scaling, offset, rotation, and slant atomically while protecting locked glyphs', () => {
    let project = makeTestProject();
    const setProject: React.Dispatch<React.SetStateAction<FontProject>> = (updater) => {
      project = typeof updater === 'function' ? updater(project) : updater;
    };
    const commitAtomicBatch = vi.fn();
    const onClose = vi.fn();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <ModalProvider>
          <BatchNormalizeModal
            isOpen
            onClose={onClose}
            project={project}
            setProject={setProject}
            selectedUnicode={0x3042}
            commitAtomicBatch={commitAtomicBatch}
            theme="light"
          />
        </ModalProvider>
      );
    });

    // Switch to relative percentage scaling mode
    const scaleModeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('相対変倍')
    );
    expect(scaleModeBtn).toBeTruthy();
    act(() => {
      scaleModeBtn!.click();
    });

    // Click preset 120% button
    const btn120 = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === '120%'
    );
    expect(btn120).toBeTruthy();
    act(() => {
      btn120!.click();
    });

    // Set Shift X = +30 via number input / slider
    const numberInputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="number"]'));
    // In scalePercentage mode with lockScaleAspect=true: ScaleX, ScaleY, WeightDelta, ShiftX, ShiftY, Rotate, Slant, AdvanceWidth
    const shiftXInput = numberInputs[3];
    expect(shiftXInput).toBeTruthy();
    act(() => {
      setNativeInputValue(shiftXInput, '30');
    });

    // Trigger apply button
    const applyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('文字に一括適用')
    );
    expect(applyBtn).toBeTruthy();
    act(() => {
      applyBtn!.click();
    });

    expect(commitAtomicBatch).toHaveBeenCalledTimes(1);
    expect(commitAtomicBatch).toHaveBeenCalledWith([0x3042], undefined, { label: 'batch-normalize' });

    // Unlocked glyph 'あ' was scaled 120% (400 -> 480) + shifted right by +30 around center 500 => minX 290, maxX 770
    const updatedA = project.glyphs[0x3042];
    const xsA = updatedA.contours[0].nodes.map((n) => n.x);
    expect(Math.min(...xsA)).toBe(290);
    expect(Math.max(...xsA)).toBe(770);

    // Locked glyph 'い' remained untouched
    const unchangedI = project.glyphs[0x3044];
    expect(unchangedI.contours[0].nodes[0].x).toBe(300);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('re-applies percentage scaling after Undo restores original contours despite persistedState', () => {
    const initialProject = makeTestProject();
    let project = initialProject;
    let persisted: Record<string, unknown> | undefined;
    const setProject: React.Dispatch<React.SetStateAction<FontProject>> = (updater) => {
      project = typeof updater === 'function' ? updater(project) : updater;
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const renderModal = (proj: FontProject) => {
      act(() => {
        root.render(
          <ModalProvider>
            <BatchNormalizeModal
              isOpen
              onClose={vi.fn()}
              project={proj}
              setProject={setProject}
              selectedUnicode={0x3042}
              persistedState={persisted as never}
              onPersistedStateChange={(next) => {
                persisted = next as unknown as Record<string, unknown>;
              }}
              theme="light"
            />
          </ModalProvider>
        );
      });
    };

    renderModal(project);

    // Switch to scalePercentage and pick 120%, then apply
    const scaleModeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('相対変倍')
    );
    act(() => scaleModeBtn!.click());
    const btn120 = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === '120%'
    );
    act(() => btn120!.click());
    const applyBtn1 = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('文字に一括適用')
    );
    act(() => applyBtn1!.click());

    const xsAfterFirst = project.glyphs[0x3042].contours[0].nodes.map((n) => n.x);
    expect(Math.max(...xsAfterFirst) - Math.min(...xsAfterFirst)).toBe(480);

    // Unmount and re-open with original (undone) project while keeping persistedState
    act(() => root.unmount());
    project = makeTestProject();
    const root2 = createRoot(container);
    act(() => {
      root2.render(
        <ModalProvider>
          <BatchNormalizeModal
            isOpen
            onClose={vi.fn()}
            project={project}
            setProject={setProject}
            selectedUnicode={0x3042}
            persistedState={persisted as never}
            onPersistedStateChange={(next) => {
              persisted = next as unknown as Record<string, unknown>;
            }}
            theme="light"
          />
        </ModalProvider>
      );
    });

    const applyBtn2 = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('文字に一括適用')
    );
    act(() => applyBtn2!.click());

    const xsAfterUndoReapply = project.glyphs[0x3042].contours[0].nodes.map((n) => n.x);
    expect(Math.max(...xsAfterUndoReapply) - Math.min(...xsAfterUndoReapply)).toBe(480);

    act(() => root2.unmount());
    container.remove();
  });
});

