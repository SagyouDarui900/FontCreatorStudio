import React from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { type IvsPresetEntry } from '../../data/ivsPresets';
import { getKanjiVariantRelations } from '../../data/kanjiVariants';
import { GlyphData, IvsGlyphVariant, ThemeClasses, formatIvsVariantKey } from '../../types';
import { hasGlyphArtwork, type IvsPresetCategoryFilter } from './ivsUtils';

export interface IvsPresetsTabProps {
  themeClasses: ThemeClasses;
  selectedUnicode: number;
  selectedChar: string;
  glyphs: Record<number, GlyphData>;
  ivsMap: Record<string, IvsGlyphVariant>;
  canRegisterAndOpen: boolean;
  allPresetCount: number;
  filteredPresetCount: number;
  visiblePresetEntries: IvsPresetEntry[];
  presetDisplayLimit: number;
  onShowMore: () => void;
  presetSearch: string;
  onPresetSearchChange: (value: string) => void;
  presetCategoryFilter: IvsPresetCategoryFilter;
  onPresetCategoryFilterChange: (cat: IvsPresetCategoryFilter) => void;
  onRegisterPreset: (
    baseUnicode: number,
    selectorCode: number,
    options: {
      collection: string;
      note: string;
      copyBase: boolean;
      openAfterRegister: boolean;
    }
  ) => void;
  onSelectGlyph: (unicode: number) => void;
  onClose: () => void;
  onShowToast: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
}

export const IvsPresetsTab: React.FC<IvsPresetsTabProps> = ({
  themeClasses,
  selectedUnicode,
  selectedChar,
  glyphs,
  ivsMap,
  canRegisterAndOpen,
  allPresetCount,
  filteredPresetCount,
  visiblePresetEntries,
  presetDisplayLimit,
  onShowMore,
  presetSearch,
  onPresetSearchChange,
  presetCategoryFilter,
  onPresetCategoryFilterChange,
  onRegisterPreset,
  onSelectGlyph,
  onClose,
  onShowToast,
}) => {
  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className={`text-xs ${themeClasses.textMuted}`}>
          Unicode IVD（Adobe-Japan1 / Moji_Joho）収録の異体字・JIS90/2004例示字形・旧字体対応（{allPresetCount.toLocaleString()}字）。
        </p>
        <span className={`text-[11px] font-mono tabular-nums shrink-0 ${themeClasses.textMuted}`}>
          一致: {filteredPresetCount.toLocaleString()} 件
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeClasses.textMuted}`} />
          <input
            type="text"
            value={presetSearch}
            onChange={(e) => onPresetSearchChange(e.target.value)}
            placeholder="漢字・読み・U+XXXX・JIS90・CID で検索（例: 葛, 剣, あし, 7652）"
            aria-label="IVSデータベースを検索"
            className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
          {(
            [
              { id: 'all', label: 'すべて' },
              { id: 'featured', label: '代表プリセット' },
              { id: 'JIS90/2004例示', label: 'JIS90/2004' },
              { id: '常用・旧字', label: '旧字関連' },
              { id: '人名・地名', label: '人名・Moji_Joho' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onPresetCategoryFilterChange(cat.id)}
              className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                presetCategoryFilter === cat.id
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {visiblePresetEntries.length === 0 ? (
        <div className={`p-6 rounded-xl border text-center ${themeClasses.cardBg} ${themeClasses.border}`}>
          <p className={`text-xs ${themeClasses.textMuted}`}>
            検索条件に一致するIVS異体字がありません
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {visiblePresetEntries.map((item) => {
              const isCurrent = item.baseUnicode === selectedUnicode || item.baseChar === selectedChar;
              const glyph = glyphs[item.baseUnicode];
              const hasArtwork = hasGlyphArtwork(glyph);
              const rel = getKanjiVariantRelations(item.baseChar);

              return (
                <div
                  key={`${item.baseUnicode}_${item.baseChar}`}
                  className={`p-3.5 rounded-xl border flex flex-col justify-between transition-colors ${themeClasses.cardBg} ${
                    isCurrent
                      ? `border-2 ${themeClasses.accentBorder}`
                      : themeClasses.border
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2 gap-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-3xl font-serif font-bold leading-none shrink-0">{item.baseChar}</span>
                        <div className="min-w-0">
                          <span className="font-bold text-xs block truncate">{item.name}</span>
                          <span className={`font-mono text-[10px] ${themeClasses.textMuted}`}>
                            U+{item.baseUnicode.toString(16).toUpperCase().padStart(4, '0')}
                          </span>
                        </div>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-md border font-bold shrink-0 ${themeClasses.accentBadge}`}>
                        {item.category}
                      </span>
                    </div>

                    {(rel.kyujitai.length > 0 || rel.shinjitai.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1 mb-2">
                        {rel.kyujitai.map((k) => (
                          <button
                            key={`old_${k}`}
                            type="button"
                            onClick={() => {
                              const cp = k.codePointAt(0);
                              if (cp) {
                                onSelectGlyph(cp);
                                onClose();
                              }
                            }}
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                            title={`対応する旧字体「${k}」を開く`}
                          >
                            旧字: {k}
                          </button>
                        ))}
                        {rel.shinjitai.map((s) => (
                          <button
                            key={`new_${s}`}
                            type="button"
                            onClick={() => {
                              const cp = s.codePointAt(0);
                              if (cp) {
                                onSelectGlyph(cp);
                                onClose();
                              }
                            }}
                            className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${themeClasses.toolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                            title={`対応する新字体「${s}」を開く`}
                          >
                            新字: {s}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Variants breakdown */}
                    <div className={`space-y-1.5 mt-2 pt-2 border-t max-h-56 overflow-y-auto ${themeClasses.border}`}>
                      {item.variants.map((v) => {
                        const ivsKey = formatIvsVariantKey(item.baseUnicode, v.selectorCode);
                        const registered = ivsMap[ivsKey];
                        return (
                          <div key={`${v.collection}_${v.selectorCode}`} className={`text-xs p-2 rounded-lg border ${themeClasses.toolbarBg} ${themeClasses.border}`}>
                            <div className="flex items-center justify-between font-bold text-[11px] mb-0.5 gap-1">
                              <span className={`${themeClasses.accentText} truncate`}>{v.selectorName}</span>
                              <span className="font-mono text-[10px] opacity-60 shrink-0">
                                U+{v.selectorCode.toString(16).toUpperCase()}
                              </span>
                            </div>
                            <p className={`text-[11px] ${themeClasses.textMuted}`}>{v.description}</p>
                            <div className="mt-1.5 flex items-center justify-between gap-2">
                              <span className={`text-[10px] font-bold truncate ${themeClasses.accentText}`}>
                                特徴: {v.distinction}
                              </span>
                              {canRegisterAndOpen && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onRegisterPreset(item.baseUnicode, v.selectorCode, {
                                      collection: v.collection,
                                      note: v.distinction,
                                      copyBase: true,
                                      openAfterRegister: true,
                                    })
                                  }
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors shrink-0 ${
                                    registered ? themeClasses.accentBadge : themeClasses.accentBtn
                                  }`}
                                >
                                  {registered ? '異体字を編集' : '登録して編集'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-3 pt-2 flex items-center justify-between">
                    <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>
                      {hasArtwork ? '基底文字: 作図データあり' : '基底文字: 未作成'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectGlyph(item.baseUnicode);
                        onClose();
                        onShowToast(`「${item.baseChar}」の基底文字エディタを開きました`, 'success');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${themeClasses.accentBtn}`}
                    >
                      <span>基底文字を開く</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredPresetCount > presetDisplayLimit && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={onShowMore}
                className={`px-4 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              >
                さらに表示（残り {(filteredPresetCount - presetDisplayLimit).toLocaleString()} 件）
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
