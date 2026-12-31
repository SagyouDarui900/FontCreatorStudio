import React from 'react';
import { GlyphColorLabel, GlyphStatus } from '../../types';
import { GridDensity } from './types';
import { ThemeClasses, getThemeClasses } from '../../utils/theme';
import { useModalContext } from '../../contexts/ModalContext';
import { GlyphGridHeaderControls } from './GlyphGridHeaderControls';
import { GlyphGridFilterBar } from './GlyphGridFilterBar';

export interface GlyphGridToolbarProps {
  themeClasses?: ThemeClasses;
  charListLength?: number;
  validPage: number;
  totalPages: number;
  effectiveIsOverlay?: boolean;
  sidebarWidth: number;
  setSidebarWidth?: (w: number) => void;
  gridDensity: GridDensity;
  setGridDensity: (d: GridDensity) => void;
  isSearchHeaderExpanded: boolean;
  setIsSearchHeaderExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  onClose?: () => void;
  isLight: boolean;
  categoryDropdownRef: React.RefObject<HTMLDivElement | null>;
  isCategoryDropdownOpen: boolean;
  setIsCategoryDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activeCategoryDisplayName: string;
  categoryGroups: Array<{ groupName: string; items: Array<{ id: string; name: string; count: string }> }>;
  activeCategoryId: string;
  setActiveCategoryId: (id: string) => void;
  quickCategoryTabs: Array<{ id: string; label: string }>;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  handleAddCustomChar: (e: React.FormEvent) => void;
  customCharInput: string;
  setCustomCharInput: (val: string) => void;
  activeCategoryName: string;
  categoryStats: { completed: number; total: number; percent: number };
  isFilterExpanded: boolean;
  setIsFilterExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  statusFilter: 'all' | 'completed' | 'pending';
  setStatusFilter: (f: 'all' | 'completed' | 'pending') => void;
  workflowStatusFilter?: 'all' | GlyphStatus;
  setWorkflowStatusFilter?: (f: 'all' | GlyphStatus) => void;
  colorLabelFilter?: 'all' | GlyphColorLabel;
  setColorLabelFilter?: (f: 'all' | GlyphColorLabel) => void;
  tagFilter?: string;
  setTagFilter?: (tag: string) => void;
  availableTags?: Array<{ tag: string; count: number }>;
  workflowStatusCounts?: Record<GlyphStatus, number>;
  rawCategoryListLength: number;
  onOpenGlyphSynthesisModal?: () => void;
  onOpenKerningModal?: () => void;
  onOpenQualityModal?: () => void;
}

export const GlyphGridToolbar: React.FC<GlyphGridToolbarProps> = React.memo(({
  themeClasses: propThemeClasses,
  validPage,
  totalPages,
  sidebarWidth,
  gridDensity,
  setGridDensity,
  isSearchHeaderExpanded,
  setIsSearchHeaderExpanded,
  isLight,
  categoryDropdownRef,
  isCategoryDropdownOpen,
  setIsCategoryDropdownOpen,
  activeCategoryDisplayName,
  categoryGroups,
  activeCategoryId,
  setActiveCategoryId,
  quickCategoryTabs,
  searchQuery,
  setSearchQuery,
  setCurrentPage,
  handleAddCustomChar,
  customCharInput,
  setCustomCharInput,
  activeCategoryName,
  categoryStats,
  isFilterExpanded,
  setIsFilterExpanded,
  statusFilter,
  setStatusFilter,
  workflowStatusFilter = 'all',
  setWorkflowStatusFilter,
  colorLabelFilter = 'all',
  setColorLabelFilter,
  tagFilter = 'all',
  setTagFilter,
  availableTags,
  workflowStatusCounts,
  rawCategoryListLength,
  onOpenGlyphSynthesisModal,
  onOpenKerningModal,
  onOpenQualityModal,
}) => {
  const themeClasses = propThemeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');
  const { openModal } = useModalContext();

  return (
    <>
      <GlyphGridHeaderControls
        themeClasses={themeClasses}
        sidebarWidth={sidebarWidth}
        gridDensity={gridDensity}
        setGridDensity={setGridDensity}
        isSearchHeaderExpanded={isSearchHeaderExpanded}
        setIsSearchHeaderExpanded={setIsSearchHeaderExpanded}
        categoryDropdownRef={categoryDropdownRef}
        isCategoryDropdownOpen={isCategoryDropdownOpen}
        setIsCategoryDropdownOpen={setIsCategoryDropdownOpen}
        activeCategoryDisplayName={activeCategoryDisplayName}
        categoryGroups={categoryGroups}
        activeCategoryId={activeCategoryId}
        setActiveCategoryId={setActiveCategoryId}
        quickCategoryTabs={quickCategoryTabs}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        setCurrentPage={setCurrentPage}
        handleAddCustomChar={handleAddCustomChar}
        customCharInput={customCharInput}
        setCustomCharInput={setCustomCharInput}
      />

      <GlyphGridFilterBar
        themeClasses={themeClasses}
        isLight={isLight}
        validPage={validPage}
        totalPages={totalPages}
        sidebarWidth={sidebarWidth}
        activeCategoryName={activeCategoryName}
        categoryStats={categoryStats}
        isFilterExpanded={isFilterExpanded}
        setIsFilterExpanded={setIsFilterExpanded}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        setCurrentPage={setCurrentPage}
        workflowStatusFilter={workflowStatusFilter}
        setWorkflowStatusFilter={setWorkflowStatusFilter}
        colorLabelFilter={colorLabelFilter}
        setColorLabelFilter={setColorLabelFilter}
        tagFilter={tagFilter}
        setTagFilter={setTagFilter}
        availableTags={availableTags}
        workflowStatusCounts={workflowStatusCounts}
        rawCategoryListLength={rawCategoryListLength}
        onOpenJisProgressModal={() => openModal('jisProgress')}
        onOpenGlyphSynthesisModal={onOpenGlyphSynthesisModal}
        onOpenKerningModal={onOpenKerningModal}
        onOpenQualityModal={onOpenQualityModal}
      />
    </>
  );
});
