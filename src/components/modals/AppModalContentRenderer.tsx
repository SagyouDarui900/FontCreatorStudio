import React from 'react';
import type { ModalId } from '../../contexts/ModalContext';
import type { TestPreviewPersistedState } from '../testpreview/persistedState';
import type { MojikumiPersistedState } from '../mojikumi/persistedState';
import type { GlyphSynthesisPersistedState } from '../glyphSynthesis/types';
import type { BatchNormalizePersistedState } from '../batch/types';
import type { GridFittingPersistedState } from '../gridFitting/types';
import type { AppModalsHostProps } from './AppModalsHost';
import type { ExportModalSettingsState } from './useExportModalSettings';
import { renderCoreModalContent } from './AppModalCoreRenderers';
import { renderToolModalContent } from './AppModalToolRenderers';

export interface CompareTargetOverride {
  unicode?: number;
  char?: string;
  ivsKey?: string;
}

export interface AppModalContentRendererContext {
  hostProps: AppModalsHostProps;
  openModal: (id: ModalId) => void;
  closeModalById: (id: ModalId) => void;
  closeAllModals: () => void;
  exportSettings: ExportModalSettingsState;
  testPreviewPersisted: TestPreviewPersistedState;
  setTestPreviewPersisted: React.Dispatch<React.SetStateAction<TestPreviewPersistedState>>;
  mojikumiPersisted: MojikumiPersistedState;
  setMojikumiPersisted: React.Dispatch<React.SetStateAction<MojikumiPersistedState>>;
  glyphSynthesisPersisted: Partial<GlyphSynthesisPersistedState>;
  setGlyphSynthesisPersisted: React.Dispatch<React.SetStateAction<Partial<GlyphSynthesisPersistedState>>>;
  batchNormalizePersisted: Partial<BatchNormalizePersistedState>;
  setBatchNormalizePersisted: React.Dispatch<React.SetStateAction<Partial<BatchNormalizePersistedState>>>;
  gridFittingPersisted: GridFittingPersistedState | undefined;
  setGridFittingPersisted: React.Dispatch<React.SetStateAction<GridFittingPersistedState | undefined>>;
  metricsStaleNotice: boolean;
  handleMetricsChanged: (reason?: string) => void;
  handleClearMetricsStale: () => void;
  weightModalInitialTab: 'family' | 'master' | 'varfont' | undefined;
  setWeightModalInitialTab: React.Dispatch<React.SetStateAction<'family' | 'master' | 'varfont' | undefined>>;
  compareTargetOverride: CompareTargetOverride | null;
  setCompareTargetOverride: React.Dispatch<React.SetStateAction<CompareTargetOverride | null>>;
}

export function renderAppModalContent(
  modalId: ModalId,
  ctx: AppModalContentRendererContext
): React.ReactNode {
  const coreRendered = renderCoreModalContent(modalId, ctx);
  if (coreRendered !== undefined) {
    return coreRendered;
  }
  return renderToolModalContent(modalId, ctx);
}
