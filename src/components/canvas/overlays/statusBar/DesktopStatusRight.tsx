import React from 'react';
import {
  X,
  Maximize2,
  Minimize,
  Maximize,
  ArrowRightLeft,
  RotateCcw,
  Shield,
  ShieldCheck,
  Eye,
  EyeOff,
  ZoomIn,
  ZoomOut,
  HelpCircle,
  Magnet,
  Grid,
  Square,
} from 'lucide-react';
import {
  TraceSettings,
  GlyphOverlaySettings,
  GridSettings,
} from '../../../../types';
import { formatOverlayReferenceLabel } from '../../../../utils/glyphOverlay';
import { StatusZoomPercent } from './statusBarShared';

export interface DesktopStatusRightProps {
  isLight: boolean;
  iconBtnClass: string;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  handleSetPalmRejectionMode: (mode: 'auto' | 'strict_pen_only' | 'off') => void;
  showCanvasToast: (msg: string, desc?: string) => void;
  isStylusActive?: boolean;
  liveStylusPressure?: number | null;
  pressureSensitivity?: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (val: 'high' | 'normal' | 'low' | 'off') => void;
  gridSettings?: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
  onOpenGuidesSheet?: () => void;
  isOutlineMode: boolean;
  setOutlineOnly: (val: boolean) => void;
  traceSettings: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  handleResetTracePosition: () => void;
  onOpenGlyphCompareModal?: () => void;
  onDisableGlyphCompare?: () => void;
  isCompareReferenceDrawn: boolean;
  overlaySettings?: GlyphOverlaySettings;
  onToggleZenMode?: () => void;
  isZenMode?: boolean;
  handleZoomStep: (delta: number) => void;
  zoomStepFactor: number;
  resetView: (mode?: 'fit' | 'width' | '100%') => void;
  zoom: number;
  showGuideAssist: boolean;
  handleToggleGuideAssist: (show?: boolean) => void;
}

export const DesktopStatusRight: React.FC<DesktopStatusRightProps> = ({
  isLight,
  iconBtnClass,
  palmRejectionMode,
  handleSetPalmRejectionMode,
  showCanvasToast,
  isStylusActive,
  liveStylusPressure,
  pressureSensitivity,
  onChangePressureSensitivity,
  gridSettings,
  onChangeGridSettings,
  onOpenGuidesSheet,
  isOutlineMode,
  setOutlineOnly,
  traceSettings,
  onChangeTraceSettings,
  handleResetTracePosition,
  onOpenGlyphCompareModal,
  onDisableGlyphCompare,
  isCompareReferenceDrawn,
  overlaySettings,
  onToggleZenMode,
  isZenMode,
  handleZoomStep,
  zoomStepFactor,
  resetView,
  zoom,
  showGuideAssist,
  handleToggleGuideAssist,
}) => {
  const lastTraceOpacityRef = React.useRef<number>(
    traceSettings.opacity > 0.1 ? traceSettings.opacity : 0.18
  );
  React.useEffect(() => {
    if (traceSettings.opacity > 0.1) {
      lastTraceOpacityRef.current = traceSettings.opacity;
    }
  }, [traceSettings.opacity]);

  return (
    <div className="flex items-center gap-1 shrink-0 overflow-visible">
      {/* Palm Rejection */}
      <button
        type="button"
        aria-pressed={palmRejectionMode !== 'off'}
        onClick={() => {
          const nextMode =
            palmRejectionMode === 'auto'
              ? 'strict_pen_only'
              : palmRejectionMode === 'strict_pen_only'
              ? 'off'
              : 'auto';
          handleSetPalmRejectionMode(nextMode);
          showCanvasToast(
            `パームリジェクション: ${
              nextMode === 'auto'
                ? '自動検知'
                : nextMode === 'strict_pen_only'
                ? 'ペン専用'
                : 'OFF'
            }`
          );
        }}
        className={`inline-flex h-6 px-1.5 rounded text-[10px] font-bold items-center gap-1 border transition-colors ${
          palmRejectionMode === 'strict_pen_only'
            ? isLight
              ? 'bg-amber-100 text-amber-900 border-amber-300'
              : 'bg-amber-950/80 text-amber-300 border-amber-700'
            : palmRejectionMode === 'auto'
            ? isLight
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
              : 'bg-[var(--fcs-surface-card)] text-emerald-300 border-emerald-700'
            : isLight
            ? 'bg-stone-100 text-stone-500 border-stone-300'
            : 'bg-stone-900 text-stone-500 border-stone-800'
        }`}
        title="パームリジェクション切替"
      >
        {palmRejectionMode === 'strict_pen_only' ? (
          <ShieldCheck className="w-3 h-3 text-amber-600 dark:text-amber-400" />
        ) : (
          <Shield className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
        )}
        <span className="hidden md:inline">
          {palmRejectionMode === 'strict_pen_only'
            ? 'ペン専用'
            : palmRejectionMode === 'auto'
            ? 'パーム検知'
            : 'タッチ可'}
        </span>
      </button>

      {/* Stylus Active Indicator */}
      {isStylusActive && (
        <div
          className={`flex h-6 px-1.5 rounded text-[10px] font-bold items-center gap-1 border ${
            isLight
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
              : 'bg-[var(--fcs-surface-card)] text-emerald-300 border-emerald-700'
          }`}
          title="Apple Pencil / スタイラス入力検知中"
        >
          <span className="hidden md:inline">Pencil</span>
          {liveStylusPressure !== null && (
            <span className="font-mono tabular-nums text-[9.5px] bg-emerald-200/60 dark:bg-emerald-900/60 px-1 rounded">
              {liveStylusPressure}%
            </span>
          )}
          {onChangePressureSensitivity && (
            <div className="flex items-center gap-0.5 border-l border-emerald-300/60 dark:border-emerald-700/60 pl-1">
              {(['high', 'normal', 'low', 'off'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onChangePressureSensitivity(s)}
                  className={`px-1 text-[9px] rounded font-medium ${
                    pressureSensitivity === s
                      ? isLight
                        ? 'bg-emerald-700 text-white font-bold'
                        : 'bg-emerald-400 text-stone-950 font-bold'
                      : 'opacity-60 hover:opacity-100'
                  }`}
                >
                  {s === 'high' ? '高' : s === 'normal' ? '標' : s === 'low' ? '弱' : '切'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Snap Toggle */}
      {gridSettings && onChangeGridSettings && (
        <button
          type="button"
          aria-pressed={Boolean(gridSettings.snapToGrid)}
          onClick={() => {
            const next = !gridSettings.snapToGrid;
            onChangeGridSettings((prev) => ({ ...prev, snapToGrid: next }));
            showCanvasToast(next ? 'グリッド吸着: ON' : 'グリッド吸着: OFF');
          }}
          title={`グリッドに吸着: ${gridSettings.snapToGrid ? 'ON' : 'OFF'}`}
          className={`h-6 w-6 flex items-center justify-center rounded transition-colors cursor-pointer ${
            gridSettings.snapToGrid ? 'bg-emerald-600 text-white' : iconBtnClass
          }`}
        >
          <Magnet className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Grid / Guides Sheet Trigger */}
      {gridSettings && (onOpenGuidesSheet || onChangeGridSettings) && (
        <button
          type="button"
          {...(onOpenGuidesSheet ? {} : { 'aria-pressed': Boolean(gridSettings.showGrid) })}
          onClick={() => {
            if (onOpenGuidesSheet) {
              onOpenGuidesSheet();
            } else if (onChangeGridSettings) {
              onChangeGridSettings((prev) => ({ ...prev, showGrid: !prev.showGrid }));
            }
          }}
          title={onOpenGuidesSheet ? 'グリッド・ガイド線設定を開く' : 'グリッド表示切替'}
          aria-label={onOpenGuidesSheet ? 'グリッド・ガイド線設定を開く' : 'グリッド表示切替'}
          className={`h-6 w-6 flex items-center justify-center rounded transition-colors cursor-pointer ${
            gridSettings.showGrid
              ? 'text-emerald-700 dark:text-emerald-300 ' + iconBtnClass
              : iconBtnClass + ' opacity-60'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Outline Mode Quick Toggle */}
      <button
        type="button"
        aria-pressed={isOutlineMode}
        onClick={() => {
          const next = !isOutlineMode;
          setOutlineOnly(next);
          showCanvasToast(next ? '輪郭モードを有効にしました' : '塗りつぶし表示モードに戻しました');
        }}
        title={`輪郭表示: ${isOutlineMode ? 'ON' : 'OFF'}`}
        className={`h-6 w-6 flex items-center justify-center rounded transition-colors cursor-pointer ${
          isOutlineMode ? 'bg-sky-600 text-white' : iconBtnClass
        }`}
      >
        <Square className="w-3.5 h-3.5" />
      </button>

      {/* Trace Opacity / Reset */}
      {traceSettings.enabled && onChangeTraceSettings && (
        <button
          type="button"
          onClick={() =>
            onChangeTraceSettings((s) => {
              if (s.opacity > 0.1) {
                lastTraceOpacityRef.current = s.opacity;
                return { ...s, opacity: 0.05 };
              }
              return { ...s, opacity: lastTraceOpacityRef.current || 0.18 };
            })
          }
          title="下絵の濃淡を切り替え"
          aria-label="下絵の濃淡を切り替え"
          className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${iconBtnClass}`}
        >
          {traceSettings.opacity > 0.1 ? (
            <Eye className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <EyeOff className="w-3.5 h-3.5 opacity-60" />
          )}
        </button>
      )}
      {traceSettings.enabled &&
        (traceSettings.offsetX !== 0 ||
          traceSettings.offsetY !== 0 ||
          Boolean(traceSettings.rotation)) &&
        onChangeTraceSettings && (
          <button
            type="button"
            onClick={handleResetTracePosition}
            title="下絵位置を中央にリセット"
            className="h-6 px-1.5 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 bg-amber-500 hover:bg-amber-400 text-stone-950 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden xl:inline">下絵戻す</span>
          </button>
        )}

      {/* Glyph Compare */}
      {(onOpenGlyphCompareModal || overlaySettings?.enabled) &&
        (overlaySettings?.enabled ? (
          <div className="inline-flex h-6 items-center rounded bg-sky-600 text-white overflow-hidden shrink-0">
            <button
              type="button"
              aria-pressed={true}
              onClick={onOpenGlyphCompareModal}
              title={`グリフ重ね合わせ比較: ON (${formatOverlayReferenceLabel(overlaySettings)}${!isCompareReferenceDrawn ? '・未作成' : ''}) — クリックで設定を開く`}
              className="h-6 px-1.5 hover:bg-sky-700 transition-colors flex items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="max-w-[72px] truncate">
                比較:{formatOverlayReferenceLabel(overlaySettings)}
                {!isCompareReferenceDrawn ? '(未)' : ''}
              </span>
            </button>
            {onDisableGlyphCompare && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDisableGlyphCompare();
                }}
                title="重ね合わせ比較をOFFにする"
                aria-label="重ね合わせ比較をOFFにする"
                className="h-6 px-1 hover:bg-sky-700 border-l border-sky-400/50 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        ) : onOpenGlyphCompareModal ? (
          <button
            type="button"
            aria-pressed={false}
            onClick={onOpenGlyphCompareModal}
            title="グリフ重ね合わせ比較: OFF"
            className={`h-6 px-1.5 rounded transition-colors flex items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer ${iconBtnClass}`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
          </button>
        ) : null)}

      {/* Zen Mode */}
      {onToggleZenMode && (
        <button
          type="button"
          aria-pressed={Boolean(isZenMode)}
          onClick={onToggleZenMode}
          title={`全面表示 (Fキー): ${isZenMode ? 'ON' : 'OFF'}`}
          className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${
            isZenMode
              ? isLight
                ? 'bg-amber-400 text-emerald-950'
                : 'bg-emerald-500 text-stone-950'
              : iconBtnClass
          }`}
        >
          {isZenMode ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
        </button>
      )}

      <div className="h-3.5 w-[1px] bg-stone-300 dark:bg-emerald-800/80 mx-0.5" />

      {/* Zoom Controls */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => handleZoomStep(1 / zoomStepFactor)}
          title="縮小 [-]"
          className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${iconBtnClass}`}
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => resetView('100%')}
          title="等倍 100% [1]"
          className={`h-6 px-1.5 rounded font-mono tabular-nums text-[10.5px] font-bold transition-colors ${iconBtnClass}`}
        >
          <StatusZoomPercent zoom={zoom} />
        </button>
        <button
          type="button"
          onClick={() => handleZoomStep(zoomStepFactor)}
          title="拡大 [+]"
          className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${iconBtnClass}`}
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => resetView('fit')}
          title="全体フィット [0]"
          className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${iconBtnClass}`}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => resetView('width')}
          title="幅基準で拡大 [W]"
          className={`hidden md:inline-flex h-6 px-1.5 items-center rounded text-[10px] font-bold whitespace-nowrap transition-colors ${iconBtnClass}`}
        >
          幅基準
        </button>
      </div>

      {/* Guide Legend Popover Button (anchored rightmost) */}
      <button
        type="button"
        data-guide-assist-toggle="true"
        aria-pressed={showGuideAssist}
        onClick={() => handleToggleGuideAssist(!showGuideAssist)}
        title="作図基準ガイド（凡例）を表示"
        className={`h-6 px-1.5 rounded border text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
          showGuideAssist
            ? 'bg-emerald-600 text-white border-emerald-600'
            : isLight
            ? 'bg-white hover:bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-[var(--fcs-surface-card)] hover:bg-emerald-900 border-emerald-800 text-emerald-300'
        }`}
      >
        <HelpCircle className="w-3 h-3" />
        <span className="hidden md:inline">凡例</span>
      </button>
    </div>
  );
};
