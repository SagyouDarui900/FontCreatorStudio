export {
  buildIndexedDBGlyphKey,
  buildIndexedDBInternalGlyphKey,
  buildIndexedDBIvsKey,
  DB_NAME,
  DB_VERSION,
  GLYPH_PROJECT_INDEX,
  isQuotaExceededError,
  markIndexedDBDirtyKeys,
  openFontStudioDB,
  resetIndexedDBDiffBaseline,
  resetIndexedDBForTesting,
  STORE_AUTOSAVE,
  STORE_GLYPHS,
  STORE_PROJECT_META,
  STORE_PROJECTS,
  type IndexedDBAutoSaveEntry,
  type IndexedDBGlyphRecord,
  type IndexedDBLoadResult,
  type IndexedDBProjectMetadataRecord,
  type IndexedDBSaveDiffOptions,
} from './indexedDBCore';

export {
  listAutosaveHistoryFromIndexedDB,
  loadAutosaveEntryFromIndexedDB,
  saveAutosaveBackupToIndexedDB,
} from './indexedDBAutosave';

export {
  clearIndexedDBStorage,
  loadProjectFromIndexedDB,
  saveProjectToIndexedDB,
} from './indexedDBProjectIO';
