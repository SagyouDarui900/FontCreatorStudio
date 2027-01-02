import React, { useEffect, useRef, useState } from 'react';
import { Layers, Package, X } from 'lucide-react';
import { FontProject, GlyphData, PathContour } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { adjustContoursWeight, getContoursBoundingBox } from '../../utils/path';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { cloneContours } from '../../utils/customParts';
import {
  compileTtcDetailed,
  formatFontCompileError,
  sanitizeFontFilenamePart,
  DEFAULT_UPM,
  resolveBaselineY,
  TtcBuildStats,
} from '../../utils/font';
import {
  FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import { downloadBlob } from '../../utils/download';

interface TtcFaceOption {
  id: 'light' | 'regular' | 'medium' | 'bold' | 'italic';
  label: string;
  styleName: string;
  usWeightClass: number;
  weightDelta: number;
  italicDeg: number;
}

const TTC_FACE_OPTIONS: TtcFaceOption[] = [
  { id: 'light', label: 'Light (300)', styleName: 'Light', usWeightClass: 300, weightDelta: -22, italicDeg: 0 },
  { id: 'regular', label: 'Regular (400)', styleName: 'Regular', usWeightClass: 400, weightDelta: 0, italicDeg: 0 },
  { id: 'medium', label: 'Medium (500)', styleName: 'Medium', usWeightClass: 500, weightDelta: 22, italicDeg: 0 },
  { id: 'bold', label: 'Bold (700)', styleName: 'Bold', usWeightClass: 700, weightDelta: 68, italicDeg: 0 },
  { id: 'italic', label: 'Italic (-12°)', styleName: 'Italic', usWeightClass: 400, weightDelta: 0, italicDeg: -12 },
];

function applyItalicShear(contours: PathContour[], slantDeg: number, baselineY: number): PathContour[] {
  const shear = Math.tan((-slantDeg * Math.PI) / 180);
  const shiftPt = (x: number, y: number) => ({
    x: Math.round(x + (baselineY - y) * shear),
    y,
  });
  return contours.map((c) => ({
    ...c,
    nodes: c.nodes.map((n) => {
      const p = shiftPt(n.x, n.y);
      const hi = n.handleIn ? shiftPt(n.handleIn.x, n.handleIn.y) : null;
      const ho = n.handleOut ? shiftPt(n.handleOut.x, n.handleOut.y) : null;
      return {
        ...n,
        x: p.x,
        y: p.y,
        handleIn: hi,
        handleOut: ho,
      };
    }),
  }));
}

function buildFaceVariantProject(project: FontProject, face: TtcFaceOption): FontProject {
  if (face.weightDelta === 0 && face.italicDeg === 0) {
    return {
      ...project,
      metadata: {
        ...project.metadata,
        styleName: face.styleName,
        usWeightClass: face.usWeightClass,
      },
    };
  }
  const upm = project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0 ? project.metadata.unitsPerEm : DEFAULT_UPM;
  const emScale = upm / 1000;
  const baselineY = resolveBaselineY(project.metadata?.ascender, upm);
  const deltaUnits = face.weightDelta * emScale;

  const transformVariantGlyph = (g: GlyphData): GlyphData => {
    const baseContours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
    if (baseContours.length === 0) {
      return { ...g };
    }
    let nextContours =
      face.weightDelta !== 0
        ? adjustContoursWeight(baseContours, deltaUnits)
        : cloneContours(baseContours);
    if (face.italicDeg !== 0) {
      nextContours = applyItalicShear(nextContours, face.italicDeg, baselineY);
    }
    const bbox = getContoursBoundingBox(nextContours);
    return {
      ...g,
      contours: nextContours,
      pixelData: undefined,
      vectorContoursBackup: undefined,
      ...(face.weightDelta !== 0 || face.italicDeg !== 0 ? { componentRefs: undefined } : {}),
      lsb: Number.isFinite(bbox.minX) && bbox.width > 0 ? Math.round(bbox.minX) : g.lsb,
    };
  };

  const glyphs: Record<number, GlyphData> = {};
  for (const [k, raw] of Object.entries(project.glyphs || {})) {
    const g = raw as GlyphData;
    if (!g) continue;
    glyphs[Number(k)] = transformVariantGlyph(g);
  }

  let ivsVariants = project.ivsVariants;
  if (project.ivsVariants) {
    ivsVariants = {};
    for (const [k, variant] of Object.entries(project.ivsVariants)) {
      if (!variant?.glyph) {
        if (variant) ivsVariants[k] = { ...variant };
        continue;
      }
      ivsVariants[k] = {
        ...variant,
        glyph: transformVariantGlyph(variant.glyph),
      };
    }
  }

  let internalGlyphs = project.internalGlyphs;
  if (project.internalGlyphs) {
    internalGlyphs = {};
    for (const [k, raw] of Object.entries(project.internalGlyphs)) {
      if (!raw) continue;
      internalGlyphs[k] = transformVariantGlyph(raw);
    }
  }

  return {
    ...project,
    metadata: {
      ...project.metadata,
      styleName: face.styleName,
      usWeightClass: face.usWeightClass,
      ...(face.italicDeg !== 0 ? { italicAngle: face.italicDeg } : {}),
    },
    glyphs,
    ...(ivsVariants !== undefined ? { ivsVariants } : {}),
    ...(internalGlyphs !== undefined ? { internalGlyphs } : {}),
  };
}

export interface TtcExportCardProps {
  project: FontProject;
  themeClasses: ThemeClasses;
  disabled: boolean;
  scaleFactor?: number;
  mergeOverlaps: boolean;
  balanceSideBearings: boolean;
  ttfTolerance?: number;
  includeLegacyKern?: boolean;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const TtcExportCard: React.FC<TtcExportCardProps> = ({
  project,
  themeClasses,
  disabled,
  scaleFactor = 1.0,
  mergeOverlaps,
  balanceSideBearings,
  ttfTolerance,
  includeLegacyKern,
  onShowToast,
}) => {
  const [selectedFaces, setSelectedFaces] = useState<Record<TtcFaceOption['id'], boolean>>({
    light: false,
    regular: true,
    medium: false,
    bold: true,
    italic: false,
  });
  const [ttcOutlineFormat, setTtcOutlineFormat] = useState<'ttf' | 'otf'>('ttf');
  const [isExportingTtc, setIsExportingTtc] = useState(false);
  const [ttcProgress, setTtcProgress] = useState<FontWorkerProgress | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [lastStats, setLastStats] = useState<{
    faceCount: number;
    deduplicatedTables: number;
    savedBytes: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const chosenFaces = TTC_FACE_OPTIONS.filter((f) => selectedFaces[f.id]);

  const handleCancelTtc = () => {
    abortControllerRef.current?.abort();
  };

  const handleExportTtc = async () => {
    if (chosenFaces.length === 0 || isExportingTtc || disabled) return;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsExportingTtc(true);
    setTtcProgress({ percent: 0, stage: 'TTCコレクションの準備中...' });
    try {
      const variants = chosenFaces.map((f) => buildFaceVariantProject(project, f));
      const ttcOptions = {
        format: ttcOutlineFormat,
        scaleFactor,
        mergeOverlaps,
        balanceSideBearings,
        ...(ttfTolerance !== undefined ? { ttfTolerance } : {}),
        ...(includeLegacyKern !== undefined ? { includeLegacyKern } : {}),
      };
      let res: TtcBuildStats;
      if (isWebWorkerSupported()) {
        res = await runFontWorkerTask(
          'compileTtc',
          {
            projects: variants,
            options: ttcOptions,
          },
          {
            signal: controller.signal,
            onProgress: (p) => setTtcProgress(p),
          }
        );
      } else {
        res = await compileTtcDetailed(variants, {
          ...ttcOptions,
          onProgress: (p) => setTtcProgress(p),
        });
      }
      const safeFamily = sanitizeFontFilenamePart(project.metadata?.familyName, 'CustomFont');
      downloadBlob(new Blob([res.buffer], { type: 'font/collection' }), `${safeFamily}.ttc`);
      setLastStats({
        faceCount: res.faceCount,
        deduplicatedTables: res.deduplicatedTables,
        savedBytes: res.savedBytes,
      });
      onShowToast?.(
        `TTCコレクション (${res.faceCount}書体・重複テーブル ${res.deduplicatedTables}件共有 / ${Math.round(res.savedBytes / 1024)}KB削減) を出力しました`,
        'success'
      );
    } catch (err) {
      if (err instanceof WorkerCancelledError) {
        onShowToast?.('TTCコレクションの出力を中断しました', 'info');
        return;
      }
      onShowToast?.(`TTCコレクション出力に失敗しました: ${formatFontCompileError(err)}`, 'error');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsExportingTtc(false);
      setTtcProgress(null);
    }
  };

  return (
    <div className={`p-3 rounded-xl border space-y-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start space-x-2.5 min-w-0">
          <Layers className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
          <div className="min-w-0">
            <div className="text-xs font-bold">コレクション (.ttc) 一括書き出し</div>
            <div className={`text-[11px] leading-relaxed jp-wrap ${themeClasses.textMuted}`}>
              複数書体を共通テーブル重複排除して 1 本の .ttc にまとめます
            </div>
          </div>
        </div>
        <div className="inline-flex rounded-lg border overflow-hidden shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setTtcOutlineFormat('ttf')}
            className={`px-2 py-0.5 text-[10px] font-mono font-bold cursor-pointer ${
              ttcOutlineFormat === 'ttf' ? themeClasses.accentBadge : `${themeClasses.cardBg} ${themeClasses.textMuted}`
            }`}
          >
            TTFベース
          </button>
          <button
            type="button"
            onClick={() => setTtcOutlineFormat('otf')}
            className={`px-2 py-0.5 text-[10px] font-mono font-bold border-l cursor-pointer ${themeClasses.border} ${
              ttcOutlineFormat === 'otf' ? themeClasses.accentBadge : `${themeClasses.cardBg} ${themeClasses.textMuted}`
            }`}
          >
            OTFベース
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TTC_FACE_OPTIONS.map((f) => {
          const checked = selectedFaces[f.id];
          return (
            <label
              key={f.id}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer select-none ${
                checked ? themeClasses.accentBadge : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setSelectedFaces((prev) => ({ ...prev, [f.id]: e.target.checked }))}
                className="rounded w-3.5 h-3.5"
              />
              <span>{f.label}</span>
            </label>
          );
        })}
      </div>

      {isExportingTtc && ttcProgress && (
        <div
          className={`p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${themeClasses.cardBg} ${themeClasses.border}`}
          role="status"
          aria-live="polite"
        >
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between font-mono gap-2">
              <span className="font-bold truncate">{ttcProgress.stage}</span>
              <span className="shrink-0 tabular-nums">{ttcProgress.percent}%</span>
            </div>
            <div className="w-full h-1 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
              <div
                className="h-full bg-[var(--fcs-selection-color)] transition-[width] duration-150"
                style={{ width: `${Math.max(0, Math.min(100, ttcProgress.percent))}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancelTtc}
            className={`px-2 py-1 rounded-md border text-[10.5px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} text-rose-500`}
          >
            <X className="w-3 h-3" />
            <span>中断</span>
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
          {lastStats
            ? `前回出力: ${lastStats.faceCount}書体 / 共有テーブル ${lastStats.deduplicatedTables}個 (${Math.round(lastStats.savedBytes / 1024)}KB節約)`
            : `選択中: ${chosenFaces.length} 書体（倍率 ${Math.round(scaleFactor * 100)}%）`}
        </span>
        <button
          type="button"
          disabled={disabled || isExportingTtc || chosenFaces.length === 0}
          onClick={handleExportTtc}
          className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
        >
          <Package className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <span>{isExportingTtc ? `TTC生成中 (${ttcProgress?.percent ?? 0}%)...` : `TTCコレクション (.ttc) 出力 (${chosenFaces.length})`}</span>
        </button>
      </div>
    </div>
  );
};
