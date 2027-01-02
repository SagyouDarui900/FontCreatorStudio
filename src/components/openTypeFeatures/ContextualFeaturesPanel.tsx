import React, { useMemo, useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  ContextualAltRule,
  GlyphData,
  JapaneseTypoSettings,
  StylisticSetRule,
} from '../../types';
import { ThemeClasses } from '../../utils/theme';

interface ContextualFeaturesPanelProps {
  contextualAlternates: ContextualAltRule[];
  stylisticSets: StylisticSetRule[];
  existingUnicodes: Set<number>;
  internalGlyphs?: Record<string, GlyphData>;
  japaneseTypo?: JapaneseTypoSettings;
  onToggleJapaneseTypo?: (field: keyof JapaneseTypoSettings) => void;
  themeClasses: ThemeClasses;
  onAddContextualAlt: (rule: Omit<ContextualAltRule, 'id'>) => void;
  onToggleContextualAlt: (id: string) => void;
  onRemoveContextualAlt: (id: string) => void;
  onAddStylisticSet: (rule: Omit<StylisticSetRule, 'id'>) => void;
  onToggleStylisticSet: (id: string) => void;
  onRemoveStylisticSet: (id: string) => void;
}

const STYLISTIC_TAGS: { tag: string; label: string }[] = [
  { tag: 'jp04', label: 'jp04 (JIS2004字形)' },
  { tag: 'jp90', label: 'jp90 (JIS90字形)' },
  { tag: 'jp83', label: 'jp83 (JIS83字形)' },
  { tag: 'jp78', label: 'jp78 (JIS78字形)' },
  { tag: 'nlck', label: 'nlck (印刷標準字体)' },
  { tag: 'trad', label: 'trad (旧字体/正漢字)' },
  { tag: 'ruby', label: 'ruby (ルビ用字形)' },
  { tag: 'vkna', label: 'vkna (縦書き用かな)' },
  { tag: 'hkna', label: 'hkna (横書き用かな)' },
  { tag: 'fwid', label: 'fwid (等幅全角字形)' },
  { tag: 'hwid', label: 'hwid (等幅半角字形)' },
  { tag: 'pwid', label: 'pwid (プロポーショナル字形)' },
  { tag: 'ss01', label: 'ss01 (手書き異体 1)' },
  { tag: 'ss02', label: 'ss02 (手書き異体 2)' },
  { tag: 'ss03', label: 'ss03 (手書き異体 3)' },
  { tag: 'ss04', label: 'ss04 (異体セット 4)' },
  { tag: 'ss05', label: 'ss05 (異体セット 5)' },
  { tag: 'ss06', label: 'ss06 (異体セット 6)' },
  { tag: 'ss07', label: 'ss07 (異体セット 7)' },
  { tag: 'ss08', label: 'ss08 (異体セット 8)' },
  { tag: 'ss09', label: 'ss09 (異体セット 9)' },
  { tag: 'ss10', label: 'ss10 (異体セット 10)' },
  { tag: 'ss11', label: 'ss11' },
  { tag: 'ss12', label: 'ss12' },
  { tag: 'ss13', label: 'ss13' },
  { tag: 'ss14', label: 'ss14' },
  { tag: 'ss15', label: 'ss15' },
  { tag: 'ss16', label: 'ss16' },
  { tag: 'ss17', label: 'ss17' },
  { tag: 'ss18', label: 'ss18' },
  { tag: 'ss19', label: 'ss19' },
  { tag: 'ss20', label: 'ss20' },
];

function parseUnicodeHexOrChar(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hexMatch = /^(?:U\+|0x)?([0-9A-Fa-f]{1,6})$/.exec(trimmed);
  if (hexMatch && (trimmed.length >= 2 || /^U\+|0x/i.test(trimmed))) {
    const val = parseInt(hexMatch[1], 16);
    if (Number.isInteger(val) && val > 0 && val <= 0x10ffff) return val;
  }
  const cp = trimmed.codePointAt(0);
  return cp && cp > 0 ? cp : null;
}

function formatCodeHex(code: number): string {
  return `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
}

export const ContextualFeaturesPanel: React.FC<ContextualFeaturesPanelProps> = ({
  contextualAlternates,
  stylisticSets,
  existingUnicodes,
  internalGlyphs,
  japaneseTypo,
  onToggleJapaneseTypo,
  themeClasses,
  onAddContextualAlt,
  onToggleContextualAlt,
  onRemoveContextualAlt,
  onAddStylisticSet,
  onToggleStylisticSet,
  onRemoveStylisticSet,
}) => {
  // calt form state
  const [caltName, setCaltName] = useState('');
  const [caltTargetChar, setCaltTargetChar] = useState('');
  const [caltTrigger, setCaltTrigger] = useState<ContextualAltRule['trigger']>('consecutive_repeat');
  const [caltContextChars, setCaltContextChars] = useState('');
  const [caltAltInput, setCaltAltInput] = useState('');
  const [caltSecondAltInput, setCaltSecondAltInput] = useState('');

  // ss01 / vkna / hkna form state
  const [ssTag, setSsTag] = useState('ss01');
  const [ssName, setSsName] = useState('');
  const [ssSourceInput, setSsSourceInput] = useState('');
  const [ssTargetInput, setSsTargetInput] = useState('');

  const internalEntries = useMemo(
    () => Object.entries(internalGlyphs || {}),
    [internalGlyphs]
  );

  const suggestUnusedPua = useMemo(() => {
    const used = new Set<number>(existingUnicodes);
    for (const r of contextualAlternates) {
      if (r.alternateUnicode > 0) used.add(r.alternateUnicode);
      if (r.secondAlternateUnicode && r.secondAlternateUnicode > 0) used.add(r.secondAlternateUnicode);
    }
    for (const s of stylisticSets) {
      if (s.substituteUnicode > 0) used.add(s.substituteUnicode);
    }
    for (let code = 0xe100; code <= 0xe8ff; code++) {
      if (!used.has(code)) return formatCodeHex(code);
    }
    return 'U+E100';
  }, [existingUnicodes, contextualAlternates, stylisticSets]);

  const handleSubmitCalt = () => {
    const targetChar = Array.from(caltTargetChar.trim())[0];
    if (!targetChar) return;
    const altInternal = internalGlyphs?.[caltAltInput.trim()] ? caltAltInput.trim() : undefined;
    const altUnicode = altInternal ? 0 : parseUnicodeHexOrChar(caltAltInput);
    if (!altInternal && !altUnicode) return;

    const secondInternal =
      caltSecondAltInput.trim() && internalGlyphs?.[caltSecondAltInput.trim()]
        ? caltSecondAltInput.trim()
        : undefined;
    const secondUnicode = secondInternal
      ? 0
      : caltSecondAltInput.trim()
        ? parseUnicodeHexOrChar(caltSecondAltInput) ?? undefined
        : undefined;

    const contextChars =
      caltTrigger === 'consecutive_repeat'
        ? undefined
        : Array.from(caltContextChars.trim()).filter((c) => !/\s/.test(c));

    if (caltTrigger !== 'consecutive_repeat' && (!contextChars || contextChars.length === 0)) {
      return;
    }

    onAddContextualAlt({
      name:
        caltName.trim() ||
        (caltTrigger === 'consecutive_repeat'
          ? `連続揺らぎ「${targetChar}${targetChar}」`
          : `文脈置換「${targetChar}」`),
      targetChar,
      trigger: caltTrigger,
      ...(contextChars ? { contextChars } : {}),
      alternateUnicode: altUnicode ?? 0,
      ...(altInternal ? { alternateInternalGlyphId: altInternal } : {}),
      ...(secondUnicode ? { secondAlternateUnicode: secondUnicode } : {}),
      ...(secondInternal ? { secondAlternateInternalGlyphId: secondInternal } : {}),
      enabled: true,
    });

    setCaltName('');
    setCaltTargetChar('');
    setCaltContextChars('');
    setCaltAltInput('');
    setCaltSecondAltInput('');
  };

  const handleSubmitStylisticSet = () => {
    const src = parseUnicodeHexOrChar(ssSourceInput);
    if (!src) return;
    const targetInternal = internalGlyphs?.[ssTargetInput.trim()] ? ssTargetInput.trim() : undefined;
    const targetUnicode = targetInternal ? 0 : parseUnicodeHexOrChar(ssTargetInput);
    if (!targetInternal && !targetUnicode) return;

    const srcChar = String.fromCodePoint(src);
    onAddStylisticSet({
      tag: ssTag,
      name: ssName.trim() || `${ssTag}: ${srcChar}`,
      sourceUnicode: src,
      substituteUnicode: targetUnicode ?? 0,
      ...(targetInternal ? { substituteInternalGlyphId: targetInternal } : {}),
      enabled: true,
    });
    setSsName('');
    setSsSourceInput('');
    setSsTargetInput('');
  };

  const typoSettings: JapaneseTypoSettings = japaneseTypo ?? {
    embedBaseTable: true,
    autoHaltChws: true,
    autoNfdCcmp: true,
  };

  return (
    <div className="space-y-4 pt-2">
      {/* Japanese Standard OpenType Engine Settings */}
      {onToggleJapaneseTypo && (
        <div
          className={`p-3.5 sm:p-4 rounded-xl border transition-colors ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <div className="mb-2.5">
            <h3 className="font-bold text-sm sm:text-base">
              日本語組版テーブル自動出力（`BASE`・`halt`/`chws`・NFD `ccmp`）
            </h3>
            <p className={`text-xs mt-0.5 ${themeClasses.textMuted}`}>
              和文・欧文混植ベースライン、約物半角ツメと連続約物アキ組み、NFD結合濁点の自動合成を出力バイナリに組み込みます。
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
            <label className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}>
              <input
                type="checkbox"
                checked={typoSettings.embedBaseTable}
                onChange={() => onToggleJapaneseTypo('embedBaseTable')}
                className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 mt-0.5 shrink-0"
              />
              <span>
                <strong className="block font-bold">BASE ベースライン表</strong>
                <span className={`text-[10.5px] ${themeClasses.textMuted}`}>
                  `icfb`/`icft`/`ideo`/`romn` で和欧混植の高さ揃えを出力
                </span>
              </span>
            </label>
            <label className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}>
              <input
                type="checkbox"
                checked={typoSettings.autoHaltChws}
                onChange={() => onToggleJapaneseTypo('autoHaltChws')}
                className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 mt-0.5 shrink-0"
              />
              <span>
                <strong className="block font-bold">約物自動ツメ (`halt`/`vhal`/`chws`/`vchw`)</strong>
                <span className={`text-[10.5px] ${themeClasses.textMuted}`}>
                  文字組み設定を反映し連続括弧・句読点を自動調整
                </span>
              </span>
            </label>
            <label className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}>
              <input
                type="checkbox"
                checked={typoSettings.autoNfdCcmp}
                onChange={() => onToggleJapaneseTypo('autoNfdCcmp')}
                className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 mt-0.5 shrink-0"
              />
              <span>
                <strong className="block font-bold">NFD濁点合成 (`ccmp`)</strong>
                <span className={`text-[10.5px] ${themeClasses.textMuted}`}>
                  `か`+U+3099 等を完成濁音グリフへ自動合成
                </span>
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Contextual Alternates (calt - Lookup Type 6) */}
      <div
        className={`p-3.5 sm:p-4 rounded-xl border transition-colors ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div>
            <h3 className="font-bold text-sm sm:text-base flex items-center gap-1.5">
              <Sparkles className={`w-4 h-4 ${themeClasses.accentText}`} />
              <span>手書き連続文字の自動揺らぎ (OpenType `calt` / Lookup Type 6)</span>
            </h3>
            <p className={`text-xs mt-0.5 ${themeClasses.textMuted}`}>
              同じ文字が連続したときに微妙に異なる字形へ自動置換し、手書きらしい自然な揺らぎを再現します。
            </p>
          </div>
          <span className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            {contextualAlternates.filter((r) => r.enabled).length} 件有効
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 mb-3 text-xs">
          <input
            type="text"
            value={caltName}
            onChange={(e) => setCaltName(e.target.value)}
            placeholder="ルール名 (任意)"
            aria-label="calt ルール名"
            className={`p-2 rounded-lg border ${themeClasses.cardBg} ${themeClasses.border}`}
          />
          <input
            type="text"
            maxLength={2}
            value={caltTargetChar}
            onChange={(e) => setCaltTargetChar(e.target.value)}
            placeholder="対象文字 (例: あ)"
            aria-label="calt 対象文字"
            className={`p-2 rounded-lg border text-center font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
          />
          <select
            value={caltTrigger}
            onChange={(e) => setCaltTrigger(e.target.value as ContextualAltRule['trigger'])}
            aria-label="calt 発動条件"
            className={`p-2 rounded-lg border font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
          >
            <option value="consecutive_repeat">連続同一文字 (XX→X+代替)</option>
            <option value="after_chars">指定文字の直後 (文脈+X)</option>
            <option value="before_chars">指定文字の直前 (X+文脈)</option>
          </select>
          {caltTrigger !== 'consecutive_repeat' ? (
            <input
              type="text"
              value={caltContextChars}
              onChange={(e) => setCaltContextChars(e.target.value)}
              placeholder="文脈文字 (例: っゃゅ)"
              aria-label="calt 文脈文字"
              className={`p-2 rounded-lg border font-mono ${themeClasses.cardBg} ${themeClasses.border}`}
            />
          ) : (
            <input
              type="text"
              value={caltSecondAltInput}
              onChange={(e) => setCaltSecondAltInput(e.target.value)}
              placeholder="第2代替 (3連続用・任意)"
              aria-label="calt 第2代替グリフ"
              className={`p-2 rounded-lg border font-mono ${themeClasses.cardBg} ${themeClasses.border}`}
            />
          )}
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={caltAltInput}
              onChange={(e) => setCaltAltInput(e.target.value)}
              placeholder={`代替 (${suggestUnusedPua})`}
              aria-label="calt 代替グリフ"
              list="calt-internal-glyphs"
              className={`w-full p-2 rounded-lg border font-mono ${themeClasses.cardBg} ${themeClasses.border}`}
            />
            <button
              type="button"
              onClick={() => setCaltAltInput(suggestUnusedPua)}
              className={`px-2 py-2 rounded-lg border text-[10px] font-mono shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
              title="未使用の私用領域(PUA)コードを入力"
            >
              PUA
            </button>
          </div>
          <button
            type="button"
            onClick={handleSubmitCalt}
            className={`p-2 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.accentBtn}`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>揺らぎ追加</span>
          </button>
        </div>

        <datalist id="calt-internal-glyphs">
          {internalEntries.map(([id, g]) => (
            <option key={id} value={id}>
              {g.name || id}
            </option>
          ))}
        </datalist>

        {contextualAlternates.length === 0 ? (
          <div className={`py-4 text-center text-xs ${themeClasses.textMuted}`}>
            連続文字の揺らぎルールはまだ登録されていません（例: 「ああ」の2文字目を別グリフへ置換）
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {contextualAlternates.map((rule) => {
              const targetCp = rule.targetChar.codePointAt(0);
              const hasTarget = targetCp !== undefined && existingUnicodes.has(targetCp);
              const hasAlt =
                (rule.alternateInternalGlyphId && Boolean(internalGlyphs?.[rule.alternateInternalGlyphId])) ||
                (rule.alternateUnicode > 0 && existingUnicodes.has(rule.alternateUnicode));
              return (
                <div
                  key={rule.id}
                  className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={() => onToggleContextualAlt(rule.id)}
                      className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold truncate">{rule.name}</div>
                      <div className={`text-[10.5px] font-mono ${themeClasses.textMuted}`}>
                        {rule.trigger === 'consecutive_repeat'
                          ? `${rule.targetChar}${rule.targetChar} → ${rule.targetChar}+${
                              rule.alternateInternalGlyphId || formatCodeHex(rule.alternateUnicode)
                            }`
                          : rule.trigger === 'after_chars'
                            ? `[${(rule.contextChars || []).join('')}] + ${rule.targetChar} → ${
                                rule.alternateInternalGlyphId || formatCodeHex(rule.alternateUnicode)
                              }`
                            : `${rule.targetChar} + [${(rule.contextChars || []).join('')}] → ${
                                rule.alternateInternalGlyphId || formatCodeHex(rule.alternateUnicode)
                              }`}
                      </div>
                      {(!hasTarget || !hasAlt) && (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400">
                          {!hasTarget ? '元字未作図' : '代替グリフ未作図'}
                        </div>
                      )}
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={() => onRemoveContextualAlt(rule.id)}
                    className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer shrink-0"
                    aria-label={`${rule.name} を削除`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Stylistic Sets (ss01-ss20) & Kana Alternates (hkna / vkna) */}
      <div
        className={`p-3.5 sm:p-4 rounded-xl border transition-colors ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div>
            <h3 className="font-bold text-sm sm:text-base">
              スタイルセット (`ss01`〜`ss20`)・日本語字形切替 (`jp04`/`jp90`/`ruby`/`vkna`/`fwid`)
            </h3>
            <p className={`text-xs mt-0.5 ${themeClasses.textMuted}`}>
              DTPアプリやCSSの `font-feature-settings` で切り替え可能なJIS字形・ルビ用・別字形セットを登録します。
            </p>
          </div>
          <span className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            {stylisticSets.filter((r) => r.enabled).length} 件有効
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 mb-3 text-xs">
          <select
            value={ssTag}
            onChange={(e) => setSsTag(e.target.value)}
            aria-label="OpenType スタイルセットタグ"
            className={`p-2 rounded-lg border font-mono font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
          >
            {STYLISTIC_TAGS.map((item) => (
              <option key={item.tag} value={item.tag}>
                {item.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={ssName}
            onChange={(e) => setSsName(e.target.value)}
            placeholder="セット名 (任意)"
            aria-label="スタイルセット名"
            className={`p-2 rounded-lg border ${themeClasses.cardBg} ${themeClasses.border}`}
          />
          <input
            type="text"
            value={ssSourceInput}
            onChange={(e) => setSsSourceInput(e.target.value)}
            placeholder="元文字 / U+XXXX"
            aria-label="置換元文字"
            className={`p-2 rounded-lg border font-mono ${themeClasses.cardBg} ${themeClasses.border}`}
          />
          <input
            type="text"
            value={ssTargetInput}
            onChange={(e) => setSsTargetInput(e.target.value)}
            placeholder={`置換先 (${suggestUnusedPua})`}
            aria-label="置換先グリフ"
            list="calt-internal-glyphs"
            className={`p-2 rounded-lg border font-mono ${themeClasses.cardBg} ${themeClasses.border}`}
          />
          <button
            type="button"
            onClick={handleSubmitStylisticSet}
            className={`p-2 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.accentBtn}`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>スタイル追加</span>
          </button>
        </div>

        {stylisticSets.length === 0 ? (
          <div className={`py-4 text-center text-xs ${themeClasses.textMuted}`}>
            スタイルセット (`ss01`–`ss20` / `vkna` / `hkna`) はまだ登録されていません
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {stylisticSets.map((rule) => {
              const srcChar = String.fromCodePoint(rule.sourceUnicode);
              return (
                <div
                  key={rule.id}
                  className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={() => onToggleStylisticSet(rule.id)}
                      className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                          {rule.tag}
                        </span>
                        <span className="font-bold truncate">{rule.name}</span>
                      </div>
                      <div className={`text-[10.5px] font-mono mt-0.5 ${themeClasses.textMuted}`}>
                        {srcChar} ({formatCodeHex(rule.sourceUnicode)}) →{' '}
                        {rule.substituteInternalGlyphId || formatCodeHex(rule.substituteUnicode)}
                      </div>
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={() => onRemoveStylisticSet(rule.id)}
                    className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer shrink-0"
                    aria-label={`${rule.name} を削除`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
