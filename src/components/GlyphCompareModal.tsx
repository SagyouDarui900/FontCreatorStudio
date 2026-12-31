import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { X, Maximize2, Minimize2 } from 'lucide-react';
import { FontProject, GlyphData, GlyphOverlaySettings } from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { contoursToSvgPath, groupContoursForRendering, getSafeGlyphViewBox } from '../utils/path';
import { DEFAULT_UPM, resolveCanvasMetrics } from '../utils/font/constants';
import { pickFallbackCompareTarget, resolveOverlayReferenceGlyph } from '../utils/glyphOverlay';
import { analyzeSequenceBalance, computeGlyphBalanceMetrics } from '../utils/glyphBalance';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalFooter } from './modals/ModalFooter';
import { COMMON_COMPARE_PAIRS, type DrawnCompareCharEntry } from './glyphCompare/comparePresets';
import { GlyphOverlayCompareTab } from './glyphCompare/GlyphOverlayCompareTab';
import { GlyphBalanceCompareTab } from './glyphCompare/GlyphBalanceCompareTab';

interface GlyphCompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  activeChar: string;
  activeUnicode?: number;
  activeIvsKey?: string | null;
  overlaySettings: GlyphOverlaySettings;
  onChangeOverlaySettings: React.Dispatch<React.SetStateAction<GlyphOverlaySettings>>;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  /** Optional initial reference character when jumping from Quality/Diagnostics. */
  initialReferenceChar?: string;
  /** Optional initial reference unicode when jumping from Quality/Diagnostics. */
  initialReferenceUnicode?: number;
  /** Optional initial reference IVS key when comparing against a variant. */
  initialReferenceIvsKey?: string;
  /** Optional callback after confirming overlay changes. */
  onConfirmClose?: () => void;
}

export const GlyphCompareModal: React.FC<GlyphCompareModalProps> = ({
  isOpen,
  onClose,
  project,
  activeChar,
  activeUnicode,
  activeIvsKey,
  overlaySettings,
  onChangeOverlaySettings,
  theme,
  onShowToast,
  initialReferenceChar,
  initialReferenceUnicode,
  initialReferenceIvsKey,
  onConfirmClose,
}) => {
  const themeClasses = getThemeClasses(theme);
  const isLight = isLightTheme(theme);
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;
  const offsetRange = Math.max(100, Math.round(upm * 0.5));
  const offsetStep = Math.max(1, Math.round(5 * emScale));
  const resolvedMetrics = useMemo(
    () => resolveCanvasMetrics(project.metadata, upm),
    [project.metadata, upm]
  );

  // Fullscreen & compare view mode state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [compareMode, setCompareMode] = useState<'overlay' | 'balance'>('overlay');
  const [balanceInput, setBalanceInput] = useState<string>('永あアAa1');
  const [showJizuraFrames, setShowJizuraFrames] = useState<boolean>(true);
  const [glyphSearchQuery, setGlyphSearchQuery] = useState('');

  // Snapshot overlaySettings upon opening so Cancel / X / Backdrop / Esc rolls back safely
  const snapshotRef = useRef<GlyphOverlaySettings | null>(null);
  const overlaySettingsRef = useRef(overlaySettings);
  overlaySettingsRef.current = overlaySettings;
  const projectRef = useRef(project);
  projectRef.current = project;
  const wasOpenRef = useRef<boolean>(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      snapshotRef.current = { ...overlaySettingsRef.current };
      const currentProject = projectRef.current;
      // Automatically enable overlay comparison when opening the modal so it's active immediately
      onChangeOverlaySettings((prev) => {
        if (initialReferenceChar || initialReferenceUnicode !== undefined || initialReferenceIvsKey) {
          const ivsVariant = initialReferenceIvsKey
            ? currentProject.ivsVariants?.[initialReferenceIvsKey]
            : undefined;
          const refChar =
            ivsVariant?.glyph?.char ||
            initialReferenceChar ||
            (initialReferenceUnicode ? String.fromCodePoint(initialReferenceUnicode) : '');
          const refUni =
            ivsVariant?.baseUnicode ??
            initialReferenceUnicode ??
            (refChar.codePointAt(0) ?? 0);
          return {
            ...prev,
            enabled: true,
            referenceChar: refChar,
            referenceUnicode: refUni,
            referenceIvsKey: initialReferenceIvsKey,
          };
        }

        const existingRef = resolveOverlayReferenceGlyph(prev, currentProject);
        const hasValidRef = Boolean(existingRef && isGlyphCompleted(existingRef));
        if (!hasValidRef) {
          const activeUni = activeUnicode ?? activeChar?.codePointAt(0);
          const preferred = activeChar
            ? COMMON_COMPARE_PAIRS[activeChar] || ['日', '木', '口', 'あ', 'O']
            : ['日', '木', '口', 'あ', 'O'];
          const fallback = pickFallbackCompareTarget(
            currentProject,
            activeUni,
            activeIvsKey,
            preferred
          );
          if (fallback) {
            return {
              ...prev,
              enabled: true,
              referenceChar: fallback.char,
              referenceUnicode: fallback.unicode,
              referenceIvsKey: fallback.ivsKey,
            };
          }
        }

        return {
          ...prev,
          enabled: true,
        };
      });
    }
    wasOpenRef.current = isOpen;
  }, [
    isOpen,
    activeChar,
    activeUnicode,
    activeIvsKey,
    initialReferenceChar,
    initialReferenceUnicode,
    initialReferenceIvsKey,
    onChangeOverlaySettings,
  ]);

  const handleCancel = useCallback(() => {
    if (snapshotRef.current) {
      onChangeOverlaySettings(snapshotRef.current);
      snapshotRef.current = null;
    }
    onClose();
  }, [onChangeOverlaySettings, onClose]);

  const handleConfirm = useCallback(() => {
    snapshotRef.current = null;
    if (onConfirmClose) {
      onConfirmClose();
    } else {
      onClose();
    }
  }, [onConfirmClose, onClose]);

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          handleCancel();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, handleCancel]);

  // Get recommendations for activeChar
  const recommendedChars = useMemo(() => {
    if (!activeChar) return ['日', '木', '口', 'あ', 'O'];
    return COMMON_COMPARE_PAIRS[activeChar] || ['日', '木', '口', 'あ', 'O'];
  }, [activeChar]);

  const resolvedActiveUni = activeUnicode ?? activeChar?.codePointAt(0);

  // Sibling IVS variants for the active character
  const activeCharIvsVariants = useMemo(() => {
    if (resolvedActiveUni === undefined || !project.ivsVariants) return [];
    return Object.values(project.ivsVariants)
      .filter((v) => v && v.baseUnicode === resolvedActiveUni)
      .sort((a, b) => a.selectorCode - b.selectorCode);
  }, [project.ivsVariants, resolvedActiveUni]);

  // List of all drawn characters in project (includes vector, pixel-only, and IVS glyphs)
  const projectDrawnChars = useMemo<DrawnCompareCharEntry[]>(() => {
    const glyphList = Object.values(project.glyphs || {}) as GlyphData[];
    const baseEntries: DrawnCompareCharEntry[] = glyphList
      .filter((g) => isGlyphCompleted(g))
      .map((g) => ({
        key: `base-${g.unicode}`,
        char: g.char || String.fromCodePoint(g.unicode),
        label: g.char || String.fromCodePoint(g.unicode),
        unicode: g.unicode,
        ivsKey: undefined,
      }))
      .sort((a, b) => a.unicode - b.unicode);

    const ivsEntries: DrawnCompareCharEntry[] = Object.values(project.ivsVariants || {})
      .filter((v) => v?.glyph && isGlyphCompleted(v.glyph))
      .map((v) => {
        const vsHex = v.selectorCode.toString(16).toUpperCase();
        const ch = v.glyph.char || String.fromCodePoint(v.baseUnicode);
        return {
          key: `ivs-${v.id}`,
          char: ch,
          label: `${ch} (IVS:${vsHex})`,
          unicode: v.baseUnicode,
          ivsKey: v.id,
        };
      })
      .sort((a, b) => a.unicode - b.unicode || a.label.localeCompare(b.label));

    return [...baseEntries, ...ivsEntries];
  }, [project.glyphs, project.ivsVariants]);

  const filteredDrawnChars = useMemo(() => {
    const query = glyphSearchQuery.trim().toLowerCase();
    const filtered = query
      ? projectDrawnChars.filter(
          (g) =>
            g.char.toLowerCase().includes(query) ||
            g.label.toLowerCase().includes(query) ||
            g.unicode.toString(16).toLowerCase().includes(query.replace(/^u\+/i, ''))
        )
      : projectDrawnChars;
    return filtered.slice(0, 240);
  }, [projectDrawnChars, glyphSearchQuery]);

  // Live preview contours for active + reference glyphs
  const activePreviewData = useMemo(() => {
    const glyph =
      activeIvsKey && project.ivsVariants?.[activeIvsKey]
        ? project.ivsVariants[activeIvsKey]?.glyph
        : resolvedActiveUni !== undefined
        ? project.glyphs[resolvedActiveUni]
        : undefined;
    const contours = glyph
      ? resolveGlyphContoursForTools(glyph, project.metadata, project.pixelFontSettings)
      : [];
    return {
      glyph,
      contours,
      groups: groupContoursForRendering(contours),
    };
  }, [activeIvsKey, project.ivsVariants, resolvedActiveUni, project.glyphs, project.metadata, project.pixelFontSettings]);

  const refPreviewData = useMemo(() => {
    const refGlyph = resolveOverlayReferenceGlyph(overlaySettings, project);
    const contours = refGlyph
      ? resolveGlyphContoursForTools(refGlyph, project.metadata, project.pixelFontSettings)
      : [];
    return {
      glyph: refGlyph,
      contours,
      groups: groupContoursForRendering(contours),
      outlinePath: contours.length > 0 ? contoursToSvgPath(contours) : '',
    };
  }, [overlaySettings, project]);

  const safeOverlayViewBox = useMemo(
    () => getSafeGlyphViewBox([...activePreviewData.contours, ...refPreviewData.contours], upm),
    [activePreviewData.contours, refPreviewData.contours, upm]
  );

  const handleSelectRefChar = (char: string, unicode?: number, ivsKey?: string) => {
    onChangeOverlaySettings((prev) => ({
      ...prev,
      enabled: true,
      referenceChar: char,
      referenceUnicode: unicode ?? (char.codePointAt(0) ?? 0),
      referenceIvsKey: ivsKey,
    }));
    const label = ivsKey ? `${char} (IVS:${ivsKey.split('_')[1] || ivsKey})` : char;
    onShowToast?.(`「${label}」を比較参照文字に設定しました`, 'info');
  };

  const handleResetTransform = () => {
    onChangeOverlaySettings((prev) => ({
      ...prev,
      offsetX: 0,
      offsetY: 0,
      scale: 1.0,
      opacity: 0.45,
    }));
    onShowToast?.('比較レイヤーの位置とスケールをリセットしました', 'info');
  };

  const balanceChars = useMemo(() => {
    const raw = Array.from(balanceInput.trim() || '永あアAa1').filter((ch) => ch.trim().length > 0);
    const deduped = Array.from(new Set(raw)).slice(0, 10);
    return deduped.length > 0 ? deduped : ['永', 'あ', 'ア', 'A', 'a', '1'];
  }, [balanceInput]);

  const balanceMetricsList = useMemo(
    () => balanceChars.map((ch) => computeGlyphBalanceMetrics(ch, project, upm)),
    [balanceChars, project, upm]
  );

  const balanceAnalysis = useMemo(
    () => analyzeSequenceBalance(balanceMetricsList),
    [balanceMetricsList]
  );

  if (!isOpen) return null;

  const halfUpm = upm / 2;
  const refTransform = `translate(${overlaySettings.offsetX ?? 0}, ${overlaySettings.offsetY ?? 0}) translate(${halfUpm}, ${halfUpm}) scale(${overlaySettings.scale ?? 1}) translate(${-halfUpm}, ${-halfUpm})`;
  const previewColor = overlaySettings.color || (isLight ? '#0284c7' : '#38bdf8');
  const previewMode = overlaySettings.renderMode || 'outline';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="グリフ重ね合わせ比較"
      className={`fixed inset-0 z-[60] ${
        isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col'
          : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none'
      }`}
      onClick={handleCancel}
    >
      <div
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${themeClasses.textPrimary} ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none'
            : `w-full h-[100dvh] sm:h-auto sm:max-w-3xl border-0 sm:border rounded-none sm:rounded-2xl sm:max-h-[92vh] ${themeClasses.border}`
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-5 sm:py-3 sm:pt-3 border-b flex items-center justify-between shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
        >
          <div className="flex items-center space-x-2.5 min-w-0 flex-1 pr-2">
            <div className="min-w-0 flex-1 flex flex-col lg:flex-row lg:items-baseline lg:gap-3">
              <h2 className="text-sm sm:text-base font-bold flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="truncate">グリフ重ね合わせ比較 (Overlay Compare)</span>
                {isFullscreen && (
                  <span className={`text-[10px] px-2 py-0.5 rounded-md font-medium shrink-0 ${themeClasses.accentBtn}`}>
                    全画面モード
                  </span>
                )}
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-md font-bold border shrink-0 ${
                    overlaySettings.enabled
                      ? themeClasses.accentBadge
                      : `${themeClasses.subtoolbarBg} ${themeClasses.textMuted}`
                  }`}
                >
                  {overlaySettings.enabled ? 'ON' : 'OFF'}
                </span>
              </h2>
              <p className={`text-xs hidden sm:block truncate ${themeClasses.textMuted}`}>
                作成中の文字に他文字を半透明・輪郭で重ね、骨格や太さのバランスを検査
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0">
            {/* Fullscreen Toggle */}
            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 transition-colors cursor-pointer ${
                isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">通常</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">全画面</span>
                </>
              )}
            </button>
            <button
              onClick={handleCancel}
              className={`p-1.5 max-sm:min-w-[40px] max-sm:min-h-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="キャンセルして閉じる (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mode Switcher Bar */}
        <div
          className={`px-3.5 sm:px-5 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          role="tablist"
          aria-label="比較モード切替"
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              role="tab"
              aria-selected={compareMode === 'overlay'}
              onClick={() => setCompareMode('overlay')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold border whitespace-nowrap transition-colors cursor-pointer ${
                compareMode === 'overlay'
                  ? `${themeClasses.activeTool} border-transparent`
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
              }`}
            >
              重ね合わせ比較
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={compareMode === 'balance'}
              onClick={() => setCompareMode('balance')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold border whitespace-nowrap transition-colors cursor-pointer ${
                compareMode === 'balance'
                  ? `${themeClasses.activeTool} border-transparent`
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
              }`}
            >
              字面・混植バランス
            </button>
          </div>
          {compareMode === 'balance' && (
            <span className={`text-[11px] tabular-nums ${themeClasses.textMuted}`}>
              {balanceAnalysis.avgJapaneseInkPercent !== null
                ? `和文平均黒み率 ${balanceAnalysis.avgJapaneseInkPercent}%`
                : '和文・欧文の字面と黒み濃度を横並び検査'}
            </span>
          )}
        </div>

        {/* Modal Body */}
        {compareMode === 'overlay' ? (
          <GlyphOverlayCompareTab
            project={project}
            activeChar={activeChar}
            resolvedActiveUni={resolvedActiveUni}
            activeIvsKey={activeIvsKey}
            overlaySettings={overlaySettings}
            onChangeOverlaySettings={onChangeOverlaySettings}
            theme={theme}
            themeClasses={themeClasses}
            isLight={isLight}
            upm={upm}
            emScale={emScale}
            halfUpm={halfUpm}
            offsetRange={offsetRange}
            offsetStep={offsetStep}
            resolvedMetrics={resolvedMetrics}
            safeOverlayViewBox={safeOverlayViewBox}
            refTransform={refTransform}
            previewColor={previewColor}
            previewMode={previewMode}
            activePreviewData={activePreviewData}
            refPreviewData={refPreviewData}
            recommendedChars={recommendedChars}
            activeCharIvsVariants={activeCharIvsVariants}
            projectDrawnChars={projectDrawnChars}
            filteredDrawnChars={filteredDrawnChars}
            glyphSearchQuery={glyphSearchQuery}
            onGlyphSearchQueryChange={setGlyphSearchQuery}
            onSelectRefChar={handleSelectRefChar}
            onResetTransform={handleResetTransform}
          />
        ) : (
          <GlyphBalanceCompareTab
            themeClasses={themeClasses}
            isLight={isLight}
            upm={upm}
            emScale={emScale}
            activeChar={activeChar}
            balanceInput={balanceInput}
            onBalanceInputChange={setBalanceInput}
            balanceChars={balanceChars}
            showJizuraFrames={showJizuraFrames}
            onShowJizuraFramesChange={setShowJizuraFrames}
            resolvedMetrics={resolvedMetrics}
            balanceMetricsList={balanceMetricsList}
            balanceAnalysis={balanceAnalysis}
          />
        )}

        {/* Footer */}
        <ModalFooter
          primaryLabel="完了 (キャンバスに反映)"
          onPrimary={handleConfirm}
          onCancel={handleCancel}
          cancelLabel="キャンセル"
          leftInfo={
            <span className={`text-xs ${themeClasses.textMuted}`}>
              {compareMode === 'balance' ? (
                <>
                  字面比較中:{' '}
                  <strong className={themeClasses.accentText}>{balanceChars.join('')}</strong>
                </>
              ) : (
                <>
                  選択中: 「<strong className={themeClasses.accentText}>{overlaySettings.referenceChar || '未設定'}</strong>」
                  {refPreviewData.groups.length === 0 && (
                    <span className="ml-1 opacity-80">(未作成)</span>
                  )}
                </>
              )}
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>
    </div>
  );
};
