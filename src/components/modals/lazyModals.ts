import { lazyWithRetry } from '../../utils/lazyWithRetry';

export const TestPreviewModal = lazyWithRetry(() =>
  import('../testpreview').then((module) => ({ default: module.TestPreviewModal }))
);
export const SvgVectorizerModal = lazyWithRetry(() =>
  import('../SvgVectorizerModal').then((module) => ({ default: module.SvgVectorizerModal }))
);
export const FontQualityModal = lazyWithRetry(() =>
  import('../quality').then((module) => ({ default: module.FontQualityModal }))
);
export const WeightInterpolationModal = lazyWithRetry(() =>
  import('../WeightInterpolationModal').then((module) => ({ default: module.WeightInterpolationModal }))
);
export const GlyphCompareModal = lazyWithRetry(() =>
  import('../GlyphCompareModal').then((module) => ({ default: module.GlyphCompareModal }))
);
export const PixelFontStudioModal = lazyWithRetry(() =>
  import('../pixelfont').then((module) => ({ default: module.PixelFontStudioModal }))
);
export const MojikumiStudioModal = lazyWithRetry(() =>
  import('../MojikumiStudioModal').then((module) => ({ default: module.MojikumiStudioModal }))
);
export const FontInfoModal = lazyWithRetry(() =>
  import('../FontInfoModal').then((module) => ({ default: module.FontInfoModal }))
);
export const TraceSettingsModal = lazyWithRetry(() =>
  import('../TraceSettingsModal').then((module) => ({ default: module.TraceSettingsModal }))
);
export const BatchNormalizeModal = lazyWithRetry(() =>
  import('../BatchNormalizeModal').then((module) => ({ default: module.BatchNormalizeModal }))
);
export const GlyphSynthesisModal = lazyWithRetry(() =>
  import('../GlyphSynthesisModal').then((module) => ({ default: module.GlyphSynthesisModal }))
);
export const KerningModal = lazyWithRetry(() =>
  import('../KerningModal').then((module) => ({ default: module.KerningModal }))
);
export const StorageManagerModal = lazyWithRetry(() =>
  import('../StorageManagerModal').then((module) => ({ default: module.StorageManagerModal }))
);
export const PenPresetsModal = lazyWithRetry(() =>
  import('../penpresets').then((module) => ({ default: module.PenPresetsModal }))
);
export const ShortcutsHelpModal = lazyWithRetry(() =>
  import('../ShortcutsHelpModal').then((module) => ({ default: module.ShortcutsHelpModal }))
);
export const ExportModal = lazyWithRetry(() =>
  import('../ExportModal').then((module) => ({ default: module.ExportModal }))
);
export const OpenTypeFeaturesModal = lazyWithRetry(() =>
  import('../OpenTypeFeaturesModal').then((module) => ({ default: module.OpenTypeFeaturesModal }))
);
export const GridFittingModal = lazyWithRetry(() =>
  import('../GridFittingModal').then((module) => ({ default: module.GridFittingModal }))
);
export const JisProgressDashboardModal = lazyWithRetry(() =>
  import('../progress/JisProgressDashboardModal').then((module) => ({ default: module.JisProgressDashboardModal }))
);
export const IvsVariantManagerModal = lazyWithRetry(() =>
  import('../ivs/IvsVariantManagerModal').then((module) => ({ default: module.IvsVariantManagerModal }))
);
export const RadicalStudioModal = lazyWithRetry(() =>
  import('../RadicalStudioModal').then((module) => ({ default: module.RadicalStudioModal }))
);
export const PreferencesModal = lazyWithRetry(() =>
  import('../PreferencesModal').then((module) => ({ default: module.PreferencesModal }))
);
export const MetricsWindowModal = lazyWithRetry(() =>
  import('../MetricsWindowModal').then((module) => ({ default: module.MetricsWindowModal }))
);
export const HandwritingSheetModal = lazyWithRetry(() =>
  import('../HandwritingSheetModal').then((module) => ({ default: module.HandwritingSheetModal }))
);
export const InkDensityModal = lazyWithRetry(() =>
  import('../InkDensityModal').then((module) => ({ default: module.InkDensityModal }))
);
export const FontMergeModal = lazyWithRetry(() =>
  import('../FontMergeModal').then((module) => ({ default: module.FontMergeModal }))
);
