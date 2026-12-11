import React from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { UserPreferences } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { PORTABLE_LOCAL_KEY_LIST } from '../../utils/userPreferences';
import { SliderRow } from '../modals/SliderRow';

export interface BackupPrefsTabProps {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)) => void;
  themeClasses: ThemeClasses;
  sectionCardClass: string;
  labelMutedClass: string;
  importInputRef: React.RefObject<HTMLInputElement | null>;
  onExportPreferencesJson: () => void;
  onImportPreferencesFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onResetPreferencesOnly: () => void;
  onResetEverything: () => void;
}

export const BackupPrefsTab: React.FC<BackupPrefsTabProps> = ({
  preferences,
  updatePreferences,
  themeClasses,
  sectionCardClass,
  labelMutedClass,
  importInputRef,
  onExportPreferencesJson,
  onImportPreferencesFile,
  onResetPreferencesOnly,
  onResetEverything,
}) => (
  <div className="space-y-3.5">
    {/* 自動保存・Undo履歴・通知トースト設定（L9, L10, L11） */}
    <div className={sectionCardClass}>
      <div>
        <div className="font-bold text-sm">自動保存・履歴上限・通知表示</div>
        <p className={labelMutedClass}>
          作業データの自動保存タイミング、Undo/Redo 履歴の保持上限、通知メッセージの表示時間・件数を調整します
        </p>
      </div>

      <label className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
        <div>
          <div className="font-bold">プロジェクトの自動保存を有効にする</div>
          <div className={labelMutedClass}>OFFにした場合はヘッダーの保存ボタン等から手動で保存してください</div>
        </div>
        <input
          type="checkbox"
          checked={preferences.autoSaveEnabled}
          onChange={(e) => updatePreferences({ autoSaveEnabled: e.target.checked })}
          className="accent-emerald-600"
        />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <SliderRow
          label="自動保存の待機時間"
          value={preferences.autoSaveIntervalMs}
          unit="ms"
          min={500}
          max={30000}
          step={500}
          disabled={!preferences.autoSaveEnabled}
          onChange={(val) => updatePreferences({ autoSaveIntervalMs: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="通知トースト表示時間"
          value={preferences.toastDurationMs}
          unit="ms"
          min={1000}
          max={10000}
          step={200}
          onChange={(val) => updatePreferences({ toastDurationMs: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="通知の最大同時表示件数"
          value={preferences.toastMaxCount}
          unit="件"
          min={1}
          max={6}
          step={1}
          onChange={(val) => updatePreferences({ toastMaxCount: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="文字ごとの履歴保持上限 (文字数)"
          value={preferences.maxHistoryGlyphs}
          unit="字"
          min={20}
          max={500}
          step={10}
          onChange={(val) => updatePreferences({ maxHistoryGlyphs: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="履歴メモリの容量上限"
          value={preferences.maxHistoryBytesMb}
          unit="MB"
          min={8}
          max={128}
          step={4}
          onChange={(val) => updatePreferences({ maxHistoryBytesMb: val })}
          themeClasses={themeClasses}
        />
        <SliderRow
          label="一括処理/プロジェクト履歴上限"
          value={preferences.maxProjectHistoryEntries}
          unit="件"
          min={10}
          max={200}
          step={5}
          onChange={(val) => updatePreferences({ maxProjectHistoryEntries: val })}
          themeClasses={themeClasses}
        />
      </div>
    </div>

    <div className={sectionCardClass}>
      <div>
        <div className="font-bold text-sm">設定のエクスポート / インポート</div>
        <p className={labelMutedClass}>
          環境設定（レイアウト・操作・ショートカット・表示チューニング・マイセット・定型）に加えて、テーマ・ツールバー位置・方眼グリッド・ペン/ノード/消しゴム/書き出し設定・サイドバー幅などのローカル設定（{PORTABLE_LOCAL_KEY_LIST.length}項目）とプロジェクト別カスタムガイドラインを JSON で保存・移行できます。フォントの輪郭データ自体は「保存管理・バックアップ」から別途書き出せます。
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onExportPreferencesJson}
          className={`py-2.5 px-3 rounded-lg border font-bold flex items-center justify-center gap-2 cursor-pointer ${themeClasses.accentBtn}`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>設定を書き出す (.json)</span>
        </button>
        <button
          type="button"
          onClick={() => importInputRef.current?.click()}
          className={`py-2.5 px-3 rounded-lg border font-bold flex items-center justify-center gap-2 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          <Upload className="w-4 h-4 shrink-0" />
          <span>設定を読み込む (.json)</span>
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          onChange={onImportPreferencesFile}
          className="hidden"
        />
      </div>
    </div>

    <div className={sectionCardClass}>
      <div>
        <div className="font-bold text-sm text-rose-600 dark:text-rose-400">設定のリセット</div>
        <p className={labelMutedClass}>
          フォントプロジェクト（作成した文字・メタデータ）は保持したまま、初期化範囲を選んで設定を戻せます
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className={`p-3 rounded-lg border space-y-2 flex flex-col justify-between ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
          <div>
            <div className="font-bold">環境設定のみ初期化</div>
            <p className={labelMutedClass}>
              ショートカット・入力プロファイル・表示設定・マイ文字セット等を初期化します。テーマ・方眼グリッド・サイドバー幅・ブラシの直近値はそのまま残ります。
            </p>
          </div>
          <button
            type="button"
            onClick={onResetPreferencesOnly}
            className={`w-full py-2 px-3 rounded-lg border font-bold flex items-center justify-center gap-1.5 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>環境設定のみ初期値に戻す</span>
          </button>
        </div>

        <div className={`p-3 rounded-lg border space-y-2 flex flex-col justify-between ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
          <div>
            <div className="font-bold text-rose-600 dark:text-rose-400">すべてのローカル設定を初期化</div>
            <p className={labelMutedClass}>
              環境設定に加えて、テーマ・ツールバー位置・方眼グリッド・サイドバー幅・ペン/ブラシ/消しゴム・カスタムガイドライン等をすべて初期状態へ戻します。
            </p>
          </div>
          <button
            type="button"
            onClick={onResetEverything}
            className="w-full py-2 px-3 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>すべてのローカル設定を初期化</span>
          </button>
        </div>
      </div>
    </div>
  </div>
);
