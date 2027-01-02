import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FontMetadata, FontProject } from '../../types';
import { DEFAULT_ASCENDER } from '../../utils/font/constants';
import { scaleMetadataForUpm } from '../../utils/font/upmScaling';
import { clampUnitsPerEm } from '../../utils/font/metrics';
import { exportProjectJsonFile } from '../../utils/storageManager';
import { LICENSE_PRESETS, detectSelectedLicensePresetId } from './LicensePresetSection';
import { useIsTopModal } from '../modals/ModalStackFrame';
import {
  ModalTab,
  applyUpmScalingToProject,
  stableStringify,
  toFormMetadata,
} from './fontInfoHelpers';

interface UseFontInfoModalStateParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitProjectHistory?: () => void;
  onUpmScaled?: (oldUpm: number, newUpm: number) => void;
}

export function useFontInfoModalState({
  isOpen,
  onClose,
  project,
  setProject,
  onShowToast,
  commitHistory,
  commitBatchHistory,
  commitProjectHistory,
  onUpmScaled,
}: UseFontInfoModalStateParams) {
  const [activeTab, setActiveTab] = useState<ModalTab>('info');
  const [formData, setFormData] = useState<FontMetadata>(() => toFormMetadata(project.metadata));

  // Sync formData only when modal opens (false -> true) so unsaved edits are preserved
  const prevIsOpenRef = React.useRef(false);
  const metadataRef = React.useRef(project.metadata);
  metadataRef.current = project.metadata;
  // M2: last saved metadata, for the unsaved-changes check on close.
  // Stored in the same normalized form as formData, so the initial state
  // (e.g. an inferred usWeightClass) does not count as an edit.
  const savedMetadataRef = useRef<FontMetadata>(toFormMetadata(project.metadata));
  const upmScaleBaseRef = useRef<FontMetadata>(toFormMetadata(project.metadata));
  const formDataRef = useRef<FontMetadata>(formData);
  formDataRef.current = formData;
  const handleNonUpmFormDataChange: React.Dispatch<React.SetStateAction<FontMetadata>> = useCallback(
    (updater) => {
      setFormData((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        upmScaleBaseRef.current = next;
        return next;
      });
    },
    []
  );
  const isFormDirty = useCallback(
    () =>
      stableStringify(formDataRef.current as unknown as Record<string, unknown>) !==
      stableStringify(savedMetadataRef.current as unknown as Record<string, unknown>),
    []
  );
  const handleRequestClose = useCallback(() => {
    if (isFormDirty()) {
      // 未保存の変更がある場合はカスタム確認ダイアログを開き、
      // OK が押されたときにだけ閉じる。
      setIsDiscardConfirmOpen(true);
      return;
    }
    onClose();
  }, [isFormDirty, onClose]);
  // 未保存破棄の確認ダイアログが開いている間は、Escape や閉じるボタン
  // で handleRequestClose を再び呼ばない。ダイアログ側が Escape を
  // 受けてキャンセルする。
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false);
  React.useEffect(() => {
    const justOpened = isOpen && !prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;
    if (justOpened) {
      const meta = metadataRef.current;
      const normalized = toFormMetadata(meta);
      savedMetadataRef.current = normalized;
      upmScaleBaseRef.current = normalized;
      setFormData(normalized);
    }
  }, [isOpen]);
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isBundledFontsModalOpen, setIsBundledFontsModalOpen] = useState(false);
  const [scaleGlyphsOnResize, setScaleGlyphsOnResize] = useState<boolean>(true);
  const familyNameInputRef = useRef<HTMLInputElement>(null);
  const styleNameInputRef = useRef<HTMLInputElement>(null);
  const ascenderInputRef = useRef<HTMLInputElement>(null);
  const descenderInputRef = useRef<HTMLInputElement>(null);
  const downloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  React.useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      if (isBundledFontsModalOpen) return;
      if (isDiscardConfirmOpen) {
        // 確認ダイアログが開いている間はここでは閉じない。ダイアログ側の
        // キャプチャ段階のハンドラが Escape を受けてキャンセルする。
        // 念のため既定動作も止め、背後のモーダル枠の Escape 処理が
        // 同じキーで動かないようにする。
        e.preventDefault();
        return;
      }
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          handleRequestClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, isBundledFontsModalOpen, isDiscardConfirmOpen, handleRequestClose]);

  const glyphCount = Object.keys(project.glyphs || {}).length;
  const ivsCount = Object.keys(project.ivsVariants || {}).length;
  const internalGlyphCount = Object.keys(project.internalGlyphs || {}).length;

  const handleApplyPreset = (presetId: string) => {
    const p = LICENSE_PRESETS.find((x) => x.id === presetId);
    if (!p) return;

    const currentYear = new Date().getFullYear();
    const designerName = (formData.designer || '').trim() || 'Author';

    if (presetId === 'custom') {
      const currentPreset = detectSelectedLicensePresetId(formData);
      handleNonUpmFormDataChange((prev) => ({
        ...prev,
        license: currentPreset === 'custom' ? (prev.license ?? '') : '',
        licenseUrl: currentPreset === 'custom' ? (prev.licenseUrl ?? '') : '',
        copyright:
          prev.copyright || `Copyright (c) ${currentYear} by ${designerName}. All rights reserved.`,
      }));
      onShowToast?.('カスタムライセンスを選択しました。右側の欄に規約文を入力してください', 'info');
      return;
    }

    handleNonUpmFormDataChange((prev) => ({
      ...prev,
      license: p.license,
      licenseUrl: p.licenseUrl,
      copyright:
        prev.copyright || `Copyright (c) ${currentYear} by ${designerName}. All rights reserved.`,
    }));

    if (onShowToast) {
      onShowToast(`ライセンス「${p.name}」の設定を適用しました`, 'success');
    }
  };

  const handleDownloadJsonBackup = () => {
    try {
      const mergedMeta: FontMetadata = {
        ...project.metadata,
        ...formData,
      };
      const oldUpm = clampUnitsPerEm(project.metadata.unitsPerEm);
      const newUpm = clampUnitsPerEm(mergedMeta.unitsPerEm);
      const shouldScaleBackup = scaleGlyphsOnResize && oldUpm !== newUpm && oldUpm > 0 && newUpm > 0;
      const exportProject: FontProject = shouldScaleBackup
        ? applyUpmScalingToProject(project, { ...mergedMeta, unitsPerEm: newUpm }, oldUpm, newUpm)
        : {
            ...project,
            metadata: mergedMeta,
            updatedAt: Date.now(),
          };

      const res = exportProjectJsonFile(exportProject);

      if (res.success) {
        setIsDownloaded(true);
        if (downloadTimerRef.current !== null) {
          window.clearTimeout(downloadTimerRef.current);
        }
        downloadTimerRef.current = window.setTimeout(() => {
          downloadTimerRef.current = null;
          setIsDownloaded(false);
        }, 3000);

        if (onShowToast) {
          onShowToast(`バックアップ『${res.filename}』を保存しました`, 'success');
        }
      } else if (onShowToast) {
        onShowToast('JSONバックアップの出力に失敗しました', 'error');
      }
    } catch (err) {
      console.error('Failed to export project JSON:', err);
      if (onShowToast) {
        onShowToast('JSONバックアップの出力に失敗しました', 'error');
      }
    }
  };

  // M3: UPM-proportional values are scaled in one place
  // (scaleMetadataForUpm in utils/font/upmScaling.ts) from the pre-UPM
  // base snapshot (upmScaleBaseRef) so intermediate typing never causes
  // cumulative rounding drift or collapses descender to 0.
  const handleUpmChange = (newUpmVal: number) => {
    if (!Number.isFinite(newUpmVal) || newUpmVal <= 0) return;
    const clampedNewUpm = clampUnitsPerEm(newUpmVal);
    const base = upmScaleBaseRef.current;
    const baseUpm =
      typeof base.unitsPerEm === 'number' && Number.isFinite(base.unitsPerEm) && base.unitsPerEm > 0
        ? base.unitsPerEm
        : 1000;
    const ratio = clampedNewUpm / baseUpm;
    const scaled = scaleMetadataForUpm(
      {
        ...base,
        ascender: base.ascender ?? DEFAULT_ASCENDER,
        descender: base.descender ?? -200,
      },
      ratio
    );
    setFormData((prev) => ({
      ...prev,
      ascender: scaled.ascender,
      descender: scaled.descender,
      capHeight: scaled.capHeight,
      xHeight: scaled.xHeight,
      lineGap: scaled.lineGap,
      typoAscender: scaled.typoAscender,
      typoDescender: scaled.typoDescender,
      typoLineGap: scaled.typoLineGap,
      winAscent: scaled.winAscent,
      winDescent: scaled.winDescent,
      unitsPerEm: clampedNewUpm,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedFamilyName = (formData.familyName || '').trim();
    const trimmedStyleName = (formData.styleName || '').trim();

    if (!trimmedFamilyName) {
      setActiveTab('info');
      requestAnimationFrame(() => familyNameInputRef.current?.focus());
      onShowToast?.('フォント名 (Family Name) を入力してください', 'warning');
      return;
    }

    if (!trimmedStyleName) {
      setActiveTab('info');
      requestAnimationFrame(() => styleNameInputRef.current?.focus());
      onShowToast?.('スタイル名 (Subfamily) を入力してください', 'warning');
      return;
    }

    const oldUpm = clampUnitsPerEm(project.metadata.unitsPerEm);
    const newUpm = clampUnitsPerEm(formData.unitsPerEm);
    const asc = formData.ascender;
    const desc = formData.descender;
    if (typeof asc !== 'number' || !Number.isFinite(asc) || asc <= 0) {
      setActiveTab('info');
      requestAnimationFrame(() => ascenderInputRef.current?.focus());
      onShowToast?.('アセンダ (Ascender) は 1 以上の数値を指定してください', 'warning');
      return;
    }
    if (typeof desc !== 'number' || !Number.isFinite(desc) || desc >= 0) {
      setActiveTab('info');
      requestAnimationFrame(() => descenderInputRef.current?.focus());
      onShowToast?.('ディセンダ (Descender) は負の数値（-1 以下）を指定してください', 'warning');
      return;
    }

    const sanitizedFormData: FontMetadata = {
      ...formData,
      familyName: trimmedFamilyName,
      styleName: trimmedStyleName,
      designer: (formData.designer ?? '').trim(),
      version: (formData.version ?? '').trim(),
      designerUrl: formData.designerUrl !== undefined ? formData.designerUrl.trim() : undefined,
      description: formData.description !== undefined ? formData.description.trim() : undefined,
      copyright: (formData.copyright ?? '').trim(),
      license: formData.license !== undefined ? formData.license.trim() : undefined,
      licenseUrl: formData.licenseUrl !== undefined ? formData.licenseUrl.trim() : undefined,
      vendorId:
        formData.vendorId !== undefined
          ? formData.vendorId.replace(/[^\x20-\x7e]/g, '').trim().toUpperCase().slice(0, 4)
          : undefined,
      unitsPerEm: newUpm,
      ascender: Math.round(asc),
      descender: Math.round(desc),
      ...(formData.capHeight !== undefined && Number.isFinite(formData.capHeight)
        ? { capHeight: Math.round(formData.capHeight) }
        : {}),
      ...(formData.xHeight !== undefined && Number.isFinite(formData.xHeight)
        ? { xHeight: Math.round(formData.xHeight) }
        : {}),
      ...(formData.lineGap !== undefined && Number.isFinite(formData.lineGap)
        ? { lineGap: Math.round(formData.lineGap) }
        : {}),
      ...(formData.typoAscender !== undefined && Number.isFinite(formData.typoAscender)
        ? { typoAscender: Math.round(formData.typoAscender) }
        : {}),
      ...(formData.typoDescender !== undefined && Number.isFinite(formData.typoDescender)
        ? { typoDescender: Math.round(formData.typoDescender) }
        : {}),
      ...(formData.typoLineGap !== undefined && Number.isFinite(formData.typoLineGap)
        ? { typoLineGap: Math.round(formData.typoLineGap) }
        : {}),
      ...(formData.winAscent !== undefined && Number.isFinite(formData.winAscent)
        ? { winAscent: Math.max(0, Math.round(formData.winAscent)) }
        : {}),
      ...(formData.winDescent !== undefined && Number.isFinite(formData.winDescent)
        ? { winDescent: Math.max(0, Math.round(formData.winDescent)) }
        : {}),
      ...(formData.usWeightClass !== undefined && Number.isFinite(formData.usWeightClass)
        ? { usWeightClass: Math.max(1, Math.min(1000, Math.round(formData.usWeightClass))) }
        : {}),
      ...(formData.usWidthClass !== undefined && Number.isFinite(formData.usWidthClass)
        ? { usWidthClass: Math.max(1, Math.min(9, Math.round(formData.usWidthClass))) }
        : {}),
      ...(formData.isFixedPitch !== undefined
        ? { isFixedPitch: Boolean(formData.isFixedPitch) }
        : {}),
    };

    const shouldScale = scaleGlyphsOnResize && oldUpm !== newUpm && oldUpm > 0 && newUpm > 0;

    // Metadata changes are undoable via the project-level history.
    // H4: the project entry is committed first, then one glyph entry per
    // scaled glyph (and IVS variant). The glyph entries therefore carry
    // newer sequence numbers, and handleUndo undoes them before the
    // project entry, so Undo never restores the old UPM while scaled
    // contours are still in place.
    commitProjectHistory?.();
    if (shouldScale) {
      const glyphKeys = Object.keys(project.glyphs || {}).map(Number);
      const ivsKeys = Object.keys(project.ivsVariants || {});
      if (commitBatchHistory) {
        commitBatchHistory(glyphKeys, ivsKeys);
      } else {
        for (const key of glyphKeys) {
          commitHistory?.(key);
        }
      }
    }

    // H1/M5: scale the guidelines and grid size with the same ratio
    // and timing as the glyphs (only when glyph scaling runs).
    if (shouldScale) {
      onUpmScaled?.(oldUpm, newUpm);
    }

    setProject((prev) => {
      if (!shouldScale) {
        return {
          ...prev,
          metadata: {
            ...sanitizedFormData,
          },
          updatedAt: Date.now(),
        };
      }

      return applyUpmScalingToProject(prev, sanitizedFormData, oldUpm, newUpm);
    });

    if (onShowToast) {
      if (shouldScale) {
        onShowToast(`UPM（キャンバスサイズ ${newUpm}）を保存し、既存輪郭・メトリクス・カーニング・IVS異体字を比率に合わせて自動拡大縮小しました`, 'success');
      } else if (oldUpm !== newUpm) {
        onShowToast(`UPM（キャンバスサイズ ${newUpm}）を変更しました（既存輪郭の座標は維持）`, 'success');
      } else {
        onShowToast('フォント情報を保存しました', 'success');
      }
    }
    savedMetadataRef.current = sanitizedFormData;
    upmScaleBaseRef.current = sanitizedFormData;
    setFormData(sanitizedFormData);
    onClose();
  };

  return {
    activeTab,
    setActiveTab,
    formData,
    handleNonUpmFormDataChange,
    handleRequestClose,
    isDiscardConfirmOpen,
    setIsDiscardConfirmOpen,
    isDownloaded,
    isFullscreen,
    setIsFullscreen,
    isBundledFontsModalOpen,
    setIsBundledFontsModalOpen,
    scaleGlyphsOnResize,
    setScaleGlyphsOnResize,
    familyNameInputRef,
    styleNameInputRef,
    ascenderInputRef,
    descenderInputRef,
    glyphCount,
    ivsCount,
    internalGlyphCount,
    handleApplyPreset,
    handleDownloadJsonBackup,
    handleUpmChange,
    handleSubmit,
  };
}
