import React from 'react';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import type { KangxiRadicalFullEntry } from '../../data/kangxi214Radicals';
import type { CustomPart, GlyphData, PartCategory, PathContour, RadicalPlacement } from '../../types';
import type { FontStyleOption } from '../../utils/radicalExtractor';
import type { ThemeClasses } from '../../utils/theme';
import {
  DrawerTab,
  RadicalsDensity,
  PresetRadicalsTab,
  FontExtractionTab,
  KangxiRadicalsTab,
  ShapePresetsTab,
  FromGlyphTab,
  CustomPartsTab,
} from './index';

interface RadicalsDrawerTabBodyProps {
  activeTab: DrawerTab;
  setActiveTab: (tab: DrawerTab) => void;
  isLight: boolean;
  themeClasses?: ThemeClasses;
  gridDensity: RadicalsDensity;
  selectedFontStyle: FontStyleOption;
  setSelectedFontStyle: React.Dispatch<React.SetStateAction<FontStyleOption>>;
  isFiltersExpanded: boolean;
  onToggleFiltersExpanded: () => void;
  presetSearch: string;
  setPresetSearch: (v: string) => void;
  categoryFilter: string;
  setCategoryFilter: (v: string) => void;
  filteredRadicals: typeof KANJI_RADICALS;
  onInsertPresetRadical: (radical: (typeof KANJI_RADICALS)[0]) => void;
  onImportAllPresetRadicals: () => void;
  onBatchInsertPresetRadical: (radical: (typeof KANJI_RADICALS)[0]) => void;
  extractChar: string;
  setExtractChar: (v: string) => void;
  extractFontFamily: string;
  setExtractFontFamily: (v: string) => void;
  extractWeight: number;
  setExtractWeight: (v: number) => void;
  extractRegion: 'full' | 'hen' | 'tsukuri' | 'kanmuri' | 'ashi';
  setExtractRegion: (v: 'full' | 'hen' | 'tsukuri' | 'kanmuri' | 'ashi') => void;
  extractSmoothing: number;
  setExtractSmoothing: (v: number) => void;
  isExtracting: boolean;
  extractedContours: PathContour[];
  placement: RadicalPlacement;
  onPerformExtraction: (charToExtract: string, regionToExtract: 'full' | 'hen' | 'tsukuri' | 'kanmuri' | 'ashi') => void;
  onInsertWithPlacement: (
    rawContours: PathContour[],
    partName?: string,
    defaultCategory?: string,
    linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string },
    options?: { sourceSpace?: 'studio' | 'project' }
  ) => void;
  onSaveContoursAsPart: (
    contoursToSave: PathContour[],
    defaultName: string,
    options?: { overwriteExisting?: boolean; category?: PartCategory }
  ) => void;
  kangxiSearch: string;
  setKangxiSearch: (v: string) => void;
  extractingKangxiNum: number | null;
  setExtractingKangxiNum: (v: number | null) => void;
  onBatchInsertKangxi: (item: KangxiRadicalFullEntry) => void;
  shapeCategoryFilter: string;
  setShapeCategoryFilter: (v: string) => void;
  availableGlyphs: GlyphData[];
  selectedChar: string;
  currentContours: PathContour[];
  allGlyphs: { [unicode: number]: GlyphData };
  customParts: CustomPart[];
  setCustomParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  showSaveInput: boolean;
  setShowSaveInput: (v: boolean) => void;
  createOnlyFrame: boolean;
  setCreateOnlyFrame: (v: boolean) => void;
  newPartName: string;
  setNewPartName: (v: string) => void;
  newPartCategory: PartCategory;
  setNewPartCategory: React.Dispatch<React.SetStateAction<PartCategory>>;
  handleCreateNameFrame: () => void;
  handleInsertCustomPart: (
    contours: PathContour[],
    name?: string,
    category?: string,
    linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string }
  ) => void;
  onBatchInsertCustomPart: (part: CustomPart) => void;
  showNotice: (msg: string) => void;
  baselineY: number;
  unitsPerEm?: number;
}

export const RadicalsDrawerTabBody: React.FC<RadicalsDrawerTabBodyProps> = ({
  activeTab,
  setActiveTab,
  isLight,
  themeClasses,
  gridDensity,
  selectedFontStyle,
  setSelectedFontStyle,
  isFiltersExpanded,
  onToggleFiltersExpanded,
  presetSearch,
  setPresetSearch,
  categoryFilter,
  setCategoryFilter,
  filteredRadicals,
  onInsertPresetRadical,
  onImportAllPresetRadicals,
  onBatchInsertPresetRadical,
  extractChar,
  setExtractChar,
  extractFontFamily,
  setExtractFontFamily,
  extractWeight,
  setExtractWeight,
  extractRegion,
  setExtractRegion,
  extractSmoothing,
  setExtractSmoothing,
  isExtracting,
  extractedContours,
  placement,
  onPerformExtraction,
  onInsertWithPlacement,
  onSaveContoursAsPart,
  kangxiSearch,
  setKangxiSearch,
  extractingKangxiNum,
  setExtractingKangxiNum,
  onBatchInsertKangxi,
  shapeCategoryFilter,
  setShapeCategoryFilter,
  availableGlyphs,
  selectedChar,
  currentContours,
  allGlyphs,
  customParts,
  setCustomParts,
  showSaveInput,
  setShowSaveInput,
  createOnlyFrame,
  setCreateOnlyFrame,
  newPartName,
  setNewPartName,
  newPartCategory,
  setNewPartCategory,
  handleCreateNameFrame,
  handleInsertCustomPart,
  onBatchInsertCustomPart,
  showNotice,
  baselineY,
  unitsPerEm,
}) => (
  <>
    {/* TAB 1: PRESET RADICALS */}
    {activeTab === 'preset' && (
      <PresetRadicalsTab
        isLight={isLight}
        presetSearch={presetSearch}
        setPresetSearch={setPresetSearch}
        categoryFilter={categoryFilter}
        setCategoryFilter={setCategoryFilter}
        filteredRadicals={filteredRadicals}
        selectedFontStyle={selectedFontStyle}
        gridDensity={gridDensity}
        isFiltersExpanded={isFiltersExpanded}
        onToggleFiltersExpanded={onToggleFiltersExpanded}
        onInsertPresetRadical={onInsertPresetRadical}
        onImportAllPresetRadicals={onImportAllPresetRadicals}
        onBatchInsertPresetRadical={onBatchInsertPresetRadical}
      />
    )}

    {/* TAB 2: FONT EXTRACTOR */}
    {activeTab === 'extract' && (
      <FontExtractionTab
        isLight={isLight}
        extractChar={extractChar}
        setExtractChar={setExtractChar}
        extractFontFamily={extractFontFamily}
        setExtractFontFamily={setExtractFontFamily}
        extractWeight={extractWeight}
        setExtractWeight={setExtractWeight}
        extractRegion={extractRegion}
        setExtractRegion={setExtractRegion}
        extractSmoothing={extractSmoothing}
        setExtractSmoothing={setExtractSmoothing}
        isExtracting={isExtracting}
        extractedContours={extractedContours}
        placement={placement}
        categoryFilter={categoryFilter}
        setSelectedFontStyle={setSelectedFontStyle}
        onPerformExtraction={onPerformExtraction}
        onInsertWithPlacement={onInsertWithPlacement}
        onSaveContoursAsPart={onSaveContoursAsPart}
        baselineY={baselineY}
        unitsPerEm={unitsPerEm}
      />
    )}

    {/* TAB 3: KANGXI 214 RADICALS CATALOG */}
    {activeTab === 'kangxi' && (
      <KangxiRadicalsTab
        isLight={isLight}
        kangxiSearch={kangxiSearch}
        setKangxiSearch={setKangxiSearch}
        selectedFontStyle={selectedFontStyle}
        gridDensity={gridDensity}
        isFiltersExpanded={isFiltersExpanded}
        onToggleFiltersExpanded={onToggleFiltersExpanded}
        extractingKangxiNum={extractingKangxiNum}
        setExtractingKangxiNum={setExtractingKangxiNum}
        onInsertWithPlacement={onInsertWithPlacement}
        onBatchInsertKangxi={onBatchInsertKangxi}
        setExtractChar={setExtractChar}
        setActiveTab={setActiveTab}
        showNotice={showNotice}
        baselineY={baselineY}
        unitsPerEm={unitsPerEm}
      />
    )}

    {/* TAB 4: GEOMETRIC SHAPES */}
    {activeTab === 'shapes' && (
      <ShapePresetsTab
        isLight={isLight}
        shapeCategoryFilter={shapeCategoryFilter}
        setShapeCategoryFilter={setShapeCategoryFilter}
        gridDensity={gridDensity}
        onInsertWithPlacement={onInsertWithPlacement}
        unitsPerEm={unitsPerEm}
      />
    )}

    {/* TAB 5: SYNTHESIZE FROM EXISTING GLYPHS */}
    {activeTab === 'from_glyph' && (
      <FromGlyphTab
        isLight={isLight}
        availableGlyphs={availableGlyphs}
        gridDensity={gridDensity}
        onInsertWithPlacement={onInsertWithPlacement}
        unitsPerEm={unitsPerEm}
      />
    )}

    {/* TAB 6: CUSTOM PARTS */}
    {activeTab === 'custom' && (
      <CustomPartsTab
        isLight={isLight}
        themeClasses={themeClasses}
        gridDensity={gridDensity}
        showSaveInput={showSaveInput}
        setShowSaveInput={setShowSaveInput}
        createOnlyFrame={createOnlyFrame}
        setCreateOnlyFrame={setCreateOnlyFrame}
        newPartName={newPartName}
        setNewPartName={setNewPartName}
        newPartCategory={newPartCategory}
        setNewPartCategory={setNewPartCategory}
        selectedChar={selectedChar}
        currentContours={currentContours}
        customParts={customParts}
        setCustomParts={setCustomParts}
        handleCreateNameFrame={handleCreateNameFrame}
        handleSaveContoursAsPart={onSaveContoursAsPart}
        handleInsertWithPlacement={handleInsertCustomPart}
        onBatchInsertCustomPart={onBatchInsertCustomPart}
        allGlyphs={allGlyphs}
        unitsPerEm={unitsPerEm}
        showNotice={showNotice}
      />
    )}
  </>
);
