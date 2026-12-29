import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  RotateCcw,
  Check,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { FontProject, GlyphData, GlyphOverlaySettings } from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { contoursToSvgPath, groupContoursForRendering, getSafeGlyphViewBox } from '../utils/path';
import { DEFAULT_UPM, resolveCanvasMetrics } from '../utils/font/constants';
import { pickFallbackCompareTarget, resolveOverlayReferenceGlyph } from '../utils/glyphOverlay';
import { analyzeSequenceBalance, computeGlyphBalanceMetrics } from '../utils/glyphBalance';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalFooter } from './modals/ModalFooter';
import { SliderRow } from './modals/SliderRow';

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

// Recommended paired characters for visual harmony & stroke balance check
const COMMON_COMPARE_PAIRS: Record<string, string[]> = {
  '日': ['目', '白', '田', '由', '申', '百', '旧'],
  '目': ['日', '自', '見', '耳', '月'],
  '木': ['本', '林', '森', '札', '休', '末', '未'],
  '本': ['木', '体', '札', '末'],
  '口': ['品', '呂', '員', '団', '回', '日'],
  '大': ['太', '犬', '天', '夫', '矢'],
  '人': ['入', '八', '个', '大'],
  '土': ['士', '干', '工', '王', '生'],
  '山': ['出', '川', '岩', '岸'],
  '水': ['氷', '永', '川', '泉'],
  '川': ['州', '順', '山', '水'],
  '心': ['必', '忘', '思', '志'],
  '火': ['炎', '灯', '焼', '水'],
  '田': ['由', '甲', '申', '男', '日'],
  '中': ['串', '虫', '忠', '沖'],
  '月': ['明', '有', '朝', '日'],
  '女': ['安', '好', '妹', '母'],
  '子': ['字', '学', '好', '孝'],
  '糸': ['紙', '結', '給', '納', '終'],
  '言': ['語', '話', '記', '詰', '計'],
  '手': ['打', '押', '持', '指', '毛'],
  'あ': ['お', 'め', 'ぬ', 'ぁ', 'む'],
  'い': ['り', 'こ', 'ぃ', '八'],
  'う': ['え', 'ら', 'ぅ', 'ラ'],
  'え': ['う', 'れ', 'ぇ', '元'],
  'お': ['あ', 'む', 'ぉ'],
  'か': ['が', 'わ', 'れ', '力'],
  'き': ['ぎ', 'さ', 'ち', 'ま'],
  'さ': ['き', 'ち', 'ざ'],
  'す': ['ず', 'ま', 'む', 'お'],
  'せ': ['ぜ', 'サ', '廿'],
  'た': ['な', 'に', 'だ'],
  'ち': ['ら', 'さ', 'き', 'ぢ'],
  'つ': ['づ', 'っ', 'う', 'て'],
  'と': ['ど', 'て', 'ヒ'],
  'な': ['た', 'は', 'ま', 'ぬ'],
  'に': ['こ', 'た', 'は', 'り'],
  'ぬ': ['め', 'ね', 'わ', 'あ'],
  'ね': ['れ', 'わ', 'ぬ', 'ほ'],
  'の': ['め', 'ぬ', 'の', 'ゐ'],
  'は': ['ほ', 'ま', 'な', 'ば', 'ぱ'],
  'A': ['H', 'V', 'M', 'N', 'W'],
  'H': ['A', 'E', 'F', 'M', 'N'],
  'M': ['N', 'W', 'H', 'A'],
  'N': ['M', 'H', 'Z'],
  'S': ['C', 'G', '8', '5'],
  'W': ['M', 'V', 'A'],
  'O': ['Q', 'C', 'G', 'D', '0'],
  'Q': ['O', 'C', 'G', '0'],
  'B': ['P', 'R', 'D', '8'],
  'P': ['B', 'R', 'F', 'D'],
  'R': ['B', 'P', 'K'],
  'E': ['F', 'L', 'T', 'H'],
  'F': ['E', 'P', 'T'],
  'a': ['e', 'o', 'd', 'q'],
  'e': ['o', 'c', 'a', 's'],
  'g': ['q', 'y', 'p', 'o'],
  'o': ['e', 'c', 'a', '0'],
  's': ['c', 'a', 'e', 'z'],
  'n': ['m', 'h', 'u', 'r'],
  'm': ['n', 'w', 'u'],
  'p': ['q', 'b', 'd'],
  'b': ['d', 'p', 'q', 'h'],
  'd': ['b', 'p', 'q', 'o'],
};

const COLOR_OPTIONS = [
  { name: 'Sky Blue', hex: '#0284c7' },
  { name: 'Coral Pink', hex: '#f43f5e' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Violet', hex: '#8b5cf6' },
  { name: 'Amber Gold', hex: '#f59e0b' },
  { name: 'Cyan', hex: '#06b6d4' },
];

type OverlayRenderMode = GlyphOverlaySettings['renderMode'];

const isOverlayRenderMode = (value: string): value is OverlayRenderMode =>
  value === 'outline' || value === 'fill' || value === 'difference';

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
  const projectDrawnChars = useMemo(() => {
    const glyphList = Object.values(project.glyphs || {}) as GlyphData[];
    const baseEntries = glyphList
      .filter((g) => isGlyphCompleted(g))
      .map((g) => ({
        key: `base-${g.unicode}`,
        char: g.char || String.fromCodePoint(g.unicode),
        label: g.char || String.fromCodePoint(g.unicode),
        unicode: g.unicode,
        ivsKey: undefined as string | undefined,
      }))
      .sort((a, b) => a.unicode - b.unicode);

    const ivsEntries = Object.values(project.ivsVariants || {})
      .filter((v) => v?.glyph && isGlyphCompleted(v.glyph))
      .map((v) => {
        const vsHex = v.selectorCode.toString(16).toUpperCase();
        const ch = v.glyph.char || String.fromCodePoint(v.baseUnicode);
        return {
          key: `ivs-${v.id}`,
          char: ch,
          label: `${ch} (IVS:${vsHex})`,
          unicode: v.baseUnicode,
          ivsKey: v.id as string | undefined,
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
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Toggle + Character Pickers */}
          <div className="lg:col-span-6 space-y-3">
            {/* Master Enable Switch */}
            <div
              className={`p-3 rounded-lg border flex items-center justify-between transition-colors ${
                overlaySettings.enabled
                  ? themeClasses.accentBadge
                  : themeClasses.subtoolbarBg
              }`}
            >
              <div className="flex items-center space-x-2.5">
                <div>
                  <div className="text-xs font-bold">重ね合わせ比較レイヤーを表示</div>
                  <div className={`text-[10px] ${themeClasses.textMuted}`}>
                    現在編集中の文字「{activeChar || '未選択'}」の上に半透明で重ねて表示
                  </div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(overlaySettings?.enabled)}
                  onChange={(e) =>
                    onChangeOverlaySettings((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-stone-400/50 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {/* Live Overlay Preview Stage */}
            <div className={`p-2.5 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
              <div className="flex items-center justify-between mb-1.5 text-[11px]">
                <span className="font-bold">重ね合わせプレビュー</span>
                <span className={`font-mono text-[10px] tabular-nums ${themeClasses.textMuted}`}>
                  編集:「{activeChar || '-'}{activeIvsKey ? ` (IVS:${activeIvsKey.split('_')[1] || ''})` : ''}」 / 比較:「
                  {overlaySettings.referenceChar || '-'}
                  {overlaySettings.referenceIvsKey
                    ? ` (IVS:${overlaySettings.referenceIvsKey.split('_')[1] || ''})`
                    : ''}
                  」
                </span>
              </div>
              <div className={`relative h-40 sm:h-44 rounded-lg border flex items-center justify-center overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
                <svg viewBox={safeOverlayViewBox} className="w-full h-full max-w-[176px] max-h-[176px]">
                  <line
                    x1={0}
                    y1={resolvedMetrics.baselineY}
                    x2={upm}
                    y2={resolvedMetrics.baselineY}
                    stroke="#f87171"
                    strokeWidth={2 * emScale}
                    strokeDasharray={`${8 * emScale} ${8 * emScale}`}
                    opacity={0.5}
                  />
                  <line
                    x1={halfUpm}
                    y1={0}
                    x2={halfUpm}
                    y2={upm}
                    stroke={isLight ? '#d6d3d1' : '#334155'}
                    strokeWidth={1.5 * emScale}
                    strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                    opacity={0.6}
                  />
                  {/* Active glyph */}
                  {activePreviewData.groups.map((g) => (
                    <path
                      key={`active-${g.id}`}
                      d={g.d}
                      fill={isLight ? '#1c1917' : '#e2e8f0'}
                      fillRule={g.fillRule}
                      opacity={0.85}
                    />
                  ))}
                  {/* Reference overlay glyph */}
                  {refPreviewData.groups.length > 0 && (
                    <g opacity={overlaySettings.opacity ?? 0.45} transform={refTransform}>
                      {overlaySettings.showMetrics && refPreviewData.glyph?.advanceWidth && (
                        <>
                          <line
                            x1={refPreviewData.glyph.lsb || 0}
                            y1={0}
                            x2={refPreviewData.glyph.lsb || 0}
                            y2={upm}
                            stroke={previewColor}
                            strokeWidth={2 * emScale}
                            strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                          />
                          <line
                            x1={refPreviewData.glyph.advanceWidth}
                            y1={0}
                            x2={refPreviewData.glyph.advanceWidth}
                            y2={upm}
                            stroke={previewColor}
                            strokeWidth={2 * emScale}
                            strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                          />
                        </>
                      )}
                      {previewMode === 'outline' && refPreviewData.outlinePath && (
                        <path
                          d={refPreviewData.outlinePath}
                          fill="none"
                          stroke={previewColor}
                          strokeWidth={4 * emScale}
                          strokeDasharray={`${6 * emScale} ${4 * emScale}`}
                        />
                      )}
                      {previewMode === 'fill' &&
                        refPreviewData.groups.map((g) => (
                          <path
                            key={`ref-fill-${g.id}`}
                            d={g.d}
                            fill={previewColor}
                            fillRule={g.fillRule}
                          />
                        ))}
                      {previewMode === 'difference' && (
                        <>
                          {refPreviewData.groups.map((g) => (
                            <path
                              key={`ref-diff-${g.id}`}
                              d={g.d}
                              fill={previewColor}
                              fillRule={g.fillRule}
                              opacity={0.35}
                            />
                          ))}
                          {refPreviewData.outlinePath && (
                            <path
                              d={refPreviewData.outlinePath}
                              fill="none"
                              stroke={previewColor}
                              strokeWidth={3 * emScale}
                            />
                          )}
                        </>
                      )}
                    </g>
                  )}
                </svg>
                {refPreviewData.groups.length === 0 && (
                  <div
                    className={`absolute bottom-1.5 inset-x-2 text-center text-[10px] px-2 py-0.5 rounded border pointer-events-none ${themeClasses.subtoolbarBg} ${themeClasses.textMuted} ${themeClasses.border}`}
                  >
                    「{overlaySettings.referenceChar || '未設定'}」は未作成です（下の一覧から作成済み文字を選択）
                  </div>
                )}
              </div>
            </div>

            {/* Quick Recommend Pairs */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold flex items-center gap-1.5">
                  <span>「{activeChar || ''}」の比較対象文字</span>
                </label>
                <span className={`text-[10px] ${themeClasses.textMuted}`}>ワンクリックで切替</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recommendedChars.map((ch) => {
                  const isSelected = !overlaySettings.referenceIvsKey && overlaySettings.referenceChar === ch;
                  const isDrawn = isGlyphCompleted(project.glyphs[ch.codePointAt(0) ?? 0]);
                  return (
                    <button
                      key={ch}
                      onClick={() => handleSelectRefChar(ch)}
                      className={`w-9 h-9 rounded-xl border text-sm font-bold flex items-center justify-center transition-colors cursor-pointer ${
                        isSelected
                          ? `${themeClasses.activeTool} border-transparent`
                          : isDrawn
                          ? `${themeClasses.accentBadge} ${themeClasses.activeToolHover}`
                          : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      {ch}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sibling IVS / Base Variants quick compare */}
            {activeCharIvsVariants.length > 0 && resolvedActiveUni !== undefined && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold">基底字 / IVS 異体字を比較</label>
                  <span className={`text-[10px] ${themeClasses.textMuted}`}>
                    {activeCharIvsVariants.length}件の異体字
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectRefChar(activeChar || String.fromCodePoint(resolvedActiveUni), resolvedActiveUni)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                      !overlaySettings.referenceIvsKey && overlaySettings.referenceUnicode === resolvedActiveUni
                        ? `${themeClasses.activeTool} border-transparent`
                        : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    {activeChar} 基底字
                  </button>
                  {activeCharIvsVariants.map((variant) => {
                    const vsHex = variant.selectorCode.toString(16).toUpperCase();
                    const ch = variant.glyph?.char || String.fromCodePoint(variant.baseUnicode);
                    const isSelected = overlaySettings.referenceIvsKey === variant.id;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => handleSelectRefChar(ch, variant.baseUnicode, variant.id)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          isSelected
                            ? `${themeClasses.activeTool} border-transparent`
                            : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                        }`}
                      >
                        {ch} IVS:{vsHex}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Project Drawn Glyphs Selector */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-bold opacity-90 tabular-nums">
                  プロジェクト内の作成済み文字から選択 ({projectDrawnChars.length}件)
                </label>
                <input
                  type="search"
                  value={glyphSearchQuery}
                  onChange={(e) => setGlyphSearchQuery(e.target.value)}
                  placeholder="文字 / U+"
                  aria-label="作成済み文字を検索"
                  className={`w-24 sm:w-32 px-2 py-1 rounded-md border text-[11px] outline-hidden ${themeClasses.cardBg}`}
                />
              </div>
              <div className={`flex flex-wrap gap-1 max-h-28 lg:max-h-56 overflow-y-auto p-1.5 rounded-lg border ${themeClasses.subtoolbarBg}`}>
                {projectDrawnChars.length === 0 ? (
                  <div className={`text-xs p-2 ${themeClasses.textMuted}`}>まだ作成済みの文字がありません</div>
                ) : filteredDrawnChars.length === 0 ? (
                  <div className={`text-xs p-2 ${themeClasses.textMuted}`}>一致する作成済み文字がありません</div>
                ) : (
                  filteredDrawnChars.map((g) => {
                    const isSelected = g.ivsKey
                      ? overlaySettings.referenceIvsKey === g.ivsKey
                      : !overlaySettings.referenceIvsKey &&
                        (overlaySettings.referenceChar === g.char ||
                          overlaySettings.referenceUnicode === g.unicode);
                    return (
                      <button
                        key={g.key}
                        onClick={() => handleSelectRefChar(g.char, g.unicode, g.ivsKey)}
                        className={`px-2.5 py-1.5 sm:px-2 sm:py-0.5 rounded-md border text-xs font-bold transition-colors cursor-pointer ${
                          isSelected
                            ? `${themeClasses.activeTool} border-transparent`
                            : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                        }`}
                      >
                        {g.label}
                      </button>
                    );
                  })
                )}
              </div>
              {filteredDrawnChars.length < projectDrawnChars.length && (
                <p className={`mt-1 text-[10px] ${themeClasses.textMuted}`}>
                  {filteredDrawnChars.length}件を表示中。検索で絞り込めます。
                </p>
              )}
            </div>
          </div>

          {/* Right Column: Appearance & Fine Offsets */}
          <div className="lg:col-span-6 space-y-3">
            {/* Render Mode & Color Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Render Mode */}
              <div className={`p-3 rounded-lg border ${themeClasses.subtoolbarBg}`}>
                <label className="text-xs font-bold mb-2 flex items-center gap-1.5">
                  <span>表示モード</span>
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'outline', label: '輪郭線', short: '輪郭線' },
                    { id: 'fill', label: '半透明塗り', short: '塗り' },
                    { id: 'difference', label: '差分強調', short: '差分' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      onClick={() =>
                        onChangeOverlaySettings((prev) =>
                          isOverlayRenderMode(m.id) ? { ...prev, renderMode: m.id } : prev
                        )
                      }
                      className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                        overlaySettings.renderMode === m.id
                          ? `${themeClasses.activeTool} border-transparent`
                          : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      <span className="sm:hidden">{m.short}</span>
                      <span className="hidden sm:inline">{m.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Color Palette */}
              <div className={`p-3 rounded-lg border ${themeClasses.subtoolbarBg}`}>
                <label className="text-xs font-bold mb-2 flex items-center gap-1.5">
                  <span>比較色</span>
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_OPTIONS.map((c) => {
                    const isSelected = overlaySettings.color === c.hex;
                    return (
                      <button
                        key={c.hex}
                        onClick={() =>
                          onChangeOverlaySettings((prev) => ({ ...prev, color: c.hex }))
                        }
                        title={c.name}
                        style={{ backgroundColor: c.hex }}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity ${
                          isSelected
                            ? 'border-2 border-stone-900 dark:border-white'
                            : 'border border-black/15 hover:opacity-90'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

          {/* Opacity, Scale & Fine Offset Sliders */}
          <div className={`p-3 rounded-lg border space-y-2.5 ${themeClasses.subtoolbarBg}`}>
            <SliderRow
              label="不透明度 (Opacity)"
              value={Math.round((overlaySettings.opacity ?? 0.45) * 100)}
              min={10}
              max={100}
              step={5}
              unit="%"
              onChange={(v) =>
                onChangeOverlaySettings((prev) => ({ ...prev, opacity: v / 100 }))
              }
              theme={theme}
              themeClasses={themeClasses}
            />

            <SliderRow
              label="拡大縮小 (Scale)"
              value={Math.round((overlaySettings.scale ?? 1) * 100)}
              min={50}
              max={200}
              step={5}
              unit="%"
              showNumberInput
              onChange={(v) =>
                onChangeOverlaySettings((prev) => ({ ...prev, scale: v / 100 }))
              }
              theme={theme}
              themeClasses={themeClasses}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <SliderRow
                label="横位置オフセット (X)"
                value={overlaySettings.offsetX ?? 0}
                min={-offsetRange}
                max={offsetRange}
                step={offsetStep}
                unit="px"
                onChange={(v) =>
                  onChangeOverlaySettings((prev) => ({ ...prev, offsetX: v }))
                }
                theme={theme}
                themeClasses={themeClasses}
              />
              <SliderRow
                label="縦位置オフセット (Y)"
                value={overlaySettings.offsetY ?? 0}
                min={-offsetRange}
                max={offsetRange}
                step={offsetStep}
                unit="px"
                onChange={(v) =>
                  onChangeOverlaySettings((prev) => ({ ...prev, offsetY: v }))
                }
                theme={theme}
                themeClasses={themeClasses}
              />
            </div>

            {/* Show Metrics toggle */}
            <div className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t ${themeClasses.border}`}>
              <label className="text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(overlaySettings?.showMetrics)}
                  onChange={(e) =>
                    onChangeOverlaySettings((prev) => ({
                      ...prev,
                      showMetrics: e.target.checked,
                    }))
                  }
                  className="rounded accent-emerald-600"
                />
                <span>比較文字の送り幅・LSBガイド線も表示</span>
              </label>

              <button
                onClick={handleResetTransform}
                className={`text-xs flex items-center gap-1 transition-colors cursor-pointer ${themeClasses.textMuted} hover:opacity-100`}
              >
                <RotateCcw className="w-3 h-3" />
                <span>位置リセット</span>
              </button>
            </div>
          </div>
          </div>
        </div>
        ) : (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-3">
          {/* Sequence & Presets Bar */}
          <div className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <label htmlFor="balance-sequence-input" className="text-xs font-bold shrink-0">
                比較文字列:
              </label>
              <input
                id="balance-sequence-input"
                type="text"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                maxLength={16}
                placeholder="例: 永あアAa1"
                className={`w-36 sm:w-44 px-2 py-1 rounded-md border text-xs font-bold outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
              />
              {[
                { label: '永あアAa1', value: '永あアAa1' },
                { label: '永愛東あア', value: '永愛東あア' },
                { label: '漢かなAa「」', value: '東あアAa「」' },
              ].map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setBalanceInput(preset.value)}
                  className={`px-2 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    balanceInput === preset.value
                      ? `${themeClasses.activeTool} border-transparent`
                      : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              {activeChar && !balanceChars.includes(activeChar) && (
                <button
                  type="button"
                  onClick={() => setBalanceInput(`${activeChar}${balanceInput}`)}
                  className={`px-2 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${themeClasses.accentBadge}`}
                >
                  +{activeChar}を追加
                </button>
              )}
            </div>
            <label className="text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={showJizuraFrames}
                onChange={(e) => setShowJizuraFrames(e.target.checked)}
                className="rounded accent-emerald-600"
              />
              <span>漢字94%・かな90%字面目安枠</span>
            </label>
          </div>

          {/* Side-by-side Baseline-Aligned SVG Strip */}
          <div className={`p-3 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
            <div className="flex items-center justify-between gap-2 mb-2 text-[11px]">
              <span className="font-bold">混植ベースライン・字面比較ビュー</span>
              <span className={`tabular-nums ${themeClasses.textMuted}`}>
                Asc {resolvedMetrics.ascenderY} / Cap {resolvedMetrics.capHeightY} / xH {resolvedMetrics.xHeightY} / Base {resolvedMetrics.baselineY}
              </span>
            </div>
            <div className={`overflow-x-auto rounded-lg border p-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
              {(() => {
                const slotSize = upm;
                const totalWidth = Math.max(upm, balanceMetricsList.length * slotSize);
                const strokeW = Math.max(1.5, 2 * emScale);
                return (
                  <svg
                    viewBox={`0 ${Math.round(-upm * 0.05)} ${totalWidth} ${Math.round(upm * 1.1)}`}
                    className="w-full min-w-[540px] h-44 sm:h-52"
                    aria-label="混植・字面バランス比較ストリップ"
                  >
                    {/* Shared horizontal typographic guides */}
                    <line
                      x1={0}
                      y1={resolvedMetrics.ascenderY}
                      x2={totalWidth}
                      y2={resolvedMetrics.ascenderY}
                      stroke="#94a3b8"
                      strokeWidth={strokeW}
                      strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                      opacity={0.5}
                    />
                    <line
                      x1={0}
                      y1={resolvedMetrics.capHeightY}
                      x2={totalWidth}
                      y2={resolvedMetrics.capHeightY}
                      stroke="#10b981"
                      strokeWidth={strokeW}
                      strokeDasharray={`${5 * emScale} ${5 * emScale}`}
                      opacity={0.55}
                    />
                    <line
                      x1={0}
                      y1={resolvedMetrics.xHeightY}
                      x2={totalWidth}
                      y2={resolvedMetrics.xHeightY}
                      stroke="#f59e0b"
                      strokeWidth={strokeW}
                      strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                      opacity={0.55}
                    />
                    <line
                      x1={0}
                      y1={resolvedMetrics.baselineY}
                      x2={totalWidth}
                      y2={resolvedMetrics.baselineY}
                      stroke="#ef4444"
                      strokeWidth={strokeW * 1.2}
                      opacity={0.75}
                    />
                    <line
                      x1={0}
                      y1={resolvedMetrics.descenderY}
                      x2={totalWidth}
                      y2={resolvedMetrics.descenderY}
                      stroke="#94a3b8"
                      strokeWidth={strokeW}
                      strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                      opacity={0.45}
                    />

                    {balanceMetricsList.map((item, idx) => {
                      const slotX = idx * slotSize;
                      const jizuraRatio = item.script === 'kanji' ? 0.94 : 0.9;
                      const frameInset = ((1 - jizuraRatio) / 2) * upm;
                      const cogYPos = (item.centerOfGravityYPercent / 100) * upm;
                      const isJapanese =
                        item.script === 'kanji' ||
                        item.script === 'hiragana' ||
                        item.script === 'katakana';
                      return (
                        <g key={`${item.char}-${idx}`} transform={`translate(${slotX}, 0)`}>
                          {/* Em-box outer hairline */}
                          <rect
                            x={0}
                            y={0}
                            width={upm}
                            height={upm}
                            fill="none"
                            stroke={isLight ? '#e7e5e4' : '#25362b'}
                            strokeWidth={strokeW}
                          />
                          {/* Jizura target guide frame for Japanese characters */}
                          {showJizuraFrames && isJapanese && (
                            <rect
                              x={frameInset}
                              y={frameInset}
                              width={upm * jizuraRatio}
                              height={upm * jizuraRatio}
                              fill="none"
                              stroke={item.script === 'kanji' ? '#059669' : '#d97706'}
                              strokeWidth={strokeW}
                              strokeDasharray={`${8 * emScale} ${6 * emScale}`}
                              opacity={0.55}
                            />
                          )}
                          {/* Drawn glyph */}
                          {item.groups.length > 0 ? (
                            <g>
                              {item.groups.map((grp) => (
                                <path
                                  key={`${item.char}-${idx}-${grp.id}`}
                                  d={grp.d}
                                  fill={isLight ? '#1c1917' : '#e2e8f0'}
                                  fillRule={grp.fillRule}
                                />
                              ))}
                              {/* Vertical Center-of-Gravity marker */}
                              <line
                                x1={upm * 0.12}
                                y1={cogYPos}
                                x2={upm * 0.88}
                                y2={cogYPos}
                                stroke="#10b981"
                                strokeWidth={strokeW * 1.1}
                                opacity={0.45}
                              />
                            </g>
                          ) : (
                            <text
                              x={upm * 0.5}
                              y={resolvedMetrics.baselineY - upm * 0.12}
                              textAnchor="middle"
                              fontSize={Math.round(upm * 0.62)}
                              fill={isLight ? '#d6d3d1' : '#334155'}
                              opacity={0.55}
                            >
                              {item.char}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}
            </div>
          </div>

          {/* Quantitative Jizura & Ink Density Metrics Table */}
          <div className={`rounded-lg border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={`border-b text-[11px] ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
                  <th className="py-1.5 px-2.5 font-bold">文字</th>
                  <th className="py-1.5 px-2.5 font-bold">種別</th>
                  <th className="py-1.5 px-2.5 font-bold text-right">幅×高(%)</th>
                  <th className="py-1.5 px-2.5 font-bold text-right">字面率</th>
                  <th className="py-1.5 px-2.5 font-bold text-right">黒み率</th>
                  <th className="py-1.5 px-2.5 font-bold text-right">重心Y</th>
                  <th className="py-1.5 px-2.5 font-bold">バランス</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-[#25362b] tabular-nums">
                {balanceMetricsList.map((item, idx) => {
                  const flag = balanceAnalysis.flagsByIndex[idx];
                  return (
                    <tr key={`${item.char}-row-${idx}`}>
                      <td className="py-1.5 px-2.5 font-bold text-sm">{item.char}</td>
                      <td className={`py-1.5 px-2.5 text-[11px] ${themeClasses.textMuted}`}>
                        {item.scriptLabel}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono text-[11px]">
                        {item.contours.length > 0 ? `${item.widthPercent}×${item.heightPercent}` : '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono font-semibold">
                        {item.contours.length > 0 ? `${item.jizuraRatioPercent}%` : '未作成'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono font-semibold">
                        {item.contours.length > 0 ? `${item.inkDensityPercent}%` : '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono text-[11px]">
                        {item.contours.length > 0 ? `${item.centerOfGravityYPercent}%` : '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-[11px]">
                        {item.contours.length === 0 ? (
                          <span className={themeClasses.textMuted}>未作字（参考表示）</span>
                        ) : flag === 'heavy' ? (
                          <span className="text-amber-600 dark:text-amber-400 font-bold">黒み強め</span>
                        ) : flag === 'light' ? (
                          <span className="text-amber-600 dark:text-amber-400 font-bold">黒み弱め</span>
                        ) : flag === 'oversize_kana' ? (
                          <span className="text-amber-600 dark:text-amber-400 font-bold">かな字面大きめ</span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">適正</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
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
