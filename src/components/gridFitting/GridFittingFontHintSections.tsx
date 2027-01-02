import React from 'react';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import { ThemeClasses } from '../../utils/theme';
import { HintGaspEntry, HintSettingsConfig } from '../../types/mojikumi';
import { AnalyzedHintProfile, DEFAULT_GASP_TABLE } from '../../utils/font/hinting';

export interface ResolvedHintSettings extends AnalyzedHintProfile {
  psAutoHint: boolean;
  ttHint: boolean;
  ttDropoutMode: number;
  ttGridSnapInstructions: boolean;
}

interface HintSectionCommonProps {
  themeClasses: ThemeClasses;
  rawHintSettings?: HintSettingsConfig;
  resolvedHintSettings: ResolvedHintSettings;
  onUpdateHintSettings: (patch: Partial<HintSettingsConfig>) => void;
  onAutoAnalyzeHints: () => void;
}

const parseNumberList = (raw: string): number[] =>
  raw
    .split(/[,\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));

export const GridFittingPsHintSection: React.FC<HintSectionCommonProps> = ({
  themeClasses,
  rawHintSettings,
  resolvedHintSettings,
  onUpdateHintSettings,
  onAutoAnalyzeHints,
}) => {
  const psEnabled = Boolean(rawHintSettings?.psAutoHint);

  return (
    <div className="space-y-3">
      <div className={`flex items-center justify-between border-b pb-2 ${themeClasses.border}`}>
        <h3 className="text-xs font-bold">PostScript (CFF) 自動ヒント</h3>
        <button
          type="button"
          onClick={onAutoAnalyzeHints}
          className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
        >
          <Wand2 className="w-3 h-3" />
          <span>自動解析</span>
        </button>
      </div>

      <label className="flex items-center justify-between text-xs font-bold cursor-pointer">
        <span>OTF出力時にPSヒントを埋込</span>
        <input
          type="checkbox"
          checked={psEnabled}
          onChange={(e) => onUpdateHintSettings({ psAutoHint: e.target.checked })}
          className="w-4 h-4 accent-[var(--fcs-selection-color)] rounded"
        />
      </label>
      <p className={`text-[10px] leading-relaxed ${themeClasses.textMuted}`}>
        CFF Private DICT の BlueValues / StdHW / StdVW / StemSnap と各グリフの Type 2 hstem / vstem 命令を出力します。
      </p>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
            StdHW (水平代表太さ)
          </label>
          <input
            type="number"
            min={1}
            value={rawHintSettings?.stdHW ?? resolvedHintSettings.stdHW}
            onChange={(e) =>
              onUpdateHintSettings({ stdHW: Math.max(1, Number(e.target.value) || 1) })
            }
            className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono tabular-nums ${themeClasses.cardBg}`}
          />
        </div>
        <div>
          <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
            StdVW (垂直代表太さ)
          </label>
          <input
            type="number"
            min={1}
            value={rawHintSettings?.stdVW ?? resolvedHintSettings.stdVW}
            onChange={(e) =>
              onUpdateHintSettings({ stdVW: Math.max(1, Number(e.target.value) || 1) })
            }
            className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono tabular-nums ${themeClasses.cardBg}`}
          />
        </div>
      </div>

      <div>
        <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
          BlueValues (アラインメント帯・ペア配列)
        </label>
        <input
          type="text"
          defaultValue={(rawHintSettings?.blueValues ?? resolvedHintSettings.blueValues).join(', ')}
          key={`bv-${(rawHintSettings?.blueValues ?? resolvedHintSettings.blueValues).join(',')}`}
          onBlur={(e) => {
            const nums = parseNumberList(e.target.value);
            if (nums.length >= 2) {
              onUpdateHintSettings({ blueValues: nums.slice(0, 14) });
            }
          }}
          placeholder="-15, 0, 500, 515, 720, 735"
          className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono ${themeClasses.cardBg}`}
        />
      </div>

      <div>
        <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
          OtherBlues (ディセンダ帯・ペア配列)
        </label>
        <input
          type="text"
          defaultValue={(rawHintSettings?.otherBlues ?? resolvedHintSettings.otherBlues).join(', ')}
          key={`ob-${(rawHintSettings?.otherBlues ?? resolvedHintSettings.otherBlues).join(',')}`}
          onBlur={(e) => {
            const nums = parseNumberList(e.target.value);
            onUpdateHintSettings({ otherBlues: nums.slice(0, 10) });
          }}
          placeholder="-215, -200"
          className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono ${themeClasses.cardBg}`}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
            StemSnapH
          </label>
          <input
            type="text"
            defaultValue={(rawHintSettings?.stemSnapH ?? resolvedHintSettings.stemSnapH).join(', ')}
            key={`sh-${(rawHintSettings?.stemSnapH ?? resolvedHintSettings.stemSnapH).join(',')}`}
            onBlur={(e) => {
              const nums = parseNumberList(e.target.value);
              if (nums.length > 0) onUpdateHintSettings({ stemSnapH: nums.slice(0, 12) });
            }}
            className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono ${themeClasses.cardBg}`}
          />
        </div>
        <div>
          <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
            StemSnapV
          </label>
          <input
            type="text"
            defaultValue={(rawHintSettings?.stemSnapV ?? resolvedHintSettings.stemSnapV).join(', ')}
            key={`sv-${(rawHintSettings?.stemSnapV ?? resolvedHintSettings.stemSnapV).join(',')}`}
            onBlur={(e) => {
              const nums = parseNumberList(e.target.value);
              if (nums.length > 0) onUpdateHintSettings({ stemSnapV: nums.slice(0, 12) });
            }}
            className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono ${themeClasses.cardBg}`}
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
            BlueScale
          </label>
          <input
            type="number"
            step={0.001}
            min={0.001}
            max={0.25}
            value={rawHintSettings?.blueScale ?? resolvedHintSettings.blueScale}
            onChange={(e) =>
              onUpdateHintSettings({ blueScale: Number(e.target.value) || 0.039625 })
            }
            className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono tabular-nums ${themeClasses.cardBg}`}
          />
        </div>
        <div>
          <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
            BlueShift
          </label>
          <input
            type="number"
            min={0}
            max={30}
            value={rawHintSettings?.blueShift ?? resolvedHintSettings.blueShift}
            onChange={(e) => {
              const n = Number(e.target.value);
              onUpdateHintSettings({ blueShift: Math.max(0, Number.isFinite(n) ? n : 7) });
            }}
            className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono tabular-nums ${themeClasses.cardBg}`}
          />
        </div>
        <div>
          <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
            BlueFuzz
          </label>
          <input
            type="number"
            min={0}
            max={20}
            value={rawHintSettings?.blueFuzz ?? resolvedHintSettings.blueFuzz}
            onChange={(e) => {
              const n = Number(e.target.value);
              onUpdateHintSettings({ blueFuzz: Math.max(0, Math.min(20, Number.isFinite(n) ? n : 1)) });
            }}
            className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono tabular-nums ${themeClasses.cardBg}`}
          />
        </div>
      </div>
    </div>
  );
};

export const GridFittingTtHintSection: React.FC<HintSectionCommonProps> = ({
  themeClasses,
  rawHintSettings,
  resolvedHintSettings,
  onUpdateHintSettings,
  onAutoAnalyzeHints,
}) => {
  const ttEnabled = Boolean(rawHintSettings?.ttHint);
  const gaspRows: HintGaspEntry[] =
    rawHintSettings?.gaspTable && rawHintSettings.gaspTable.length > 0
      ? rawHintSettings.gaspTable
      : resolvedHintSettings.gaspTable;

  const updateGaspRow = (idx: number, patch: Partial<HintGaspEntry>) => {
    const next = gaspRows.map((row, i) => (i === idx ? { ...row, ...patch } : row));
    onUpdateHintSettings({ gaspTable: next });
  };

  const addGaspRow = () => {
    const next = [...gaspRows, { ppem: 24, flags: 0x000f }].sort((a, b) => a.ppem - b.ppem);
    onUpdateHintSettings({ gaspTable: next });
  };

  const removeGaspRow = (idx: number) => {
    if (gaspRows.length <= 1) return;
    onUpdateHintSettings({ gaspTable: gaspRows.filter((_, i) => i !== idx) });
  };

  return (
    <div className="space-y-3">
      <div className={`flex items-center justify-between border-b pb-2 ${themeClasses.border}`}>
        <h3 className="text-xs font-bold">TrueType (TTF) ヒンティング</h3>
        <button
          type="button"
          onClick={onAutoAnalyzeHints}
          className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
        >
          <Wand2 className="w-3 h-3" />
          <span>CVT自動取得</span>
        </button>
      </div>

      <label className="flex items-center justify-between text-xs font-bold cursor-pointer">
        <span>TTF出力時にTTヒントを埋込</span>
        <input
          type="checkbox"
          checked={ttEnabled}
          onChange={(e) => onUpdateHintSettings({ ttHint: e.target.checked })}
          className="w-4 h-4 accent-[var(--fcs-selection-color)] rounded"
        />
      </label>

      <label className="flex items-center justify-between text-xs font-bold cursor-pointer">
        <span>グリフ座標グリッド命令 (glyf VM)</span>
        <input
          type="checkbox"
          checked={rawHintSettings?.ttGridSnapInstructions ?? true}
          onChange={(e) =>
            onUpdateHintSettings({ ttGridSnapInstructions: e.target.checked })
          }
          className="w-4 h-4 accent-[var(--fcs-selection-color)] rounded"
        />
      </label>

      <div>
        <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
          ドロップアウト制御モード (prep / SCANTYPE)
        </label>
        <select
          value={rawHintSettings?.ttDropoutMode ?? resolvedHintSettings.ttDropoutMode}
          onChange={(e) =>
            onUpdateHintSettings({
              ttDropoutMode: Number(e.target.value) as 0 | 1 | 2 | 4 | 5,
            })
          }
          className={`w-full px-2 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg}`}
        >
          <option value={4}>Smart Dropout (Mode 4・推奨)</option>
          <option value={5}>Smart Dropout + Stub (Mode 5)</option>
          <option value={0}>Simple Dropout (Mode 0)</option>
          <option value={1}>Include Stubs (Mode 1)</option>
          <option value={2}>Disable Dropout (Mode 2)</option>
        </select>
      </div>

      <div>
        <label className={`block text-[10px] font-bold mb-1 ${themeClasses.textMuted}`}>
          CVT (Control Value Table) ステム値
        </label>
        <input
          type="text"
          defaultValue={(rawHintSettings?.cvtStems ?? resolvedHintSettings.cvtStems).join(', ')}
          key={`cvt-${(rawHintSettings?.cvtStems ?? resolvedHintSettings.cvtStems).join(',')}`}
          onBlur={(e) => {
            const nums = parseNumberList(e.target.value);
            if (nums.length > 0) onUpdateHintSettings({ cvtStems: nums });
          }}
          className={`w-full px-2 py-1.5 rounded-lg border text-xs font-mono ${themeClasses.cardBg}`}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className={`text-[10px] font-bold ${themeClasses.textMuted}`}>
            gasp (PPEMごとの描画・アンチエイリアス指定)
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onUpdateHintSettings({ gaspTable: DEFAULT_GASP_TABLE })}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
            >
              標準戻す
            </button>
            <button
              type="button"
              onClick={addGaspRow}
              className={`p-1 rounded border cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
              title="範囲を追加"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="space-y-1">
          {gaspRows.map((row, idx) => (
            <div
              key={`${row.ppem}_${idx}`}
              className={`flex items-center gap-1.5 p-1.5 rounded-lg border text-[11px] ${themeClasses.cardBg}`}
            >
              <span className={`text-[10px] shrink-0 ${themeClasses.textMuted}`}>≤</span>
              <input
                type="number"
                min={1}
                max={65535}
                value={row.ppem}
                onChange={(e) =>
                  updateGaspRow(idx, {
                    ppem: Math.max(1, Math.min(65535, Number(e.target.value) || 65535)),
                  })
                }
                className={`w-16 px-1.5 py-0.5 rounded border font-mono text-[11px] tabular-nums ${themeClasses.modalBg}`}
              />
              <select
                value={row.flags}
                onChange={(e) =>
                  updateGaspRow(idx, { flags: Number(e.target.value) })
                }
                className={`flex-1 min-w-0 px-1.5 py-0.5 rounded border text-[10px] ${themeClasses.modalBg}`}
              >
                <option value={0x0002}>AAのみ (0x02)</option>
                <option value={0x0001}>Gridfitのみ (0x01)</option>
                <option value={0x0003}>Gridfit + AA (0x03)</option>
                <option value={0x000f}>ClearType + Symmetric (0x0F)</option>
              </select>
              <button
                type="button"
                onClick={() => removeGaspRow(idx)}
                disabled={gaspRows.length <= 1}
                className={`p-1 rounded transition-colors cursor-pointer disabled:opacity-30 ${themeClasses.textMuted}`}
                title="削除"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
