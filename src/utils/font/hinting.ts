export {
  analyzeProjectHinting,
  DEFAULT_GASP_TABLE,
  extractContoursStemBands,
  extractOpenTypePathStemBands,
  resolveHintSettingsForProject,
  type AnalyzedHintProfile,
  type AnalyzeHintingOptions,
  type GlyphStemHintProfile,
  type StemBand,
} from './hintingAnalysis';

export {
  injectCffHintingIntoOtfBuffer,
  type CffHintInjectionOptions,
} from './hintingCff';

export {
  buildCvtTableBytes,
  buildGaspTableBytes,
  buildPrepTableBytes,
  generateSimpleGlyphHintInstructions,
} from './hintingTrueType';
