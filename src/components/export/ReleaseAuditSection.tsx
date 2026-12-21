import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  Info,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
} from 'lucide-react';
import { FontProject, ThemeClasses } from '../../types';
import { ReleaseAuditAction, runReleaseAudit } from '../../utils/font/releaseAudit';

interface ReleaseAuditSectionProps {
  project: FontProject;
  themeClasses: ThemeClasses;
  onJumpToGlyph?: (unicode: number) => void;
  onOpenModal?: (modalId: 'fontInfo' | 'kerning' | 'quality') => void;
  onCloseExportModal: () => void;
}

export const ReleaseAuditSection: React.FC<ReleaseAuditSectionProps> = React.memo(({
  project,
  themeClasses,
  onJumpToGlyph,
  onOpenModal,
  onCloseExportModal,
}) => {
  const report = useMemo(() => runReleaseAudit(project), [project]);
  const [isExpanded, setIsExpanded] = useState<boolean>(
    report.errorCount > 0 || report.warningCount > 0
  );

  const handleAction = (action: ReleaseAuditAction) => {
    if (action.type === 'glyph' && onJumpToGlyph) {
      onCloseExportModal();
      onJumpToGlyph(action.unicode);
    } else if (action.type === 'modal' && onOpenModal) {
      onOpenModal(action.modalId);
    }
  };

  return (
    <div className={`rounded-xl border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer ${themeClasses.subtoolbarBg}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {report.errorCount > 0 ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
          ) : report.warningCount > 0 ? (
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <span className={`text-xs font-bold truncate ${themeClasses.textPrimary}`}>
            公開前自動校正チェック
          </span>
          <span className={`text-[10.5px] font-mono tabular-nums whitespace-nowrap shrink-0 ${themeClasses.textMuted}`}>
            {report.errorCount > 0 && (
              <span className="text-rose-600 dark:text-rose-400 font-bold mr-1.5">
                エラー {report.errorCount}
              </span>
            )}
            {report.warningCount > 0 && (
              <span className="text-amber-700 dark:text-amber-300 font-bold mr-1.5">
                警告 {report.warningCount}
              </span>
            )}
            {report.errorCount === 0 && report.warningCount === 0 && (
              <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                公開OK
              </span>
            )}
          </span>
        </div>
        {isExpanded ? (
          <ChevronUp className={`w-4 h-4 shrink-0 ${themeClasses.textMuted}`} />
        ) : (
          <ChevronDown className={`w-4 h-4 shrink-0 ${themeClasses.textMuted}`} />
        )}
      </button>

      {isExpanded && (
        <div className="p-2.5 space-y-1.5 border-t border-stone-200 dark:border-stone-700/80 max-h-56 overflow-y-auto">
          {report.items.length === 0 ? (
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold py-1 px-1">
              主要な公開前チェック項目に問題は見つかりませんでした（作字 {report.drawnGlyphCount}字）。
            </div>
          ) : (
            report.items.map((item) => {
              const icon =
                item.severity === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                ) : item.severity === 'warning' ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                ) : (
                  <Info className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400 mt-0.5" />
                );
              return (
                <div
                  key={item.id}
                  className={`p-2 rounded-lg border flex items-start justify-between gap-2 text-[11px] ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                >
                  <div className="flex items-start gap-1.5 min-w-0">
                    {icon}
                    <div className="min-w-0">
                      <div className={`font-bold leading-snug ${themeClasses.textPrimary}`}>
                        {item.title}
                      </div>
                      <div className={`text-[10px] leading-snug mt-0.5 ${themeClasses.textMuted}`}>
                        {item.detail}
                      </div>
                    </div>
                  </div>
                  {item.action && (item.action.type === 'glyph' ? onJumpToGlyph : onOpenModal) && (
                    <button
                      type="button"
                      onClick={() => handleAction(item.action!)}
                      className={`px-2 py-1 rounded border text-[10px] font-bold flex items-center gap-0.5 shrink-0 whitespace-nowrap cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.accentText}`}
                    >
                      <span>{item.action.label}</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
});

ReleaseAuditSection.displayName = 'ReleaseAuditSection';
