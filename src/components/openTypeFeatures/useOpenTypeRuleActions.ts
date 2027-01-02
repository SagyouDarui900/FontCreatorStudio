import { useCallback, useMemo, useState } from 'react';
import {
  ContextualAltRule,
  FontProject,
  JapaneseTypoSettings,
  OpenTypeFeatureLigature,
  OpenTypeFeaturesConfig,
  StylisticSetRule,
} from '../../types';
import {
  deriveProjectPaltMetrics,
  deriveProjectVpalMetrics,
} from '../../utils/font';
import { parseUnicodeCodePoint } from './openTypePresets';

interface UseOpenTypeRuleActionsParams {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  config: OpenTypeFeaturesConfig;
  existingUnicodes: Set<number>;
  opticalSideBearingPercent: number;
  mergeEffectiveFeatures: (source: FontProject) => OpenTypeFeaturesConfig;
  updateFeatures: (updater: (current: OpenTypeFeaturesConfig) => OpenTypeFeaturesConfig) => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitProjectHistory?: () => void;
  onClearMetricsStale?: () => void;
}

export function useOpenTypeRuleActions({
  project,
  setProject,
  config,
  existingUnicodes,
  opticalSideBearingPercent,
  mergeEffectiveFeatures,
  updateFeatures,
  onShowToast,
  commitProjectHistory,
  onClearMetricsStale,
}: UseOpenTypeRuleActionsParams) {
  // Form Inputs for Adding Custom Ligatures
  const [newLigName, setNewLigName] = useState('');
  const [newLigType, setNewLigType] = useState<'liga' | 'dlig' | 'rlig' | 'ccmp'>('liga');
  const [newLigInputs, setNewLigInputs] = useState('');
  const [newLigTargetUnicode, setNewLigTargetUnicode] = useState('');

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
    const matchCount = config.verticalWriting.substitutions.filter(
      (sub) => existingUnicodes.has(sub.vertUnicode) || existingUnicodes.has(sub.sourceUnicode)
    ).length;

    if (matchCount > 0) {
      updateFeatures((curr) => ({
        ...curr,
        verticalWriting: {
          ...curr.verticalWriting,
          substitutions: curr.verticalWriting.substitutions.map((sub) =>
            existingUnicodes.has(sub.vertUnicode) || existingUnicodes.has(sub.sourceUnicode)
              ? { ...sub, enabled: true }
              : sub
          ),
        },
      }));
    }

    onShowToast(
      `作字済みグリフから ${matchCount} 件の縦書き対応ルールを自動有効化しました`,
      matchCount > 0 ? 'success' : 'info'
    );
  }, [config.verticalWriting.substitutions, existingUnicodes, onShowToast, updateFeatures]);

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

  return {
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
  };
}
