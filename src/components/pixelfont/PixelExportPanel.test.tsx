// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { PixelExportPanel } from './PixelExportPanel';
import { FontProject, GlyphData } from '../../types';
import { createDefaultProject } from '../../utils/font';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makePixelTestProject(): FontProject {
  const proj = createDefaultProject();
  proj.metadata = {
    ...proj.metadata,
    familyName: 'PixelTest',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
  };
  const grid = new Array(16 * 16).fill(0);
  grid[0] = 1;
  proj.glyphs[65] = {
    unicode: 65,
    char: 'A',
    name: 'A',
    advanceWidth: 1000,
    lsb: 0,
    contours: [],
    pixelData: {
      width: 16,
      height: 16,
      data: grid,
      shape: 'square',
    },
  };
  return proj;
}

describe('PixelExportPanel unified export UI', () => {
  it('allows selecting OTF/TTF/WOFF2/WebKit formats and triggers unified export & ExportModal handoff', () => {
    const project = makePixelTestProject();
    const currentGlyph = project.glyphs[65] as GlyphData;
    const handleExportFontFile = vi.fn();
    const onOpenFullExportModal = vi.fn();
    const onCancelExport = vi.fn();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <PixelExportPanel
          previewText="ABC"
          setPreviewText={vi.fn()}
          handleExportFontFile={handleExportFontFile}
          onOpenFullExportModal={onOpenFullExportModal}
          handleExportSpritesheet={vi.fn()}
          handleExportCHeader={vi.fn()}
          handleExportSinglePng={vi.fn()}
          currentGlyph={currentGlyph}
          project={project}
          grid={new Uint8Array(16 * 16)}
          currentUnicode={65}
          dotShape="square"
          gridWidth={16}
          gridHeight={16}
          totalDrawnPixelGlyphs={1}
          activePixelCount={1}
          isLight={true}
          isMobile={false}
        />
      );
    });

    const buttons = Array.from(container.querySelectorAll('button'));
    const woff2Tab = buttons.find((b) => b.textContent?.trim() === 'WOFF2');
    expect(woff2Tab).toBeTruthy();

    act(() => {
      woff2Tab?.click();
    });

    const exportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('WOFF2フォント書き出し')
    );
    expect(exportBtn).toBeTruthy();

    act(() => {
      exportBtn?.click();
    });
    expect(handleExportFontFile).toHaveBeenCalledWith('woff2');

    const kitTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Webキット'
    );
    act(() => {
      kitTab?.click();
    });
    const kitExportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Webフォントキット (.zip)')
    );
    act(() => {
      kitExportBtn?.click();
    });
    expect(handleExportFontFile).toHaveBeenCalledWith('web_kit_zip');

    const fullModalBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('詳細書き出し・プレビュー')
    );
    expect(fullModalBtn).toBeTruthy();
    act(() => {
      fullModalBtn?.click();
    });
    expect(onOpenFullExportModal).toHaveBeenCalledTimes(1);

    // Render exporting state with progress and cancel action
    act(() => {
      root.render(
        <PixelExportPanel
          previewText="ABC"
          setPreviewText={vi.fn()}
          handleExportFontFile={handleExportFontFile}
          exportFormat="ttf"
          setExportFormat={vi.fn()}
          isExporting={true}
          exportProgress={{ percent: 65, stage: 'TTF形式へコンパイル中...' }}
          onCancelExport={onCancelExport}
          onOpenFullExportModal={onOpenFullExportModal}
          handleExportSpritesheet={vi.fn()}
          handleExportCHeader={vi.fn()}
          handleExportSinglePng={vi.fn()}
          currentGlyph={currentGlyph}
          project={project}
          grid={new Uint8Array(16 * 16)}
          currentUnicode={65}
          dotShape="square"
          gridWidth={16}
          gridHeight={16}
          totalDrawnPixelGlyphs={1}
          activePixelCount={1}
          isLight={true}
          isMobile={false}
        />
      );
    });

    expect(container.textContent).toContain('TTF形式へコンパイル中...');
    expect(container.textContent).toContain('65%');
    const cancelBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('書き出しを中断')
    );
    act(() => {
      cancelBtn?.click();
    });
    expect(onCancelExport).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
