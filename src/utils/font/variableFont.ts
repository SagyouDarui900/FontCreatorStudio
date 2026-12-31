export {
  buildFvarTableBytes,
  buildGvarTableBytes,
  buildHvarTableBytes,
  buildMultiAxisGvarTableBytes,
  buildMultiAxisStatTableBytes,
  buildStatTableBytes,
  buildVvarTableBytes,
  type GvarGlyphDelta,
  type VariableAxisSpec,
  type VariableInstanceSpec,
} from './variableFontTables';

export { adjustVariableContoursWeightDensitySafe } from './variableFontHelpers';

export {
  compileVariableFontPrototype,
  type VariableFontPrototypeResult,
} from './variableFontPrototype';

export {
  analyzeMultiAxisCompatibility,
  compileMultiAxisVariableFont,
  type MultiAxisCompatibilityReport,
  type MultiAxisConfigItem,
  type MultiAxisVariableFontResult,
  type MultiAxisVariableOptions,
  type VariableAxisTag,
} from './variableFontMultiAxis';
