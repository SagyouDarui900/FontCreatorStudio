import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ContextualAltRule,
  FontProject,
  GlyphAnchor,
  JapaneseTypoSettings,
  OpenTypeFeatureLigature,
  OpenTypeFeaturesConfig,
  StylisticSetRule,
} from '../../types';
import { getContoursBoundingBox } from '../../utils/path';
import { generateId } from '../../utils/path/id';
import {
  deriveProjectPaltMetrics,
  deriveProjectVpalMetrics,
} from '../../utils/font';
import {
  buildDefaultOpenTypeFeaturesConfig,
  parseUnicodeCodePoint,
} from './openTypePresets';
import { resolveBaselineY } from '../../utils/font/constants';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { OpenTypeTab } from './types';
import { useIsTopModal } from '../modals/ModalStackFrame';

interface UseOpenTypeFeaturesStateParams {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitProjectHistory?: () => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onClearMetricsStale?: () => void;
  /** Fullscreen state (M-11): Escape exits fullscreen first instead of closing. */
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export function useOpenTypeFeaturesState({
  project,
  setProject,
  isOpen,
  onClose,
  onShowToast,
  commitProjectHistory,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  onClearMetricsStale,
  isFullscreen = false,
  onToggleFullscreen,
}: UseOpenTypeFeaturesStateParams) {
  const [activeTab, setActiveTab] = useState<OpenTypeTab>('vert');
  const [opticalSideBearingPercent, setOpticalSideBearingPercent] = useState<number>(
    project.openTypeFeatures?.palt?.opticalSideBearingPercent ?? 5
  );

  // Form Inputs for Adding Custom Ligatures
  const [newLigName, setNewLigName] = useState('');
  const [newLigType, setNewLigType] = useState<'liga' | 'dlig' | 'rlig' | 'ccmp'>('liga');
  const [newLigInputs, setNewLigInputs] = useState('');
  const [newLigTargetUnicode, setNewLigTargetUnicode] = useState('');

  // Interactive Live Preview State
  const [previewText, setPreviewText] = useState(
    '「こんにちは、世界！」ーフォントテスト。\noffice & flight & staff'
  );
  const [previewWritingMode, setPreviewWritingMode] = useState<'vertical-rl' | 'horizontal-tb'>(
    'vertical-rl'
  );
  const [previewUsePalt, setPreviewUsePalt] = useState(true);

  // Resync optical margin percent whenever modal opens or project palt config changes
  useEffect(() => {
    if (!isOpen) return;
    setOpticalSideBearingPercent(project.openTypeFeatures?.palt?.opticalSideBearingPercent ?? 5);
  }, [isOpen, project.id, project.openTypeFeatures?.palt?.opticalSideBearingPercent]);

  const isTopModal = useIsTopModal();

  // Close on Escape (exits fullscreen first, like WeightInterpolationModal);
  // 'F' toggles fullscreen. Both mirror the Weight modal's key handling.
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          onToggleFullscreen?.();
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;
        e.preventDefault();
        onToggleFullscreen?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, onClose, isFullscreen, onToggleFullscreen]);

  const existingUnicodes = useMemo(() => {
    const completed = new Set<number>();
    for (const [key, glyph] of Object.entries(project.glyphs || {})) {
      if (isGlyphCompleted(glyph)) {
        completed.add(Number(key));
      }
    }
    return completed;
  }, [project.glyphs]);

  const mergeEffectiveFeatures = useCallback(
    (source: FontProject): OpenTypeFeaturesConfig => {
      const defaults = buildDefaultOpenTypeFeaturesConfig(
        source.metadata.unitsPerEm || 1000,
        resolveBaselineY(source.metadata.ascender, source.metadata.unitsPerEm || 1000)
      );
      const raw = source.openTypeFeatures;
      if (!raw) return defaults;
      return {
        ...defaults,
        ...raw,
        verticalWriting: {
          ...defaults.verticalWriting,
          ...(raw.verticalWriting || {}),
          substitutions:
            raw.verticalWriting?.substitutions ?? defaults.verticalWriting.substitutions,
        },
        ligatures: raw.ligatures ?? defaults.ligatures,
        contextualAlternates: raw.contextualAlternates ?? [],
        stylisticSets: raw.stylisticSets ?? [],
      };
    },
    []
  );

  const config: OpenTypeFeaturesConfig = useMemo(
    () => mergeEffectiveFeatures(project),
    [mergeEffectiveFeatures, project]
  );

  const updateFeatures = useCallback(
    (updater: (current: OpenTypeFeaturesConfig) => OpenTypeFeaturesConfig) => {
      // OpenType config is project-level data: register it in the
      // project history before applying so Ctrl+Z can restore it.
      commitProjectHistory?.();
      setProject((prev) => ({
        ...prev,
        openTypeFeatures: updater(mergeEffectiveFeatures(prev)),
        updatedAt: Date.now(),
      }));
    },
    [setProject, commitProjectHistory, mergeEffectiveFeatures]
  );

  const toggleFeaturesGlobal = useCallback(() => {
    const nextEnabled = !config.enabled;
    updateFeatures((curr) => ({ ...curr, enabled: nextEnabled }));
    onShowToast(`OpenType Featuresを${nextEnabled ? '有効化' : '無効化'}しました`, 'info');
  }, [config.enabled, onShowToast, updateFeatures]);

  const toggleVerticalWriting = useCallback(() => {
    const nextEnabled = !config.verticalWriting.enabled;
    updateFeatures((curr) => ({
      ...curr,
      verticalWriting: {
        ...curr.verticalWriting,
        enabled: nextEnabled,
      },
    }));
    onShowToast(`縦書き ('vert') 機能: ${nextEnabled ? 'ON' : 'OFF'}`, 'info');
  }, [config.verticalWriting.enabled, onShowToast, updateFeatures]);

  const commitVerticalMetricHistory = useCallback(() => {
    commitProjectHistory?.();
  }, [commitProjectHistory]);

  const updateVerticalMetricField = useCallback(
    (field: 'defaultVertAdvance' | 'vertOriginY', value: number) => {
      setProject((prev) => {
        const baseConfig = mergeEffectiveFeatures(prev);
        return {
          ...prev,
          openTypeFeatures: {
            ...baseConfig,
            verticalWriting: {
              ...baseConfig.verticalWriting,
              [field]: value,
            },
          },
          updatedAt: Date.now(),
        };
      });
    },
    [mergeEffectiveFeatures, setProject]
  );

  const toggleVertSub = useCallback(
    (id: string) => {
      updateFeatures((curr) => ({
        ...curr,
        verticalWriting: {
          ...curr.verticalWriting,
          substitutions: curr.verticalWriting.substitutions.map((s) =>
            s.id === id ? { ...s, enabled: !s.enabled } : s
          ),
        },
      }));
    },
    [updateFeatures]
  );

  const updateVertSubParams = useCallback(
    (
      id: string,
      patch: { xOffset?: number; yOffset?: number; vertAdvanceHeight?: number }
    ) => {
      updateFeatures((curr) => ({
        ...curr,
        verticalWriting: {
          ...curr.verticalWriting,
          substitutions: curr.verticalWriting.substitutions.map((s) => {
            if (s.id !== id) return s;
            return {
              ...s,
              ...(patch.xOffset !== undefined || 'xOffset' in patch
                ? {
                    xOffset:
                      typeof patch.xOffset === 'number' && Number.isFinite(patch.xOffset)
                        ? Math.round(patch.xOffset)
                        : undefined,
                  }
                : {}),
              ...(patch.yOffset !== undefined || 'yOffset' in patch
                ? {
                    yOffset:
                      typeof patch.yOffset === 'number' && Number.isFinite(patch.yOffset)
                        ? Math.round(patch.yOffset)
                        : undefined,
                  }
                : {}),
              ...(patch.vertAdvanceHeight !== undefined || 'vertAdvanceHeight' in patch
                ? {
                    vertAdvanceHeight:
                      typeof patch.vertAdvanceHeight === 'number' &&
                      Number.isFinite(patch.vertAdvanceHeight) &&
                      patch.vertAdvanceHeight > 0
                        ? Math.round(patch.vertAdvanceHeight)
                        : undefined,
                  }
                : {}),
            };
          }),
        },
      }));
    },
    [updateFeatures]
  );

  const handleAutoDetectVerticalGlyphs = useCallback(() => {
    let count = 0;

    updateFeatures((curr) => {
      const updatedSubs = curr.verticalWriting.substitutions.map((sub) => {
        if (existingUnicodes.has(sub.vertUnicode) || existingUnicodes.has(sub.sourceUnicode)) {
          count++;
          return { ...sub, enabled: true };
        }
        return sub;
      });
      return {
        ...curr,
        verticalWriting: { ...curr.verticalWriting, substitutions: updatedSubs },
      };
    });

    onShowToast(
      `作字済みグリフから ${count} 件の縦書き対応ルールを自動有効化しました`,
      count > 0 ? 'success' : 'info'
    );
  }, [existingUnicodes, onShowToast, updateFeatures]);

  const suggestedPuaUnicode = useMemo(() => {
    const usedTargets = new Set<number>(existingUnicodes);
    for (const lig of config.ligatures) {
      usedTargets.add(lig.substituteUnicode);
    }
    for (let cp = 0xe000; cp <= 0xf8ff; cp++) {
      if (!usedTargets.has(cp)) {
        return `U+${cp.toString(16).toUpperCase()}`;
      }
    }
    return 'U+E000';
  }, [config.ligatures, existingUnicodes]);

  const handleApplySuggestedPua = useCallback(() => {
    setNewLigTargetUnicode(suggestedPuaUnicode);
  }, [suggestedPuaUnicode]);

  const toggleLigature = useCallback(
    (id: string) => {
      updateFeatures((curr) => ({
        ...curr,
        ligatures: curr.ligatures.map((l) => (l.id === id ? { ...l, enabled: !l.enabled } : l)),
      }));
    },
    [updateFeatures]
  );

  const handleAddCustomLigature = useCallback(() => {
    if (!newLigInputs.trim() || !newLigTargetUnicode.trim()) {
      onShowToast('入力文字並びと変換先Unicodeを入力してください', 'warning');
      return;
    }

    const inputArr = Array.from<string>(newLigInputs.trim());
    if (inputArr.length < 2) {
      onShowToast('合字の入力文字は2文字以上で指定してください', 'warning');
      return;
    }

    const targetUni = parseUnicodeCodePoint(newLigTargetUnicode);
    if (targetUni === null) {
      onShowToast('変換先Unicodeの値が正しくありません (例: U+FB01 または 64257)', 'error');
      return;
    }

    const missingTarget = !existingUnicodes.has(targetUni);
    const missingInputs = inputArr.filter((ch) => {
      const cp = ch.codePointAt(0);
      return cp === undefined || !existingUnicodes.has(cp);
    });

    const newLig: OpenTypeFeatureLigature = {
      id: `lig_custom_${Date.now()}`,
      type: newLigType,
      name: newLigName.trim() || `${inputArr.join('+')} 合字`,
      inputChars: inputArr,
      substituteUnicode: targetUni,
      enabled: true,
    };

    updateFeatures((curr) => ({
      ...curr,
      ligatures: [...curr.ligatures, newLig],
    }));

    setNewLigName('');
    setNewLigInputs('');
    setNewLigTargetUnicode('');
    if (missingTarget || missingInputs.length > 0) {
      const notes: string[] = [];
      if (missingTarget) notes.push(`変換先 U+${targetUni.toString(16).toUpperCase()} は未作字`);
      if (missingInputs.length > 0) notes.push(`入力字「${missingInputs.join('・')}」が未作字`);
      onShowToast(`合字「${newLig.name}」を追加しました（注意: ${notes.join(' / ')}）`, 'warning');
    } else {
      onShowToast(`合字「${newLig.name}」(${newLigType}) を追加しました`, 'success');
    }
  }, [existingUnicodes, newLigInputs, newLigName, newLigTargetUnicode, newLigType, onShowToast, updateFeatures]);

  const handleRemoveLigature = useCallback(
    (id: string) => {
      updateFeatures((curr) => ({
        ...curr,
        ligatures: curr.ligatures.filter((l) => l.id !== id),
      }));
      onShowToast('合字ルールを削除しました', 'info');
    },
    [onShowToast, updateFeatures]
  );

  const handleAddContextualAlt = useCallback(
    (rule: Omit<ContextualAltRule, 'id'>) => {
      const next: ContextualAltRule = {
        ...rule,
        id: `calt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      updateFeatures((curr) => ({
        ...curr,
        contextualAlternates: [...(curr.contextualAlternates || []), next],
      }));
      onShowToast(`文脈依存置換 calt「${next.name}」を追加しました`, 'success');
    },
    [onShowToast, updateFeatures]
  );

  const toggleContextualAlt = useCallback(
    (id: string) => {
      updateFeatures((curr) => ({
        ...curr,
        contextualAlternates: (curr.contextualAlternates || []).map((r) =>
          r.id === id ? { ...r, enabled: !r.enabled } : r
        ),
      }));
    },
    [updateFeatures]
  );

  const handleRemoveContextualAlt = useCallback(
    (id: string) => {
      updateFeatures((curr) => ({
        ...curr,
        contextualAlternates: (curr.contextualAlternates || []).filter((r) => r.id !== id),
      }));
      onShowToast('calt ルールを削除しました', 'info');
    },
    [onShowToast, updateFeatures]
  );

  const handleAddStylisticSet = useCallback(
    (rule: Omit<StylisticSetRule, 'id'>) => {
      const next: StylisticSetRule = {
        ...rule,
        id: `ss_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      updateFeatures((curr) => ({
        ...curr,
        stylisticSets: [...(curr.stylisticSets || []), next],
      }));
      onShowToast(`スタイルセット ${next.tag}「${next.name}」を追加しました`, 'success');
    },
    [onShowToast, updateFeatures]
  );

  const toggleStylisticSet = useCallback(
    (id: string) => {
      updateFeatures((curr) => ({
        ...curr,
        stylisticSets: (curr.stylisticSets || []).map((r) =>
          r.id === id ? { ...r, enabled: !r.enabled } : r
        ),
      }));
    },
    [updateFeatures]
  );

  const handleRemoveStylisticSet = useCallback(
    (id: string) => {
      updateFeatures((curr) => ({
        ...curr,
        stylisticSets: (curr.stylisticSets || []).filter((r) => r.id !== id),
      }));
      onShowToast('スタイルセットルールを削除しました', 'info');
    },
    [onShowToast, updateFeatures]
  );

  const toggleJapaneseTypoSetting = useCallback(
    (field: keyof JapaneseTypoSettings) => {
      updateFeatures((curr) => {
        const prevTypo: JapaneseTypoSettings = curr.japaneseTypo ?? {
          embedBaseTable: true,
          autoHaltChws: true,
          autoNfdCcmp: true,
        };
        return {
          ...curr,
          japaneseTypo: {
            ...prevTypo,
            [field]: !prevTypo[field],
          },
        };
      });
    },
    [updateFeatures]
  );

  const togglePaltGlobal = useCallback(() => {
    const nextEnabled = !(config.palt?.enabled ?? false);
    updateFeatures((curr) => {
      const currentPalt = curr.palt || {
        enabled: false,
        autoDerivePalt: true,
        autoDeriveVpal: true,
        opticalSideBearingPercent: 5,
        paltList: [],
        vpalList: [],
      };
      return {
        ...curr,
        palt: {
          ...currentPalt,
          enabled: !currentPalt.enabled,
        },
      };
    });
    onShowToast(
      `プロポーショナルメトリクス (palt) を${nextEnabled ? '有効化' : '無効化'}しました`,
      'info'
    );
  }, [config.palt?.enabled, onShowToast, updateFeatures]);

  const handleAutoDerivePalt = useCallback(() => {
    const paltList = deriveProjectPaltMetrics(project, opticalSideBearingPercent);
    const vpalList = deriveProjectVpalMetrics(project, opticalSideBearingPercent);
    updateFeatures((curr) => ({
      ...curr,
      palt: {
        enabled: true,
        autoDerivePalt: true,
        autoDeriveVpal: true,
        opticalSideBearingPercent,
        paltList,
        vpalList,
      },
    }));
    onClearMetricsStale?.();
    onShowToast(
      `横書き(palt) ${paltList.length}文字・縦書き(vpal) ${vpalList.length}文字のプロポーショナルメトリクスを算出しました`,
      'success'
    );
  }, [onClearMetricsStale, onShowToast, opticalSideBearingPercent, project, updateFeatures]);

  const togglePaltItem = useCallback(
    (unicode: number) => {
      if (!config.palt) return;
      updateFeatures((curr) => {
        if (!curr.palt) return curr;
        return {
          ...curr,
          palt: {
            ...curr.palt,
            paltList: curr.palt.paltList.map((p) =>
              p.unicode === unicode ? { ...p, enabled: !p.enabled } : p
            ),
          },
        };
      });
    },
    [config.palt, updateFeatures]
  );

  const toggleVpalItem = useCallback(
    (unicode: number) => {
      if (!config.palt) return;
      updateFeatures((curr) => {
        if (!curr.palt) return curr;
        return {
          ...curr,
          palt: {
            ...curr.palt,
            vpalList: (curr.palt.vpalList || []).map((v) =>
              v.unicode === unicode ? { ...v, enabled: !v.enabled } : v
            ),
          },
        };
      });
    },
    [config.palt, updateFeatures]
  );

  const togglePreviewWritingMode = useCallback(() => {
    setPreviewWritingMode((prev) => (prev === 'vertical-rl' ? 'horizontal-tb' : 'vertical-rl'));
  }, []);

  const togglePreviewPalt = useCallback(() => {
    setPreviewUsePalt((prev) => !prev);
  }, []);

  const handleToggleCustomFea = useCallback(() => {
    const nextEnabled = config.enableCustomFea === false;
    updateFeatures((curr) => ({
      ...curr,
      enableCustomFea: nextEnabled,
    }));
    onShowToast(
      `カスタム .fea ルールを${nextEnabled ? '有効化' : '無効化'}しました`,
      'info'
    );
  }, [config.enableCustomFea, onShowToast, updateFeatures]);

  const handleSaveCustomFea = useCallback(
    (source: string) => {
      updateFeatures((curr) => ({
        ...curr,
        customFeaSource: source,
      }));
      onShowToast(
        source.trim()
          ? 'カスタム .fea ルールを保存しました（書き出し時に反映されます）'
          : 'カスタム .fea ルールをクリアしました',
        source.trim() ? 'success' : 'info'
      );
    },
    [onShowToast, updateFeatures]
  );

  const handleUpdateGlyphAnchors = useCallback(
    (unicode: number, anchors: GlyphAnchor[]) => {
      const current = project.glyphs?.[unicode];
      if (!current) return;
      if (current.locked) {
        onShowToast('ロック保護されているグリフのアンカーは編集できません', 'warning');
        return;
      }
      if (commitHistory) {
        commitHistory(unicode);
      } else if (commitAtomicBatch) {
        commitAtomicBatch([unicode], undefined, { label: 'glyph-anchor-edit' });
      }
      setProject((prev) => {
        const g = prev.glyphs?.[unicode];
        if (!g || g.locked) return prev;
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...g,
              anchors,
              modified: true,
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      });
    },
    [commitAtomicBatch, commitHistory, onShowToast, project.glyphs, setProject]
  );

  const handleAutoSuggestProjectAnchors = useCallback(() => {
    const upm = project.metadata?.unitsPerEm || 1000;
    let updatedCount = 0;
    const glyphPatch: Record<number, FontProject['glyphs'][number]> = {};
    const changedUnicodes: number[] = [];
    const nextGlyphs = project.glyphs || {};
    const markChars = new Set([0x0300, 0x0301, 0x0302, 0x0303, 0x0304, 0x0306, 0x0307, 0x0308, 0x030a, 0x030c, 0x3099, 0x309a, 0x309b, 0x309c]);

    for (const [keyStr, g] of Object.entries(nextGlyphs)) {
      if (!g || g.locked || !isGlyphCompleted(g)) continue;
      if (g.anchors && g.anchors.length > 0) continue;
      const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
      const bbox = getContoursBoundingBox(contours);
      if (bbox.width <= 0 && bbox.height <= 0) continue;

      const isKanaBase =
        (g.unicode >= 0x304b && g.unicode <= 0x3069) ||
        (g.unicode >= 0x306f && g.unicode <= 0x307d) ||
        (g.unicode >= 0x30ab && g.unicode <= 0x30c9) ||
        (g.unicode >= 0x30cf && g.unicode <= 0x30dd);
      const isLatinBase =
        (g.unicode >= 0x41 && g.unicode <= 0x5a) ||
        (g.unicode >= 0x61 && g.unicode <= 0x7a);

      const numKey = Number(keyStr);
      if (g.unicode === 0x3099 || g.unicode === 0x309b) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'dakuten',
              role: 'dakuten',
              x: Math.round(bbox.minX),
              y: Math.round(bbox.minY + bbox.height * 0.3),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      } else if (g.unicode === 0x309a || g.unicode === 0x309c) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'dakuten',
              role: 'handakuten',
              x: Math.round(bbox.minX),
              y: Math.round(bbox.minY + bbox.height * 0.3),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      } else if (markChars.has(g.unicode)) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'top',
              role: 'mark',
              x: Math.round((bbox.minX + bbox.maxX) / 2),
              y: Math.round(bbox.maxY + Math.max(12, upm * 0.025)),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      } else if (isKanaBase) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'dakuten',
              role: 'base',
              x: Math.round(Math.min(upm * 0.94, bbox.maxX + upm * 0.03)),
              y: Math.round(bbox.minY + bbox.height * 0.15),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      } else if (isLatinBase) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'top',
              role: 'base',
              x: Math.round((bbox.minX + bbox.maxX) / 2),
              y: Math.round(bbox.minY - Math.max(15, upm * 0.025)),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      }
    }

    if (updatedCount > 0) {
      if (commitAtomicBatch) {
        commitAtomicBatch(changedUnicodes, undefined, { label: 'glyph-anchor-auto-suggest' });
      } else if (commitBatchHistory) {
        commitBatchHistory(changedUnicodes);
      } else if (commitHistory) {
        for (const u of changedUnicodes) {
          commitHistory(u);
        }
      }
      setProject((prev) => ({
        ...prev,
        glyphs: { ...prev.glyphs, ...glyphPatch },
        updatedAt: Date.now(),
      }));
      onShowToast(`${updatedCount} 件のグリフにアンカー候補を設定しました`, 'success');
    } else {
      onShowToast('新規に提案できる対象グリフはありませんでした（既に設定済みか未作字です）', 'info');
    }
  }, [commitAtomicBatch, commitBatchHistory, commitHistory, onShowToast, project.glyphs, project.metadata, project.pixelFontSettings, setProject]);

  return {
    activeTab,
    setActiveTab,
    config,
    existingUnicodes,
    opticalSideBearingPercent,
    setOpticalSideBearingPercent,
    newLigName,
    setNewLigName,
    newLigType,
    setNewLigType,
    newLigInputs,
    setNewLigInputs,
    newLigTargetUnicode,
    setNewLigTargetUnicode,
    suggestedPuaUnicode,
    handleApplySuggestedPua,
    previewText,
    setPreviewText,
    previewWritingMode,
    togglePreviewWritingMode,
    previewUsePalt,
    togglePreviewPalt,
    toggleFeaturesGlobal,
    toggleVerticalWriting,
    commitVerticalMetricHistory,
    updateVerticalMetricField,
    toggleVertSub,
    updateVertSubParams,
    handleAutoDetectVerticalGlyphs,
    toggleLigature,
    handleAddCustomLigature,
    handleRemoveLigature,
    handleAddContextualAlt,
    toggleContextualAlt,
    handleRemoveContextualAlt,
    handleAddStylisticSet,
    toggleStylisticSet,
    handleRemoveStylisticSet,
    toggleJapaneseTypoSetting,
    togglePaltGlobal,
    handleAutoDerivePalt,
    togglePaltItem,
    toggleVpalItem,
    handleToggleCustomFea,
    handleSaveCustomFea,
    handleUpdateGlyphAnchors,
    handleAutoSuggestProjectAnchors,
  };
}
