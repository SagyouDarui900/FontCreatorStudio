import { useState, useEffect, useCallback, useRef } from 'react';

interface VendorDocument extends Document {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  mozFullScreenEnabled?: boolean;
  msFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
}

interface VendorDocumentElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

function getFullscreenElement(vDoc: VendorDocument): Element | null {
  return (
    vDoc.fullscreenElement ||
    vDoc.webkitFullscreenElement ||
    vDoc.mozFullScreenElement ||
    vDoc.msFullscreenElement ||
    null
  );
}

export function isNativeFullscreenApiAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  const vDoc = document as VendorDocument;
  const enabledFlag =
    vDoc.fullscreenEnabled ??
    vDoc.webkitFullscreenEnabled ??
    vDoc.mozFullScreenEnabled ??
    vDoc.msFullscreenEnabled;
  if (enabledFlag === false) return false;

  const docEl = document.documentElement as VendorDocumentElement | null;
  if (!docEl) return false;

  return Boolean(
    docEl.requestFullscreen ||
      docEl.webkitRequestFullscreen ||
      docEl.mozRequestFullScreen ||
      docEl.msRequestFullscreen
  );
}

export function useFullscreen(
  onToggleZenMode?: () => void,
  isZenMode?: boolean,
  onFallbackNotify?: (message: string) => void
) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return Boolean(getFullscreenElement(document as VendorDocument));
  });

  const isZenModeRef = useRef(Boolean(isZenMode));
  isZenModeRef.current = Boolean(isZenMode);
  const onToggleZenModeRef = useRef(onToggleZenMode);
  onToggleZenModeRef.current = onToggleZenMode;
  const onFallbackNotifyRef = useRef(onFallbackNotify);
  onFallbackNotifyRef.current = onFallbackNotify;

  const zenActivatedByFullscreenRef = useRef(false);
  const fullscreenBlockedRef = useRef(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const vDoc = document as VendorDocument;

    const handleFullscreenChange = () => {
      const isFs = Boolean(getFullscreenElement(vDoc));
      setIsFullscreen(isFs);
      if (!isFs && zenActivatedByFullscreenRef.current) {
        zenActivatedByFullscreenRef.current = false;
        if (isZenModeRef.current) {
          onToggleZenModeRef.current?.();
        }
      }
    };

    const handleFullscreenError = () => {
      fullscreenBlockedRef.current = true;
      setIsFullscreen(Boolean(getFullscreenElement(vDoc)));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    document.addEventListener('fullscreenerror', handleFullscreenError);
    document.addEventListener('webkitfullscreenerror', handleFullscreenError);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
      document.removeEventListener('fullscreenerror', handleFullscreenError);
      document.removeEventListener('webkitfullscreenerror', handleFullscreenError);
    };
  }, []);

  const triggerFallback = useCallback(() => {
    const isDesktop = typeof window === 'undefined' || window.innerWidth >= 640;
    const inIframe = typeof window !== 'undefined' && window.self !== window.top;

    if (isDesktop) {
      const wasZen = isZenModeRef.current;
      onToggleZenModeRef.current?.();
      if (!wasZen) {
        onFallbackNotifyRef.current?.(
          inIframe
            ? '埋め込みフレーム内のためブラウザ全画面を省略し、サイドバーを収納して全面表示に切り替えました'
            : 'この環境では全画面APIが制限されているため、サイドバーを収納して全面表示に切り替えました'
        );
      }
      return;
    }

    onFallbackNotifyRef.current?.(
      inIframe
        ? '埋め込み表示やモバイルブラウザでは全画面APIが制限されています。別タブで開くとより広く表示できます'
        : 'お使いのモバイルブラウザは全画面APIに対応していません（Safari等ではツールバー非表示や「ホーム画面に追加」で全画面表示できます）'
    );
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    const vDoc = document as VendorDocument;
    const isCurrentlyFs = Boolean(getFullscreenElement(vDoc));
    const isDesktop = typeof window === 'undefined' || window.innerWidth >= 640;

    if (!isCurrentlyFs) {
      const docEl = document.documentElement as VendorDocumentElement;
      const requestFs =
        docEl.requestFullscreen ||
        docEl.webkitRequestFullscreen ||
        docEl.mozRequestFullScreen ||
        docEl.msRequestFullscreen;

      if (requestFs && isNativeFullscreenApiAvailable() && !fullscreenBlockedRef.current) {
        try {
          const res = requestFs.call(docEl);
          if (res instanceof Promise) {
            void res.then(() => {
              if (isDesktop && !isZenModeRef.current) {
                zenActivatedByFullscreenRef.current = true;
                onToggleZenModeRef.current?.();
              }
            }).catch(() => {
              fullscreenBlockedRef.current = true;
              triggerFallback();
            });
          } else {
            if (isDesktop && !isZenModeRef.current) {
              zenActivatedByFullscreenRef.current = true;
              onToggleZenModeRef.current?.();
            }
          }
        } catch {
          fullscreenBlockedRef.current = true;
          triggerFallback();
        }
      } else {
        triggerFallback();
      }
      return;
    }

    const exitFs =
      vDoc.exitFullscreen ||
      vDoc.webkitExitFullscreen ||
      vDoc.mozCancelFullScreen ||
      vDoc.msExitFullscreen;

    if (exitFs) {
      Promise.resolve()
        .then(() => exitFs.call(vDoc))
        .catch(() => {
          if (zenActivatedByFullscreenRef.current) {
            zenActivatedByFullscreenRef.current = false;
            if (isZenModeRef.current) {
              onToggleZenModeRef.current?.();
            }
          }
        });
    } else if (zenActivatedByFullscreenRef.current) {
      zenActivatedByFullscreenRef.current = false;
      if (isZenModeRef.current) {
        onToggleZenModeRef.current?.();
      }
    }
  }, [triggerFallback]);

  return {
    isFullscreen,
    toggleFullscreen,
    isNativeFullscreenSupported: isNativeFullscreenApiAvailable(),
  };
}
