import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  FileCode2,
  Plus,
  RotateCcw,
  Trash2,
  Wand2,
} from 'lucide-react';
import { FontProject } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import {
  generateFeaFromOpenTypeConfig,
  parseAndValidateFea,
} from '../../utils/font/feaParser';

interface FeaEditorPanelProps {
  project: FontProject;
  customFeaSource: string;
  enableCustomFea: boolean;
  onToggleEnableCustomFea: () => void;
  onSaveCustomFea: (source: string) => void;
  themeClasses: ThemeClasses;
}

const FEA_SNIPPETS: Array<{ label: string; tag: string; code: string }> = [
  {
    label: '小型大文字 (smcp)',
    tag: 'smcp',
    code: [
      '',
      'feature smcp {',
      '  sub a by A;',
      '  sub b by B;',
      '} smcp;',
    ].join('\n'),
  },
  {
    label: '任意合字 (dlig)',
    tag: 'dlig',
    code: [
      '',
      'feature dlig {',
      '  sub c t by uniE001;',
      '  sub s t by uniFB06;',
      '} dlig;',
    ].join('\n'),
  },
  {
    label: 'ローカライズ (locl)',
    tag: 'locl',
    code: [
      '',
      'feature locl {',
      '  script hani;',
      '  language JPN;',
      '  sub uni4E00 by uni4E00;',
      '} locl;',
    ].join('\n'),
  },
  {
    label: 'オールドスタイル数字 (onum)',
    tag: 'onum',
    code: [
      '',
      'feature onum {',
      '  pos zero <0 -40 0 0>;',
      '  pos one <0 -20 0 0>;',
      '} onum;',
    ].join('\n'),
  },
  {
    label: 'ペア調整 (kern)',
    tag: 'kern',
    code: [
      '',
      'feature kern {',
      '  pos A V -60;',
      '  pos T o -45;',
      '} kern;',
    ].join('\n'),
  },
];

export const FeaEditorPanel: React.FC<FeaEditorPanelProps> = ({
  project,
  customFeaSource,
  enableCustomFea,
  onToggleEnableCustomFea,
  onSaveCustomFea,
  themeClasses,
}) => {
  const [draft, setDraft] = useState<string>(customFeaSource);

  useEffect(() => {
    setDraft(customFeaSource);
  }, [customFeaSource]);

  const isDirty = draft !== customFeaSource;

  const parsed = useMemo(() => {
    if (!draft.trim()) return null;
    return parseAndValidateFea(draft, project);
  }, [draft, project]);

  const errorDiagnostics = useMemo(
    () => (parsed?.diagnostics || []).filter((d) => d.severity === 'error'),
    [parsed]
  );
  const warningDiagnostics = useMemo(
    () => (parsed?.diagnostics || []).filter((d) => d.severity === 'warning'),
    [parsed]
  );

  const handleGenerateFromProject = () => {
    const generated = generateFeaFromOpenTypeConfig(project);
    setDraft(generated);
  };

  const handleInsertSnippet = (code: string) => {
    setDraft((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed}\n${code.trimStart()}` : code.trimStart();
    });
  };

  const handleApply = () => {
    onSaveCustomFea(draft);
  };

  const handleClear = () => {
    setDraft('');
    onSaveCustomFea('');
  };

  const lineCount = useMemo(() => (draft ? draft.split('\n').length : 1), [draft]);

  return (
    <div className="space-y-4">
      {/* Header Control Card */}
      <div className={`p-3.5 rounded-xl border ${themeClasses.cardBg} ${themeClasses.border} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode2 className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
            <div className="min-w-0">
              <h3 className={`text-sm font-bold ${themeClasses.textPrimary}`}>
                Adobe .fea Feature エディタ &amp; 任意タグコンパイラ
              </h3>
              <p className={`text-[11px] ${themeClasses.textMuted}`}>
                `smcp`・`onum`・`dlig`・`locl`・`kern`・`mark` などの GSUB / GPOS ルールを直接記述して書き出し時に統合します。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleEnableCustomFea}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              enableCustomFea
                ? `${themeClasses.accentBtn} border-transparent`
                : `${themeClasses.subtoolbarBg} ${themeClasses.textMuted} ${themeClasses.border}`
            }`}
          >
            {enableCustomFea ? '書き出し時に反映 ON' : '書き出し時に反映 OFF'}
          </button>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-stone-200/60 dark:border-stone-700/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleGenerateFromProject}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>現在のGUI設定から .fea を生成</span>
            </button>
            <button
              type="button"
              disabled={!isDirty}
              onClick={() => setDraft(customFeaSource)}
              className={`px-2 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              title="保存済みの内容に戻す"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>元に戻す</span>
            </button>
            <button
              type="button"
              disabled={!draft.trim() && !customFeaSource.trim()}
              onClick={handleClear}
              className="px-2 py-1.5 rounded-lg border border-rose-300/60 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer hover:bg-rose-500/10 disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>クリア</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleApply}
            disabled={!isDirty}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${themeClasses.accentBtn}`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isDirty ? 'ルールを適用・保存' : '保存済み'}</span>
          </button>
        </div>

        {/* Snippets Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-[11px] font-semibold ${themeClasses.textMuted} mr-1`}>
            スニペット挿入:
          </span>
          {FEA_SNIPPETS.map((snippet) => (
            <button
              key={snippet.tag}
              type="button"
              onClick={() => handleInsertSnippet(snippet.code)}
              className={`px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              <Plus className="w-3 h-3" />
              <span>{snippet.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Editor & Live Parser Feedback Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`lg:col-span-2 rounded-xl border overflow-hidden flex flex-col ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className={`px-3 py-2 border-b flex items-center justify-between text-[11px] ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
            <span className="font-mono font-bold flex items-center gap-1.5">
              <Code2 className="w-3.5 h-3.5" />
              features.fea
            </span>
            <span className={`font-mono tabular-nums ${themeClasses.textMuted}`}>
              {lineCount} 行 · {draft.length} 文字
              {isDirty ? ' (未保存の変更あり)' : ''}
            </span>
          </div>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            placeholder={[
              '# Adobe OpenType Feature (.fea) ルールを記述できます',
              'languagesystem DFLT dflt;',
              'languagesystem hani dflt;',
              '',
              'feature smcp {',
              '  sub a by A;',
              '} smcp;',
            ].join('\n')}
            className={`w-full min-h-[300px] lg:min-h-[360px] p-3 font-mono text-xs leading-relaxed resize-y focus:outline-none ${themeClasses.modalBg} ${themeClasses.textPrimary}`}
          />
        </div>

        {/* Parsed Summary & Diagnostics */}
        <div className={`rounded-xl border p-3.5 flex flex-col gap-3 ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className="flex items-center justify-between gap-2">
            <h4 className={`text-xs font-bold ${themeClasses.textPrimary}`}>
              構文解析・コンパイルプレビュー
            </h4>
            {parsed ? (
              errorDiagnostics.length === 0 ? (
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  OK
                </span>
              ) : (
                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  エラー {errorDiagnostics.length}件
                </span>
              )
            ) : (
              <span className={`text-[11px] ${themeClasses.textMuted}`}>未入力</span>
            )}
          </div>

          {parsed ? (
            <>
              <div className={`p-2.5 rounded-lg border text-[11px] space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                <div className="flex items-center justify-between">
                  <span className={themeClasses.textMuted}>検出タグ</span>
                  <span className="font-mono font-bold">
                    {parsed.features.length > 0 ? parsed.features.join(', ') : 'なし'}
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className={themeClasses.textMuted}>単一置換 (GSUB 1)</span>
                  <span className="font-bold">{parsed.singleSubs.length}</span>
                </div>
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className={themeClasses.textMuted}>合字置換 (GSUB 4)</span>
                  <span className="font-bold">{parsed.ligatureSubs.length}</span>
                </div>
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className={themeClasses.textMuted}>ペア/単一位置 (GPOS)</span>
                  <span className="font-bold">{parsed.pairPos.length + parsed.singlePos.length}</span>
                </div>
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className={themeClasses.textMuted}>マーク合成 (mark/mkmk)</span>
                  <span className="font-bold">{parsed.markRules.length}</span>
                </div>
              </div>

              {/* Diagnostics List */}
              <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 max-h-56">
                {parsed.diagnostics.length === 0 ? (
                  <p className={`text-[11px] ${themeClasses.textMuted}`}>
                    構文エラーや未解決グリフの警告はありません。
                  </p>
                ) : (
                  <>
                    {errorDiagnostics.map((d, idx) => (
                      <div
                        key={`err-${idx}`}
                        className="p-2 rounded-lg border border-rose-300/70 dark:border-rose-800/80 bg-rose-500/10 text-[11px] text-rose-700 dark:text-rose-300"
                      >
                        <span className="font-mono font-bold mr-1.5">
                          L{d.line}:{d.column}
                        </span>
                        <span>{d.message}</span>
                      </div>
                    ))}
                    {warningDiagnostics.map((d, idx) => (
                      <div
                        key={`warn-${idx}`}
                        className="p-2 rounded-lg border border-amber-300/70 dark:border-amber-800/80 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200"
                      >
                        <span className="font-mono font-bold mr-1.5">
                          L{d.line}:{d.column}
                        </span>
                        <span>{d.message}</span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </>
          ) : (
            <div className={`text-[11px] leading-relaxed ${themeClasses.textMuted} space-y-2`}>
              <p>
                上の「現在のGUI設定から .fea を生成」を押すと、現在のプロジェクトの縦書き・合字・カーニング・palt・mark 設定を `.fea` 形式で書き出して確認・拡張できます。
              </p>
              <p>
                クラス定義（<code className="font-mono">@vowels = [a e i o u];</code>）や <code className="font-mono">pos</code> / <code className="font-mono">sub</code> / <code className="font-mono">markClass</code> 構文に対応しています。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
