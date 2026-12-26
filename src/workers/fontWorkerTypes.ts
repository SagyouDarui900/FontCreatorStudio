import { FontProject, PathContour } from '../types';
import {
  CompileFontOptions,
  CompiledExportArtifactBuffer,
  ExportOutputFormat,
  FontSubsetMode,
  MultiAxisVariableFontResult,
  MultiAxisVariableOptions,
  TtcBuildStats,
  VariableFontPrototypeResult,
} from '../utils/font';
import { GlyphNormalizeConfig } from '../utils/path';
import type { StyleFilterConfig } from '../utils/path/styleFilters';
import {
  BatchExtremaOptimizationResult,
  BatchNodeOptimizationResult,
  BatchStrokeEqualizationResult,
  FontQualityReport,
  QualityCheckOptions,
  QualityIssue,
  QualityIssueType,
} from '../utils/quality/types';
import {
  DiagnosticScope,
  ProjectDiagnosticsReport,
} from '../utils/projectDiagnostics';
import {
  AutoKerningScanOptions,
  KerningScanCandidate,
} from '../utils/autoKerningScanner';
import { NodeOptimizationOptions } from '../utils/path/stroke_modules/nodeOptimization';
import {
  ExtremaOptimizationOptions,
  StrokeEqualizationOptions,
} from '../utils/pathUtils';

export interface FontWorkerProgress {
  percent: number;
  stage: string;
  current?: number;
  total?: number;
  label?: string;
}

export class WorkerCancelledError extends Error {
  constructor(message = '処理がキャンセルされました') {
    super(message);
    this.name = 'WorkerCancelledError';
  }
}

export type SerializableCompileOptions = Omit<CompileFontOptions, 'onProgress'>;

export interface CompileExportWorkerPayload {
  project: FontProject;
  format: ExportOutputFormat;
  options?: SerializableCompileOptions & {
    filenamePattern?: string;
    subsetMode?: FontSubsetMode;
    customText?: string;
    fallbackFormat?: 'otf' | 'ttf';
  };
}

export interface CompilePreviewWorkerPayload {
  project: FontProject;
  options?: SerializableCompileOptions;
}

export interface CompilePreviewWorkerResult {
  buffer: ArrayBuffer;
  warnings: string[];
}

export interface WeightPresetExportSpec {
  name: string;
  delta: number;
  usWeightClass: number;
}

export interface WeightFamilyZipWorkerPayload {
  project: FontProject;
  presets: WeightPresetExportSpec[];
  zipExportFormat: 'otf' | 'ttf';
  zipMergeOverlaps: boolean;
  zipBalanceSideBearings: boolean;
  adjustAdvanceWidth: boolean;
  includePixelGlyphs?: boolean;
  emScale: number;
  upm: number;
}

export interface WeightFamilyZipWorkerResult {
  zipBuffer: ArrayBuffer;
  filename: string;
  warnings: string[];
}

export interface BatchNormalizeWorkerPayload {
  project: FontProject;
  targetUnicodes: number[];
  targetIvsKeys: string[];
  baseConfig: Omit<
    GlyphNormalizeConfig,
    'unicode' | 'appliedRotateDeg' | 'appliedSlantDeg' | 'appliedScaleFactorX' | 'appliedScaleFactorY'
  >;
  appliedByKey: Record<
    string,
    {
      rotateDeg?: number;
      slantDeg?: number;
      scaleFactorX?: number;
      scaleFactorY?: number;
    }
  >;
  styleFilterConfig?: Partial<StyleFilterConfig>;
}

export interface BatchNormalizeWorkerResult {
  normalizedGlyphs: Array<{
    unicode: number;
    contours: PathContour[];
    advanceWidth?: number;
    lsb?: number;
  }>;
  normalizedIvs: Array<{
    ivsKey: string;
    contours: PathContour[];
    advanceWidth?: number;
    lsb?: number;
  }>;
}

export interface QualityCheckWorkerPayload {
  project: FontProject;
  options?: QualityCheckOptions;
}

export interface ProjectDiagnosticsWorkerPayload {
  project: FontProject;
  scope: DiagnosticScope;
  includeCompletedInItems?: boolean;
}

export interface QualityBatchFixWorkerPayload {
  project: FontProject;
  issues: QualityIssue[];
  type?: QualityIssueType;
}

export interface QualityBatchFixWorkerResult {
  updatedProject: FontProject;
  fixedCount: number;
  lockedSkippedCount: number;
  pixelSkippedCount: number;
}

export interface QualityBatchOptimizeNodesWorkerPayload {
  project: FontProject;
  targetUnicodes?: number[];
  options?: NodeOptimizationOptions;
  targetIvsKeys?: string[];
}

export interface QualityBatchEqualizeStrokesWorkerPayload {
  project: FontProject;
  targetUnicodes?: number[];
  options?: StrokeEqualizationOptions;
  targetIvsKeys?: string[];
}

export interface QualityBatchOptimizeExtremaWorkerPayload {
  project: FontProject;
  targetUnicodes?: number[];
  options?: ExtremaOptimizationOptions;
  targetIvsKeys?: string[];
}

export interface ScanAutoKerningWorkerPayload {
  glyphs: FontProject['glyphs'];
  unitsPerEm: number;
  effectiveKerningEntries: Array<[string, number]>;
  registeredPairKeys?: Record<string, number>;
  options?: AutoKerningScanOptions;
}

export interface CompileTtcWorkerPayload {
  projects: FontProject[];
  options?: {
    format?: 'ttf' | 'otf';
    scaleFactor?: number;
    mergeOverlaps?: boolean;
    balanceSideBearings?: boolean;
    ttfTolerance?: number;
    includeLegacyKern?: boolean;
  };
}

export interface CompileVariableFontPrototypeWorkerPayload {
  project: FontProject;
  options?: {
    boldWeightDelta?: number;
    maxWeight?: number;
    defaultWeight?: number;
    minWeight?: number;
  };
}

export interface CompileMultiAxisVariableFontWorkerPayload {
  project: FontProject;
  options: MultiAxisVariableOptions;
}

export type FontWorkerRequest =
  | { id: string; kind: 'compileExport'; payload: CompileExportWorkerPayload }
  | { id: string; kind: 'compilePreview'; payload: CompilePreviewWorkerPayload }
  | { id: string; kind: 'compileTtc'; payload: CompileTtcWorkerPayload }
  | { id: string; kind: 'compileVariableFontPrototype'; payload: CompileVariableFontPrototypeWorkerPayload }
  | { id: string; kind: 'compileMultiAxisVariableFont'; payload: CompileMultiAxisVariableFontWorkerPayload }
  | { id: string; kind: 'weightFamilyZip'; payload: WeightFamilyZipWorkerPayload }
  | { id: string; kind: 'batchNormalize'; payload: BatchNormalizeWorkerPayload }
  | { id: string; kind: 'qualityCheck'; payload: QualityCheckWorkerPayload }
  | { id: string; kind: 'projectDiagnostics'; payload: ProjectDiagnosticsWorkerPayload }
  | { id: string; kind: 'qualityBatchFix'; payload: QualityBatchFixWorkerPayload }
  | { id: string; kind: 'qualityBatchOptimizeNodes'; payload: QualityBatchOptimizeNodesWorkerPayload }
  | { id: string; kind: 'qualityBatchEqualizeStrokes'; payload: QualityBatchEqualizeStrokesWorkerPayload }
  | { id: string; kind: 'qualityBatchOptimizeExtrema'; payload: QualityBatchOptimizeExtremaWorkerPayload }
  | { id: string; kind: 'scanAutoKerning'; payload: ScanAutoKerningWorkerPayload };

export type FontWorkerResultMap = {
  compileExport: CompiledExportArtifactBuffer;
  compilePreview: CompilePreviewWorkerResult;
  compileTtc: TtcBuildStats;
  compileVariableFontPrototype: VariableFontPrototypeResult;
  compileMultiAxisVariableFont: MultiAxisVariableFontResult;
  weightFamilyZip: WeightFamilyZipWorkerResult;
  batchNormalize: BatchNormalizeWorkerResult;
  qualityCheck: FontQualityReport;
  projectDiagnostics: ProjectDiagnosticsReport;
  qualityBatchFix: QualityBatchFixWorkerResult;
  qualityBatchOptimizeNodes: BatchNodeOptimizationResult;
  qualityBatchEqualizeStrokes: BatchStrokeEqualizationResult;
  qualityBatchOptimizeExtrema: BatchExtremaOptimizationResult;
  scanAutoKerning: KerningScanCandidate[];
};

export type FontWorkerOutgoingMessage =
  | { id: string; type: 'progress'; progress: FontWorkerProgress }
  | { id: string; type: 'result'; result: FontWorkerResultMap[keyof FontWorkerResultMap] }
  | { id: string; type: 'error'; error: string };
