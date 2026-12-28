import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export interface UseSwUpdateFlowOptions {
  onFlushSaveBeforeReload?: () => Promise<boolean>;
  showToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const SW_POLL_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Manage Service Worker update prompts (`registerType: 'prompt'`), periodic
 * update polling (60 minutes) with safe cleanup, and save-flushed reload.
 */
export function useSwUpdateFlow({
  onFlushSaveBeforeReload,
  showToast,
}: UseSwUpdateFlowOptions) {
  const swUpdateIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isUpdatingSw, setIsUpdatingSw] = useState(false);

  useEffect(() => {
    return () => {
      if (swUpdateIntervalRef.current !== null) {
        clearInterval(swUpdateIntervalRef.current);
        swUpdateIntervalRef.current = null;
      }
    };
  }, []);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onNeedRefresh: () => {
      setNeedRefresh(true);
    },
    onRegisteredSW: (_swUrl, registration) => {
      if (registration) {
        if (swUpdateIntervalRef.current !== null) {
          clearInterval(swUpdateIntervalRef.current);
        }
        swUpdateIntervalRef.current = setInterval(() => {
          void Promise.resolve(registration.update()).catch(() => undefined);
        }, SW_POLL_INTERVAL_MS);
      }
    },
  });

  const handleApplySwUpdate = useCallback(async () => {
    if (isUpdatingSw) return;
    setIsUpdatingSw(true);
    try {
      if (onFlushSaveBeforeReload) {
        const saved = await onFlushSaveBeforeReload();
        if (!saved) {
          showToast(
            '更新前の自動保存に失敗したため、再読み込みを中止しました。保存状態を確認してください。',
            'error'
          );
          return;
        }
      }
      await updateServiceWorker(true);
    } catch {
      showToast('アプリの更新に失敗しました。時間をおいて再度お試しください。', 'error');
    } finally {
      setIsUpdatingSw(false);
    }
  }, [isUpdatingSw, onFlushSaveBeforeReload, showToast, updateServiceWorker]);

  return {
    needRefresh,
    setNeedRefresh,
    isUpdatingSw,
    handleApplySwUpdate,
  };
}
