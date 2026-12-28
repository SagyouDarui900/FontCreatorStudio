import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ArrowRight,
  Maximize2,
  Minimize2,
  Plus,
  Copy,
  Trash2,
  Pencil,
  Check,
  RefreshCw,
  GitCompareArrows,
  Search,
} from 'lucide-react';
import {
  IVS_PRESETS,
  VARIATION_SELECTOR_OPTIONS,
  formatVariationSelectorLabel,
  getExtendedIvsEntries,
  loadExtendedIvsEntries,
  type IvsPresetEntry,
} from '../../data/ivsPresets';
import { getKanjiVariantRelations } from '../../data/kanjiVariants';
import { isKanjiDictionaryLoaded, loadKanjiDictionary, matchesKanjiDictionaryQuery } from '../../data/kanjiDictionary';
import { getThemeClasses, ThemeMode } from '../../utils/theme';
import {
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  formatIvsVariantKey,
} from '../../types';
import { useIsTopModal, useDialogFocusTrap } from '../modals/ModalStackFrame';
import { ModalTabs } from '../modals/ModalTabs';
import { ModalFooter } from '../modals/ModalFooter';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { cloneContours } from '../../utils/customParts';
import { copyTextToClipboard } from '../../utils/clipboard';

export interface IvsVariantManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedUnicode: number;
  selectedChar: string;
  glyphs: Record<number, GlyphData>;
  project?: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  activeIvsKey?: string | null;
  onSelectIvsVariant?: (ivsKey: string | null) => void;
  onSelectGlyph: (unicode: number) => void;
  onShowToast: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
  theme: ThemeMode;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onCompareWithBase?: (baseUnicode: number, ivsKey: string) => void;
}

const IVS_COLLECTION_OPTIONS = ['Adobe-Japan1', 'Moji_Joho', 'SVS', 'Custom'] as const;

function hasGlyphArtwork(glyph?: GlyphData): boolean {
  if (!glyph) return false;
  if (glyph.contours && glyph.contours.length > 0) return true;
  if (glyph.pixelData?.data && glyph.pixelData.data.some((d) => d !== 0)) return true;
  return false;
}

function cloneGlyphData(glyph: GlyphData, fallbackName: string, upm: number): GlyphData {
  return {
    unicode: glyph.unicode,
    char: glyph.char,
    name: fallbackName,
    advanceWidth: glyph.advanceWidth ?? upm,
    lsb: glyph.lsb ?? Math.round(50 * (upm / 1000)),
    contours: cloneContours(glyph.contours || []),
    ...(glyph.vertAdvanceHeight !== undefined
      ? { vertAdvanceHeight: glyph.vertAdvanceHeight }
      : {}),
    ...(glyph.vertOriginY !== undefined ? { vertOriginY: glyph.vertOriginY } : {}),
    ...(glyph.vectorContoursBackup
      ? {
          vectorContoursBackup: cloneContours(glyph.vectorContoursBackup),
        }
      : {}),
    ...(glyph.pixelData
      ? {
          pixelData: {
            ...glyph.pixelData,
            data: [...glyph.pixelData.data],
          },
        }
      : {}),
    ...(glyph.anchors?.length
      ? { anchors: glyph.anchors.map((a) => ({ ...a })) }
      : {}),
    modified: true,
  };
}

function parseBaseCharOrCode(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const hexMatch = /^(?:U\+|0x)?([0-9a-fA-F]{4,6})$/i.exec(trimmed);
  if (hexMatch && ([...trimmed].length > 1 || trimmed.startsWith('U+') || trimmed.startsWith('0x'))) {
    const parsed = parseInt(hexMatch[1], 16);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 0x10ffff) {
      return parsed;
    }
    return null;
  }
  const code = trimmed.codePointAt(0);
  return code && code > 0 && code <= 0x10ffff ? code : null;
}

function GlyphMiniPreview({
  glyph,
  project,
  upm,
  label,
  cardClass,
  mutedClass,
}: {
  glyph?: GlyphData;
  project?: FontProject;
  upm: number;
  label: string;
  cardClass: string;
  mutedClass: string;
}) {
  const resolvedContours = useMemo(
    () => resolveGlyphContoursForTools(glyph, project?.metadata, project?.pixelFontSettings),
    [glyph, project?.metadata, project?.pixelFontSettings]
  );

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={`w-14 h-14 rounded-lg border flex items-center justify-center overflow-hidden ${cardClass}`}
      >
        {resolvedContours.length > 0 ? (
          <GlyphPreviewSvg
            contours={resolvedContours}
            unitsPerEm={upm}
            className="w-12 h-12"
          />
        ) : (
          <span className={`text-[10px] ${mutedClass}`}>未作図</span>
        )}
      </div>
      <span className={`text-[10px] font-medium ${mutedClass}`}>{label}</span>
    </div>
  );
}

export const IvsVariantManagerModal: React.FC<IvsVariantManagerModalProps> = ({
  isOpen,
  onClose,
  selectedUnicode,
  selectedChar,
  glyphs,
  project,
  setProject,
  activeIvsKey = null,
  onSelectIvsVariant,
  onSelectGlyph,
  onShowToast,
  theme,
  commitAtomicBatch,
  onCompareWithBase,
}) => {
  const themeClasses = getThemeClasses(theme);
  const upm = project?.metadata?.unitsPerEm || 1000;
  const ivsMap = useMemo(() => project?.ivsVariants || {}, [project?.ivsVariants]);
  const registeredVariants = useMemo(
    () =>
      Object.values(ivsMap).sort((a, b) =>
        a.baseUnicode !== b.baseUnicode
          ? a.baseUnicode - b.baseUnicode
          : a.selectorCode - b.selectorCode
      ),
    [ivsMap]
  );

  const [activeTab, setActiveTab] = useState<'registered' | 'presets' | 'about'>(() =>
    Object.keys(ivsMap).length > 0 ? 'registered' : 'presets'
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [customBaseInput, setCustomBaseInput] = useState<string>(selectedChar || '');
  const [customSelectorCode, setCustomSelectorCode] = useState<number>(0xe0101);
  const [customCollection, setCustomCollection] = useState<string>('Adobe-Japan1');
  const [customNote, setCustomNote] = useState<string>('');
  const [copyFromBaseOnCreate, setCopyFromBaseOnCreate] = useState<boolean>(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmOverwriteKey, setConfirmOverwriteKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [editingMetaKey, setEditingMetaKey] = useState<string | null>(null);
  const [editCollection, setEditCollection] = useState<string>('Adobe-Japan1');
  const [editNote, setEditNote] = useState<string>('');
  const [registeredSearch, setRegisteredSearch] = useState<string>('');
  const [presetSearch, setPresetSearch] = useState<string>('');
  const [presetCategoryFilter, setPresetCategoryFilter] = useState<'all' | 'featured' | 'JIS90/2004例示' | '人名・地名' | '常用・旧字'>('all');
  const [extendedPresets, setExtendedPresets] = useState<IvsPresetEntry[] | null>(() => getExtendedIvsEntries());
  const [presetDisplayLimit, setPresetDisplayLimit] = useState<number>(36);
  const [kanjiDictLoaded, setKanjiDictLoaded] = useState<boolean>(() => isKanjiDictionaryLoaded());

  useEffect(() => {
    if (!isOpen || activeTab !== 'presets') return;
    let cancelled = false;
    if (!extendedPresets) {
      void loadExtendedIvsEntries()
        .then((entries) => {
          if (!cancelled) setExtendedPresets(entries);
        })
        .catch(() => {});
    }
    if (!kanjiDictLoaded && presetSearch.trim() !== '') {
      void loadKanjiDictionary()
        .then(() => {
          if (!cancelled) setKanjiDictLoaded(true);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, extendedPresets, kanjiDictLoaded, presetSearch]);

  useEffect(() => {
    setPresetDisplayLimit(36);
  }, [presetSearch, presetCategoryFilter]);

  const allPresetEntries = useMemo(
    () => extendedPresets ?? IVS_PRESETS,
    [extendedPresets]
  );

  const filteredPresetEntries = useMemo(() => {
    let baseList =
      presetCategoryFilter === 'featured'
        ? IVS_PRESETS
        : allPresetEntries;
    if (presetCategoryFilter !== 'all' && presetCategoryFilter !== 'featured') {
      baseList = baseList.filter((item) => item.category === presetCategoryFilter);
    }

    const q = presetSearch.trim().toLowerCase();
    if (!q) return baseList;
    const hexQ = q.startsWith('u+') ? q.slice(2) : q;

    return baseList.filter((item) => {
      const hex = item.baseUnicode.toString(16).toLowerCase().padStart(4, '0');
      if (
        item.baseChar.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        hex.includes(hexQ) ||
        item.variants.some(
          (v) =>
            v.selectorName.toLowerCase().includes(q) ||
            v.distinction.toLowerCase().includes(q) ||
            v.description.toLowerCase().includes(q)
        )
      ) {
        return true;
      }
      if (!kanjiDictLoaded && !isKanjiDictionaryLoaded()) return false;
      return matchesKanjiDictionaryQuery(item.baseChar, q);
    });
  }, [allPresetEntries, presetCategoryFilter, presetSearch, kanjiDictLoaded]);

  const visiblePresetEntries = useMemo(
    () => filteredPresetEntries.slice(0, presetDisplayLimit),
    [filteredPresetEntries, presetDisplayLimit]
  );

  const filteredRegisteredVariants = useMemo(() => {
    const q = registeredSearch.trim().toLowerCase();
    if (!q) return registeredVariants;
    const hexQ = q.startsWith('u+') ? q.slice(2) : q;
    return registeredVariants.filter((v) => {
      let baseCh: string;
      try {
        baseCh = String.fromCodePoint(v.baseUnicode);
      } catch {
        baseCh = '';
      }
      const baseHex = v.baseUnicode.toString(16).toLowerCase();
      const selHex = v.selectorCode.toString(16).toLowerCase();
      return (
        baseCh.toLowerCase().includes(q) ||
        baseHex.includes(hexQ) ||
        selHex.includes(hexQ) ||
        (v.note || '').toLowerCase().includes(q) ||
        (v.collection || '').toLowerCase().includes(q)
      );
    });
  }, [registeredVariants, registeredSearch]);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const isTopModal = useIsTopModal();

  useEffect(() => {
    if (isOpen) {
      setCustomBaseInput(selectedChar || '');
      setConfirmOverwriteKey(null);
      setConfirmDeleteKey(null);
      setEditingMetaKey(null);
    }
  }, [isOpen, selectedChar]);

  useDialogFocusTrap(modalRef, isOpen && isTopModal, () => {
    if (isFullscreen) {
      setIsFullscreen(false);
    } else {
      onClose();
    }
  });

  // F toggles fullscreen outside form fields
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput =
        activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal]);

  const registerVariant = (
    baseUnicode: number,
    selectorCode: number,
    options?: {
      collection?: string;
      note?: string;
      copyBase?: boolean;
      openAfterRegister?: boolean;
    }
  ) => {
    if (!setProject) {
      onSelectGlyph(baseUnicode);
      onClose();
      return;
    }

    const key = formatIvsVariantKey(baseUnicode, selectorCode);
    const existing = ivsMap[key];
    if (existing) {
      if (options?.openAfterRegister && onSelectIvsVariant) {
        onSelectIvsVariant(key);
        onClose();
        onShowToast('登録済みのIVS異体字をエディタで開きました', 'info');
      } else {
        setActiveTab('registered');
        onShowToast('この組み合わせのIVS異体字はすでに登録されています', 'info');
      }
      return;
    }

    const baseHex = baseUnicode.toString(16).toUpperCase().padStart(4, '0');
    const selHex = selectorCode.toString(16).toUpperCase().padStart(4, '0');
    let baseChar: string;
    try {
      baseChar = String.fromCodePoint(baseUnicode);
    } catch {
      baseChar = '';
    }
    const baseGlyph = glyphs[baseUnicode];
    const variantName = `uni${baseHex}.u${selHex}`;
    const shouldCopy = options?.copyBase ?? copyFromBaseOnCreate;

    const variantGlyph: GlyphData =
      shouldCopy && baseGlyph
        ? cloneGlyphData(baseGlyph, variantName, upm)
        : {
            unicode: baseUnicode,
            char: baseChar,
            name: variantName,
            advanceWidth: baseGlyph?.advanceWidth ?? upm,
            lsb: baseGlyph?.lsb ?? Math.round(50 * (upm / 1000)),
            contours: [],
            modified: false,
          };

    const newVariant: IvsGlyphVariant = {
      id: key,
      baseUnicode,
      selectorCode,
      collection:
        options?.collection ||
        (selectorCode >= 0xe0100 && selectorCode <= 0xe01ef ? 'Adobe-Japan1' : 'SVS'),
      ...(options?.note ? { note: options.note } : {}),
      glyph: variantGlyph,
      updatedAt: Date.now(),
    };

    commitAtomicBatch?.([], [key], { label: 'IVS異体字登録' });
    setProject((prev) => {
      if (prev.ivsVariants?.[key]) return prev;
      return {
        ...prev,
        ivsVariants: {
          ...(prev.ivsVariants || {}),
          [key]: newVariant,
        },
        updatedAt: Date.now(),
      };
    });

    if (options?.openAfterRegister && onSelectIvsVariant) {
      onSelectIvsVariant(key);
      onClose();
      onShowToast(
        `IVS異体字「${baseChar || `U+${baseHex}`}」(+U+${selHex}) を登録してエディタを開きました`,
        'success'
      );
    } else {
      setActiveTab('registered');
      onShowToast(
        `IVS異体字「${baseChar || `U+${baseHex}`}」(+U+${selHex}) を登録しました`,
        'success'
      );
    }
  };

  const handleRegisterCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const baseUnicode = parseBaseCharOrCode(customBaseInput);
    if (!baseUnicode) {
      onShowToast('基底文字を1文字、または U+XXXX 形式で入力してください', 'warning');
      return;
    }
    registerVariant(baseUnicode, customSelectorCode, {
      collection: customCollection,
      note: customNote.trim() || undefined,
      copyBase: copyFromBaseOnCreate,
    });
    setCustomNote('');
  };

  const handleSyncFromBase = (variant: IvsGlyphVariant) => {
    if (!setProject) return;
    if (variant.glyph.locked) {
      onShowToast('ロック保護されているIVS異体字は上書きできません', 'warning');
      return;
    }
    const baseGlyph = glyphs[variant.baseUnicode];
    if (!baseGlyph || !hasGlyphArtwork(baseGlyph)) {
      onShowToast('基底文字に作図データがありません', 'warning');
      return;
    }
    if (hasGlyphArtwork(variant.glyph) && confirmOverwriteKey !== variant.id) {
      setConfirmOverwriteKey(variant.id);
      return;
    }
    setConfirmOverwriteKey(null);
    commitAtomicBatch?.([], [variant.id], { label: 'IVS異体字へ基底複製' });
    const cloned = cloneGlyphData(baseGlyph, variant.glyph.name, upm);
    setProject((prev) => {
      const current = prev.ivsVariants?.[variant.id];
      if (!current || current.glyph.locked) return prev;
      return {
        ...prev,
        ivsVariants: {
          ...prev.ivsVariants,
          [variant.id]: {
            ...current,
            glyph: cloned,
            updatedAt: Date.now(),
          },
        },
        updatedAt: Date.now(),
      };
    });
    onShowToast('基底文字の輪郭を異体字へ複製しました', 'success');
  };

  const handleSaveVariantMeta = (ivsKey: string) => {
    if (!setProject) return;
    const trimmedNote = editNote.trim();
    commitAtomicBatch?.([], [ivsKey], { label: 'IVS異体字情報更新' });
    setProject((prev) => {
      const current = prev.ivsVariants?.[ivsKey];
      if (!current) return prev;
      return {
        ...prev,
        ivsVariants: {
          ...prev.ivsVariants,
          [ivsKey]: {
            ...current,
            collection: editCollection,
            note: trimmedNote || undefined,
            updatedAt: Date.now(),
          },
        },
        updatedAt: Date.now(),
      };
    });
    setEditingMetaKey(null);
    onShowToast('IVS異体字のコレクション・メモを更新しました', 'success');
  };

  const handleDeleteVariant = (ivsKey: string) => {
    if (!setProject) return;
    const targetVariant = ivsMap[ivsKey];
    if (targetVariant?.glyph.locked) {
      onShowToast('ロック保護されているIVS異体字は削除できません', 'warning');
      return;
    }
    if (confirmDeleteKey !== ivsKey) {
      setConfirmDeleteKey(ivsKey);
      return;
    }
    setConfirmDeleteKey(null);
    commitAtomicBatch?.([], [ivsKey], { label: 'IVS異体字削除' });
    if (activeIvsKey === ivsKey && onSelectIvsVariant) {
      onSelectIvsVariant(null);
    }
    setProject((prev) => {
      const current = prev.ivsVariants?.[ivsKey];
      if (!current || current.glyph.locked) return prev;
      const next = { ...prev.ivsVariants };
      delete next[ivsKey];
      return {
        ...prev,
        ivsVariants: next,
        updatedAt: Date.now(),
      };
    });
    onShowToast('IVS異体字を削除しました', 'info');
  };

  const handleCopyIvsString = async (variant: IvsGlyphVariant) => {
    try {
      const seq =
        String.fromCodePoint(variant.baseUnicode) + String.fromCodePoint(variant.selectorCode);
      const ok = await copyTextToClipboard(seq);
      if (!ok) {
        onShowToast('クリップボードへのコピーに失敗しました', 'error');
        return;
      }
      setCopiedKey(variant.id);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === variant.id ? null : prev));
      }, 1800);
      onShowToast(
        `IVS文字列（U+${variant.baseUnicode.toString(16).toUpperCase()} + U+${variant.selectorCode.toString(16).toUpperCase()}）をコピーしました`,
        'success'
      );
    } catch {
      onShowToast('クリップボードへのコピーに失敗しました', 'error');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-[60] ${
        isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col select-none'
          : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none'
      }`}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="IVS 異体字管理"
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none'
            : `w-full h-[100dvh] sm:h-auto sm:max-w-5xl border-0 sm:border ${themeClasses.border} rounded-none sm:rounded-2xl sm:max-h-[92vh]`
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-5 sm:py-2.5 sm:pt-2.5 border-b shrink-0 ${themeClasses.toolbarBg} ${themeClasses.border}`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="min-w-0">
              <h2 className={`text-sm sm:text-base font-bold flex items-center gap-2 truncate ${themeClasses.textPrimary}`}>
                IVS 異体字管理
              </h2>
              <p className={`hidden sm:block text-xs ${themeClasses.textMuted}`}>
                cmap format 14 テーブルを書き出し、1つのコードポイントに対して規格や伝統字形を切り替える異体字を作図・管理します
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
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
                  <span>通常</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>全画面</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`p-2 max-sm:min-w-[40px] max-sm:min-h-[40px] flex items-center justify-center rounded-xl border transition-colors shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる"
              aria-label="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <ModalTabs
          tabs={[
            {
              id: 'registered',
              label: '登録済みIVS異体字',
              shortLabel: '登録済み',
              count: registeredVariants.length,
            },
            {
              id: 'presets',
              label: 'Unicode IVS / 異体字データベース',
              shortLabel: 'IVS DB',
              count: allPresetEntries.length,
            },
            {
              id: 'about',
              label: 'IVS規格とフォント出力仕様について',
              shortLabel: 'IVS規格',
            },
          ]}
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as typeof activeTab)}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="IVS管理のタブ"
        />

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4">
          {activeTab === 'registered' ? (
            <div className="space-y-4">
              {setProject && (
                <form
                  onSubmit={handleRegisterCustom}
                  className={`p-3.5 rounded-xl border space-y-3 ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className={`text-xs font-bold ${themeClasses.textPrimary}`}>
                      新規 IVS 異体字を登録
                    </h3>
                    <span className={`text-[11px] ${themeClasses.textMuted}`}>
                      登録した異体字はメインキャンバスで作図でき、OTF書き出し時に cmap format 14 へ組み込まれます
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-3">
                      <label className={`block text-[11px] font-semibold mb-1 ${themeClasses.textMuted}`}>
                        基底文字 (文字 / U+XXXX)
                      </label>
                      <input
                        type="text"
                        value={customBaseInput}
                        onChange={(e) => setCustomBaseInput(e.target.value)}
                        placeholder="例: 辻 または U+8FBB"
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className={`block text-[11px] font-semibold mb-1 ${themeClasses.textMuted}`}>
                        異体字セレクタ (Variation Selector)
                      </label>
                      <select
                        value={customSelectorCode}
                        onChange={(e) => {
                          const code = Number(e.target.value);
                          setCustomSelectorCode(code);
                          setCustomCollection(
                            code >= 0xe0100 && code <= 0xe01ef ? 'Adobe-Japan1' : 'SVS'
                          );
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                      >
                        {VARIATION_SELECTOR_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className={`block text-[11px] font-semibold mb-1 ${themeClasses.textMuted}`}>
                        コレクション
                      </label>
                      <select
                        value={customCollection}
                        onChange={(e) => setCustomCollection(e.target.value)}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                      >
                        {IVS_COLLECTION_OPTIONS.map((col) => (
                          <option key={col} value={col}>
                            {col}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className={`block text-[11px] font-semibold mb-1 ${themeClasses.textMuted}`}>
                        メモ（字形差の特徴など）
                      </label>
                      <input
                        type="text"
                        value={customNote}
                        onChange={(e) => setCustomNote(e.target.value)}
                        placeholder="例: 2点しんにょう"
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        className={`w-full px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${themeClasses.accentBtn}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>追加登録</span>
                      </button>
                    </div>
                  </div>

                  <label className={`inline-flex items-center gap-2 text-xs cursor-pointer ${themeClasses.textMuted}`}>
                    <input
                      type="checkbox"
                      checked={copyFromBaseOnCreate}
                      onChange={(e) => setCopyFromBaseOnCreate(e.target.checked)}
                      className="rounded border-stone-400"
                    />
                    <span>基底文字の輪郭・メトリクスを複製して開始する</span>
                  </label>
                </form>
              )}

              {registeredVariants.length > 3 && (
                <div className="flex items-center justify-between gap-2">
                  <div className="relative flex-1 max-w-xs">
                    <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeClasses.textMuted}`} />
                    <input
                      type="text"
                      value={registeredSearch}
                      onChange={(e) => setRegisteredSearch(e.target.value)}
                      placeholder="登録済みIVSを検索（漢字・U+・メモ）"
                      className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                    />
                  </div>
                  <span className={`text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                    {filteredRegisteredVariants.length} / {registeredVariants.length} 件
                  </span>
                </div>
              )}

              {registeredVariants.length === 0 ? (
                <div className={`p-6 rounded-xl border text-center space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
                  <p className={`text-xs font-bold ${themeClasses.textPrimary}`}>
                    登録された IVS 異体字はまだありません
                  </p>
                  <p className={`text-xs ${themeClasses.textMuted}`}>
                    上のフォームから任意の漢字＋セレクタを追加するか、「プリセット」タブから代表的な漢字異体字を登録してください。
                  </p>
                </div>
              ) : filteredRegisteredVariants.length === 0 ? (
                <div className={`p-6 rounded-xl border text-center ${themeClasses.cardBg} ${themeClasses.border}`}>
                  <p className={`text-xs ${themeClasses.textMuted}`}>検索条件に一致するIVS異体字がありません</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredRegisteredVariants.map((variant) => {
                    const baseHex = variant.baseUnicode.toString(16).toUpperCase().padStart(4, '0');
                    const selHex = variant.selectorCode.toString(16).toUpperCase().padStart(4, '0');
                    let baseChar = '';
                    try {
                      baseChar = String.fromCodePoint(variant.baseUnicode);
                    } catch {}
                    const baseGlyph = glyphs[variant.baseUnicode];
                    const isActive = activeIvsKey === variant.id;
                    const variantDrawn = hasGlyphArtwork(variant.glyph);
                    const isConfirmingOverwrite = confirmOverwriteKey === variant.id;
                    const isConfirmingDelete = confirmDeleteKey === variant.id;
                    const isEditingMeta = editingMetaKey === variant.id;

                    return (
                      <div
                        key={variant.id}
                        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${themeClasses.cardBg} ${
                          isActive
                            ? `border-2 ${themeClasses.accentBorder}`
                            : themeClasses.border
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-2xl font-serif font-bold leading-none">
                                {baseChar || `U+${baseHex}`}
                              </span>
                              <span className={`text-xs font-mono font-bold ${themeClasses.accentText}`}>
                                U+{baseHex} + U+{selHex}
                              </span>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${themeClasses.accentBadge}`}>
                                {formatVariationSelectorLabel(variant.selectorCode)}
                              </span>
                              {variant.collection && (
                                <span className={`text-[10px] px-1.5 py-0.5 rounded border font-mono ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
                                  {variant.collection}
                                </span>
                              )}
                              {isActive && (
                                <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${themeClasses.accentBtn}`}>
                                  編集中
                                </span>
                              )}
                            </div>
                            {isEditingMeta ? (
                              <div className="mt-2 space-y-1.5">
                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={editCollection}
                                    onChange={(e) => setEditCollection(e.target.value)}
                                    aria-label="IVSコレクション"
                                    className={`px-2 py-1 rounded border text-[11px] ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                                  >
                                    {IVS_COLLECTION_OPTIONS.map((col) => (
                                      <option key={col} value={col}>
                                        {col}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    value={editNote}
                                    onChange={(e) => setEditNote(e.target.value)}
                                    placeholder="メモ（例: 2点しんにょう）"
                                    aria-label="IVSメモ"
                                    className={`flex-1 min-w-0 px-2 py-1 rounded border text-[11px] ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                                  />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveVariantMeta(variant.id)}
                                    className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${themeClasses.accentBtn}`}
                                  >
                                    保存
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMetaKey(null)}
                                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}
                                  >
                                    キャンセル
                                  </button>
                                </div>
                              </div>
                            ) : (
                              variant.note && (
                                <p className={`text-xs mt-1 ${themeClasses.textPrimary}`}>{variant.note}</p>
                              )
                            )}
                            <p className={`text-[11px] font-mono mt-1 ${themeClasses.textMuted}`}>
                              {variant.glyph.contours.length > 0
                                ? `輪郭 ${variant.glyph.contours.length} 本`
                                : variantDrawn
                                ? 'ピクセルデータあり'
                                : '未作図（空）'}
                              {' / '}幅 {variant.glyph.advanceWidth}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <GlyphMiniPreview
                              glyph={baseGlyph}
                              project={project}
                              upm={upm}
                              label="基底"
                              cardClass={`${themeClasses.toolbarBg} ${themeClasses.border}`}
                              mutedClass={themeClasses.textMuted}
                            />
                            <GlyphMiniPreview
                              glyph={variant.glyph}
                              project={project}
                              upm={upm}
                              label="異体字"
                              cardClass={`${themeClasses.toolbarBg} ${variantDrawn ? themeClasses.accentBorder : themeClasses.border}`}
                              mutedClass={themeClasses.textMuted}
                            />
                          </div>
                        </div>

                        <div className={`pt-2 border-t flex items-center justify-between gap-1.5 flex-wrap ${themeClasses.border}`}>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => void handleCopyIvsString(variant)}
                              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                              title="基底文字＋セレクタの実際のUnicode文字列をコピー"
                            >
                              {copiedKey === variant.id ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>IVS文字コピー</span>
                            </button>
                            {setProject && !isEditingMeta && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMetaKey(variant.id);
                                  setEditCollection(variant.collection || 'Adobe-Japan1');
                                  setEditNote(variant.note || '');
                                }}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                                title="コレクション・メモを編集"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>属性編集</span>
                              </button>
                            )}
                            {onCompareWithBase && (
                              <button
                                type="button"
                                onClick={() => {
                                  onCompareWithBase(variant.baseUnicode, variant.id);
                                  onClose();
                                }}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                                title="基底文字と重ね合わせて比較表示"
                              >
                                <GitCompareArrows className="w-3 h-3" />
                                <span>基底比較</span>
                              </button>
                            )}
                            {setProject && (
                              <button
                                type="button"
                                onClick={() => handleSyncFromBase(variant)}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                                title="基底文字の輪郭をこの異体字へコピー"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>{isConfirmingOverwrite ? 'もう一度押して上書き' : '基底を複製'}</span>
                              </button>
                            )}
                            {setProject && (
                              <button
                                type="button"
                                onClick={() => handleDeleteVariant(variant.id)}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                  isConfirmingDelete
                                    ? 'bg-red-600 border-red-500 text-white hover:bg-red-500'
                                    : `${themeClasses.toolbarBg} ${themeClasses.border} text-red-500 hover:bg-red-500/10`
                                }`}
                                title="このIVS異体字を削除"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{isConfirmingDelete ? 'もう一度押して削除' : '削除'}</span>
                              </button>
                            )}
                          </div>

                          {onSelectIvsVariant && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectIvsVariant(variant.id);
                                onClose();
                                onShowToast(
                                  `IVS異体字「${baseChar || `U+${baseHex}`}」(+U+${selHex}) の編集を開始しました`,
                                  'success'
                                );
                              }}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.accentBtn}`}
                            >
                              <Pencil className="w-3 h-3" />
                              <span>キャンバスで編集</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'presets' ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className={`text-xs ${themeClasses.textMuted}`}>
                  Unicode IVD（Adobe-Japan1 / Moji_Joho）収録の異体字・JIS90/2004例示字形・旧字体対応（{allPresetEntries.length.toLocaleString()}字）。
                </p>
                <span className={`text-[11px] font-mono tabular-nums shrink-0 ${themeClasses.textMuted}`}>
                  一致: {filteredPresetEntries.length.toLocaleString()} 件
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeClasses.textMuted}`} />
                  <input
                    type="text"
                    value={presetSearch}
                    onChange={(e) => setPresetSearch(e.target.value)}
                    placeholder="漢字・読み・U+XXXX・JIS90・CID で検索（例: 葛, 剣, あし, 7652）"
                    aria-label="IVSデータベースを検索"
                    className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  />
                </div>
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
                  {(
                    [
                      { id: 'all', label: 'すべて' },
                      { id: 'featured', label: '代表プリセット' },
                      { id: 'JIS90/2004例示', label: 'JIS90/2004' },
                      { id: '常用・旧字', label: '旧字関連' },
                      { id: '人名・地名', label: '人名・Moji_Joho' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPresetCategoryFilter(cat.id)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                        presetCategoryFilter === cat.id
                          ? themeClasses.accentBtn
                          : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {visiblePresetEntries.length === 0 ? (
                <div className={`p-6 rounded-xl border text-center ${themeClasses.cardBg} ${themeClasses.border}`}>
                  <p className={`text-xs ${themeClasses.textMuted}`}>
                    検索条件に一致するIVS異体字がありません
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {visiblePresetEntries.map((item) => {
                      const isCurrent = item.baseUnicode === selectedUnicode || item.baseChar === selectedChar;
                      const glyph = glyphs[item.baseUnicode];
                      const hasArtwork = hasGlyphArtwork(glyph);
                      const rel = getKanjiVariantRelations(item.baseChar);

                      return (
                        <div
                          key={`${item.baseUnicode}_${item.baseChar}`}
                          className={`p-3.5 rounded-xl border flex flex-col justify-between transition-colors ${themeClasses.cardBg} ${
                            isCurrent
                              ? `border-2 ${themeClasses.accentBorder}`
                              : themeClasses.border
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between mb-2 gap-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-3xl font-serif font-bold leading-none shrink-0">{item.baseChar}</span>
                                <div className="min-w-0">
                                  <span className="font-bold text-xs block truncate">{item.name}</span>
                                  <span className={`font-mono text-[10px] ${themeClasses.textMuted}`}>
                                    U+{item.baseUnicode.toString(16).toUpperCase().padStart(4, '0')}
                                  </span>
                                </div>
                              </div>
                              <span className={`text-[10px] px-2 py-0.5 rounded-md border font-bold shrink-0 ${themeClasses.accentBadge}`}>
                                {item.category}
                              </span>
                            </div>

                            {(rel.kyujitai.length > 0 || rel.shinjitai.length > 0) && (
                              <div className="flex flex-wrap items-center gap-1 mb-2">
                                {rel.kyujitai.map((k) => (
                                  <button
                                    key={`old_${k}`}
                                    type="button"
                                    onClick={() => {
                                      const cp = k.codePointAt(0);
                                      if (cp) {
                                        onSelectGlyph(cp);
                                        onClose();
                                      }
                                    }}
                                    className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                                    title={`対応する旧字体「${k}」を開く`}
                                  >
                                    旧字: {k}
                                  </button>
                                ))}
                                {rel.shinjitai.map((s) => (
                                  <button
                                    key={`new_${s}`}
                                    type="button"
                                    onClick={() => {
                                      const cp = s.codePointAt(0);
                                      if (cp) {
                                        onSelectGlyph(cp);
                                        onClose();
                                      }
                                    }}
                                    className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                                    title={`対応する新字体「${s}」を開く`}
                                  >
                                    新字: {s}
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Variants breakdown */}
                            <div className={`space-y-1.5 mt-2 pt-2 border-t max-h-56 overflow-y-auto ${themeClasses.border}`}>
                              {item.variants.map((v) => {
                                const ivsKey = formatIvsVariantKey(item.baseUnicode, v.selectorCode);
                                const registered = ivsMap[ivsKey];
                                return (
                                  <div key={`${v.collection}_${v.selectorCode}`} className={`text-xs p-2 rounded-lg border ${themeClasses.toolbarBg} ${themeClasses.border}`}>
                                    <div className="flex items-center justify-between font-bold text-[11px] mb-0.5 gap-1">
                                      <span className={`${themeClasses.accentText} truncate`}>{v.selectorName}</span>
                                      <span className="font-mono text-[10px] opacity-60 shrink-0">
                                        U+{v.selectorCode.toString(16).toUpperCase()}
                                      </span>
                                    </div>
                                    <p className={`text-[11px] ${themeClasses.textMuted}`}>{v.description}</p>
                                    <div className="mt-1.5 flex items-center justify-between gap-2">
                                      <span className={`text-[10px] font-bold truncate ${themeClasses.accentText}`}>
                                        特徴: {v.distinction}
                                      </span>
                                      {setProject && onSelectIvsVariant && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            registerVariant(item.baseUnicode, v.selectorCode, {
                                              collection: v.collection,
                                              note: v.distinction,
                                              copyBase: true,
                                              openAfterRegister: true,
                                            })
                                          }
                                          className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors shrink-0 ${
                                            registered ? themeClasses.accentBadge : themeClasses.accentBtn
                                          }`}
                                        >
                                          {registered ? '異体字を編集' : '登録して編集'}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          <div className="mt-3 pt-2 flex items-center justify-between">
                            <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>
                              {hasArtwork ? '基底文字: 作図データあり' : '基底文字: 未作成'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectGlyph(item.baseUnicode);
                                onClose();
                                onShowToast(`「${item.baseChar}」の基底文字エディタを開きました`, 'success');
                              }}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.accentBtn}`}
                            >
                              <span>基底文字を開く</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {filteredPresetEntries.length > presetDisplayLimit && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => setPresetDisplayLimit((prev) => prev + 48)}
                        className={`px-4 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                      >
                        さらに表示（残り {(filteredPresetEntries.length - presetDisplayLimit).toLocaleString()} 件）
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className={`space-y-4 text-xs leading-relaxed ${themeClasses.textPrimary}`}>
              <h3 className={`text-xs font-bold ${themeClasses.textPrimary}`}>IVS（Ideographic Variation Sequence）とは？</h3>
              <p>
                従来のUnicodeでは「辻」や「葛」といった漢字は1つのコードポイント（例: 辻=U+8FBB）しか割り当てられていませんでしたが、
                人名・地名における「一点しんにょう」と「二点しんにょう」のように、微細だが区別が必要な字形差を表現するために制定された仕組みです。
              </p>
              <p>
                親文字（基底漢字）の直後に異体字セレクタ（漢字IVS: <code>U+E0100〜U+E01EF</code> / 標準SVS: <code>U+FE00〜U+FE0F</code>）を付与することで、
                同一コードポイントでありながら異なるグリフ（字形）を切り替えて表示できます。
              </p>

              <h3 className={`text-xs font-bold mt-4 ${themeClasses.textPrimary}`}>OpenType 出力仕様（cmap format 14）</h3>
              <p>
                登録・作図した IVS 異体字は、OTF 書き出し時に独立した非符号化グリフとしてフォントへ格納され、
                OpenType <code>cmap format 14 (Platform 0 / Encoding 5: Unicode Variation Sequences)</code> の <code>NonDefaultUVS</code> テーブルへマッピングされます。
                書き出した OTF を再びアプリへ読み込んだ際も、cmap format 14 の定義が復元されます。
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={onClose}
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>
    </div>
  );
};
