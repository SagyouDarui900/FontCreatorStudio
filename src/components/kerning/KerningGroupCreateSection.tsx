import React from 'react';
import { Plus } from 'lucide-react';
import type { FontProject, KerningGroup } from '../../types';
import { KERNING_GROUP_PRESETS, type KerningGroupPreset } from '../../utils/kerningPairs';
import type { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';

export interface KerningGroupCreateSectionProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  kerningGroups: KerningGroup[];
  leftKerningGroups: KerningGroup[];
  rightKerningGroups: KerningGroup[];
  newGroupName: string;
  setNewGroupName: React.Dispatch<React.SetStateAction<string>>;
  newGroupSide: 'left' | 'right';
  setNewGroupSide: React.Dispatch<React.SetStateAction<'left' | 'right'>>;
  newGroupChars: string;
  setNewGroupChars: React.Dispatch<React.SetStateAction<string>>;
  setSelectedLeftGroupId: React.Dispatch<React.SetStateAction<string>>;
  setSelectedRightGroupId: React.Dispatch<React.SetStateAction<string>>;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const KerningGroupCreateSection: React.FC<KerningGroupCreateSectionProps> = ({
  theme,
  themeClasses,
  kerningGroups,
  leftKerningGroups,
  rightKerningGroups,
  newGroupName,
  setNewGroupName,
  newGroupSide,
  setNewGroupSide,
  newGroupChars,
  setNewGroupChars,
  setSelectedLeftGroupId,
  setSelectedRightGroupId,
  commitKerningHistory,
  updateProject,
  onMetricsChanged,
  notify,
}) => (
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
);
