import React from 'react';
import { Trash2, Layers, Plus } from 'lucide-react';
import { FontProject, KerningClassPair, KerningGroup } from '../../types';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { KERNING_GROUP_PRESETS, KerningGroupPreset } from '../../utils/kerningPairs';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { safeCharFromCode } from './kerningModalHelpers';

export interface KerningGroupsTabProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  project: FontProject;
  kerningGroups: KerningGroup[];
  leftKerningGroups: KerningGroup[];
  rightKerningGroups: KerningGroup[];
  kerningClassPairs: KerningClassPair[];
  classKerningStats: { activeRules: number; expandedPairs: number };
  newGroupName: string;
  setNewGroupName: React.Dispatch<React.SetStateAction<string>>;
  newGroupSide: 'left' | 'right';
  setNewGroupSide: React.Dispatch<React.SetStateAction<'left' | 'right'>>;
  newGroupChars: string;
  setNewGroupChars: React.Dispatch<React.SetStateAction<string>>;
  selectedLeftGroupId: string;
  setSelectedLeftGroupId: React.Dispatch<React.SetStateAction<string>>;
  selectedRightGroupId: string;
  setSelectedRightGroupId: React.Dispatch<React.SetStateAction<string>>;
  newClassPairAmount: number;
  setNewClassPairAmount: React.Dispatch<React.SetStateAction<number>>;
  editingGroupId: string | null;
  setEditingGroupId: React.Dispatch<React.SetStateAction<string | null>>;
  editingGroupChars: string;
  setEditingGroupChars: React.Dispatch<React.SetStateAction<string>>;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const KerningGroupsTab: React.FC<KerningGroupsTabProps> = ({
  theme,
  themeClasses,
  project,
  kerningGroups,
  leftKerningGroups,
  rightKerningGroups,
  kerningClassPairs,
  classKerningStats,
  newGroupName,
  setNewGroupName,
  newGroupSide,
  setNewGroupSide,
  newGroupChars,
  setNewGroupChars,
  selectedLeftGroupId,
  setSelectedLeftGroupId,
  selectedRightGroupId,
  setSelectedRightGroupId,
  newClassPairAmount,
  setNewClassPairAmount,
  editingGroupId,
  setEditingGroupId,
  editingGroupChars,
  setEditingGroupChars,
  commitKerningHistory,
  updateProject,
  onMetricsChanged,
  notify,
}) => {
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : 1000;
  const emScale = upm / 1000;
  const amountStep = Math.max(1, Math.round(5 * emScale));
  const committedRuleEditRef = React.useRef<string | null>(null);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Column: Kerning Class Groups */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        <ModalSection
          title="クラスグループ作成・プリセット"
          badge={
            <span className={`ml-auto text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
              左 {leftKerningGroups.length} / 右 {rightKerningGroups.length}
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="グループ名 (例: 丸大文字)"
                aria-label="クラスグループ名"
                className={`sm:col-span-2 p-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
              />
              <select
                value={newGroupSide}
                onChange={(e) => setNewGroupSide(e.target.value === 'right' ? 'right' : 'left')}
                aria-label="グループの側 (左または右)"
                className={`p-1.5 rounded-lg border text-xs font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                <option value="left">左グループ (前)</option>
                <option value="right">右グループ (後)</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newGroupChars}
                onChange={(e) => setNewGroupChars(e.target.value)}
                placeholder="収録文字を連続入力 (例: OQCG)"
                aria-label="グループに収録する文字"
                className={`flex-1 p-1.5 rounded-lg border text-xs font-mono ${themeClasses.cardBg} ${themeClasses.border}`}
              />
              <button
                type="button"
                onClick={() => {
                  const chars = Array.from(newGroupChars.trim()).filter((c) => !/\s/.test(c));
                  const unicodes = Array.from(
                    new Set(
                      chars
                        .map((c) => c.codePointAt(0))
                        .filter((u): u is number => typeof u === 'number' && u > 0)
                    )
                  );
                  if (unicodes.length === 0) {
                    notify('グループに収録する文字を1文字以上入力してください', 'warning');
                    return;
                  }
                  const id = `kg_${newGroupSide}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                  const groupName =
                    newGroupName.trim() ||
                    `${newGroupSide === 'left' ? 'L' : 'R'}: ${chars.slice(0, 4).join('/')}`;
                  const nextGroup: KerningGroup = {
                    id,
                    name: groupName,
                    side: newGroupSide,
                    glyphUnicodes: unicodes,
                  };
                  commitKerningHistory();
                  updateProject((prev) => ({
                    ...prev,
                    kerningGroups: [...(prev.kerningGroups || []), nextGroup],
                    updatedAt: Date.now(),
                  }));
                  if (newGroupSide === 'left') setSelectedLeftGroupId(id);
                  else setSelectedRightGroupId(id);
                  setNewGroupName('');
                  setNewGroupChars('');
                  onMetricsChanged?.('kerning');
                  notify(`グループ「${groupName}」(${unicodes.length}文字) を追加しました`, 'success');
                }}
                className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0 ${themeClasses.accentBtn}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>グループ追加</span>
              </button>
            </div>

            {/* Preset Quick Adder */}
            <div className={`pt-2 border-t space-y-1.5 ${themeClasses.border}`}>
              <div className="flex items-center justify-between">
                <span className={`text-[10.5px] font-bold ${themeClasses.textMuted}`}>
                  定型形状グループを一括読込:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const existingIds = new Set(kerningGroups.map((g) => g.id));
                    const toAdd: KerningGroup[] = [];
                    for (const preset of KERNING_GROUP_PRESETS) {
                      if (existingIds.has(preset.id)) continue;
                      const unicodes = preset.chars
                        .map((c) => c.codePointAt(0))
                        .filter((u): u is number => typeof u === 'number' && u > 0);
                      if (unicodes.length > 0) {
                        toAdd.push({
                          id: preset.id,
                          name: preset.name,
                          side: preset.side,
                          glyphUnicodes: unicodes,
                        });
                      }
                    }
                    if (toAdd.length === 0) {
                      notify('定型グループはすでに登録済みです', 'info');
                      return;
                    }
                    commitKerningHistory();
                    updateProject((prev) => ({
                      ...prev,
                      kerningGroups: [...(prev.kerningGroups || []), ...toAdd],
                      updatedAt: Date.now(),
                    }));
                    onMetricsChanged?.('kerning');
                    notify(`${toAdd.length}個の定型カーニンググループを追加しました`, 'success');
                  }}
                  className={`px-2 py-1 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  定型グループをすべて追加
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {KERNING_GROUP_PRESETS.slice(0, 6).map((preset: KerningGroupPreset) => {
                  const already = kerningGroups.some((g) => g.id === preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={already}
                      onClick={() => {
                        const unicodes = preset.chars
                          .map((c) => c.codePointAt(0))
                          .filter((u): u is number => typeof u === 'number' && u > 0);
                        commitKerningHistory();
                        updateProject((prev) => ({
                          ...prev,
                          kerningGroups: [
                            ...(prev.kerningGroups || []),
                            {
                              id: preset.id,
                              name: preset.name,
                              side: preset.side,
                              glyphUnicodes: unicodes,
                            },
                          ],
                          updatedAt: Date.now(),
                        }));
                        if (preset.side === 'left') setSelectedLeftGroupId(preset.id);
                        else setSelectedRightGroupId(preset.id);
                        onMetricsChanged?.('kerning');
                      }}
                      className={`px-2 py-0.5 rounded border text-[10px] transition-colors ${
                        already
                          ? 'opacity-45 cursor-not-allowed'
                          : `cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                      title={preset.description}
                    >
                      + {preset.side === 'left' ? 'L' : 'R'}: {preset.chars.join('')}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </ModalSection>

        {/* Registered Groups List */}
        <ModalSection
          title="登録済みグループ一覧"
          theme={theme}
          themeClasses={themeClasses}
        >
          {kerningGroups.length === 0 ? (
            <div className={`py-6 text-center text-xs ${themeClasses.textMuted}`}>
              左・右のクラスグループを作成すると、GPOS PairPos Format 2 で一括カーニングを設定できます
            </div>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
              {kerningGroups.map((group) => {
                const charsText = group.glyphUnicodes.map((u) => safeCharFromCode(u)).join('');
                const drawnCount = group.glyphUnicodes.filter((u) =>
                  isGlyphCompleted(project.glyphs[u])
                ).length;
                const isEditing = editingGroupId === group.id;
                return (
                  <div
                    key={group.id}
                    className={`p-2 rounded-lg border text-xs space-y-1.5 ${themeClasses.cardBg} ${themeClasses.border}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                        >
                          {group.side === 'left' ? 'LEFT' : 'RIGHT'}
                        </span>
                        <span className="font-bold truncate">{group.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                          作図済 {drawnCount}/{group.glyphUnicodes.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingGroupId(null);
                            } else {
                              setEditingGroupId(group.id);
                              setEditingGroupChars(charsText);
                            }
                          }}
                          className={`px-1.5 py-0.5 rounded border text-[10px] cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                        >
                          {isEditing ? '閉じる' : '文字編集'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            commitKerningHistory();
                            updateProject((prev) => ({
                              ...prev,
                              kerningGroups: (prev.kerningGroups || []).filter(
                                (g) => g.id !== group.id
                              ),
                              kerningClassPairs: (prev.kerningClassPairs || []).filter(
                                (r) => r.leftGroupId !== group.id && r.rightGroupId !== group.id
                              ),
                              updatedAt: Date.now(),
                            }));
                            onMetricsChanged?.('kerning');
                          }}
                          className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                          aria-label={`${group.name} を削除`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingGroupChars}
                          onChange={(e) => setEditingGroupChars(e.target.value)}
                          className={`flex-1 p-1 rounded border text-xs font-mono ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const nextUnicodes = Array.from(
                              new Set(
                                Array.from(editingGroupChars.trim())
                                  .filter((c) => !/\s/.test(c))
                                  .map((c) => c.codePointAt(0))
                                  .filter((u): u is number => typeof u === 'number' && u > 0)
                              )
                            );
                            if (nextUnicodes.length === 0) {
                              notify('グループには1文字以上必要です（削除する場合はゴミ箱アイコンを使用してください）', 'warning');
                              return;
                            }
                            commitKerningHistory();
                            updateProject((prev) => ({
                              ...prev,
                              kerningGroups: (prev.kerningGroups || []).map((g) =>
                                g.id === group.id ? { ...g, glyphUnicodes: nextUnicodes } : g
                              ),
                              updatedAt: Date.now(),
                            }));
                            setEditingGroupId(null);
                            onMetricsChanged?.('kerning');
                          }}
                          className={`px-2 py-1 rounded font-bold text-[10px] cursor-pointer ${themeClasses.accentBtn}`}
                        >
                          保存
                        </button>
                      </div>
                    ) : (
                      <div className="font-mono text-[11px] tracking-wider break-all opacity-90">
                        {charsText || '（文字なし）'}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </ModalSection>
      </div>

      {/* Right Column: Class Pair Rules & Preview */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <ModalSection
          title="クラス間カーニングルール追加 (GPOS PairPos Format 2)"
          badge={
            <span className={`ml-auto text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
              有効ルール {classKerningStats.activeRules}件 → {classKerningStats.expandedPairs}ペア展開
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <select
                value={selectedLeftGroupId}
                onChange={(e) => setSelectedLeftGroupId(e.target.value)}
                aria-label="左クラスグループ"
                className={`sm:col-span-4 p-2 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                {leftKerningGroups.length === 0 ? (
                  <option value="">左グループを作成してください</option>
                ) : (
                  leftKerningGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.glyphUnicodes.length}字)
                    </option>
                  ))
                )}
              </select>
              <span className={`sm:col-span-1 text-center font-bold ${themeClasses.textMuted}`}>×</span>
              <select
                value={selectedRightGroupId}
                onChange={(e) => setSelectedRightGroupId(e.target.value)}
                aria-label="右クラスグループ"
                className={`sm:col-span-4 p-2 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                {rightKerningGroups.length === 0 ? (
                  <option value="">右グループを作成してください</option>
                ) : (
                  rightKerningGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.glyphUnicodes.length}字)
                    </option>
                  ))
                )}
              </select>
              <input
                type="number"
                step={amountStep}
                value={Number.isFinite(newClassPairAmount) ? newClassPairAmount : 0}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setNewClassPairAmount(Number.isFinite(v) ? Math.round(v) : 0);
                }}
                aria-label="クラスカーニング量"
                className={`sm:col-span-3 p-2 rounded-lg border font-mono font-bold text-center ${themeClasses.cardBg} ${themeClasses.border}`}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className={`text-[11px] ${themeClasses.textMuted}`}>
                ※ 個別ペア（タブ1）で登録した値がクラスルールより常に優先されます（例外上書き）。
              </p>
              <button
                type="button"
                disabled={!selectedLeftGroupId || !selectedRightGroupId}
                onClick={() => {
                  if (!selectedLeftGroupId || !selectedRightGroupId) return;
                  commitKerningHistory();
                  updateProject((prev) => {
                    const prevRules = prev.kerningClassPairs || [];
                    const existingIdx = prevRules.findIndex(
                      (r) =>
                        r.leftGroupId === selectedLeftGroupId &&
                        r.rightGroupId === selectedRightGroupId
                    );
                    let nextRules: KerningClassPair[];
                    if (existingIdx >= 0) {
                      nextRules = prevRules.map((r, i) =>
                        i === existingIdx
                          ? { ...r, amount: Math.round(newClassPairAmount), enabled: true }
                          : r
                      );
                    } else {
                      nextRules = [
                        ...prevRules,
                        {
                          id: `kcp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          leftGroupId: selectedLeftGroupId,
                          rightGroupId: selectedRightGroupId,
                          amount: Math.round(newClassPairAmount),
                          enabled: true,
                        },
                      ];
                    }
                    return { ...prev, kerningClassPairs: nextRules, updatedAt: Date.now() };
                  });
                  onMetricsChanged?.('kerning');
                  notify('クラスカーニングルールを登録しました', 'success');
                }}
                className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 shrink-0 ${
                  !selectedLeftGroupId || !selectedRightGroupId
                    ? 'opacity-45 cursor-not-allowed border'
                    : `cursor-pointer ${themeClasses.accentBtn}`
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>クラスルールを追加</span>
              </button>
            </div>
          </div>
        </ModalSection>

        {/* Class Pair Rules List */}
        <ModalSection
          title="登録済みクラスカーニングルール"
          theme={theme}
          themeClasses={themeClasses}
        >
          {kerningClassPairs.length === 0 ? (
            <div className={`py-8 text-center text-xs ${themeClasses.textMuted}`}>
              左グループと右グループを選択して「クラスルールを追加」を押すと、対象文字の全組み合わせに一括適用されます
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {kerningClassPairs.map((rule) => {
                const leftGroup = kerningGroups.find((g) => g.id === rule.leftGroupId);
                const rightGroup = kerningGroups.find((g) => g.id === rule.rightGroupId);
                const pairCount =
                  (leftGroup?.glyphUnicodes.length || 0) *
                  (rightGroup?.glyphUnicodes.length || 0);
                const sampleLeft = leftGroup?.glyphUnicodes.find((u) =>
                  isGlyphCompleted(project.glyphs[u])
                );
                const sampleRight = rightGroup?.glyphUnicodes.find((u) =>
                  isGlyphCompleted(project.glyphs[u])
                );
                return (
                  <div
                    key={rule.id}
                    className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2.5 text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                  >
                    <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => {
                          commitKerningHistory();
                          updateProject((prev) => ({
                            ...prev,
                            kerningClassPairs: (prev.kerningClassPairs || []).map((r) =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                            ),
                            updatedAt: Date.now(),
                          }));
                          onMetricsChanged?.('kerning');
                        }}
                        className="rounded accent-emerald-600 w-4 h-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-bold truncate">
                          {leftGroup?.name || '不明グループ'} × {rightGroup?.name || '不明グループ'}
                        </div>
                        <div className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                          展開ペア数: {pairCount}件
                          {sampleLeft && sampleRight
                            ? ` / 例: ${safeCharFromCode(sampleLeft)}${safeCharFromCode(sampleRight)}`
                            : ''}
                        </div>
                      </div>
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        step={amountStep}
                        value={rule.amount}
                        onFocus={() => {
                          committedRuleEditRef.current = null;
                        }}
                        onBlur={() => {
                          committedRuleEditRef.current = null;
                        }}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v)) return;
                          if (committedRuleEditRef.current !== rule.id) {
                            commitKerningHistory();
                            committedRuleEditRef.current = rule.id;
                          }
                          updateProject((prev) => ({
                            ...prev,
                            kerningClassPairs: (prev.kerningClassPairs || []).map((r) =>
                              r.id === rule.id ? { ...r, amount: Math.round(v) } : r
                            ),
                            updatedAt: Date.now(),
                          }));
                          onMetricsChanged?.('kerning');
                        }}
                        className={`w-20 p-1 rounded border text-center font-mono font-bold ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                      />
                      <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>U</span>
                      <button
                        type="button"
                        onClick={() => {
                          commitKerningHistory();
                          updateProject((prev) => ({
                            ...prev,
                            kerningClassPairs: (prev.kerningClassPairs || []).filter(
                              (r) => r.id !== rule.id
                            ),
                            updatedAt: Date.now(),
                          }));
                          onMetricsChanged?.('kerning');
                        }}
                        className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                        aria-label="クラスルールを削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ModalSection>
      </div>
    </div>
  );
};
