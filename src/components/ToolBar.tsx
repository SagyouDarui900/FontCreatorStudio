import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { PanelTop, PanelBottom, PanelLeft, PanelRight, Sliders } from 'lucide-react';
import {
  ToolMode,
  GridSettings,
  BrushStyle,
  UserPenPreset,
  JapaneseGuidePattern,
  VerticalGuidePattern,
  ToolbarPosition,
  GlyphData,
} from '../types';
import { ExtractedFontStyleProfile } from '../utils/font/styleProfiler';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import { PEN_PRESETS } from '../utils/path';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { useViewportWidth } from '../utils/viewportLayout';
import {
  PEN_ICONS,
  SHAPE_TOOLS,
  VERTICAL_GUIDES,
  JAPANESE_GUIDES,
  isCustomPenPreset,
  getToolbarButtonSizeClasses,
  getToolbarIconSizeClasses,
} from './toolbar/toolbarConstants';
import { PrimaryToolButtons } from './toolbar/PrimaryToolButtons';
import { ViewToolButtons } from './toolbar/ViewToolButtons';
import { DesktopBrushMenuPopover } from './toolbar/DesktopBrushMenuPopover';
import { DesktopShapeMenuPopover } from './toolbar/DesktopShapeMenuPopover';
import { DesktopGridMenuPopover } from './toolbar/DesktopGridMenuPopover';
import { MobileBrushMenuSheet } from './toolbar/MobileBrushMenuSheet';
import { MobileShapeMenuSheet } from './toolbar/MobileShapeMenuSheet';
import { MobileGridMenuSheet } from './toolbar/MobileGridMenuSheet';
import { ToolbarPositionMenu } from './toolbar/ToolbarPositionMenu';

export { VERTICAL_GUIDES, JAPANESE_GUIDES };
export type { JapaneseGuidePattern, VerticalGuidePattern };

export interface ToolBarProps {
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  brushWidth: number;
  setBrushWidth: (width: number) => void;
  brushStyle?: BrushStyle;
  setBrushStyle?: (style: BrushStyle) => void;
  pressureSensitivity?: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (val: 'high' | 'normal' | 'low' | 'off') => void;
  smoothingIntensity?: number;
  onChangeSmoothingIntensity?: (val: number) => void;
  stabilizerStrength?: number;
  onChangeStabilizerStrength?: (val: number) => void;
  gridSettings: GridSettings;
  setGridSettings: React.Dispatch<React.SetStateAction<GridSettings>>;
  onOpenTraceModal?: () => void;
  onOpenPenPresetsModal?: () => void;
  onOpenPixelStudio?: () => void;
  onQuickSaveGlyph?: () => void;
  onOpenExportModal?: () => void;
  traceEnabled?: boolean;
  theme: ThemeMode;
  activePenPreset?: UserPenPreset;
  userPresets?: UserPenPreset[];
  onApplyPreset?: (preset: UserPenPreset) => void;
  position?: ToolbarPosition;
  onPositionChange?: (position: ToolbarPosition) => void;
  showSubToolbar?: boolean;
  onToggleSubToolbar?: () => void;
  projectGlyphs?: Record<number, GlyphData>;
  onGetProjectGlyphs?: () => Record<number, GlyphData>;
  unitsPerEm?: number;
  onApplyExtractedStyle?: (profile: ExtractedFontStyleProfile) => void;
}

export const ToolBar: React.FC<ToolBarProps> = React.memo(({
  toolMode,
  setToolMode,
  brushWidth,
  setBrushWidth,
  brushStyle = 'brush',
  setBrushStyle,
  pressureSensitivity = 'normal',
  onChangePressureSensitivity,
  smoothingIntensity = 50,
  onChangeSmoothingIntensity,
  stabilizerStrength = 0,
  onChangeStabilizerStrength,
  gridSettings,
  setGridSettings,
  onOpenTraceModal,
  onOpenPenPresetsModal,
  onOpenPixelStudio,
  onQuickSaveGlyph,
  onOpenExportModal,
  traceEnabled,
  theme,
  activePenPreset,
  userPresets = [],
  onApplyPreset,
  position = 'top',
  onPositionChange,
  showSubToolbar = true,
  onToggleSubToolbar,
  projectGlyphs,
  onGetProjectGlyphs,
  unitsPerEm,
  onApplyExtractedStyle,
}) => {
  const { preferences } = useUserPreferences();
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const buttonSizeClass = getToolbarButtonSizeClasses(preferences.toolbarButtonSize);
  const iconSizeClass = getToolbarIconSizeClasses(preferences.toolbarButtonSize);
  const [showShapeMenu, setShowShapeMenu] = useState(false);
  const [showBrushMenu, setShowBrushMenu] = useState(false);
  const [showGridMenu, setShowGridMenu] = useState(false);
  const [showPositionMenu, setShowPositionMenu] = useState(false);
  const [positionMenuAnchorStyle, setPositionMenuAnchorStyle] = useState<React.CSSProperties>({});

  const viewportWidth = useViewportWidth();
  const isSmScreen = viewportWidth >= 640;

  const effectivePosition: ToolbarPosition =
    isSmScreen || preferences.allowMobileToolbarDock ? position : 'top';
  const orientation =
    effectivePosition === 'top' || effectivePosition === 'bottom' ? 'horizontal' : 'vertical';

  const [brushAnchor, setBrushAnchor] = useState<{ top: number; left?: number; right?: number }>({ top: 100 });
  const [shapeAnchor, setShapeAnchor] = useState<{ top: number; left?: number; right?: number }>({ top: 140 });
  const [gridAnchor, setGridAnchor] = useState<{ top: number; left?: number; right?: number }>({ top: 300 });

  const shapeMenuRef = useRef<HTMLDivElement>(null);
  const brushMenuRef = useRef<HTMLDivElement>(null);
  const gridMenuRef = useRef<HTMLDivElement>(null);
  const desktopBrushPopoverRef = useRef<HTMLDivElement>(null);
  const desktopShapePopoverRef = useRef<HTMLDivElement>(null);
  const desktopGridPopoverRef = useRef<HTMLDivElement>(null);
  const mobileBrushSheetRef = useRef<HTMLDivElement>(null);
  const mobileShapeSheetRef = useRef<HTMLDivElement>(null);
  const mobileGridSheetRef = useRef<HTMLDivElement>(null);
  const positionMenuBtnRef = useRef<HTMLButtonElement>(null);

  const prevIsSmScreenRef = useRef<boolean>(isSmScreen);
  useEffect(() => {
    if (prevIsSmScreenRef.current !== isSmScreen) {
      prevIsSmScreenRef.current = isSmScreen;
      setShowBrushMenu(false);
      setShowShapeMenu(false);
      setShowGridMenu(false);
      setShowPositionMenu(false);
    }
  }, [isSmScreen]);

  useEffect(() => {
    if (!showShapeMenu && !showBrushMenu && !showGridMenu) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent | PointerEvent) => {
      const target = e.target as Node;
      if (
        showShapeMenu &&
        shapeMenuRef.current &&
        !shapeMenuRef.current.contains(target) &&
        (!desktopShapePopoverRef.current || !desktopShapePopoverRef.current.contains(target)) &&
        (!mobileShapeSheetRef.current || !mobileShapeSheetRef.current.contains(target))
      ) {
        setShowShapeMenu(false);
      }
      if (
        showBrushMenu &&
        brushMenuRef.current &&
        !brushMenuRef.current.contains(target) &&
        (!desktopBrushPopoverRef.current || !desktopBrushPopoverRef.current.contains(target)) &&
        (!mobileBrushSheetRef.current || !mobileBrushSheetRef.current.contains(target))
      ) {
        setShowBrushMenu(false);
      }
      if (
        showGridMenu &&
        gridMenuRef.current &&
        !gridMenuRef.current.contains(target) &&
        (!desktopGridPopoverRef.current || !desktopGridPopoverRef.current.contains(target)) &&
        (!mobileGridSheetRef.current || !mobileGridSheetRef.current.contains(target))
      ) {
        setShowGridMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowShapeMenu(false);
        setShowBrushMenu(false);
        setShowGridMenu(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showShapeMenu, showBrushMenu, showGridMenu]);

  const calculateAnchor = useCallback(
    (rect: DOMRect): { top: number; left?: number; right?: number } => {
      const vw = window.visualViewport?.width || window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;
      const minTop = vh < 500 ? 12 : 40;
      const reservedVerticalHeight = Math.min(320, Math.round(vh * 0.55));
      const safeVerticalTop = Math.max(
        minTop,
        Math.min(rect.top - 16, Math.max(minTop, vh - reservedVerticalHeight))
      );
      if (effectivePosition === 'top') {
        const minHorizontalSpace = Math.min(240, Math.round(vh * 0.5));
        return {
          top: Math.max(minTop, Math.min(rect.bottom + 4, Math.max(minTop, vh - minHorizontalSpace))),
          left: Math.max(8, Math.min(vw - 330, rect.left)),
        };
      } else if (effectivePosition === 'bottom') {
        const approxBottomHeight = Math.min(320, Math.round(vh * 0.6));
        return {
          top: Math.max(minTop, Math.min(rect.top - approxBottomHeight, Math.max(minTop, vh - approxBottomHeight - 16))),
          left: Math.max(8, Math.min(vw - 330, rect.left)),
        };
      } else if (effectivePosition === 'left') {
        return {
          top: safeVerticalTop,
          left: Math.max(8, Math.min(vw - 300, rect.right + 6)),
        };
      } else {
        return {
          top: safeVerticalTop,
          right: Math.max(8, Math.min(vw - 300, vw - rect.left + 6)),
        };
      }
    },
    [effectivePosition]
  );

  const handleSetBrushAnchor = useCallback(
    (rect: DOMRect) => {
      setBrushAnchor(calculateAnchor(rect));
    },
    [calculateAnchor]
  );

  const handleSetShapeAnchor = useCallback(
    (rect: DOMRect) => {
      setShapeAnchor(calculateAnchor(rect));
    },
    [calculateAnchor]
  );

  const handleSetGridAnchor = useCallback(
    (rect: DOMRect) => {
      setGridAnchor(calculateAnchor(rect));
    },
    [calculateAnchor]
  );

  const handleOpenPositionMenu = useCallback(
    (rect: DOMRect) => {
      setShowPositionMenu((prev) => {
        if (prev) return false;
        const vw = window.visualViewport?.width || window.innerWidth;
        const vh = window.visualViewport?.height || window.innerHeight;
        const popupWidth = 260;
        const popupHeight = Math.min(230, Math.max(140, vh - 24));
        const minTop = vh < 420 ? 12 : 40;
        let top: number;
        let left: number;

        if (effectivePosition === 'top') {
          top = Math.max(minTop, Math.min(rect.bottom + 4, vh - popupHeight - 12));
          left = Math.max(8, Math.min(vw - popupWidth - 8, rect.left - 100));
        } else if (effectivePosition === 'bottom') {
          top = Math.max(minTop, Math.min(rect.top - popupHeight - 4, vh - popupHeight - 12));
          left = Math.max(8, Math.min(vw - popupWidth - 8, rect.left - 100));
        } else if (effectivePosition === 'left') {
          top = Math.max(minTop, Math.min(rect.top, vh - popupHeight - 12));
          left = Math.max(8, Math.min(vw - popupWidth - 8, rect.right + 6));
        } else {
          top = Math.max(minTop, Math.min(rect.top, vh - popupHeight - 12));
          left = Math.max(8, rect.left - popupWidth - 6);
        }

        setPositionMenuAnchorStyle({
          top: `${top}px`,
          left: `${left}px`,
          maxHeight: `${Math.max(140, vh - 24)}px`,
        });
        return true;
      });
    },
    [effectivePosition]
  );

  const handleCyclePosition = useCallback(() => {
    if (!onPositionChange) return;
    const next: Record<ToolbarPosition, ToolbarPosition> = {
      top: 'bottom',
      bottom: 'left',
      left: 'right',
      right: 'top',
    };
    onPositionChange(next[effectivePosition]);
    setShowPositionMenu(false);
  }, [effectivePosition, onPositionChange]);

  const isCurrentToolShape = SHAPE_TOOLS.some((s) => s.id === toolMode);
  const [lastSelectedShape, setLastSelectedShape] = useState<ToolMode>(() => {
    if (SHAPE_TOOLS.some((s) => s.id === toolMode)) return toolMode;
    return 'circle';
  });

  useEffect(() => {
    if (SHAPE_TOOLS.some((s) => s.id === toolMode)) {
      setLastSelectedShape(toolMode);
    }
  }, [toolMode]);

  const activeShapeMode = isCurrentToolShape ? toolMode : lastSelectedShape;
  const currentShapeTool = SHAPE_TOOLS.find((s) => s.id === activeShapeMode) || SHAPE_TOOLS[0];
  const CurrentShapeIcon = currentShapeTool.icon;

  const isCustomPen = Boolean(
    isCustomPenPreset(activePenPreset) || !PEN_PRESETS.some((p) => p.id === brushStyle)
  );

  const currentPenPreset =
    isCustomPen && activePenPreset
      ? activePenPreset
      : PEN_PRESETS.find((p) => p.id === brushStyle) || PEN_PRESETS[0];

  const currentPresetStyle: BrushStyle =
    'brushStyle' in currentPenPreset && currentPenPreset.brushStyle
      ? currentPenPreset.brushStyle
      : brushStyle;

  const CurrentPenIcon =
    (PEN_ICONS as Record<BrushStyle, React.FC<{ className?: string }>>)[currentPresetStyle] ||
    PEN_ICONS.brush;

  const customPresets = useMemo(() => {
    return (userPresets || []).filter((p) => isCustomPenPreset(p));
  }, [userPresets]);

  const verticalWidthClass =
    preferences.toolbarButtonSize === 'compact'
      ? 'w-10 sm:w-9'
      : preferences.toolbarButtonSize === 'large'
      ? 'w-14 sm:w-12'
      : 'w-12 sm:w-11';

  return (
    <div
      className={`${
        orientation === 'vertical'
          ? `flex flex-col items-center justify-start gap-1 sm:gap-1.5 px-1 py-2 ${
              effectivePosition === 'left' ? 'border-r' : 'border-l'
            } shrink-0 z-20 select-none h-full ${verticalWidthClass} overflow-y-auto overflow-x-hidden no-scrollbar`
          : `flex flex-row items-center justify-center max-sm:justify-start gap-1 sm:gap-1.5 px-2 py-1 ${
              effectivePosition === 'bottom' ? 'border-t' : 'border-b'
            } shrink-0 z-20 select-none w-full h-auto overflow-x-auto no-scrollbar`
      } ${themeClasses.toolbarBg}`}
    >
      {/* Primary Drawing and Editing Tools */}
      <PrimaryToolButtons
        toolMode={toolMode}
        setToolMode={setToolMode}
        isCurrentToolShape={isCurrentToolShape}
        showBrushMenu={showBrushMenu}
        setShowBrushMenu={setShowBrushMenu}
        showShapeMenu={showShapeMenu}
        setShowShapeMenu={setShowShapeMenu}
        showGridMenu={showGridMenu}
        setShowGridMenu={setShowGridMenu}
        brushMenuRef={brushMenuRef}
        shapeMenuRef={shapeMenuRef}
        setBrushAnchorTop={(top) => setBrushAnchor((prev) => ({ ...prev, top }))}
        setShapeAnchorTop={(top) => setShapeAnchor((prev) => ({ ...prev, top }))}
        onSetBrushAnchor={handleSetBrushAnchor}
        onSetShapeAnchor={handleSetShapeAnchor}
        orientation={orientation}
        currentPenPreset={currentPenPreset}
        isCustomPen={isCustomPen}
        CurrentPenIcon={CurrentPenIcon}
        currentShapeTool={currentShapeTool}
        CurrentShapeIcon={CurrentShapeIcon}
        lastSelectedShape={lastSelectedShape}
        gridSettings={gridSettings}
        themeClasses={themeClasses}
      />

      {/* Divider */}
      <div
        className={`hidden sm:block ${
          orientation === 'vertical' ? 'w-6 h-[1px] mx-auto my-1' : 'w-[1px] h-5 my-auto mx-1'
        } ${isLight ? 'bg-stone-300' : 'bg-[var(--fcs-surface-hover)]'}`}
      />

      {/* Desktop View & Snapping Toggles + Quick Actions */}
      <ViewToolButtons
        gridSettings={gridSettings}
        setGridSettings={setGridSettings}
        gridMenuRef={gridMenuRef}
        showGridMenu={showGridMenu}
        setShowGridMenu={setShowGridMenu}
        setShowBrushMenu={setShowBrushMenu}
        setShowShapeMenu={setShowShapeMenu}
        setGridAnchorTop={(top) => setGridAnchor((prev) => ({ ...prev, top }))}
        onSetGridAnchor={handleSetGridAnchor}
        orientation={orientation}
        onQuickSaveGlyph={onQuickSaveGlyph}
        onOpenTraceModal={onOpenTraceModal}
        traceEnabled={traceEnabled}
        themeClasses={themeClasses}
      />

      {/* SubToolbar Toggle Button */}
      {onToggleSubToolbar && (
        <button
          type="button"
          onClick={onToggleSubToolbar}
          aria-pressed={showSubToolbar}
          className={`${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            showSubToolbar ? themeClasses.activeTool : themeClasses.activeToolHover
          }`}
          title={showSubToolbar ? 'ツール詳細（サブツールバー）を隠す' : 'ツール詳細（サブツールバー）を表示'}
          aria-label={showSubToolbar ? 'ツール詳細を隠す' : 'ツール詳細を表示'}
        >
          <Sliders className={iconSizeClass} />
        </button>
      )}

      {/* Toolbar Dock Position Switcher */}
      {onPositionChange && (
        <div
          className={`${preferences.allowMobileToolbarDock ? 'flex' : 'hidden sm:flex'} ${
            orientation === 'vertical' ? 'flex-col mt-auto pt-1' : 'flex-row items-center'
          } shrink-0`}
        >
          {/* Divider before position button */}
          <div
            className={`${preferences.allowMobileToolbarDock ? 'block' : 'hidden sm:block'} ${
              orientation === 'vertical' ? 'w-6 h-[1px] mx-auto my-1' : 'w-[1px] h-5 my-auto mx-1'
            } ${isLight ? 'bg-stone-300' : 'bg-[var(--fcs-surface-hover)]'}`}
          />

          <button
            ref={positionMenuBtnRef}
            type="button"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              handleOpenPositionMenu(rect);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              handleCyclePosition();
            }}
            className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              showPositionMenu ? themeClasses.activeTool : themeClasses.activeToolHover
            }`}
            title={`ツールバー配置を変更 (現在: ${
              effectivePosition === 'top'
                ? '上部'
                : effectivePosition === 'bottom'
                ? '下部'
                : effectivePosition === 'left'
                ? '左側'
                : '右側'
            }) [右クリックで順次切替]`}
            aria-label="ツールバーの配置位置を変更"
          >
            {effectivePosition === 'top' && <PanelTop className={iconSizeClass} />}
            {effectivePosition === 'bottom' && <PanelBottom className={iconSizeClass} />}
            {effectivePosition === 'left' && <PanelLeft className={iconSizeClass} />}
            {effectivePosition === 'right' && <PanelRight className={iconSizeClass} />}
          </button>
        </div>
      )}

      {/* Toolbar Position Selector Popover */}
      {showPositionMenu && (isSmScreen || preferences.allowMobileToolbarDock) && onPositionChange && (
        <ToolbarPositionMenu
          isOpen={showPositionMenu}
          onClose={() => setShowPositionMenu(false)}
          position={effectivePosition}
          onPositionChange={onPositionChange}
          anchorStyle={positionMenuAnchorStyle}
          themeClasses={themeClasses}
          isLight={isLight}
        />
      )}

      {/* Desktop Brush Popover */}
      {showBrushMenu && isSmScreen && (
        <DesktopBrushMenuPopover
          isOpen={showBrushMenu && isSmScreen}
          anchorTop={brushAnchor.top}
          anchorLeft={brushAnchor.left}
          anchorRight={brushAnchor.right}
          onClose={() => setShowBrushMenu(false)}
          brushStyle={brushStyle}
          setBrushStyle={setBrushStyle}
          brushWidth={brushWidth}
          setBrushWidth={setBrushWidth}
          setToolMode={setToolMode}
          pressureSensitivity={pressureSensitivity}
          onChangePressureSensitivity={onChangePressureSensitivity}
          smoothingIntensity={smoothingIntensity}
          onChangeSmoothingIntensity={onChangeSmoothingIntensity}
          stabilizerStrength={stabilizerStrength}
          onChangeStabilizerStrength={onChangeStabilizerStrength}
          activePenPreset={activePenPreset}
          customPresets={customPresets}
          onApplyPreset={onApplyPreset}
          onOpenPenPresetsModal={onOpenPenPresetsModal}
          onOpenPixelStudio={onOpenPixelStudio}
          projectGlyphs={projectGlyphs}
          onGetProjectGlyphs={onGetProjectGlyphs}
          unitsPerEm={unitsPerEm}
          onApplyExtractedStyle={onApplyExtractedStyle}
          themeClasses={themeClasses}
          isLight={isLight}
          popoverRef={desktopBrushPopoverRef}
        />
      )}

      {/* Desktop Shape Popover */}
      {showShapeMenu && isSmScreen && (
        <DesktopShapeMenuPopover
          isOpen={showShapeMenu && isSmScreen}
          anchorTop={shapeAnchor.top}
          anchorLeft={shapeAnchor.left}
          anchorRight={shapeAnchor.right}
          onClose={() => setShowShapeMenu(false)}
          toolMode={toolMode}
          setToolMode={setToolMode}
          setLastSelectedShape={setLastSelectedShape}
          themeClasses={themeClasses}
          isLight={isLight}
          popoverRef={desktopShapePopoverRef}
        />
      )}

      {/* Desktop Grid Settings Popover */}
      {showGridMenu && isSmScreen && (
        <DesktopGridMenuPopover
          isOpen={showGridMenu && isSmScreen}
          anchorTop={gridAnchor.top}
          anchorLeft={gridAnchor.left}
          anchorRight={gridAnchor.right}
          onClose={() => setShowGridMenu(false)}
          gridSettings={gridSettings}
          setGridSettings={setGridSettings}
          themeClasses={themeClasses}
          isLight={isLight}
          popoverRef={desktopGridPopoverRef}
          upm={unitsPerEm}
        />
      )}

      {/* Mobile Brush Presets Drawer (Bottom Sheet) */}
      <MobileBrushMenuSheet
        isOpen={showBrushMenu && !isSmScreen}
        onClose={() => setShowBrushMenu(false)}
        sheetRef={mobileBrushSheetRef}
        themeClasses={themeClasses}
        isLight={isLight}
        onOpenPenPresetsModal={onOpenPenPresetsModal}
        customPresets={customPresets}
        activePenPreset={activePenPreset}
        onApplyPreset={onApplyPreset}
        setToolMode={setToolMode}
        PEN_ICONS={PEN_ICONS}
        brushStyle={brushStyle}
        setBrushStyle={setBrushStyle}
        brushWidth={brushWidth}
        setBrushWidth={setBrushWidth}
        pressureSensitivity={pressureSensitivity}
        onChangePressureSensitivity={onChangePressureSensitivity}
        smoothingIntensity={smoothingIntensity}
        onChangeSmoothingIntensity={onChangeSmoothingIntensity}
        stabilizerStrength={stabilizerStrength}
        onChangeStabilizerStrength={onChangeStabilizerStrength}
      />

      {/* Mobile Shapes Selection Drawer (Bottom Sheet) */}
      <MobileShapeMenuSheet
        isOpen={showShapeMenu && !isSmScreen}
        onClose={() => setShowShapeMenu(false)}
        sheetRef={mobileShapeSheetRef}
        themeClasses={themeClasses}
        isLight={isLight}
        toolMode={toolMode}
        setToolMode={setToolMode}
        setLastSelectedShape={setLastSelectedShape}
        SHAPE_TOOLS={SHAPE_TOOLS}
      />

      {/* Mobile Grid Settings Drawer (Bottom Sheet) */}
      <MobileGridMenuSheet
        isOpen={showGridMenu && !isSmScreen}
        onClose={() => setShowGridMenu(false)}
        sheetRef={mobileGridSheetRef}
        themeClasses={themeClasses}
        isLight={isLight}
        gridSettings={gridSettings}
        setGridSettings={setGridSettings}
        onOpenTraceModal={onOpenTraceModal}
        onOpenPixelStudio={onOpenPixelStudio}
        onQuickSaveGlyph={onQuickSaveGlyph}
        onOpenExportModal={onOpenExportModal}
        upm={unitsPerEm}
      />
    </div>
  );
});

ToolBar.displayName = 'ToolBar';
export default ToolBar;
