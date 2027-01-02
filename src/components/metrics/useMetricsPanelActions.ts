import { useEffect, useState } from 'react';
import { GlyphAnchor, PathContour } from '../../types';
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

export interface UseMetricsPanelActionsParams {
  advanceWidth: number;
  lsb: number;
  upm: number;
  contours: PathContour[];
  bbox: ReturnType<typeof getContoursBoundingBox>;
  hasContourNodes: boolean;
  selectedChar: string;
  selectedUnicode: number;
  selectedContourIds: string[];
  isGlyphLocked: boolean;
  onChangeAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  onChangeLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onChangeContoursAndLsb?: (
    contours: PathContour[],
    lsb: number,
    options?: { skipHistory?: boolean }
  ) => void;
  onCommitHistory: () => void;
  onAutoSpaceGlyph?: (preset: AutoSpacingPreset, options?: { marginScale?: number }) => void;
  onSimplifyGlyph?: (level: 'mild' | 'normal' | 'strong') => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function useMetricsPanelActions({
  advanceWidth,
  lsb,
  upm,
  contours,
  bbox,
  hasContourNodes,
  selectedChar,
  selectedUnicode,
  selectedContourIds,
  isGlyphLocked,
  onChangeAdvanceWidth,
  onChangeLsb,
  onChangeContours,
  onChangeContoursAndLsb,
  onCommitHistory,
  onAutoSpaceGlyph,
  onSimplifyGlyph,
  onShowToast,
}: UseMetricsPanelActionsParams) {
  const [strokeOutlineWidth, setStrokeOutlineWidth] = useState<number>(60);
  const [isConfirmingClear, setIsConfirmingClear] = useState<boolean>(false);
  const [simplifyLevel, setSimplifyLevel] = useState<'mild' | 'normal' | 'strong'>('normal');
  const [spacingPreset, setSpacingPreset] = useState<AutoSpacingPreset>('smart');
  const [autoSpaceMarginScale, setAutoSpaceMarginScale] = useState<number>(1.0);
  const [cornerRoundRadius, setCornerRoundRadius] = useState<number>(24);

  useEffect(() => {
    setIsConfirmingClear(false);
  }, [selectedUnicode]);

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
    onShowToast?.(
      `文字の輪郭をキャンバス枠内（字面枠 ${Math.round(targetRatio * 100)}%基準）に最適化しました`,
      'success'
    );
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
    const transformed = contours.map((c) =>
      c.closed ? c : outlineOpenContour(c, strokeOutlineWidth)
    );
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

  return {
    strokeOutlineWidth,
    setStrokeOutlineWidth,
    isConfirmingClear,
    setIsConfirmingClear,
    simplifyLevel,
    setSimplifyLevel,
    spacingPreset,
    setSpacingPreset,
    autoSpaceMarginScale,
    setAutoSpaceMarginScale,
    cornerRoundRadius,
    setCornerRoundRadius,
    applyContoursAndSyncLsb,
    guardLocked,
    applyTargetLsb,
    handleExecuteSimplify,
    handleExecuteAutoSpacing,
    handleCenterWithinAdvance,
    handleStepAdvance,
    handleStepLsb,
    handleSetAdvancePreset,
    handleSetLsbPreset,
    handleFlipH,
    handleFlipV,
    handleSlant,
    handleScale,
    handleAspectScale,
    handleSmoothAndFix,
    handleRoundCorners,
    handleCenter,
    handleFitToEmBox,
    handleExecuteClear,
    handleOutlineStrokePaths,
    handleConvertToSmallKana,
    handleAlignContoursToAnchor,
  };
}
