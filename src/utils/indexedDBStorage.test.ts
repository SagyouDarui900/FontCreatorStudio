// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  DB_NAME,
  DB_VERSION,
  STORE_PROJECTS,
  STORE_AUTOSAVE,
  STORE_PROJECT_META,
  STORE_GLYPHS,
  GLYPH_PROJECT_INDEX,
  saveProjectToIndexedDB,
  loadProjectFromIndexedDB,
  clearIndexedDBStorage,
  listAutosaveHistoryFromIndexedDB,
  buildIndexedDBGlyphKey,
  buildIndexedDBIvsKey,
  resetIndexedDBForTesting,
} from './indexedDBStorage';
import { createDefaultProject } from './font/projectDefaults';
import { FontProject, GlyphData, IvsGlyphVariant } from '../types';

interface MockIndexDef {
  keyPath: string;
}

interface MockStoreState {
  keyPath: string;
  data: Map<string, any>;
  indexes: Map<string, MockIndexDef>;
}

function createFakeIndexedDB() {
  let dbVersion = 0;
  const stores = new Map<string, MockStoreState>();
  const opsLog: { store: string; op: 'put' | 'delete' | 'clear'; key?: string }[] = [];

  function makeReq<T>(executor: () => T) {
    const req: any = {
      result: undefined as unknown as T,
      error: null,
      onsuccess: null as ((e: any) => void) | null,
      onerror: null as ((e: any) => void) | null,
    };
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.({ target: req });
      } catch (err) {
        req.error = err;
        req.onerror?.({ target: req });
      }
    });
    return req;
  }

  function makeObjectStoreWrapper(name: string, txCallbacks: { done: () => void }) {
    const state = stores.get(name)!;
    return {
      indexNames: {
        contains: (idxName: string) => state.indexes.has(idxName),
      },
      createIndex: (idxName: string, keyPath: string) => {
        state.indexes.set(idxName, { keyPath });
      },
      put: (val: any) => {
        const key = String(val[state.keyPath]);
        opsLog.push({ store: name, op: 'put', key });
        return makeReq(() => {
          state.data.set(key, structuredClone(val));
          txCallbacks.done();
          return key;
        });
      },
      get: (key: string) =>
        makeReq(() => {
          const v = state.data.get(String(key));
          const res = v === undefined ? undefined : structuredClone(v);
          txCallbacks.done();
          return res;
        }),
      delete: (key: string) => {
        opsLog.push({ store: name, op: 'delete', key: String(key) });
        return makeReq(() => {
          state.data.delete(String(key));
          txCallbacks.done();
        });
      },
      clear: () => {
        opsLog.push({ store: name, op: 'clear' });
        return makeReq(() => {
          state.data.clear();
          txCallbacks.done();
        });
      },
      getAll: () =>
        makeReq(() => {
          const all = Array.from(state.data.values()).map((v) => structuredClone(v));
          txCallbacks.done();
          return all;
        }),
      index: (idxName: string) => {
        const idx = state.indexes.get(idxName);
        if (!idx) throw new Error(`Missing index: ${idxName}`);
        return {
          getAll: (query?: any) =>
            makeReq(() => {
              const all = Array.from(state.data.values())
                .filter((v) => (query === undefined ? true : v[idx.keyPath] === query))
                .map((v) => structuredClone(v));
              txCallbacks.done();
              return all;
            }),
        };
      },
    };
  }

  const fakeDb: any = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore: (name: string, opts: { keyPath: string }) => {
      const state: MockStoreState = {
        keyPath: opts.keyPath,
        data: new Map(),
        indexes: new Map(),
      };
      stores.set(name, state);
      return makeObjectStoreWrapper(name, { done: () => {} });
    },
    transaction: (storeNames: string | string[], _mode?: string) => {
      const list = Array.isArray(storeNames) ? storeNames : [storeNames];
      for (const s of list) {
        if (!stores.has(s)) {
          throw new Error(`Object store not found: ${s}`);
        }
      }
      let scheduled = false;
      const tx: any = {
        error: null,
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onabort: null as (() => void) | null,
        objectStore: (s: string) =>
          makeObjectStoreWrapper(s, {
            done: () => {
              if (!scheduled) {
                scheduled = true;
                queueMicrotask(() => {
                  tx.oncomplete?.();
                });
              }
            },
          }),
      };
      queueMicrotask(() => {
        if (!scheduled) {
          scheduled = true;
          tx.oncomplete?.();
        }
      });
      return tx;
    },
    addEventListener: () => {},
    close: () => {},
  };

  return {
    stores,
    opsLog,
    seedLegacyV1Project(project: FontProject, updatedAt: number) {
      dbVersion = 1;
      stores.set(STORE_PROJECTS, {
        keyPath: 'id',
        data: new Map([['active_project', { id: 'active_project', updatedAt, project: structuredClone(project) }]]),
        indexes: new Map(),
      });
      stores.set(STORE_AUTOSAVE, {
        keyPath: 'id',
        data: new Map(),
        indexes: new Map([['timestamp', { keyPath: 'timestamp' }]]),
      });
    },
    indexedDB: {
      open: (_name: string, version?: number) => {
        const req: any = {
          result: fakeDb,
          error: null,
          transaction: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        queueMicrotask(() => {
          const targetVersion = version ?? 1;
          if (targetVersion > dbVersion) {
            dbVersion = targetVersion;
            req.onupgradeneeded?.({ target: req });
          }
          req.onsuccess?.({ target: req });
        });
        return req;
      },
    },
  };
}

function makeGlyph(unicode: number, char: string, xOffset = 0): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 50,
    modified: true,
    contours: [
      {
        id: `c-${unicode}`,
        closed: true,
        nodes: [
          { id: `n1-${unicode}`, x: 100 + xOffset, y: 100, type: 'corner' },
          { id: `n2-${unicode}`, x: 500 + xOffset, y: 100, type: 'corner' },
          { id: `n3-${unicode}`, x: 500 + xOffset, y: 500, type: 'corner' },
          { id: `n4-${unicode}`, x: 100 + xOffset, y: 500, type: 'corner' },
        ],
      },
    ],
  };
}

function makeTestProject(id = 'proj-diff-test'): FontProject {
  const base = createDefaultProject();
  const ivsKey = '8FBB_E0101';
  const ivsVariant: IvsGlyphVariant = {
    id: ivsKey,
    baseUnicode: 0x8fbb,
    selectorCode: 0xe0101,
    glyph: makeGlyph(0x8fbb, '辻', 15),
    updatedAt: 1000,
  };
  return {
    ...base,
    id,
    name: 'Diff Test Font',
    updatedAt: 1000,
    glyphs: {
      [0x3042]: makeGlyph(0x3042, 'あ'),
      [0x3044]: makeGlyph(0x3044, 'い'),
      [0x3046]: makeGlyph(0x3046, 'う'),
    },
    ivsVariants: {
      [ivsKey]: ivsVariant,
    },
  };
}

describe('indexedDBStorage v2 differential store & migration (Task 1-2)', () => {
  let fakeIdb: ReturnType<typeof createFakeIndexedDB>;

  beforeEach(() => {
    resetIndexedDBForTesting();
    fakeIdb = createFakeIndexedDB();
    Object.defineProperty(window, 'indexedDB', {
      value: fakeIdb.indexedDB,
      configurable: true,
    });
  });

  afterEach(() => {
    resetIndexedDBForTesting();
  });

  it('uses DB_VERSION = 2 with separate metadata and per-glyph keyed stores', async () => {
    expect(DB_NAME).toBe('FontStudioIndexedDB_v1');
    expect(DB_VERSION).toBe(2);

    const project = makeTestProject('proj-keys');
    const saved = await saveProjectToIndexedDB(project);
    expect(saved).toBe(true);

    const metaStore = fakeIdb.stores.get(STORE_PROJECT_META);
    const glyphStore = fakeIdb.stores.get(STORE_GLYPHS);
    expect(metaStore?.data.has('active_project')).toBe(true);
    expect(metaStore?.data.get('active_project')?.metadataProject?.glyphs).toBeUndefined();

    expect(glyphStore?.indexes.has(GLYPH_PROJECT_INDEX)).toBe(true);
    expect(glyphStore?.data.has(buildIndexedDBGlyphKey('proj-keys', 0x3042))).toBe(true);
    expect(glyphStore?.data.has(buildIndexedDBGlyphKey('proj-keys', 0x3044))).toBe(true);
    expect(glyphStore?.data.has(buildIndexedDBGlyphKey('proj-keys', 0x3046))).toBe(true);
    expect(glyphStore?.data.has(buildIndexedDBIvsKey('proj-keys', '8FBB_E0101'))).toBe(true);

    const history = await listAutosaveHistoryFromIndexedDB();
    expect(history).toHaveLength(1);
    expect(history[0].glyphCount).toBe(3);
  });

  it('only puts the edited glyph and deletes removed glyphs during incremental saves', async () => {
    const project = makeTestProject('proj-inc');
    expect(await saveProjectToIndexedDB(project)).toBe(true);

    fakeIdb.opsLog.length = 0;

    // Edit only 1 glyph (0x3044) while leaving 0x3042, 0x3046, and IVS unchanged
    const editedOne: FontProject = {
      ...project,
      updatedAt: 2000,
      glyphs: {
        ...project.glyphs,
        [0x3044]: makeGlyph(0x3044, 'い', 40),
      },
    };
    expect(await saveProjectToIndexedDB(editedOne)).toBe(true);

    const glyphPuts = fakeIdb.opsLog.filter((op) => op.store === STORE_GLYPHS && op.op === 'put');
    const glyphClears = fakeIdb.opsLog.filter((op) => op.store === STORE_GLYPHS && op.op === 'clear');
    expect(glyphClears).toHaveLength(0);
    expect(glyphPuts).toHaveLength(1);
    expect(glyphPuts[0].key).toBe('proj-inc:12356'); // 0x3044 = 12356

    // Edit only metadata (kerning) -> 0 glyph puts
    fakeIdb.opsLog.length = 0;
    const editedMetaOnly: FontProject = {
      ...editedOne,
      updatedAt: 2500,
      kerning: { 'あ,い': -30 },
    };
    expect(await saveProjectToIndexedDB(editedMetaOnly)).toBe(true);
    expect(fakeIdb.opsLog.filter((op) => op.store === STORE_GLYPHS && op.op === 'put')).toHaveLength(0);

    // Delete 1 glyph (0x3046) and edit 1 IVS variant -> 1 delete + 1 IVS put
    fakeIdb.opsLog.length = 0;
    const nextGlyphs = { ...editedMetaOnly.glyphs };
    delete nextGlyphs[0x3046];
    const deletedAndIvsEdited: FontProject = {
      ...editedMetaOnly,
      updatedAt: 3000,
      glyphs: nextGlyphs,
      ivsVariants: {
        '8FBB_E0101': {
          ...editedMetaOnly.ivsVariants!['8FBB_E0101'],
          glyph: makeGlyph(0x8fbb, '辻', 99),
        },
      },
    };
    expect(await saveProjectToIndexedDB(deletedAndIvsEdited)).toBe(true);
    expect(fakeIdb.opsLog.filter((op) => op.store === STORE_GLYPHS && op.op === 'delete').map((o) => o.key)).toEqual([
      'proj-inc:12358',
    ]);
    expect(fakeIdb.opsLog.filter((op) => op.store === STORE_GLYPHS && op.op === 'put').map((o) => o.key)).toEqual([
      'proj-inc:8FBB_E0101',
    ]);

    // Reload from scratch (new session) and verify all data matches & post-load diff baseline works
    resetIndexedDBForTesting();
    const loaded = await loadProjectFromIndexedDB();
    expect(loaded.status).toBe('ok');
    expect(Object.keys(loaded.project!.glyphs)).toHaveLength(2);
    expect(loaded.project!.glyphs[0x3044].contours[0].nodes[0].x).toBe(140);
    expect(loaded.project!.glyphs[0x3046]).toBeUndefined();
    expect(loaded.project!.ivsVariants!['8FBB_E0101'].glyph.contours[0].nodes[0].x).toBe(199);

    // Single edit right after load must only put that 1 glyph
    fakeIdb.opsLog.length = 0;
    const postLoadEdit: FontProject = {
      ...loaded.project!,
      updatedAt: 4000,
      glyphs: {
        ...loaded.project!.glyphs,
        [0x3042]: makeGlyph(0x3042, 'あ', 77),
      },
    };
    expect(await saveProjectToIndexedDB(postLoadEdit)).toBe(true);
    expect(fakeIdb.opsLog.filter((op) => op.store === STORE_GLYPHS && op.op === 'put').map((o) => o.key)).toEqual([
      'proj-inc:12354',
    ]);
  });

  it('auto-migrates legacy v1 single-record project store to v2 stores on first load', async () => {
    const legacyProj = makeTestProject('proj-legacy-v1');
    fakeIdb.seedLegacyV1Project(legacyProj, 7777);

    const loaded = await loadProjectFromIndexedDB();
    expect(loaded.status).toBe('ok');
    expect(loaded.updatedAt).toBe(7777);
    expect(loaded.project?.id).toBe('proj-legacy-v1');
    expect(Object.keys(loaded.project?.glyphs || {})).toHaveLength(3);
    expect(loaded.project?.ivsVariants?.['8FBB_E0101']).toBeTruthy();

    // v2 stores are now populated and legacy v1 active_project is cleaned up
    expect(fakeIdb.stores.get(STORE_PROJECT_META)?.data.has('active_project')).toBe(true);
    expect(fakeIdb.stores.get(STORE_GLYPHS)?.data.has('proj-legacy-v1:12354')).toBe(true);
    expect(fakeIdb.stores.get(STORE_GLYPHS)?.data.has('proj-legacy-v1:8FBB_E0101')).toBe(true);
    expect(fakeIdb.stores.get(STORE_PROJECTS)?.data.has('active_project')).toBe(false);

    // Clear removes both v2 and legacy stores cleanly
    expect(await clearIndexedDBStorage()).toBe(true);
    const afterClear = await loadProjectFromIndexedDB();
    expect(afterClear.status).toBe('empty');
  });
});
