import React from 'react';
import { Download, FileJson, Plus, Trash2, Upload } from 'lucide-react';
import { FontProject, FontProjectMaster, GlyphData } from '../../types';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { VariableAxisTag } from '../../utils/font';
import { ModalSection } from '../modals/ModalSection';
import { ExternalMasterSlot, MASTER_SLOT_META } from './multiAxisVariableUtils';

export interface MultiAxisMastersSectionProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  project: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  masterProjects: Partial<Record<ExternalMasterSlot, FontProject>>;
  onChangeMasterProjects: (next: Partial<Record<ExternalMasterSlot, FontProject>>) => void;
  previewCoords: Record<VariableAxisTag, number>;
  newMasterName: string;
  setNewMasterName: (val: string) => void;
  targetMasterSlot: ExternalMasterSlot;
  setTargetMasterSlot: (slot: ExternalMasterSlot) => void;
  activeUploadSlotRef: React.MutableRefObject<ExternalMasterSlot>;
  masterInputRef: React.RefObject<HTMLInputElement | null>;
  designspaceInputRef: React.RefObject<HTMLInputElement | null>;
  onExportDesignspace: () => void;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const MultiAxisMastersSection: React.FC<MultiAxisMastersSectionProps> = ({
  theme,
  themeClasses,
  project,
  setProject,
  masterProjects,
  onChangeMasterProjects,
  previewCoords,
  newMasterName,
  setNewMasterName,
  targetMasterSlot,
  setTargetMasterSlot,
  activeUploadSlotRef,
  masterInputRef,
  designspaceInputRef,
  onExportDesignspace,
  onShowToast,
}) => (
  <ModalSection
    title="外部マスター読込 (任意・未指定時は自動合成)"
    step={2}
    theme={theme}
    themeClasses={themeClasses}
  >
    <div className="space-y-2">
      <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>
        別プロジェクト (.json) を各軸の極値マスターとして読み込むと、手作業で調整した輪郭差分をそのまま <code className="font-mono">gvar</code> / <code className="font-mono">HVAR</code> / <code className="font-mono">VVAR</code> に焼き込みます。共通パラメータサンプラーにより3次→2次曲線変換時の頂点不一致を抑止します。
      </p>
      <div className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
        <div className="min-w-0">
          <div className="text-[11px] font-bold">DesignSpace (.designspace) 連携</div>
          <div className={`text-[10px] ${themeClasses.textMuted}`}>
            軸定義・マスター構成・インスタンスを外部ツールと相互運用
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => designspaceInputRef.current?.click()}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>読込</span>
          </button>
          <button
            type="button"
            onClick={onExportDesignspace}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.accentBadge}`}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>書出</span>
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {MASTER_SLOT_META.map(({ slot, label }) => {
          const loaded = masterProjects[slot];
          return (
            <div
              key={slot}
              className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
            >
              <div className="min-w-0">
                <div className="font-bold text-[11px] truncate">{label}</div>
                <div className={`text-[10px] truncate ${themeClasses.textMuted}`}>
                  {loaded
                    ? `${loaded.metadata.familyName || loaded.name} (${Object.keys(loaded.glyphs || {}).length}字)`
                    : '自動パラメータ生成'}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    activeUploadSlotRef.current = slot;
                    masterInputRef.current?.click();
                  }}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <FileJson className="w-3 h-3 shrink-0" />
                  <span>{loaded ? '変更' : '選択'}</span>
                </button>
                {loaded && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...masterProjects };
                      delete next[slot];
                      onChangeMasterProjects(next);
                    }}
                    title="外部マスターを解除"
                    className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {setProject && (
        <div className="pt-2.5 mt-1 border-t border-stone-200 dark:border-stone-700/80 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold">
              アプリ内マスター管理 ({project.masters?.length ?? 0}件)
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-1.5">
            <input
              type="text"
              value={newMasterName}
              onChange={(e) => setNewMasterName(e.target.value)}
              placeholder="マスター名 (例: Bold 700)"
              className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            />
            <button
              type="button"
              onClick={() => {
                const label = newMasterName.trim() || `マスター ${(project.masters?.length ?? 0) + 1}`;
                const snapshotGlyphs: Record<number, GlyphData> = {};
                for (const [k, g] of Object.entries(project.glyphs || {})) {
                  const u = Number(k);
                  if (!g || !Number.isFinite(u) || !(g.contours?.length)) continue;
                  snapshotGlyphs[u] = structuredClone(g);
                }
                const entry: FontProjectMaster = {
                  id: `master_${Date.now()}`,
                  name: label,
                  axisTag: 'wght',
                  axisValue: previewCoords.wght,
                  glyphs: snapshotGlyphs,
                  updatedAt: Date.now(),
                };
                setProject((prev) => ({
                  ...prev,
                  masters: [...(prev.masters ?? []), entry],
                  updatedAt: Date.now(),
                }));
                setNewMasterName('');
                onShowToast?.(`現在の作字データをマスター「${label}」として保存しました`, 'success');
              }}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${themeClasses.accentBtn}`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>現在状態を保存</span>
            </button>
          </div>

          {(project.masters?.length ?? 0) > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10.5px]">
                <span className={themeClasses.textMuted}>割当先スロット:</span>
                <select
                  value={targetMasterSlot}
                  onChange={(e) => setTargetMasterSlot(e.target.value as ExternalMasterSlot)}
                  className={`px-2 py-0.5 rounded border text-[10.5px] ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                >
                  {MASTER_SLOT_META.map((m) => (
                    <option key={m.slot} value={m.slot}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {(project.masters ?? []).map((m) => (
                  <div
                    key={m.id}
                    className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{m.name}</div>
                      <div className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                        {Object.keys(m.glyphs || {}).length}字
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const synthProject: FontProject = {
                            ...project,
                            name: m.name,
                            glyphs: structuredClone(m.glyphs),
                          };
                          onChangeMasterProjects({
                            ...masterProjects,
                            [targetMasterSlot]: synthProject,
                          });
                          onShowToast?.(`「${m.name}」を ${targetMasterSlot} に割り当てました`, 'info');
                        }}
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.accentText}`}
                      >
                        適用
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProject((prev) => ({
                            ...prev,
                            masters: (prev.masters ?? []).filter((item) => item.id !== m.id),
                            updatedAt: Date.now(),
                          }));
                          onShowToast?.(`マスター「${m.name}」を削除しました`, 'info');
                        }}
                        className="p-1 rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        title="マスターを削除"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  </ModalSection>
);
