import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, X } from 'lucide-react';
import type { ThemeClasses } from '../../types';
import { isDynamicImportError, ModalRetryContext } from '../../utils/lazyWithRetry';

interface ModalErrorBoundaryProps {
  children: ReactNode;
  themeClasses: ThemeClasses;
  onClose?: () => void;
  resetKey?: string | number;
  title?: string;
  compact?: boolean;
}

interface ModalErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  retryCount: number;
}

/**
 * Local ErrorBoundary for lazy-loaded modals and drawers so transient dynamic
 * import failures or modal render exceptions can be retried or closed without
 * crashing the entire Font Studio workspace.
 */
export class ModalErrorBoundary extends Component<
  ModalErrorBoundaryProps,
  ModalErrorBoundaryState
> {
  public state: ModalErrorBoundaryState = {
    hasError: false,
    error: null,
    retryCount: 0,
  };

  public static getDerivedStateFromError(error: Error): Partial<ModalErrorBoundaryState> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Modal render/load error:', error, errorInfo);
  }

  public componentDidUpdate(prevProps: ModalErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }

  private handleRetry = () => {
    this.setState((prev) => ({
      hasError: false,
      error: null,
      retryCount: prev.retryCount + 1,
    }));
  };

  private handleReloadPage = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public render(): ReactNode {
    const { hasError, error, retryCount } = this.state;
    const { children, themeClasses, onClose, title, compact } = this.props;

    if (!hasError) {
      return (
        <ModalRetryContext.Provider value={retryCount}>
          <React.Fragment key={retryCount}>{children}</React.Fragment>
        </ModalRetryContext.Provider>
      );
    }

    const isChunkError = isDynamicImportError(error);
    const heading = title || (isChunkError ? '画面の読み込みに失敗しました' : '画面の表示中にエラーが発生しました');
    const description = isChunkError
      ? '通信状況やアプリ更新の影響でモジュールを取得できませんでした。「再試行」で読み込み直せます。改善しない場合はページを再読み込みしてください。'
      : 'この画面の表示処理で問題が発生しました。編集中のフォントデータは保持されています。';

    if (compact) {
      return (
        <div
          role="alert"
          className={`flex flex-col items-center justify-center p-4 text-center gap-3 h-full ${themeClasses.textPrimary}`}
        >
          <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0" />
          <div className="space-y-1 max-w-xs">
            <div className="text-xs font-bold">{heading}</div>
            <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>{description}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${themeClasses.accentBtn}`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>再試行</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              >
                閉じる
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75"
      >
        <div
          className={`max-w-md w-full rounded-2xl border p-5 shadow-2xl flex flex-col gap-4 ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">{heading}</h2>
                <p className={`text-[11px] mt-0.5 leading-relaxed ${themeClasses.textMuted}`}>
                  {description}
                </p>
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="閉じる"
                className={`p-1.5 rounded-lg border cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {error?.message && (
            <div
              className={`p-2.5 rounded-lg border text-[11px] font-mono break-all max-h-24 overflow-y-auto ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}
            >
              {error.message}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              >
                閉じる
              </button>
            )}
            {isChunkError && (
              <button
                type="button"
                onClick={this.handleReloadPage}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>ページを再読み込み</span>
              </button>
            )}
            <button
              type="button"
              onClick={this.handleRetry}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${themeClasses.accentBtn}`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>再試行</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
