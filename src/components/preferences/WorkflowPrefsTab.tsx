import React from 'react';
import { Check, Edit3, Plus, Trash2 } from 'lucide-react';
import { UserPreferences } from '../../types';
import { ThemeClasses } from '../../utils/theme';

function previewExportPattern(pattern: string): string {
  const trimmed = pattern.trim();
  if (!trimmed || trimmed === '{family}-{style}') {
    return 'CustomFont-Regular.otf';
  }
  const stem = trimmed
    .replace(/\{family\}/g, 'CustomFont')
    .replace(/\{style\}/g, 'Regular')
    .replace(/\{version\}/g, '1.000')
    .replace(/[^a-zA-Z0-9_\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff-]/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${stem || 'CustomFont-Regular'}.otf`;
}

export interface WorkflowPrefsTabProps {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)) => void;
  themeClasses: ThemeClasses;
  sectionCardClass: string;
  labelMutedClass: string;
  newSetName: string;
  setNewSetName: (val: string) => void;
  newSetChars: string;
  setNewSetChars: (val: string) => void;
  onAddCharSet: (e: React.FormEvent) => void;
  editingSetId: string | null;
  setEditingSetId: (id: string | null) => void;
  editSetName: string;
  setEditSetName: (val: string) => void;
  editSetChars: string;
  setEditSetChars: (val: string) => void;
  onSaveEditCharSet: (id: string) => void;
  onDeleteCustomCharSet: (id: string) => void;
  onDeleteBatchPreset: (id: string) => void;
}

export const WorkflowPrefsTab: React.FC<WorkflowPrefsTabProps> = ({
  preferences,
  updatePreferences,
  themeClasses,
  sectionCardClass,
  labelMutedClass,
  newSetName,
  setNewSetName,
  newSetChars,
  setNewSetChars,
  onAddCharSet,
  editingSetId,
  setEditingSetId,
  editSetName,
  setEditSetName,
  editSetChars,
  setEditSetChars,
  onSaveEditCharSet,
  onDeleteCustomCharSet,
  onDeleteBatchPreset,
}) => (
  <div className="space-y-3.5">
    {/* 書き出しファイル名テンプレート（M7） */}
    <div className={sectionCardClass}>
      <div>
        <div className="font-bold text-sm">フォント書き出しファイル名の命名規則</div>
        <p className={labelMutedClass}>
          書き出しモーダルや共有時のファイル名パターンを指定できます。使用可能変数: <code className="font-mono">{'{family}'}</code> / <code className="font-mono">{'{style}'}</code> / <code className="font-mono">{'{version}'}</code>
        </p>
      </div>
      <div className="space-y-2">
        <input
          type="text"
          value={preferences.exportFilenamePattern}
          maxLength={80}
          onChange={(e) => updatePreferences({ exportFilenamePattern: e.target.value })}
          placeholder="{family}-{style}"
          className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {['{family}-{style}', '{family}-{style}-v{version}', '{family}'].map((pat) => (
              <button
                key={pat}
                type="button"
                onClick={() => updatePreferences({ exportFilenamePattern: pat })}
                className={`px-2 py-0.5 rounded border font-mono text-[10.5px] cursor-pointer ${
                  preferences.exportFilenamePattern === pat
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                }`}
              >
                {pat}
              </button>
            ))}
          </div>
          <span className={`text-[11px] font-mono ${themeClasses.textMuted}`}>
            出力例: {previewExportPattern(preferences.exportFilenamePattern)}
          </span>
        </div>
      </div>
    </div>

    <div className={sectionCardClass}>
      <div>
        <div className="font-bold text-sm">マイ文字セット（作字グリッドのカスタム分類）</div>
        <p className={labelMutedClass}>
          よく使う記号や制作対象だけの文字セットを作成すると、左パネルの分類からいつでも開けます
        </p>
      </div>

      <form onSubmit={onAddCharSet} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <input
          type="text"
          value={newSetName}
          onChange={(e) => setNewSetName(e.target.value)}
          placeholder="セット名 (例: SNSよく使う記号)"
          maxLength={40}
          className={`sm:col-span-4 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        />
        <input
          type="text"
          value={newSetChars}
          onChange={(e) => setNewSetChars(e.target.value)}
          placeholder="収録する文字を連続入力 (例: あいうえお!?♪★)"
          className={`sm:col-span-6 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        />
        <button
          type="submit"
          className={`sm:col-span-2 py-1.5 px-3 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.accentBtn}`}
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>追加</span>
        </button>
      </form>

      {preferences.customCharSets.length === 0 ? (
        <div className={`p-3 rounded-lg border text-center ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
          まだマイ文字セットはありません。上のフォームから作成できます。
        </div>
      ) : (
        <div className="space-y-1.5">
          {preferences.customCharSets.map((set) => {
            const isEditing = editingSetId === set.id;
            return (
              <div
                key={set.id}
                className={`p-2.5 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              >
                {isEditing ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={editSetName}
                      maxLength={40}
                      onChange={(e) => setEditSetName(e.target.value)}
                      className={`sm:col-span-4 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                    />
                    <input
                      type="text"
                      value={editSetChars}
                      onChange={(e) => setEditSetChars(e.target.value)}
                      className={`sm:col-span-6 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                    />
                    <div className="sm:col-span-2 flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onSaveEditCharSet(set.id)}
                        className={`px-2 py-1 rounded font-bold cursor-pointer ${themeClasses.accentBtn}`}
                        title="保存"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold flex items-center gap-2">
                        <span className="truncate">{set.name}</span>
                        <span className={`font-mono tabular-nums text-[10px] ${themeClasses.textMuted}`}>
                          ({[...set.chars].length}字)
                        </span>
                      </div>
                      <div className={`text-[11px] truncate mt-0.5 ${themeClasses.textMuted}`}>
                        {set.chars}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSetId(set.id);
                          setEditSetName(set.name);
                          setEditSetChars(set.chars);
                        }}
                        className={`p-1.5 rounded border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        title="編集"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCustomCharSet(set.id)}
                        className="p-1.5 rounded border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>

    <div className={sectionCardClass}>
      <div>
        <div className="font-bold text-sm">保存済みの一括正規化プリセット</div>
        <p className={labelMutedClass}>
          「サイズ・太さ統一」モーダル内で保存したカスタム定型設定を管理します
        </p>
      </div>
      {preferences.batchPresets.length === 0 ? (
        <div className={`p-3 rounded-lg border text-center ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
          保存済みの一括プリセットはまだありません。「サイズ・太さ統一」画面から現在の設定を保存できます。
        </div>
      ) : (
        <div className="space-y-1.5">
          {preferences.batchPresets.map((preset) => (
            <div
              key={preset.id}
              className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
            >
              <div className="min-w-0">
                <div className="font-bold truncate">{preset.name}</div>
                <div className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                  {preset.config.scaleMode === 'scalePercentage'
                    ? `倍率 ${preset.config.scalePercentX}%×${preset.config.scalePercentY}%`
                    : `枠 ${preset.config.targetWidth}×${preset.config.targetHeight}`}
                  {' · '}
                  太さ {preset.config.weightDelta >= 0 ? `+${preset.config.weightDelta}` : preset.config.weightDelta}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDeleteBatchPreset(preset.id)}
                className="p-1.5 rounded border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                title="削除"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);
