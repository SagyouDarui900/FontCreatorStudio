import { useCallback, useSyncExternalStore } from 'react';
import { isIOSDevice } from '../utils/platform';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallStoreSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  installError: string | null;
}

function detectStandaloneInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const matchesStandalone =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)').matches
      : false;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return matchesStandalone || iosStandalone;
}

function detectEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function detectMacSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (isIOSDevice()) return false;
  const ua = navigator.userAgent;
  return (
    /macintosh/i.test(ua) &&
    /safari/i.test(ua) &&
    !/chrome|crios|chromium|edg|fxios|firefox/i.test(ua)
  );
}

let storeSnapshot: PWAInstallStoreSnapshot = {
  deferredPrompt: null,
  isInstalled: detectStandaloneInstalled(),
  installError: null,
};

const listeners = new Set<() => void>();
let listenersAttached = false;
let matchMediaCleanup: (() => void) | null = null;

function emitStoreChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateSnapshot(partial: Partial<PWAInstallStoreSnapshot>) {
  const next: PWAInstallStoreSnapshot = {
    ...storeSnapshot,
    ...partial,
  };
  if (
    next.deferredPrompt === storeSnapshot.deferredPrompt &&
    next.isInstalled === storeSnapshot.isInstalled &&
    next.installError === storeSnapshot.installError
  ) {
    return;
  }
  storeSnapshot = next;
  emitStoreChange();
}

function handleBeforeInstallPrompt(e: Event) {
  e.preventDefault();
  updateSnapshot({
    deferredPrompt: e as BeforeInstallPromptEvent,
    installError: null,
  });
}

function handleAppInstalled() {
  updateSnapshot({
    isInstalled: true,
    deferredPrompt: null,
    installError: null,
  });
}

function handleDisplayModeChange() {
  updateSnapshot({
    isInstalled: detectStandaloneInstalled(),
  });
}

function ensureGlobalListenersAttached() {
  if (typeof window === 'undefined' || listenersAttached) return;
  listenersAttached = true;
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleDisplayModeChange);
      matchMediaCleanup = () => mq.removeEventListener('change', handleDisplayModeChange);
    }
  }
}

ensureGlobalListenersAttached();

function subscribeStore(listener: () => void): () => void {
  ensureGlobalListenersAttached();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getStoreSnapshot(): PWAInstallStoreSnapshot {
  return storeSnapshot;
}

export function __resetPWAInstallStoreForTest(): void {
  if (typeof window !== 'undefined' && listenersAttached) {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.removeEventListener('appinstalled', handleAppInstalled);
    matchMediaCleanup?.();
    matchMediaCleanup = null;
    listenersAttached = false;
  }
  storeSnapshot = {
    deferredPrompt: null,
    isInstalled: detectStandaloneInstalled(),
    installError: null,
  };
  ensureGlobalListenersAttached();
  emitStoreChange();
}

export function usePWAInstall() {
  const snapshot = useSyncExternalStore(subscribeStore, getStoreSnapshot, getStoreSnapshot);
  const isIOS = isIOSDevice();
  const isMacSafari = detectMacSafari();
  const isEmbeddedIframe = detectEmbeddedIframe();
  const canPromptInstall =
    Boolean(snapshot.deferredPrompt) && !snapshot.isInstalled && !isEmbeddedIframe;

  const install = useCallback(async () => {
    const promptEvent = storeSnapshot.deferredPrompt;
    if (!promptEvent || detectEmbeddedIframe()) return false;
    updateSnapshot({ installError: null });
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        updateSnapshot({
          isInstalled: true,
          deferredPrompt: null,
          installError: null,
        });
        return true;
      }
      updateSnapshot({ deferredPrompt: null });
      return false;
    } catch {
      updateSnapshot({
        deferredPrompt: null,
        installError:
          'インストールを開始できませんでした。ブラウザのメニューからインストールを試してください。',
      });
      return false;
    }
  }, []);

  return {
    isInstallable: canPromptInstall,
    canPromptInstall,
    isInstalled: snapshot.isInstalled,
    isIOS,
    isMacSafari,
    isEmbeddedIframe,
    install,
    installError: snapshot.installError,
  };
}
