import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Sliders,
  Shapes,
} from 'lucide-react';
import { CustomPart, FontProject, RadicalPlacement } from '../../types';
import {
  transformContoursForPlacement,
  contoursToSvgPath,
  groupContoursForRendering,
  scaleContoursBetweenUpm,
} from '../../utils/path';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import {
  getRadicalKanjiDatabase,
  isKangxiRadicalDatabaseLoaded,
  loadKangxiRadicalDatabase,
} from '../../data/kanjiRadicalDatabase';
import { resolveBaselineY } from '../../utils/font/constants';
import { RadicalTransformTab } from './rightSidebar/RadicalTransformTab';
import { RadicalComposeTab } from './rightSidebar/RadicalComposeTab';

export interface RadicalRightSidebarProps {
  isRightSidebarOpen: boolean;
  setIsRightSidebarOpen: (open: boolean) => void;
  rightTab: 'transform' | 'compose';
  setRightTab: (tab: 'transform' | 'compose') => void;
  isLight: boolean;
  activePart: CustomPart | null;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  handleUnionPart: () => void;
  handleNormalizeWinding: () => void;
  handleScalePart: (factor: number) => void;
  handleNudgePart: (dx: number, dy: number) => void;
  handleCenterPartInCanvas: () => void;
  handleFlipHPart: () => void;
  handleFlipVPart: () => void;
  handleRotatePart: (deg: number) => void;
  handleSlantPart: (deg: number) => void;
  handleFitToPlacement: (preset: RadicalPlacement) => void;
  handleExportPartSvg: () => void;
  svgFileInputRef: React.RefObject<HTMLInputElement | null>;
  handleDuplicatePart: (part: CustomPart, e: React.MouseEvent) => void;
  handleDeletePart: (id: string, e: React.MouseEvent) => void;
  insertMode: 'single' | 'batch';
  setInsertMode: (mode: 'single' | 'batch') => void;
  insertPlacement: RadicalPlacement;
  setInsertPlacement: (placement: RadicalPlacement) => void;
  handleInsertToGlyph: (asBackground: boolean) => void;
  selectedBatchChars: string[];
  setSelectedBatchChars: React.Dispatch<React.SetStateAction<string[]>>;
  batchCharsInput: string;
  setBatchCharsInput: (val: string) => void;
  handleBatchInsertToGlyphs: (asBackground: boolean) => void;
  project: FontProject;
  selectedChar: string;
  selectedUnicode: number;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  linkAsComponent?: boolean;
  setLinkAsComponent?: (val: boolean) => void;
}

export const RadicalRightSidebar: React.FC<RadicalRightSidebarProps> = React.memo(({
  isRightSidebarOpen,
  setIsRightSidebarOpen,
  rightTab,
  setRightTab,
  isLight,
  activePart,
  setParts,
  handleUnionPart,
  handleNormalizeWinding,
  handleScalePart,
  handleNudgePart,
  handleCenterPartInCanvas,
  handleFlipHPart,
  handleFlipVPart,
  handleRotatePart,
  handleSlantPart,
  handleFitToPlacement,
  handleExportPartSvg,
  svgFileInputRef,
  handleDuplicatePart,
  handleDeletePart,
  insertMode,
  setInsertMode,
  insertPlacement,
  setInsertPlacement,
  handleInsertToGlyph,
  selectedBatchChars,
  setSelectedBatchChars,
  batchCharsInput,
  setBatchCharsInput,
  handleBatchInsertToGlyphs,
  project,
  selectedChar,
  selectedUnicode: _selectedUnicode,
  notify,
  linkAsComponent,
  setLinkAsComponent,
}) => {
  // Baseline from the project ascender; placement previews never extend below it.
  const baselineY = resolveBaselineY(project.metadata?.ascender, project.metadata?.unitsPerEm);
  const unitsPerEm = project.metadata?.unitsPerEm ?? 1000;
  const activePartId = activePart?.id;
  const activePartName = activePart?.name;
  const activePartChar = activePart?.char;
  const activePartCategory = activePart?.category;
  const activePartContours = activePart?.contours;

  const previewGroups = useMemo(() => {
    if (rightTab !== 'compose' || !activePartContours || activePartContours.length === 0) return [];
    const scaled = scaleContoursBetweenUpm(activePartContours, 1000, unitsPerEm);
    return groupContoursForRendering(
      transformContoursForPlacement(scaled, insertPlacement, activePartCategory, { baselineY, unitsPerEm })
    );
  }, [rightTab, activePartContours, insertPlacement, activePartCategory, baselineY, unitsPerEm]);

  const companionGhostPath = useMemo(() => {
    if (rightTab !== 'compose') return null;
    if (activePartCategory === 'hen') {
      return contoursToSvgPath(
        transformContoursForPlacement(
          scaleContoursBetweenUpm(
            KANJI_RADICALS.find((r) => r.id === 'rad_kihen')?.contours || [],
            1000,
            unitsPerEm
          ),
          'tsukuri',
          undefined,
          { baselineY, unitsPerEm }
        )
      );
    }
    if (activePartCategory === 'tsukuri') {
      return contoursToSvgPath(
        transformContoursForPlacement(
          scaleContoursBetweenUpm(
            KANJI_RADICALS.find((r) => r.id === 'rad_ninben')?.contours || [],
            1000,
            unitsPerEm
          ),
          'hen',
          undefined,
          { baselineY, unitsPerEm }
        )
      );
    }
    return null;
  }, [rightTab, activePartCategory, baselineY, unitsPerEm]);

  const [kangxiDbLoaded, setKangxiDbLoaded] = useState<boolean>(() => isKangxiRadicalDatabaseLoaded());

  useEffect(() => {
    if (kangxiDbLoaded || rightTab !== 'compose' || insertMode !== 'batch') return;
    let cancelled = false;
    void loadKangxiRadicalDatabase()
      .then(() => {
        if (!cancelled) setKangxiDbLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [kangxiDbLoaded, rightTab, insertMode]);

  const matchingDbEntry = useMemo(() => {
    if (!kangxiDbLoaded || rightTab !== 'compose' || insertMode !== 'batch' || !activePartId) return null;
    const partName = activePartName || '';
    return (
      getRadicalKanjiDatabase().find(
        (r) =>
          (partName && (partName.includes(r.name) || r.name.includes(partName))) ||
          (activePartChar && r.char === activePartChar) ||
          r.id === activePartId
      ) || null
    );
  }, [kangxiDbLoaded, rightTab, insertMode, activePartId, activePartName, activePartChar]);

  const batchTargetCount = useMemo(() => {
    if (rightTab !== 'compose' || insertMode !== 'batch') return 0;
    return new Set([
      ...selectedBatchChars,
      ...Array.from(batchCharsInput).filter((c) => c.trim()),
    ]).size;
  }, [rightTab, insertMode, selectedBatchChars, batchCharsInput]);

  return (
    <>
      {!isRightSidebarOpen ? (
        <div
          className={`hidden md:flex w-9 sm:w-10 border-l flex-col items-center py-2.5 shrink-0 cursor-pointer select-none transition-colors group ${
            isLight
              ? 'bg-stone-50/80 border-stone-200/80 hover:bg-emerald-50/80 text-stone-600'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-card)] text-emerald-300'
          }`}
          onClick={() => setIsRightSidebarOpen(true)}
          title="詳細・合成パネルを展開 (クリックで開く)"
        >
          <button
            type="button"
            className="p-1.5 rounded-md hover:bg-emerald-100 dark:hover:bg-[var(--fcs-surface-hover)] text-emerald-700 dark:text-emerald-400 transition-colors"
            title="パネルを展開"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="mt-5 flex flex-col items-center space-y-2">
            <Sliders className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="text-[10px] font-bold [writing-mode:vertical-rl] tracking-wider opacity-85">
              {rightTab === 'compose' ? '漢字合成・挿入' : '変形・詳細設定'}
            </span>
          </div>
        </div>
      ) : (
        <div
          className={`hidden md:flex static inset-y-0 right-0 w-64 lg:w-80 xl:w-96 border-l flex-col shrink-0 min-h-0 relative overflow-hidden ${
            isLight ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)]'
          }`}
        >
          {/* Right Column Header with Tab Switcher & Collapse */}
          <div
            className={`p-2 px-3 border-b flex items-center justify-between gap-2 shrink-0 ${
              isLight ? 'bg-stone-50/80 border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
            }`}
          >
            <div
              className={`flex items-center p-0.5 rounded-lg border text-xs font-semibold shrink-0 ${
                isLight ? 'bg-stone-200/70 border-stone-200' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)]'
              }`}
            >
              <button
                onClick={() => setRightTab('transform')}
                className={`px-2.5 sm:px-3 py-1 rounded-md transition-colors whitespace-nowrap ${
                  rightTab === 'transform'
                    ? isLight
                      ? 'bg-[var(--fcs-surface-card)] text-emerald-950 font-bold '
                      : 'bg-[var(--fcs-surface-hover)] text-emerald-200 font-bold '
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400'
                }`}
              >
                変形・設定
              </button>
              <button
                onClick={() => setRightTab('compose')}
                className={`px-2.5 sm:px-3 py-1 rounded-md transition-colors whitespace-nowrap ${
                  rightTab === 'compose'
                    ? isLight
                      ? 'bg-[var(--fcs-surface-card)] text-emerald-950 font-bold '
                      : 'bg-[var(--fcs-surface-hover)] text-emerald-200 font-bold '
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400'
                }`}
              >
                漢字合成・挿入
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsRightSidebarOpen(false)}
              className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-emerald-200 shrink-0"
              title="サイドバーを畳んでキャンバスを最大化"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {activePart ? (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 space-y-2.5">
              {/* TAB 1: TRANSFORM & SETTINGS */}
              {rightTab === 'transform' && (
                <RadicalTransformTab
                  isLight={isLight}
                  activePart={activePart}
                  setParts={setParts}
                  handleUnionPart={handleUnionPart}
                  handleNormalizeWinding={handleNormalizeWinding}
                  handleScalePart={handleScalePart}
                  handleNudgePart={handleNudgePart}
                  handleCenterPartInCanvas={handleCenterPartInCanvas}
                  handleFlipHPart={handleFlipHPart}
                  handleFlipVPart={handleFlipVPart}
                  handleRotatePart={handleRotatePart}
                  handleSlantPart={handleSlantPart}
                  handleFitToPlacement={handleFitToPlacement}
                  handleExportPartSvg={handleExportPartSvg}
                  svgFileInputRef={svgFileInputRef}
                  handleDuplicatePart={handleDuplicatePart}
                  handleDeletePart={handleDeletePart}
                />
              )}

              {/* TAB 2: KANJI COMPOSITION & INSERTION */}
              {rightTab === 'compose' && (
                <RadicalComposeTab
                  isLight={isLight}
                  activePart={activePart}
                  selectedChar={selectedChar}
                  unitsPerEm={unitsPerEm}
                  companionGhostPath={companionGhostPath}
                  previewGroups={previewGroups}
                  insertMode={insertMode}
                  setInsertMode={setInsertMode}
                  insertPlacement={insertPlacement}
                  setInsertPlacement={setInsertPlacement}
                  handleInsertToGlyph={handleInsertToGlyph}
                  selectedBatchChars={selectedBatchChars}
                  setSelectedBatchChars={setSelectedBatchChars}
                  batchCharsInput={batchCharsInput}
                  setBatchCharsInput={setBatchCharsInput}
                  handleBatchInsertToGlyphs={handleBatchInsertToGlyphs}
                  matchingDbEntry={matchingDbEntry}
                  batchTargetCount={batchTargetCount}
                  notify={notify}
                  linkAsComponent={linkAsComponent}
                  setLinkAsComponent={setLinkAsComponent}
                />
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-stone-400 space-y-2">
              <Shapes className="w-8 h-8 text-stone-300 dark:text-stone-700" />
              <p>左側のライブラリからパーツを選択するか、新規パーツを作成してください</p>
            </div>
          )}
        </div>
      )}
    </>
  );
});
RadicalRightSidebar.displayName = 'RadicalRightSidebar';
