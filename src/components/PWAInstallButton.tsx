import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ThemeMode, getThemeClasses } from '../utils/theme';
import { copyTextToClipboard } from '../utils/clipboard';
import { useExternalModalPresence } from '../contexts/ModalContext';
import { useDialogFocusTrap } from './modals/ModalStackFrame';

interface PWAInstallButtonProps {
  isLight?: boolean;
  theme?: ThemeMode;
  variant?: 'header' | 'menuRow';
  onAfterTrigger?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  isLight = false,
  theme,
  variant = 'header',
  onAfterTrigger,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isMacSafari,
    isEmbeddedIframe,
    install,
    installError,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const guideDialogRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const resolvedTheme: ThemeMode = theme ?? (isLight ? 'light' : 'dark');
  const themeClasses = getThemeClasses(resolvedTheme);

  useExternalModalPresence(showGuide);
  useDialogFocusTrap(guideDialogRef, showGuide, () => setShowGuide(false));

  if (isInstalled) {
    return null;
  }

  const handleTrigger = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      } else {
        onAfterTrigger?.();
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    if (typeof window === 'undefined') return;
    const ok = await copyTextToClipboard(window.location.href);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopyError(false);
      setCopiedUrl(true);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedUrl(false);
      }, 2500);
    } else {
      setCopyError(true);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopyError(false);
      }, 2500);
    }
  };

  const guideTitle = isEmbeddedIframe
    ? '別タブで開いてインストール'
    : isIOS
    ? 'iPhone / iPad に追加'
    : isMacSafari
    ? 'Mac の Dock に追加'
    : 'アプリとして追加';

  const buttonLabel = isInstallable
    ? 'アプリ追加'
    : isIOS
    ? 'iOSに追加'
    : 'アプリ追加';

  const rowSubtitle = isInstallable
    ? 'ワンクリックでホーム画面・デスクトップに追加'
    : isEmbeddedIframe
    ? '埋め込み表示中のため別タブでの追加手順を表示'
    : isIOS
    ? 'Safariの「共有」→「ホーム画面に追加」手順を表示'
    : isMacSafari
    ? 'Safariの「ファイル」→「Dockに追加」手順を表示'
    : 'ブラウザのインストール手順を確認';

  return (
    <>
      {variant === 'menuRow' ? (
        <button
          type="button"
          onClick={() => void handleTrigger()}
          className={`w-full text-left p-2 min-h-[44px] sm:min-h-0 rounded-xl border flex items-center space-x-2 cursor-pointer transition-colors ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          {isInstallable ? (
            <Download className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          ) : (
            <Smartphone className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          )}
          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium truncate" title="アプリとしてインストール">
              アプリとしてインストール
            </div>
            <div className={`text-[11px] truncate ${themeClasses.textMuted}`} title={rowSubtitle}>
              {rowSubtitle}
            </div>
          </div>
          <span
            className={`text-[11px] font-bold shrink-0 whitespace-nowrap px-2 py-1 rounded-md ${
              isInstallable ? themeClasses.accentBtn : `${themeClasses.subtoolbarBg} ${themeClasses.accentText}`
            }`}
          >
            {isInstallable ? 'インストール' : '手順'}
          </span>
        </button>
      ) : (
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleTrigger()}
            className={`flex items-center gap-1.5 px-2.5 h-7 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              isInstallable
                ? themeClasses.accentBtn
                : `border ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
            }`}
            title={
              isInstallable
                ? 'アプリをデバイスにインストール (オフライン対応)'
                : isIOS
                ? 'iOSでのインストール手順'
                : 'インストール手順'
            }
          >
            {isInstallable ? (
              <Download className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Smartphone className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            )}
            <span>{buttonLabel}</span>
          </button>
          {installError && (
            <span role="alert" className="max-w-56 text-[11px] leading-tight text-rose-500">
              {installError}
            </span>
          )}
        </span>
      )}

      {showGuide && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 anim-fade"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowGuide(false);
            }
          }}
        >
          <div
            ref={guideDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={guideTitle}
            tabIndex={-1}
            onPointerDown={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl p-5 shadow-2xl border ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          >
            <div className={`flex items-center justify-between pb-3 border-b ${themeClasses.border}`}>
              <div className="flex items-center gap-2 font-bold text-sm">
                <Smartphone className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
                <span>{guideTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="閉じる"
                className={`p-1 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`mt-3 text-xs space-y-3 leading-relaxed ${themeClasses.textMuted}`}>
              {installError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300"
                >
                  {installError}
                </div>
              )}

              {isEmbeddedIframe ? (
                <>
                  <p className={themeClasses.textPrimary}>
                    現在、埋め込みフレーム（iframe）内で動作しているため、ブラウザの「アプリをインストール」ダイアログを直接起動できません。
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 font-medium pl-1">
                    <li>下のボタンでアプリのURLをコピーします。</li>
                    <li>Chrome / Edge / Safari などの新しいタブにURLを貼り付けて直接開きます。</li>
                    <li>アドレスバーのインストールアイコン、または共有メニューからアプリとして追加できます。</li>
                  </ol>
                </>
              ) : isIOS ? (
                <>
                  <p>
                    Safariブラウザで表示している場合、ホーム画面に追加することでアプリとしてオフライン利用が可能です。
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 font-medium pl-1">
                    <li>画面下部（または上部）の <strong>「共有」ボタン</strong> をタップ</li>
                    <li>メニューを下にスクロールし <strong>「ホーム画面に追加」</strong> を選択</li>
                    <li>右上の <strong>「追加」</strong> をタップして完了</li>
                  </ol>
                  <p className="text-[11px] opacity-85">
                    ※ Chrome 等で開いている場合は Safari で同じURLを開き直すと「ホーム画面に追加」が利用できます。
                  </p>
                </>
              ) : isMacSafari ? (
                <>
                  <p>
                    macOS の Safari では、このWebアプリを Dock に追加して独立ウィンドウとして起動できます。
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 font-medium pl-1">
                    <li>画面上部のメニューバーから <strong>「ファイル」→「Dockに追加」</strong>（またはアドレスバーの共有ボタン）をクリック</li>
                    <li>名前を確認して <strong>「追加」</strong> をクリックすると完了</li>
                  </ol>
                </>
              ) : (
                <>
                  <p>
                    ブラウザのメニューから追加することで、オフライン環境でも起動できる独立アプリとして利用できます。
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 font-medium pl-1">
                    <li>Chrome / Edge（パソコン）の場合: アドレスバー右端の <strong>「インストール」アイコン</strong>、または右上のメニュー → <strong>「アプリをインストール」</strong> を選択</li>
                    <li>Chrome（Android）の場合: 右上メニューから <strong>「アプリをインストール」</strong> または <strong>「ホーム画面に追加」</strong> を選択</li>
                    <li>インストール項目が出ない場合は、Chrome / Edge / Safari などの対応ブラウザで直接開いてお試しください</li>
                  </ol>
                </>
              )}

              {(isEmbeddedIframe || !isInstallable) && (
                <div className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div className="min-w-0 flex-1 flex items-center gap-1.5 text-[11px]">
                    <ExternalLink className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                    <span className="truncate font-mono opacity-85">
                      {typeof window !== 'undefined' ? window.location.href : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className={`px-2.5 py-1.5 min-h-[36px] sm:min-h-0 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copyError ? 'コピー失敗' : copiedUrl ? 'コピー済み' : 'URLコピー'}</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className={`mt-4 w-full min-h-[44px] sm:min-h-0 rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${themeClasses.accentBtn}`}
            >
              閉じる
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
