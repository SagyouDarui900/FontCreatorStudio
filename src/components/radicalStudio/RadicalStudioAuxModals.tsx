import React from 'react';
import type { CustomPart, GlyphData, PathContour } from '../../types';
import type { ThemeClasses, ThemeMode } from '../../utils/theme';
import { BundledFontsModal } from '../BundledFontsModal';
import { RadicalShortcutsHelpModal } from './RadicalShortcutsHelpModal';
import { RadicalExtractContoursModal } from './RadicalExtractContoursModal';
import { RadicalDeletePartDialog } from './RadicalStudioHeader';

interface RadicalStudioAuxModalsProps {
  showPenShortcutsHelp: boolean;
  onCloseShortcutsHelp: () => void;
  isLight: boolean;
  pendingDeletePart: CustomPart | null;
  deleteDialogRef: React.RefObject<HTMLDivElement | null>;
  themeClasses: ThemeClasses;
  cancelDeletePart: () => void;
  confirmDeletePart: () => void;
  showExtractModal: boolean;
  onCloseExtractModal: () => void;
  modifiedGlyphs: GlyphData[];
  onExtractFromGlyph: (glyph: GlyphData) => void;
  contoursToSvgPath: (contours: PathContour[]) => string;
  unitsPerEm?: number;
  isLicenseModalOpen: boolean;
  onCloseBundledFontsModal: () => void;
  theme: ThemeMode;
}

export const RadicalStudioAuxModals: React.FC<RadicalStudioAuxModalsProps> = ({
  showPenShortcutsHelp,
  onCloseShortcutsHelp,
  isLight,
  pendingDeletePart,
  deleteDialogRef,
  themeClasses,
  cancelDeletePart,
  confirmDeletePart,
  showExtractModal,
  onCloseExtractModal,
  modifiedGlyphs,
  onExtractFromGlyph,
  contoursToSvgPath,
  unitsPerEm,
  isLicenseModalOpen,
  onCloseBundledFontsModal,
  theme,
}) => (
  <>
    <RadicalShortcutsHelpModal
      isOpen={showPenShortcutsHelp}
      onClose={onCloseShortcutsHelp}
      isLight={isLight}
    />
    {pendingDeletePart && (
      <RadicalDeletePartDialog
        pendingDeletePart={pendingDeletePart}
        deleteDialogRef={deleteDialogRef}
        themeClasses={themeClasses}
        cancelDeletePart={cancelDeletePart}
        confirmDeletePart={confirmDeletePart}
      />
    )}
    <RadicalExtractContoursModal
      isOpen={showExtractModal}
      onClose={onCloseExtractModal}
      isLight={isLight}
      themeClasses={themeClasses}
      glyphs={modifiedGlyphs}
      onExtractFromGlyph={onExtractFromGlyph}
      contoursToSvgPath={contoursToSvgPath}
      unitsPerEm={unitsPerEm}
    />
    <BundledFontsModal
      isOpen={isLicenseModalOpen}
      onClose={onCloseBundledFontsModal}
      theme={theme}
    />
  </>
);
