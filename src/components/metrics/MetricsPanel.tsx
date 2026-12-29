import React, { useEffect, useState, useMemo } from 'react';
import { Sliders, X, Layers, Lock, Sparkles, Check, Link2, RefreshCw, Unlink2, ArrowUpRight } from 'lucide-react';
import { GlyphAnchor, GlyphColorLabel, GlyphComponentRef, GlyphData, GlyphStatus, PathContour, ThemeClasses } from '../../types';
import type { ReverseComponentReferenceEntry } from '../../utils/componentRefs';
import { GlyphWorkflowSection } from './GlyphWorkflowSection';
import { ComponentImpactModal } from './ComponentImpactModal';
import { PrecisionInspector } from '../precision/PrecisionInspector';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import {
  flipMultipleContoursH,
  flipMultipleContoursV,
  slantContours,
  scaleContours,
  centerContoursInBox,
  fitContoursToEmBox,
  getContoursBoundingBox,
  outlineOpenContour,
  createSmallKanaContours,
  simplifyGlyphContours,
  smoothAndFixTransformedContours,
  roundContoursCorners,
  transformContours,
} from '../../utils/path';
import {
  calculateOptimalSpacing,
  AutoSpacingPreset,
} from '../../utils/metricsHelper';
import {
  analyzeProjectWritingStyle,
  ExtractedFontStyleProfile,
} from '../../utils/font/styleProfiler';
import { ThemeMode, isLightTheme, getThemeClasses } from '../../utils/theme';
import { useViewportWidth } from '../../utils/viewportLayout';

import { NavigationSection } from './NavigationSection';
import { AdvanceWidthSection } from './AdvanceWidthSection';
import { AutoSpaceSection } from './AutoSpaceSection';
import { SimplifySection } from './SimplifySection';
import { TransformSection } from './TransformSection';
import { VerticalMetricsAnchorSection } from './VerticalMetricsAnchorSection';

export interface MetricsPanelProps {
  advanceWidth: number;
  lsb: number;
  onChangeAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  onChangeLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  contours: PathContour[];
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  /** Combined contours+lsb update in one setProject call. Optional: when absent, the two separate callbacks are used. */
  onChangeContoursAndLsb?: (
    contours: PathContour[],
    lsb: number,
    options?: { skipHistory?: boolean }
  ) => void;
  onCommitHistory: () => void;
  selectedChar: string;
  selectedUnicode: number;
  isOpen?: boolean;
  onClose?: () => void;
  theme: ThemeMode;
  isOverlay?: boolean;
  // Navigation Callbacks
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  onSelectPrevUncompletedGlyph?: () => void;
  onSelectNextUncompletedGlyph?: () => void;
  unitsPerEm?: number;
  // Feature Callbacks
  onAutoSpaceGlyph?: (preset: AutoSpacingPreset, options?: { marginScale?: number }) => void;
  onSimplifyGlyph?: (level: 'mild' | 'normal' | 'strong') => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  selectedContourIds?: string[];
  selectedNodeId?: string | null;
  selectedHandleType?: 'node' | 'handleIn' | 'handleOut' | null;
  isGlyphLocked?: boolean;
  projectGlyphs?: Record<number, GlyphData>;
  onApplyExtractedStyle?: (profile: ExtractedFontStyleProfile) => void;
  componentRefs?: GlyphComponentRef[];
  dependentComponentCount?: number;
  onPropagateComponentUpdates?: () => void;
  ascender?: number;
  defaultVertAdvance?: number;
  defaultVertOriginY?: number;
  vertAdvanceHeight?: number;
  vertTopSideBearing?: number;
  vertOriginY?: number;
  anchors?: GlyphAnchor[];
  onChangeVerticalMetrics?: (patch: {
    vertAdvanceHeight?: number;
    vertTopSideBearing?: number;
    vertOriginY?: number;
  }) => void;
  onChangeAnchors?: (anchors: GlyphAnchor[]) => void;
  status?: GlyphStatus;
  colorLabel?: GlyphColorLabel;
  notes?: string;
  tags?: string[];
  onChangeGlyphMeta?: (patch: {
    status?: GlyphStatus;
    colorLabel?: GlyphColorLabel | null;
    notes?: string;
    tags?: string[];
  }) => void;
  reverseComponentRefs?: ReverseComponentReferenceEntry[];
  allGlyphs?: Record<number, GlyphData>;
  allIvsVariants?: Record<string, import('../../types').IvsGlyphVariant>;
  onSelectGlyphByUnicode?: (unicode: number) => void;
  onDetachComponentRef?: (refId: string) => void;
  onResyncComponentRef?: (refId: string) => void;
}

export const MetricsPanel: React.FC<MetricsPanelProps> = React.memo(({
  advanceWidth,
  lsb,
  onChangeAdvanceWidth,
  onChangeLsb,
  contours,
  onChangeContours,
  onChangeContoursAndLsb,
  onCommitHistory,
  selectedChar,
  selectedUnicode,
  isOpen = true,
  onClose,
  theme,
  isOverlay,
  unitsPerEm = 1000,
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onSelectPrevUncompletedGlyph,
  onSelectNextUncompletedGlyph,
  onAutoSpaceGlyph,
  onSimplifyGlyph,
  onShowToast,
  selectedContourIds = [],
  selectedNodeId = null,
  selectedHandleType = null,
  isGlyphLocked = false,
  projectGlyphs,
  onApplyExtractedStyle,
  componentRefs,
  dependentComponentCount = 0,
  onPropagateComponentUpdates,
  ascender,
  defaultVertAdvance,
  defaultVertOriginY,
  vertAdvanceHeight,
  vertTopSideBearing,
  vertOriginY,
  anchors,
  onChangeVerticalMetrics,
  onChangeAnchors,
  status,
  colorLabel,
  notes,
  tags,
  onChangeGlyphMeta,
  reverseComponentRefs,
  allGlyphs,
  allIvsVariants,
  onSelectGlyphByUnicode,
  onDetachComponentRef,
  onResyncComponentRef,
}) => {
  const upm = unitsPerEm || 1000;
  const { preferences } = useUserPreferences();
  const isDetailedUi = preferences.uiComplexity === 'detailed';
  const [activeTab, setActiveTab] = useState<'metrics' | 'precision'>('metrics');
  const [isImpactModalOpen, setIsImpactModalOpen] = useState<boolean>(false);
  const [strokeOutlineWidth, setStrokeOutlineWidth] = useState<number>(60);
  const [isConfirmingClear, setIsConfirmingClear] = useState<boolean>(false);
  const [simplifyLevel, setSimplifyLevel] = useState<'mild' | 'normal' | 'strong'>('normal');
  const [spacingPreset, setSpacingPreset] = useState<AutoSpacingPreset>('smart');
  const [autoSpaceMarginScale, setAutoSpaceMarginScale] = useState<number>(1.0);
  const [extractedStyle, setExtractedStyle] = useState<ExtractedFontStyleProfile | null>(null);
  const viewportWidth = useViewportWidth();
  const [expandedSections, setExpandedSections] = useState<{
    nav: boolean;
    simplify: boolean;
    autospace: boolean;
    metrics: boolean;
    vertical: boolean;
    transform: boolean;
    outline: boolean;
  }>(() => ({
    nav: true,
    simplify: isDetailedUi,
    autospace: isDetailedUi,
    metrics: true,
    vertical: isDetailedUi,
    transform: isDetailedUi || viewportWidth >= 640,
    outline: isDetailedUi,
  }));

  useEffect(() => {
    if (isDetailedUi) {
      setExpandedSections({
        nav: true,
        simplify: true,
        autospace: true,
        metrics: true,
        vertical: true,
        transform: true,
        outline: true,
      });
    }
  }, [isDetailedUi]);

  const toggleSection = (key: keyof typeof expandedSections) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isAllExpanded = Object.values(expandedSections).every(Boolean);
  const handleToggleAll = () => {
    const next = !isAllExpanded;
    setExpandedSections({
      nav: next,
      simplify: next,
      autospace: next,
      metrics: next,
      vertical: next,
      transform: next,
      outline: next,
    });
  };

  const bbox = useMemo(() => getContoursBoundingBox(contours), [contours]);
  const isLight = isLightTheme(theme);
  const themeClasses: ThemeClasses = getThemeClasses(theme);
  const effectiveIsOverlay = isOverlay !== undefined ? isOverlay : false;

  // Node count summary
  const totalNodes = useMemo(() => {
    return contours.reduce((acc, c) => acc + (c.nodes ? c.nodes.length : 0), 0);
  }, [contours]);
  const hasContourNodes = totalNodes > 0;

  // Update contours and lsb together. When the parent provides the combined
  // handler, both fields change in one setProject call; otherwise fall back
  // to the two separate callbacks (same final glyph state).
  const updateContoursAndLsb = (
    nextContours: PathContour[],
    nextLsb: number,
    options?: { skipHistory?: boolean }
  ) => {
    if (onChangeContoursAndLsb) {
      onChangeContoursAndLsb(nextContours, nextLsb, options);
    } else {
      onChangeContours(nextContours, options);
      onChangeLsb(nextLsb, { skipHistory: true });
    }
  };

  // Apply new contours and keep lsb in sync with the new bounding box.
  // When the derived lsb is unchanged this is a contours-only update.
  const applyContoursAndSyncLsb = (
    nextContours: PathContour[],
    options?: { skipHistory?: boolean }
  ) => {
    if (!nextContours.some((c) => c.nodes && c.nodes.length > 0)) {
      onChangeContours(nextContours, options);
      return;
    }
    const nextLsb = Math.round(getContoursBoundingBox(nextContours).minX);
    if (nextLsb !== lsb) {
      updateContoursAndLsb(nextContours, nextLsb, options);
    } else {
      onChangeContours(nextContours, options);
    }
  };

  const guardLocked = () => {
    if (isGlyphLocked) {
      onShowToast?.('この文字は編集ロックされています', 'warning');
      return true;
    }
    return false;
  };

  // Handle Simplify execution
  const handleExecuteSimplify = () => {
    if (guardLocked()) return;
    if (contours.length === 0) {
      onShowToast?.('単純化する輪郭がありません', 'warning');
      return;
    }

    if (onSimplifyGlyph) {
      onSimplifyGlyph(simplifyLevel);
      return;
    }

    // Direct fallback
    const result = simplifyGlyphContours(contours, {
      level: simplifyLevel,
      preserveSharpCorners: true,
    });

    if (result.changed) {
      onCommitHistory();
      onChangeContours(result.contours, { skipHistory: true });
      onShowToast?.(
        `輪郭を単純化しました: 頂点数 ${result.originalNodeCount}点 → ${result.optimizedNodeCount}点 (${result.reductionPercentage}% 削減)`,
        'success'
      );
    } else {
      onShowToast?.('既に最適な頂点配置です (削除対象の重複・余剰ノードなし)', 'info');
    }
  };

  // Handle Auto-Spacing execution
  const handleExecuteAutoSpacing = (preset: AutoSpacingPreset = spacingPreset) => {
    if (guardLocked()) return;
    if (contours.length === 0) {
      onShowToast?.('字形が作図されていません', 'warning');
      return;
    }

    if (onAutoSpaceGlyph) {
      onAutoSpaceGlyph(
        preset,
        autoSpaceMarginScale !== 1.0 ? { marginScale: autoSpaceMarginScale } : undefined
      );
      return;
    }

    // Direct fallback
    onCommitHistory();
    const result = calculateOptimalSpacing(selectedUnicode, contours, preset, upm, {
      marginScale: autoSpaceMarginScale,
    });
    onChangeContours(result.contours, { skipHistory: true });
    onChangeAdvanceWidth(result.advanceWidth, { skipHistory: true });
    onChangeLsb(result.lsb, { skipHistory: true });

    const presetLabel =
      preset === 'smart'
        ? 'スマート自動'
        : preset === 'japanese-fullwidth'
        ? `和文全角センタリング (${upm}EM)`
        : preset === 'proportional-tight'
        ? '欧文タイト'
        : preset === 'proportional-loose'
        ? '欧文ルーズ'
        : '欧文プロポーショナル';

    onShowToast?.(
      `オートスペーシング適用 [${presetLabel}]: 送り幅 ${result.advanceWidth}px, 左余白 ${result.lsb}px`,
      'success'
    );
  };

  // Apply target LSB by shifting glyph contours horizontally and syncing glyph.lsb
  const applyTargetLsb = (targetLsb: number) => {
    const nextLsb = Math.round(targetLsb);
    if (hasContourNodes) {
      const deltaX = nextLsb - Math.round(bbox.minX);
      if (deltaX !== 0) {
        onCommitHistory();
        const shifted = transformContours(contours, (p) => ({
          x: Math.round(p.x + deltaX),
          y: p.y,
        }));
        updateContoursAndLsb(shifted, nextLsb, { skipHistory: true });
      } else if (lsb !== nextLsb) {
        onCommitHistory();
        onChangeLsb(nextLsb, { skipHistory: true });
      }
    } else if (lsb !== nextLsb) {
      onCommitHistory();
      onChangeLsb(nextLsb, { skipHistory: true });
    }
  };

  // Horizontal Centering within current Advance Width
  const handleCenterWithinAdvance = () => {
    if (guardLocked()) return;
    if (!hasContourNodes) {
      onShowToast?.('センタリングする輪郭がありません', 'warning');
      return;
    }
    onCommitHistory();
    const currentAdv = advanceWidth ?? upm;
    const targetLsb = Math.round((currentAdv - bbox.width) / 2);
    const deltaX = targetLsb - bbox.minX;

    const shifted =
      deltaX !== 0
        ? transformContours(contours, (p) => ({ x: Math.round(p.x + deltaX), y: p.y }))
        : contours;

    updateContoursAndLsb(shifted, targetLsb, { skipHistory: true });
    onShowToast?.(`文字を送り幅(${currentAdv}px)の中央に配置しました (LSB/RSB: ${targetLsb}px)`, 'success');
  };

  // Step adjustments for Advance & LSB
  const handleStepAdvance = (delta: number) => {
    if (guardLocked()) return;
    const nextVal = Math.max(50, Math.round((advanceWidth ?? upm) + delta));
    if (nextVal === advanceWidth) return;
    onCommitHistory();
    onChangeAdvanceWidth(nextVal, { skipHistory: true });
  };

  const handleStepLsb = (delta: number) => {
    if (guardLocked()) return;
    const baseLsb = hasContourNodes ? Math.round(bbox.minX) : (lsb ?? 50);
    const nextVal = Math.round(baseLsb + delta);
    applyTargetLsb(nextVal);
  };

  // Preset Advance width setters
  const handleSetAdvancePreset = (preset: number) => {
    if (guardLocked()) return;
    if (advanceWidth !== preset) {
      onCommitHistory();
      onChangeAdvanceWidth(preset, { skipHistory: true });
    }
    onShowToast?.(`送り幅を ${preset}px に設定しました`, 'info');
  };

  const handleSetLsbPreset = (preset: number) => {
    if (guardLocked()) return;
    applyTargetLsb(preset);
    onShowToast?.(`左余白(LSB)を ${preset}px に設定しました`, 'info');
  };

  // Transformation actions
  const handleFlipH = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const nextContours = flipMultipleContoursH(contours);
    applyContoursAndSyncLsb(nextContours, { skipHistory: true });
  };

  const handleFlipV = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const nextContours = flipMultipleContoursV(contours);
    applyContoursAndSyncLsb(nextContours, { skipHistory: true });
  };

  const handleSlant = (degrees: number) => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const nextContours = slantContours(contours, degrees);
    applyContoursAndSyncLsb(nextContours, { skipHistory: true });
  };

  const handleScale = (factor: number) => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const nextContours = scaleContours(contours, factor, factor);
    applyContoursAndSyncLsb(nextContours, { skipHistory: true });
  };

  const handleAspectScale = (scaleX: number, scaleY: number) => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const nextContours = scaleContours(contours, scaleX, scaleY);
    applyContoursAndSyncLsb(nextContours, { skipHistory: true });
  };

  const [cornerRoundRadius, setCornerRoundRadius] = useState<number>(24);

  const handleSmoothAndFix = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const cleaned = smoothAndFixTransformedContours(contours);
    applyContoursAndSyncLsb(cleaned, { skipHistory: true });
    onShowToast?.('輪郭のガタツキと変形歪みを滑らかに補正しました', 'success');
  };

  const handleRoundCorners = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    const targetIds =
      selectedContourIds && selectedContourIds.length > 0 ? selectedContourIds : undefined;
    const { contours: nextContours, roundedCorners } = roundContoursCorners(
      contours,
      cornerRoundRadius,
      targetIds
    );
    if (roundedCorners === 0) {
      onShowToast?.('丸められる鋭い角が見つかりませんでした', 'info');
      return;
    }
    onCommitHistory();
    applyContoursAndSyncLsb(nextContours, { skipHistory: true });
    const scopeLabel = targetIds ? `選択中 ${targetIds.length}本` : '全輪郭';
    onShowToast?.(
      `${scopeLabel}の角 ${roundedCorners}か所を丸めました (半径 ${cornerRoundRadius})`,
      'success'
    );
  };

  const handleCenter = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const centered = centerContoursInBox(contours, upm, Math.round(upm * 0.8), upm);
    applyContoursAndSyncLsb(centered, { skipHistory: true });
  };

  const handleFitToEmBox = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const isKana = /[ぁ-んァ-ヶー]/.test(selectedChar);
    const targetRatio = isKana ? 0.78 : 0.85;
    const fitted = fitContoursToEmBox(contours, upm, upm, targetRatio);
    applyContoursAndSyncLsb(fitted, { skipHistory: true });
    onShowToast?.(`文字の輪郭をキャンバス枠内（字面枠 ${Math.round(targetRatio * 100)}%基準）に最適化しました`, 'success');
  };

  const handleExecuteClear = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    onChangeContours([], { skipHistory: true });
    setIsConfirmingClear(false);
  };

  const handleOutlineStrokePaths = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    const hasOpenContour = contours.some((c) => !c.closed);
    if (!hasOpenContour) {
      onShowToast?.('開いた骨格線（ペン線など）がないため、アウトライン化は不要です', 'info');
      return;
    }
    onCommitHistory();
    const transformed = contours.map((c) => (c.closed ? c : outlineOpenContour(c, strokeOutlineWidth)));
    applyContoursAndSyncLsb(transformed, { skipHistory: true });
    onShowToast?.(`骨格線を太さ ${strokeOutlineWidth}px でアウトライン化しました`, 'success');
  };

  const handleConvertToSmallKana = () => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    onCommitHistory();
    const smallKana = createSmallKanaContours(contours, { weightDelta: 4, unitsPerEm: upm });
    applyContoursAndSyncLsb(smallKana, { skipHistory: true });
    onShowToast?.('小文字サイズ・位置に変換しました', 'success');
  };

  const handleAlignContoursToAnchor = (anchor: GlyphAnchor) => {
    if (guardLocked()) return;
    if (contours.length === 0) return;
    const targetIds = new Set(
      selectedContourIds && selectedContourIds.length > 0
        ? selectedContourIds
        : [contours[contours.length - 1].id]
    );
    const targetContours = contours.filter((c) => targetIds.has(c.id));
    if (targetContours.length === 0) return;
    const targetBox = getContoursBoundingBox(targetContours);
    const dx = Math.round(anchor.x - targetBox.centerX);
    const dy = Math.round(anchor.y - targetBox.centerY);
    if (dx === 0 && dy === 0) {
      onShowToast?.(`すでにアンカー「${anchor.name}」に整列しています`, 'info');
      return;
    }
    onCommitHistory();
    const nextContours = contours.map((c) =>
      targetIds.has(c.id)
        ? transformContours([c], (p) => ({ x: Math.round(p.x + dx), y: Math.round(p.y + dy) }))[0]
        : c
    );
    applyContoursAndSyncLsb(nextContours, { skipHistory: true });
    onShowToast?.(`輪郭をアンカー「${anchor.name}」(${anchor.x}, ${anchor.y}) へ整列しました`, 'success');
  };

  if (!isOpen) return null;

  return (
    <div
      className={`relative z-10 w-full min-w-0 flex flex-col h-full overflow-hidden select-none transition-colors ${
        effectiveIsOverlay ? 'anim-slide-right' : ''
      } ${themeClasses.sidebarBg}`}
    >
      {/* Panel Header */}
      <div
        className={`flex items-center justify-between gap-1.5 px-2.5 py-2 border-b shrink-0 z-10 min-w-0 ${themeClasses.headerBg} ${themeClasses.border}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <div className="flex flex-col min-w-0">
            <span className={`text-xs font-bold truncate ${themeClasses.textPrimary}`}>
              メトリクス・文字ツール
            </span>
            <span className={`text-[10px] ${themeClasses.textMuted} truncate`}>
              送り幅・余白・変形・単純化
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'metrics' && (
            <button
              onClick={handleToggleAll}
              className={`px-1.5 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              title={isAllExpanded ? 'すべての項目を折りたたむ' : 'すべての項目を展開'}
            >
              {isAllExpanded ? '全閉' : '全開'}
            </button>
          )}

          {onClose && (
            <button
              onClick={onClose}
              className={`h-6 px-1.5 rounded transition-colors flex items-center gap-0.5 text-[11px] font-bold active:scale-95 cursor-pointer border whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              title="パネルを閉じる (作図エリアへ戻る)"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xs:inline">閉じる</span>
            </button>
          )}
        </div>
      </div>

        {/* Panel Tabs: Metrics vs Precision Design */}
        <div className={`flex border-b px-2 py-1 gap-1 shrink-0 min-w-0 ${themeClasses.border} ${themeClasses.cardBg}`}>
          <button
            type="button"
            onClick={() => setActiveTab('metrics')}
            className={`flex-1 min-w-0 overflow-hidden flex items-center justify-center gap-1.5 py-1 px-2 max-sm:px-1 rounded text-xs max-sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'metrics'
                ? `${themeClasses.activeTool} shadow-sm`
                : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
            }`}
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">メトリクス</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('precision')}
            className={`flex-1 min-w-0 overflow-hidden flex items-center justify-center gap-1.5 py-1 px-2 max-sm:px-1 rounded text-xs max-sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'precision'
                ? `${themeClasses.activeTool} shadow-sm`
                : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">精密整列・数値</span>
            {selectedContourIds && selectedContourIds.length > 0 && (
              <span className="ml-0.5 px-1 py-0.5 text-[10px] font-mono tabular-nums font-bold rounded bg-emerald-500 text-white shrink-0">
                {selectedContourIds.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'precision' ? (
          <div
            className={`flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y p-2 ${
              effectiveIsOverlay
                ? 'pb-5 sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]'
                : 'pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'
            }`}
          >
            <PrecisionInspector
              contours={contours}
              selectedContourIds={selectedContourIds || []}
              selectedNodeId={selectedNodeId || null}
              selectedHandleType={selectedHandleType || null}
              onChangeContours={(nextContours, options) => {
                // Contours and lsb reach the parent through the combined
                // handler when available (one setProject); otherwise the two
                // separate callbacks. The history commit stays single:
                // PrecisionInspector calls onCommitHistory once and the
                // update uses skipHistory.
                applyContoursAndSyncLsb(nextContours, options);
              }}
              onCommitHistory={onCommitHistory}
              unitsPerEm={upm}
              advanceWidth={advanceWidth}
              showToast={(title, desc) => onShowToast?.(desc ? `${title}: ${desc}` : title, 'info')}
              isLight={isLight}
              themeClasses={themeClasses}
              isGlyphLocked={isGlyphLocked}
            />
          </div>
        ) : (
          /* Scrollable Panel Content */
          <div
            className={`flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y p-2 space-y-2 ${
              effectiveIsOverlay
                ? 'pb-5 sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]'
                : 'pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'
            }`}
          >
          {isGlyphLocked && (
            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-[11px] font-semibold ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>編集ロック中（移動・変形は無効）</span>
            </div>
          )}
          {isDetailedUi && (
            <div
              className={`rounded-lg border px-2.5 py-2 text-[10.5px] font-mono tabular-nums space-y-1 ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              <div className="flex items-center justify-between font-sans font-bold">
                <span className={themeClasses.accentText}>詳細座標・文字組み情報</span>
                <span className={themeClasses.textMuted}>
                  U+{selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                <span>輪郭: {contours.length} / 頂点: {totalNodes}</span>
                <span>RSB: {hasContourNodes ? Math.round((advanceWidth ?? upm) - bbox.maxX) : '---'}</span>
                <span>
                  X: {hasContourNodes ? `${Math.round(bbox.minX)}..${Math.round(bbox.maxX)}` : '---'}
                </span>
                <span>
                  Y: {hasContourNodes ? `${Math.round(bbox.minY)}..${Math.round(bbox.maxY)}` : '---'}
                </span>
              </div>
            </div>
          )}
          {onChangeGlyphMeta && (
            <GlyphWorkflowSection
              status={status}
              colorLabel={colorLabel}
              notes={notes}
              tags={tags}
              selectedUnicode={selectedUnicode}
              hasContours={contours.length > 0}
              isGlyphLocked={isGlyphLocked}
              themeClasses={themeClasses}
              onChangeGlyphMeta={onChangeGlyphMeta}
            />
          )}
          {(dependentComponentCount > 0 || (reverseComponentRefs && reverseComponentRefs.length > 0) || (componentRefs && componentRefs.length > 0)) && (
            <div className={`rounded-xl border p-2 space-y-1.5 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}>
              {(dependentComponentCount > 0 || (reverseComponentRefs && reverseComponentRefs.length > 0)) && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`flex items-center gap-1 min-w-0 font-semibold ${themeClasses.textPrimary}`}>
                      <Link2 className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                      <span className="truncate font-mono tabular-nums">
                        参照中の文字: {reverseComponentRefs?.length ?? dependentComponentCount}字
                      </span>
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {reverseComponentRefs && reverseComponentRefs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setIsImpactModalOpen(true)}
                          className={`px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.accentText}`}
                          title="参照中の全グリフをサムネイル一覧で確認"
                        >
                          全件・影響確認
                        </button>
                      )}
                      {onPropagateComponentUpdates && (
                        <button
                          type="button"
                          onClick={onPropagateComponentUpdates}
                          disabled={contours.length === 0}
                          className={`px-2 py-1 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${themeClasses.accentBtn}`}
                          title="この文字の変更をリンク参照中の全グリフへ即時追従更新します"
                        >
                          <RefreshCw className="w-3 h-3 shrink-0" />
                          <span>一括追従</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {reverseComponentRefs && reverseComponentRefs.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {reverseComponentRefs.slice(0, 16).map((entry) => (
                        <button
                          key={entry.key}
                          type="button"
                          disabled={entry.kind !== 'glyph' || !entry.unicode || !onSelectGlyphByUnicode}
                          onClick={() => {
                            if (entry.kind === 'glyph' && entry.unicode && onSelectGlyphByUnicode) {
                              onSelectGlyphByUnicode(entry.unicode);
                            }
                          }}
                          className={`px-1.5 py-0.5 rounded border text-[10.5px] font-bold flex items-center gap-0.5 cursor-pointer disabled:cursor-default disabled:opacity-70 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                          title={
                            entry.kind === 'glyph'
                              ? `${entry.label} へジャンプ${entry.locked ? '（ロック中）' : ''}`
                              : `${entry.label}（IVS異体字）`
                          }
                        >
                          <span>{entry.label}</span>
                          {entry.locked && <Lock className="w-2.5 h-2.5 text-amber-600 shrink-0" />}
                        </button>
                      ))}
                      {reverseComponentRefs.length > 16 && (
                        <button
                          type="button"
                          onClick={() => setIsImpactModalOpen(true)}
                          className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums underline cursor-pointer ${themeClasses.accentText}`}
                        >
                          +{reverseComponentRefs.length - 16}字を表示
                        </button>
                      )}
                    </div>
                  )}
                  {reverseComponentRefs && (
                    <ComponentImpactModal
                      isOpen={isImpactModalOpen}
                      onClose={() => setIsImpactModalOpen(false)}
                      sourceLabel={selectedChar}
                      entries={reverseComponentRefs}
                      glyphs={allGlyphs}
                      ivsVariants={allIvsVariants}
                      upm={upm}
                      themeClasses={themeClasses}
                      onSelectGlyphByUnicode={onSelectGlyphByUnicode}
                      onPropagate={onPropagateComponentUpdates}
                      propagateDisabled={contours.length === 0}
                    />
                  )}
                </div>
              )}
              {componentRefs && componentRefs.length > 0 && (
                <div className={`space-y-1 ${dependentComponentCount > 0 ? 'pt-1.5 border-t border-stone-200 dark:border-stone-700' : ''}`}>
                  <div className={`flex items-center gap-1 text-[10px] font-semibold ${themeClasses.textMuted}`}>
                    <Link2 className="w-3 h-3 shrink-0 text-emerald-600" />
                    <span className="truncate font-mono tabular-nums">
                      配置リンク元: {componentRefs.length}件（直接編集で自動解除）
                    </span>
                  </div>
                  <div className="space-y-1">
                    {componentRefs.map((ref) => {
                      const srcUnicode = ref.sourceType === 'glyph' ? Number(ref.sourceId) : NaN;
                      const srcGlyph = Number.isFinite(srcUnicode) ? projectGlyphs?.[srcUnicode] : undefined;
                      const srcLabel =
                        ref.sourceType === 'glyph'
                          ? srcGlyph?.char || `U+${srcUnicode.toString(16).toUpperCase().padStart(4, '0')}`
                          : '部首パーツ';
                      return (
                        <div
                          key={ref.id}
                          className={`flex items-center justify-between gap-1 px-1.5 py-1 rounded border text-[10px] ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            {ref.sourceType === 'glyph' && Number.isFinite(srcUnicode) && onSelectGlyphByUnicode ? (
                              <button
                                type="button"
                                onClick={() => onSelectGlyphByUnicode(srcUnicode)}
                                className={`font-bold flex items-center gap-0.5 hover:underline cursor-pointer ${themeClasses.accentText}`}
                                title={`参照元「${srcLabel}」へジャンプ`}
                              >
                                <span>{srcLabel}</span>
                                <ArrowUpRight className="w-2.5 h-2.5 shrink-0" />
                              </button>
                            ) : (
                              <span className={`font-bold truncate ${themeClasses.textPrimary}`}>{srcLabel}</span>
                            )}
                            <span className={`font-mono tabular-nums ${themeClasses.textMuted}`}>
                              ({ref.contourIds.length})
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {ref.sourceType === 'glyph' && onResyncComponentRef && (
                              <button
                                type="button"
                                disabled={isGlyphLocked || !srcGlyph?.contours?.length}
                                onClick={() => onResyncComponentRef(ref.id)}
                                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold flex items-center gap-0.5 cursor-pointer disabled:opacity-45 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                                title="参照元の最新形状へ再同期"
                              >
                                <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                                <span>再同期</span>
                              </button>
                            )}
                            {onDetachComponentRef && (
                              <button
                                type="button"
                                disabled={isGlyphLocked}
                                onClick={() => onDetachComponentRef(ref.id)}
                                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold flex items-center gap-0.5 cursor-pointer disabled:opacity-45 ${themeClasses.cardBg} ${themeClasses.border} text-rose-600 dark:text-rose-400`}
                                title="形状を残したままリンクを解除（独立化）"
                              >
                                <Unlink2 className="w-2.5 h-2.5 shrink-0" />
                                <span>独立化</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          {/* 1. Fast Glyph Navigation & Active Character Card */}
          <NavigationSection
            selectedChar={selectedChar}
            selectedUnicode={selectedUnicode}
            contours={contours}
            totalNodes={totalNodes}
            isExpanded={expandedSections.nav}
            onToggle={() => toggleSection('nav')}
            themeClasses={themeClasses}
            onSelectPrevGlyph={onSelectPrevGlyph}
            onSelectNextGlyph={onSelectNextGlyph}
            onSelectPrevUncompletedGlyph={onSelectPrevUncompletedGlyph}
            onSelectNextUncompletedGlyph={onSelectNextUncompletedGlyph}
          />

          {/* 2. Manual Metrics Adjustment (送り幅 & LSB) */}
          <AdvanceWidthSection
            advanceWidth={advanceWidth}
            lsb={lsb}
            upm={upm}
            contours={contours}
            bbox={bbox}
            isExpanded={expandedSections.metrics}
            onToggle={() => toggleSection('metrics')}
            isLight={isLight}
            themeClasses={themeClasses}
            selectedUnicode={selectedUnicode}
            isGlyphLocked={isGlyphLocked}
            onChangeAdvanceWidth={(v) => {
              if (guardLocked()) return;
              const nextVal = Math.max(50, Math.round(v));
              if (nextVal === advanceWidth) return;
              onCommitHistory();
              onChangeAdvanceWidth(nextVal, { skipHistory: true });
            }}
            onChangeLsb={(v) => {
              if (guardLocked()) return;
              applyTargetLsb(v);
            }}
            onStepAdvance={handleStepAdvance}
            onStepLsb={handleStepLsb}
            onSetAdvancePreset={handleSetAdvancePreset}
            onSetLsbPreset={handleSetLsbPreset}
            onCenterWithinAdvance={handleCenterWithinAdvance}
          />

          {/* 3. Auto-Spacing (サイドベアリング自動設定) Section */}
          <AutoSpaceSection
            contours={contours}
            upm={upm}
            spacingPreset={spacingPreset}
            setSpacingPreset={setSpacingPreset}
            marginScale={autoSpaceMarginScale}
            setMarginScale={setAutoSpaceMarginScale}
            onExecuteAutoSpacing={handleExecuteAutoSpacing}
            isExpanded={expandedSections.autospace}
            onToggle={() => toggleSection('autospace')}
            themeClasses={themeClasses}
            isGlyphLocked={isGlyphLocked}
          />

          {/* 3.2 Vertical Metrics (vmtx/vhea/VORG) & Anchor Placement */}
          {(onChangeVerticalMetrics || onChangeAnchors) && (
            <VerticalMetricsAnchorSection
              upm={upm}
              contours={contours}
              bbox={bbox}
              ascender={typeof ascender === 'number' && Number.isFinite(ascender) ? ascender : Math.round(upm * 0.8)}
              defaultVertAdvance={defaultVertAdvance}
              defaultVertOriginY={defaultVertOriginY}
              vertAdvanceHeight={vertAdvanceHeight}
              vertTopSideBearing={vertTopSideBearing}
              vertOriginY={vertOriginY}
              anchors={anchors}
              selectedContourIds={selectedContourIds}
              isExpanded={expandedSections.vertical}
              onToggle={() => toggleSection('vertical')}
              themeClasses={themeClasses}
              isGlyphLocked={isGlyphLocked}
              onChangeVerticalMetrics={onChangeVerticalMetrics}
              onChangeAnchors={onChangeAnchors}
              onAlignContoursToAnchor={handleAlignContoursToAnchor}
            />
          )}

          {/* 3.5 Project Style Extraction (太さ・字面率の学習) */}
          {projectGlyphs && (
            <div className={`rounded-xl border p-2.5 space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-bold ${themeClasses.textPrimary}`}>
                  標準スタイル自動学習
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const profile = analyzeProjectWritingStyle(projectGlyphs, upm);
                  if (!profile) {
                    onShowToast?.('解析できる作字済みグリフがまだありません', 'warning');
                    setExtractedStyle(null);
                    return;
                  }
                  setExtractedStyle(profile);
                }}
                className={`w-full py-1.5 px-2.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              >
                <Sparkles className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                <span>作字済みから標準スタイルを抽出</span>
              </button>

              {extractedStyle && (
                <div className={`p-2 rounded-lg border text-[11px] space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div className={`font-mono tabular-nums space-y-0.5 ${themeClasses.textPrimary}`}>
                    <div>
                      平均線幅: <strong>約 {extractedStyle.avgStrokeWidthPx}px</strong>
                    </div>
                    <div className={themeClasses.textMuted}>
                      {extractedStyle.kanaFaceRatioPct !== null && (
                        <span>かな字面: {extractedStyle.kanaFaceRatioPct}% · </span>
                      )}
                      {extractedStyle.kanjiFaceRatioPct !== null && (
                        <span>漢字字面: {extractedStyle.kanjiFaceRatioPct}% · </span>
                      )}
                      <span>全体字面: {extractedStyle.overallFaceRatioPct}%</span>
                    </div>
                    <div className={`text-[10px] ${themeClasses.textMuted}`}>
                      解析対象: {extractedStyle.analyzedGlyphCount}字 · 黒み率 {extractedStyle.avgInkDensityPct}%
                    </div>
                  </div>
                  {onApplyExtractedStyle && (
                    <button
                      type="button"
                      onClick={() => onApplyExtractedStyle(extractedStyle)}
                      className={`w-full py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.accentBtn}`}
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>ペン太さ・ガイド枠に反映</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4. Simplify (輪郭の単純化・頂点数削減) Section */}
          <SimplifySection
            contours={contours}
            totalNodes={totalNodes}
            simplifyLevel={simplifyLevel}
            setSimplifyLevel={setSimplifyLevel}
            onExecuteSimplify={handleExecuteSimplify}
            isExpanded={expandedSections.simplify}
            onToggle={() => toggleSection('simplify')}
            themeClasses={themeClasses}
            isGlyphLocked={isGlyphLocked}
          />

          {/* 5. Transform Tools & Outline & Clear */}
          <TransformSection
            contours={contours}
            upm={upm}
            selectedChar={selectedChar}
            isExpanded={expandedSections.transform}
            onToggle={() => toggleSection('transform')}
            isOutlineExpanded={expandedSections.outline}
            onToggleOutline={() => toggleSection('outline')}
            strokeOutlineWidth={strokeOutlineWidth}
            setStrokeOutlineWidth={setStrokeOutlineWidth}
            onOutlineStrokePaths={handleOutlineStrokePaths}
            onFlipH={handleFlipH}
            onFlipV={handleFlipV}
            onSlant={handleSlant}
            onScale={handleScale}
            onAspectScale={handleAspectScale}
            onSmoothAndFix={handleSmoothAndFix}
            cornerRoundRadius={cornerRoundRadius}
            setCornerRoundRadius={setCornerRoundRadius}
            onRoundCorners={handleRoundCorners}
            selectedContourCount={selectedContourIds?.length ?? 0}
            onCenter={handleCenter}
            onFitToEmBox={handleFitToEmBox}
            onConvertToSmallKana={handleConvertToSmallKana}
            isConfirmingClear={isConfirmingClear}
            setIsConfirmingClear={setIsConfirmingClear}
            onExecuteClear={handleExecuteClear}
            isLight={isLight}
            themeClasses={themeClasses}
            isGlyphLocked={isGlyphLocked}
          />
        </div>
      )}
    </div>
  );
});

MetricsPanel.displayName = 'MetricsPanel';
export default MetricsPanel;
