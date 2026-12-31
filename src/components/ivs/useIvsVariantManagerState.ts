import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IVS_PRESETS,
  getExtendedIvsEntries,
  loadExtendedIvsEntries,
  type IvsPresetEntry,
} from '../../data/ivsPresets';
import {
  isKanjiDictionaryLoaded,
  loadKanjiDictionary,
  matchesKanjiDictionaryQuery,
} from '../../data/kanjiDictionary';
import {
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  formatIvsVariantKey,
} from '../../types';
import { useIsTopModal, useDialogFocusTrap } from '../modals/ModalStackFrame';
import { copyTextToClipboard } from '../../utils/clipboard';
import {
  cloneGlyphData,
  hasGlyphArtwork,
  parseBaseCharOrCode,
  type IvsPresetCategoryFilter,
} from './ivsUtils';

export interface UseIvsVariantManagerStateOptions {
  isOpen: boolean;
  onClose: () => void;
  selectedChar: string;
  glyphs: Record<number, GlyphData>;
  project?: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  activeIvsKey?: string | null;
  onSelectIvsVariant?: (ivsKey: string | null) => void;
  onSelectGlyph: (unicode: number) => void;
  onShowToast: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
}

export function useIvsVariantManagerState({
  isOpen,
  onClose,
  selectedChar,
  glyphs,
  project,
  setProject,
  activeIvsKey = null,
  onSelectIvsVariant,
  onSelectGlyph,
  onShowToast,
  commitAtomicBatch,
}: UseIvsVariantManagerStateOptions) {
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
  const [presetCategoryFilter, setPresetCategoryFilter] = useState<IvsPresetCategoryFilter>('all');
  const [extendedPresets, setExtendedPresets] = useState<IvsPresetEntry[] | null>(() =>
    getExtendedIvsEntries()
  );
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

  return {
    modalRef,
    upm,
    ivsMap,
    registeredVariants,
    activeTab,
    setActiveTab,
    isFullscreen,
    setIsFullscreen,
    customBaseInput,
    setCustomBaseInput,
    customSelectorCode,
    setCustomSelectorCode,
    customCollection,
    setCustomCollection,
    customNote,
    setCustomNote,
    copyFromBaseOnCreate,
    setCopyFromBaseOnCreate,
    copiedKey,
    confirmOverwriteKey,
    confirmDeleteKey,
    editingMetaKey,
    setEditingMetaKey,
    editCollection,
    setEditCollection,
    editNote,
    setEditNote,
    registeredSearch,
    setRegisteredSearch,
    filteredRegisteredVariants,
    presetSearch,
    setPresetSearch,
    presetCategoryFilter,
    setPresetCategoryFilter,
    allPresetEntries,
    filteredPresetEntries,
    visiblePresetEntries,
    presetDisplayLimit,
    setPresetDisplayLimit,
    registerVariant,
    handleRegisterCustom,
    handleSyncFromBase,
    handleSaveVariantMeta,
    handleDeleteVariant,
    handleCopyIvsString,
  };
}
