import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BatchUserPreset, CustomCharSet, UserPreferences } from '../types';
import {
  clearPortableLocalSettings,
  DEFAULT_CUSTOM_INPUT_PROFILE,
  DEFAULT_TOOL_ORDER,
  DEFAULT_USER_PREFERENCES,
  loadUserPreferences,
  saveUserPreferences,
  sanitizeUserPreferences,
} from '../utils/userPreferences';
import { STORAGE_KEYS } from '../utils/storageKeys';
import { generateId } from '../utils/path';

export interface UserPreferencesContextType {
  preferences: UserPreferences;
  updatePreferences: (
    updater:
      | Partial<UserPreferences>
      | ((prev: UserPreferences) => UserPreferences)
  ) => void;
  resetPreferences: () => void;
  resetAllSettings: () => void;
  addCustomCharSet: (name: string, chars: string) => CustomCharSet;
  updateCustomCharSet: (id: string, name: string, chars: string) => void;
  deleteCustomCharSet: (id: string) => void;
  addBatchPreset: (name: string, config: BatchUserPreset['config']) => BatchUserPreset;
  deleteBatchPreset: (id: string) => void;
}

const noopUpdate = () => {};
const fallbackContextValue: UserPreferencesContextType = {
  preferences: DEFAULT_USER_PREFERENCES,
  updatePreferences: noopUpdate,
  resetPreferences: noopUpdate,
  resetAllSettings: noopUpdate,
  addCustomCharSet: (name, chars) => ({ id: 'temp', name, chars }),
  updateCustomCharSet: noopUpdate,
  deleteCustomCharSet: noopUpdate,
  addBatchPreset: (name, config) => ({ id: 'temp', name, config }),
  deleteBatchPreset: noopUpdate,
};

const UserPreferencesContext = createContext<UserPreferencesContextType>(fallbackContextValue);

export function UserPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadUserPreferences());

  useEffect(() => {
    const handlePrefsSync = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ keys?: string[]; resetAll?: boolean }> | undefined)?.detail;
      if (detail?.resetAll) return;
      if (detail?.keys && !detail.keys.includes(STORAGE_KEYS.USER_PREFERENCES.primary)) {
        return;
      }
      if (!detail?.keys) return;
      setPreferences(loadUserPreferences());
    };
    window.addEventListener('fcs_local_prefs_changed', handlePrefsSync);
    return () => window.removeEventListener('fcs_local_prefs_changed', handlePrefsSync);
  }, []);

  const updatePreferences = useCallback(
    (
      updater:
        | Partial<UserPreferences>
        | ((prev: UserPreferences) => UserPreferences)
    ) => {
      setPreferences((prev) => {
        const rawNext =
          typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        const next = sanitizeUserPreferences(rawNext);
        saveUserPreferences(next);
        return next;
      });
    },
    []
  );

  const resetPreferences = useCallback(() => {
    const next: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      customInputProfile: { ...DEFAULT_CUSTOM_INPUT_PROFILE },
      toolOrder: [...DEFAULT_TOOL_ORDER],
    };
    saveUserPreferences(next);
    setPreferences(next);
  }, []);

  const resetAllSettings = useCallback(() => {
    clearPortableLocalSettings();
    const next: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      customInputProfile: { ...DEFAULT_CUSTOM_INPUT_PROFILE },
      toolOrder: [...DEFAULT_TOOL_ORDER],
    };
    saveUserPreferences(next);
    setPreferences(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fcs_local_prefs_changed', { detail: { resetAll: true } }));
    }
  }, []);

  const addCustomCharSet = useCallback(
    (name: string, chars: string): CustomCharSet => {
      const created: CustomCharSet = {
        id: `custom_${generateId()}`,
        name: name.trim().slice(0, 40) || 'マイセット',
        chars,
      };
      updatePreferences((prev) => ({
        ...prev,
        customCharSets: [...prev.customCharSets, created],
      }));
      return created;
    },
    [updatePreferences]
  );

  const updateCustomCharSet = useCallback(
    (id: string, name: string, chars: string) => {
      updatePreferences((prev) => ({
        ...prev,
        customCharSets: prev.customCharSets.map((s) =>
          s.id === id
            ? { ...s, name: name.trim().slice(0, 40) || s.name, chars }
            : s
        ),
      }));
    },
    [updatePreferences]
  );

  const deleteCustomCharSet = useCallback(
    (id: string) => {
      updatePreferences((prev) => ({
        ...prev,
        customCharSets: prev.customCharSets.filter((s) => s.id !== id),
      }));
    },
    [updatePreferences]
  );

  const addBatchPreset = useCallback(
    (name: string, config: BatchUserPreset['config']): BatchUserPreset => {
      const created: BatchUserPreset = {
        id: `batch_${generateId()}`,
        name: name.trim().slice(0, 40) || 'カスタムプリセット',
        config,
      };
      updatePreferences((prev) => ({
        ...prev,
        batchPresets: [...prev.batchPresets, created],
      }));
      return created;
    },
    [updatePreferences]
  );

  const deleteBatchPreset = useCallback(
    (id: string) => {
      updatePreferences((prev) => ({
        ...prev,
        batchPresets: prev.batchPresets.filter((p) => p.id !== id),
      }));
    },
    [updatePreferences]
  );

  const value = useMemo<UserPreferencesContextType>(
    () => ({
      preferences,
      updatePreferences,
      resetPreferences,
      resetAllSettings,
      addCustomCharSet,
      updateCustomCharSet,
      deleteCustomCharSet,
      addBatchPreset,
      deleteBatchPreset,
    }),
    [
      preferences,
      updatePreferences,
      resetPreferences,
      resetAllSettings,
      addCustomCharSet,
      updateCustomCharSet,
      deleteCustomCharSet,
      addBatchPreset,
      deleteBatchPreset,
    ]
  );

  return (
    <UserPreferencesContext.Provider value={value}>
      {children}
    </UserPreferencesContext.Provider>
  );
}

export function useUserPreferences(): UserPreferencesContextType {
  return useContext(UserPreferencesContext);
}
