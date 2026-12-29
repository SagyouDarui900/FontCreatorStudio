import React, { useCallback, useRef, useState } from 'react';
import {
  X,
  Settings,
  Check,
  Layers,
  ShieldCheck,
  Scale,
  Info,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { FontMetadata, FontProject, GlyphData } from '../types';
import { DEFAULT_ASCENDER } from '../utils/font/constants';
import {
  scaleGlyphForUpm,
  scaleInternalGlyphsForUpm,
  scaleIvsVariantForUpm,
  scaleKerningClassPairsForUpm,
  scaleKerningForUpm,
  scaleMetadataForUpm,
  scaleOpenTypeFeaturesForUpm,
} from '../utils/font/upmScaling';
import { clampUnitsPerEm } from '../utils/font/metrics';
import { inferWeightClassFromStyleName } from '../utils/font/compilerHelpers';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import { exportProjectJsonFile } from '../utils/storageManager';
import { BundledFontsModal } from './BundledFontsModal';
import {
  LicensePresetSection,
  LICENSE_PRESETS,
  detectSelectedLicensePresetId,
} from './fontinfo/LicensePresetSection';
import { MetricsSettingsSection } from './fontinfo/MetricsSettingsSection';
import { OpenTypeMetricsSection } from './fontinfo/OpenTypeMetricsSection';
import { JsonBackupSection } from './fontinfo/JsonBackupSection';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalFooter } from './modals/ModalFooter';
import { ConfirmDialog } from './modals/ConfirmDialog';

interface FontInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  /** Commit history for one glyph (target unicode) before UPM scaling. */
  commitHistory?: (targetUnicode?: number) => void;
  /** Commit history for a batch of glyphs (and IVS variants) before UPM scaling. */
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  /** Commit project-level config history before metadata changes. */
  commitProjectHistory?: () => void;
  /**
   * H1/M5: called when a UPM change scales the glyphs, so the caller
   * (App) can scale the guidelines and grid size with the same ratio.
   * Not called when glyph scaling is off or the UPM is unchanged.
   */
  onUpmScaled?: (oldUpm: number, newUpm: number) => void;
}

type ModalTab = 'info' | 'license' | 'opentype' | 'guide';

/** The form's starting metadata: stored defaults with an inferred weight class. */
function toFormMetadata(meta: FontMetadata): FontMetadata {
  return {
    ...meta,
    license: meta.license !== undefined ? meta.license : 'SIL Open Font License 1.1',
    licenseUrl: meta.licenseUrl !== undefined ? meta.licenseUrl : 'https://openfontlicense.org/',
    usWeightClass: meta.usWeightClass ?? inferWeightClassFromStyleName(meta.styleName),
  };
}

function applyUpmScalingToProject(
  base: FontProject,
  metadata: FontMetadata,
  oldUpm: number,
  newUpm: number
): FontProject {
  const scale = newUpm / oldUpm;
  const updatedGlyphs: Record<number, GlyphData> = {};
  for (const [key, rawG] of Object.entries(base.glyphs || {})) {
    const unicode = Number(key);
    const g = rawG as GlyphData;
    if (!g) continue;
    updatedGlyphs[unicode] = scaleGlyphForUpm(g, scale, oldUpm);
  }

  const updatedIvsVariants = base.ivsVariants
    ? Object.fromEntries(
        Object.entries(base.ivsVariants).map(([key, variant]) => [
          key,
          scaleIvsVariantForUpm(variant, scale, oldUpm),
        ])
      )
    : undefined;

  const updatedInternalGlyphs = scaleInternalGlyphsForUpm(base.internalGlyphs, scale, oldUpm);

  const updatedMasters = base.masters
    ? base.masters.map((master) => {
        if (!master?.glyphs) return master;
        const scaledMasterGlyphs: Record<number, GlyphData> = {};
        for (const [mKey, rawMg] of Object.entries(master.glyphs)) {
          const mg = rawMg as GlyphData;
          if (!mg) continue;
          scaledMasterGlyphs[Number(mKey)] = scaleGlyphForUpm(mg, scale, oldUpm);
        }
        return {
          ...master,
          glyphs: scaledMasterGlyphs,
          updatedAt: Date.now(),
        };
      })
    : undefined;

  return {
    ...base,
    metadata: {
      ...metadata,
    },
    glyphs: updatedGlyphs,
    ...(updatedIvsVariants !== undefined ? { ivsVariants: updatedIvsVariants } : {}),
    ...(updatedInternalGlyphs !== undefined ? { internalGlyphs: updatedInternalGlyphs } : {}),
    ...(updatedMasters !== undefined ? { masters: updatedMasters } : {}),
    kerning: scaleKerningForUpm(base.kerning, scale),
    ...(base.kerningClassPairs !== undefined
      ? { kerningClassPairs: scaleKerningClassPairsForUpm(base.kerningClassPairs, scale) }
      : {}),
    openTypeFeatures: scaleOpenTypeFeaturesForUpm(base.openTypeFeatures, scale),
    updatedAt: Date.now(),
  };
}

function stableStringify(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort();
  const ordered: Record<string, unknown> = {};
  for (const k of keys) {
    if (obj[k] !== undefined) {
      ordered[k] = obj[k];
    }
  }
  return JSON.stringify(ordered);
}

const STYLE_PRESET_CHIPS: { styleName: string; usWeightClass: number }[] = [
  { styleName: 'Thin', usWeightClass: 100 },
  { styleName: 'ExtraLight', usWeightClass: 200 },
  { styleName: 'Light', usWeightClass: 300 },
  { styleName: 'Regular', usWeightClass: 400 },
  { styleName: 'Medium', usWeightClass: 500 },
  { styleName: 'SemiBold', usWeightClass: 600 },
  { styleName: 'Bold', usWeightClass: 700 },
  { styleName: 'ExtraBold', usWeightClass: 800 },
  { styleName: 'Heavy', usWeightClass: 900 },
];

export const FontInfoModal: React.FC<FontInfoModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  theme,
  onShowToast,
  commitHistory,
  commitBatchHistory,
  commitProjectHistory,
  onUpmScaled,
}) => {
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
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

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

  if (!isOpen) return null;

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
        setTimeout(() => setIsDownloaded(false), 3000);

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
      onShowToast?.('アセンダ (Ascender) は 1 以上の数値を指定してください', 'warning');
      return;
    }
    if (typeof desc !== 'number' || !Number.isFinite(desc) || desc >= 0) {
      setActiveTab('info');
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="フォント情報・設定"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen && !isBundledFontsModalOpen && !isDiscardConfirmOpen) {
          handleRequestClose();
        }
      }}
      className={`fixed inset-0 z-[60] ${
        isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col'
          : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none anim-fade'
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${themeClasses.textPrimary} ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none shadow-none'
            : `w-full h-[100dvh] sm:h-auto sm:max-w-3xl border-0 sm:border ${themeClasses.border} rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl sm:max-h-[92vh]`
        }`}
      >
        {/* Header */}
        <div
          className={`px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-4 sm:py-3 border-b flex items-center justify-between shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
        >
          <div className="flex items-center space-x-2 min-w-0 flex-1 pr-2">
            <h2 className="text-sm sm:text-base font-bold flex items-center gap-2 min-w-0">
              <span className="truncate">フォント情報・設定</span>
              {isFullscreen && (
                <span className={`text-xs font-medium shrink-0 ${themeClasses.textMuted}`}>
                  — 全画面
                </span>
              )}
            </h2>
          </div>
          <div className="flex items-center space-x-1.5">
            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`hidden sm:flex p-1 px-2 rounded-lg border text-xs font-semibold items-center space-x-1 transition-colors cursor-pointer ${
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
              type="button"
              onClick={handleRequestClose}
              aria-label="閉じる"
              className={`p-1 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div
          role="tablist"
          aria-label="フォント設定タブ"
          className={`flex border-b text-xs font-semibold overflow-x-auto no-scrollbar shrink-0 p-1.5 sm:p-2 gap-1 sm:gap-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'info'}
            onClick={() => setActiveTab('info')}
            className={`shrink-0 px-3 py-2 min-h-[44px] sm:min-h-0 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none text-[11px] sm:text-xs ${
              activeTab === 'info'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">基本・情報</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'license'}
            onClick={() => setActiveTab('license')}
            className={`shrink-0 px-3 py-2 min-h-[44px] sm:min-h-0 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none text-[11px] sm:text-xs ${
              activeTab === 'license'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Scale className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            <span className="truncate">ライセンス</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'opentype'}
            onClick={() => setActiveTab('opentype')}
            className={`shrink-0 px-3 py-2 min-h-[44px] sm:min-h-0 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none text-[11px] sm:text-xs ${
              activeTab === 'opentype'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Layers className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            <span className="truncate">OpenType</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'guide'}
            onClick={() => setActiveTab('guide')}
            className={`shrink-0 px-3 py-2 min-h-[44px] sm:min-h-0 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none text-[11px] sm:text-xs ${
              activeTab === 'guide'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">権利ガイド</span>
          </button>
        </div>

        {/* Form */}
        <form
          id="font-info-form"
          noValidate
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-3 text-xs no-scrollbar"
        >
          {/* TAB 1: BASIC INFO & METRICS */}
          {activeTab === 'info' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start anim-fade">
              {/* Left column: Basic identity + Backup */}
              <div className="lg:col-span-6 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col space-y-1">
                    <label htmlFor="font-family-name" className="font-bold text-[11px] sm:text-xs flex items-center justify-between">
                      <span>フォント名 (Family Name)</span>
                      <span className={`text-[10px] font-normal ${themeClasses.accentText}`}>必須</span>
                    </label>
                    <input
                      ref={familyNameInputRef}
                      id="font-family-name"
                      type="text"
                      required
                      value={formData.familyName || ''}
                      onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, familyName: e.target.value }))}
                      placeholder="例: MyCustomFont"
                      className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
                    />
                  </div>

                  <div className="flex flex-col space-y-1">
                    <label htmlFor="font-style-name" className="font-bold text-[11px] sm:text-xs flex items-center justify-between">
                      <span>
                        スタイル名 (Subfamily){' '}
                        <span className={`text-[10px] font-normal ${themeClasses.accentText}`}>必須</span>
                      </span>
                      <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                        Weight: {formData.usWeightClass ?? inferWeightClassFromStyleName(formData.styleName)}
                      </span>
                    </label>
                    <input
                      ref={styleNameInputRef}
                      id="font-style-name"
                      type="text"
                      required
                      value={formData.styleName || ''}
                      onChange={(e) => {
                        const nextStyleName = e.target.value;
                        const matchedChip = STYLE_PRESET_CHIPS.find(
                          (c) => c.styleName.toLowerCase() === nextStyleName.trim().toLowerCase()
                        );
                        handleNonUpmFormDataChange((prev) => ({
                          ...prev,
                          styleName: nextStyleName,
                          ...(matchedChip ? { usWeightClass: matchedChip.usWeightClass } : {}),
                        }));
                      }}
                      placeholder="Regular, Bold, Medium など"
                      className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {STYLE_PRESET_CHIPS.map((preset) => {
                    const isActive = (formData.styleName || '').trim().toLowerCase() === preset.styleName.toLowerCase();
                    return (
                      <button
                        key={preset.styleName}
                        type="button"
                        onClick={() =>
                          handleNonUpmFormDataChange((prev) => ({
                            ...prev,
                            styleName: preset.styleName,
                            usWeightClass: preset.usWeightClass,
                          }))
                        }
                        className={`px-2 py-1 min-h-[36px] sm:min-h-0 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                        }`}
                      >
                        {preset.styleName}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col space-y-1">
                    <label htmlFor="font-designer" className="font-bold text-[11px] sm:text-xs">
                      作者・制作者名 (Designer)
                    </label>
                    <input
                      id="font-designer"
                      type="text"
                      value={formData.designer || ''}
                      onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, designer: e.target.value }))}
                      placeholder="あなたのペンネーム / 組織名"
                      className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
                    />
                  </div>

                  <div className="flex flex-col space-y-1">
                    <label htmlFor="font-version" className="font-bold text-[11px] sm:text-xs">
                      バージョン (Version)
                    </label>
                    <input
                      id="font-version"
                      type="text"
                      value={formData.version || ''}
                      onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, version: e.target.value }))}
                      placeholder="1.000"
                      className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col space-y-1">
                    <label htmlFor="font-designer-url" className="font-bold text-[11px] sm:text-xs">
                      Webサイト / ポートフォリオ URL
                    </label>
                    <input
                      id="font-designer-url"
                      type="text"
                      value={formData.designerUrl || ''}
                      onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, designerUrl: e.target.value }))}
                      placeholder="https://..."
                      className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
                    />
                  </div>

                  <div className="flex flex-col space-y-1">
                    <label htmlFor="font-description" className="font-bold text-[11px] sm:text-xs">
                      フォント説明 (Description)
                    </label>
                    <input
                      id="font-description"
                      type="text"
                      value={formData.description || ''}
                      onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, description: e.target.value }))}
                      placeholder="自作の日本語手書き風フォントです"
                      className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
                    />
                  </div>
                </div>

                <JsonBackupSection
                  isLight={isLight}
                  themeClasses={themeClasses}
                  glyphCount={glyphCount}
                  ivsCount={ivsCount}
                  internalGlyphCount={internalGlyphCount}
                  handleDownloadJsonBackup={handleDownloadJsonBackup}
                  isDownloaded={isDownloaded}
                />
              </div>

              {/* Right column: EM Metrics */}
              <div className="lg:col-span-6">
                <MetricsSettingsSection
                  isLight={isLight}
                  themeClasses={themeClasses}
                  formData={formData}
                  setFormData={handleNonUpmFormDataChange}
                  project={project}
                  scaleGlyphsOnResize={scaleGlyphsOnResize}
                  setScaleGlyphsOnResize={setScaleGlyphsOnResize}
                  handleUpmChange={handleUpmChange}
                />
              </div>
            </div>
          )}

          {/* TAB 2: LICENSE & COPYRIGHT SETTINGS */}
          {activeTab === 'license' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start anim-fade">
              <div className="lg:col-span-7">
                <LicensePresetSection
                  isLight={isLight}
                  themeClasses={themeClasses}
                  formData={formData}
                  onApplyPreset={handleApplyPreset}
                  onOpenBundledFontsModal={() => setIsBundledFontsModalOpen(true)}
                />
              </div>

              {/* Editable License Fields */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex flex-col space-y-1">
                  <label htmlFor="font-copyright" className="font-bold text-[11px] sm:text-xs">
                    著作権表記 (Copyright String - Name ID 0)
                  </label>
                  <input
                    id="font-copyright"
                    type="text"
                    value={formData.copyright || ''}
                    onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, copyright: e.target.value }))}
                    placeholder={`Copyright (c) ${new Date().getFullYear()} by ${formData.designer || 'Your Name'}. All rights reserved.`}
                    className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 break-all ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <label htmlFor="font-license" className="font-bold text-[11px] sm:text-xs">
                    ライセンス規約文 (License Description - Name ID 13)
                  </label>
                  <textarea
                    id="font-license"
                    rows={6}
                    value={formData.license || ''}
                    onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, license: e.target.value }))}
                    placeholder="フォントの利用規約文・配布条件を入力..."
                    className={`w-full border rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-current/30 font-mono text-[11px] sm:text-xs leading-relaxed break-all resize-y min-h-[120px] ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <label htmlFor="font-license-url" className="font-bold text-[11px] sm:text-xs">
                    ライセンス案内 URL (License Info URL - Name ID 14)
                  </label>
                  <input
                    id="font-license-url"
                    type="text"
                    value={formData.licenseUrl || ''}
                    onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, licenseUrl: e.target.value }))}
                    placeholder="https://..."
                    className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 break-all ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2.5: OPENTYPE OS/2 & HHEA TABLE METRICS */}
          {activeTab === 'opentype' && (
            <OpenTypeMetricsSection
              formData={formData}
              setFormData={handleNonUpmFormDataChange}
              isLight={isLight}
              themeClasses={themeClasses}
            />
          )}

          {/* TAB 3: COPYRIGHT & COMMERCIAL USE FAQ GUIDE */}
          {activeTab === 'guide' && (
            <div className="space-y-3 anim-fade text-[11px]">
              <div className={`p-3 rounded-xl border ${themeClasses.accentBadge}`}>
                <div className="flex items-center gap-1.5 font-bold text-xs mb-1">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>作成フォントの著作権・商用利用についての保証</span>
                </div>
                <p className="leading-relaxed opacity-90">
                  本フォント作成ツールで作成されたすべての文字・ベクター輪郭・書き出されたフォントファイル（OTF / SVG）の権利は、<strong>100%作成者であるあなたに帰属します</strong>。
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className={`p-3 rounded-xl border ${themeClasses.cardBg}`}>
                  <h4 className={`font-bold flex items-center gap-1 text-xs ${themeClasses.accentText}`}>
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>Q. 作成したフォントは商用利用できますか？</span>
                  </h4>
                  <p className="mt-1.5 opacity-85 leading-relaxed">
                    <strong>A. はい、商用利用可能です。</strong>
                    同人誌や商業出版、ポスター・チラシ、WebサイトでのWebフォント利用、YouTubeやTV番組のテロップ、ゲームやスマートフォンアプリ、LINEスタンプ、グッズ販売、社名・ブランドロゴなど、あらゆる用途で自由に無制限にご活用いただけます。
                  </p>
                </div>

                <div className={`p-3 rounded-xl border ${themeClasses.cardBg}`}>
                  <h4 className={`font-bold flex items-center gap-1 text-xs ${themeClasses.accentText}`}>
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>Q. 作成したフォントを有料で販売・無償配布できますか？</span>
                  </h4>
                  <p className="mt-1.5 opacity-85 leading-relaxed">
                    <strong>A. はい、Boothや自サイト等での有料販売・無償配布も自由に行えます。</strong>
                    当ツール運営側がロイヤリティや利用料を請求することは一切ございません。
                  </p>
                </div>

                <div className={`p-3 rounded-xl border ${themeClasses.cardBg}`}>
                  <h4 className={`font-bold flex items-center gap-1 text-xs ${themeClasses.accentText}`}>
                    <Info className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                    <span>Q. 下絵（トレース機能）を使う場合の注意点はありますか？</span>
                  </h4>
                  <p className="mt-1.5 opacity-85 leading-relaxed">
                    <strong>A. ご自身の手書き文字・スケッチ、または権利のクリアな素材をご利用ください。</strong>
                    他者が制作した著作権のあるフォントをトレースして再配布する行為は権利侵害となります。独自の手書き原稿またはパブリックドメイン資料から作成してください。
                  </p>
                </div>
              </div>
            </div>
          )}

        </form>

        {/* Sticky Footer */}
        <ModalFooter
          onCancel={handleRequestClose}
          cancelLabel="閉じる"
          primaryLabel="設定を保存"
          primaryIcon={<Check className="w-4 h-4" />}
          primaryType="submit"
          primaryForm="font-info-form"
          // submit はフォームのネイティブ送信に任せる（requestSubmit の二重送信を避ける）
          onPrimary={() => {}}
          leftInfo={
            <span className={`text-[11px] text-center sm:text-left ${themeClasses.textMuted}`}>
              {activeTab === 'info' && 'フォント名やEMメトリクスを設定'}
              {activeTab === 'license' && 'ライセンス・著作権情報を埋め込み'}
              {activeTab === 'opentype' && 'OS/2 & hhea メタデータを設定'}
              {activeTab === 'guide' && '商用利用・著作権ガイド'}
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>

      <BundledFontsModal
        isOpen={isBundledFontsModalOpen}
        onClose={() => setIsBundledFontsModalOpen(false)}
        theme={theme}
      />

      {isDiscardConfirmOpen && (
        <ConfirmDialog
          message="保存されていない変更があります。閉じると変更は破棄されます。閉じますか？"
          theme={theme}
          onConfirm={() => {
            setIsDiscardConfirmOpen(false);
            onClose();
          }}
          onCancel={() => setIsDiscardConfirmOpen(false)}
        />
      )}
    </div>
  );
};
