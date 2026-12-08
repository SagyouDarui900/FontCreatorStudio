import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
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
