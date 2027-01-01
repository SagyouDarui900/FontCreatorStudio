import { FontProject } from '../types';
import {
  ACTIVE_PROJECT_ID,
  getAvailableStores,
  GLYPH_PROJECT_INDEX,
  IndexedDBGlyphRecord,
  IndexedDBProjectMetadataRecord,
  reassembleProjectFromV2,
  STORE_GLYPHS,
  STORE_PROJECT_META,
  STORE_PROJECTS,
} from './indexedDBCore';

export type IndexedDBReadOutcome =
  | { status: 'ok'; project: FontProject; updatedAt: number }
  | { status: 'empty' }
  | { status: 'error' };

export async function readV2Project(db: IDBDatabase): Promise<IndexedDBReadOutcome> {
  const storeNames = getAvailableStores(db, [STORE_PROJECT_META, STORE_GLYPHS]);
  if (!storeNames.includes(STORE_PROJECT_META) || !storeNames.includes(STORE_GLYPHS)) {
    return { status: 'empty' };
  }

  return new Promise((resolve) => {
    const tx = db.transaction([STORE_PROJECT_META, STORE_GLYPHS], 'readonly');
    const metaStore = tx.objectStore(STORE_PROJECT_META);
    const glyphStore = tx.objectStore(STORE_GLYPHS);
    const metaReq = metaStore.get(ACTIVE_PROJECT_ID);

    let metaResult: IndexedDBProjectMetadataRecord | undefined;
    let glyphRecords: IndexedDBGlyphRecord[] = [];
    let settled = false;

    const fail = (err?: unknown) => {
      if (settled) return;
      settled = true;
      console.warn('Failed to read v2 project from IndexedDB:', err);
      resolve({ status: 'error' });
    };

    metaReq.onsuccess = () => {
      metaResult = metaReq.result as IndexedDBProjectMetadataRecord | undefined;
      if (!metaResult || !metaResult.projectId) {
        settled = true;
        resolve({ status: 'empty' });
        return;
      }

      let glyphsReq: IDBRequest<IndexedDBGlyphRecord[]>;
      try {
        if (typeof glyphStore.index === 'function') {
          glyphsReq = glyphStore.index(GLYPH_PROJECT_INDEX).getAll(metaResult.projectId);
        } else {
          glyphsReq = glyphStore.getAll();
        }
      } catch {
        glyphsReq = glyphStore.getAll();
      }

      glyphsReq.onsuccess = () => {
        glyphRecords = (glyphsReq.result || []) as IndexedDBGlyphRecord[];
        const assembled = reassembleProjectFromV2(metaResult!, glyphRecords);
        const expectedGlyphs = metaResult!.glyphUnicodes?.length ?? 0;
        const expectedIvs = metaResult!.ivsKeys?.length ?? 0;
        const expectedInternal = metaResult!.internalIds?.length ?? 0;
        const actualGlyphs = Object.keys(assembled.glyphs || {}).length;
        const actualIvs = Object.keys(assembled.ivsVariants || {}).length;
        const actualInternal = Object.keys(assembled.internalGlyphs || {}).length;
        const expectsAny = expectedGlyphs > 0 || expectedIvs > 0 || expectedInternal > 0;
        const assembledAny = actualGlyphs > 0 || actualIvs > 0 || actualInternal > 0;
        if (expectsAny && !assembledAny) {
          fail(
            new Error(
              `IndexedDB v2 partial corruption: metadata expected ${expectedGlyphs} glyphs / ${expectedIvs} IVS / ${expectedInternal} internal glyphs, but none were found in ${STORE_GLYPHS}.`
            )
          );
          return;
        }
        const hasMissingGlyph = (metaResult!.glyphUnicodes || []).some(
          (u) => !Object.prototype.hasOwnProperty.call(assembled.glyphs || {}, u)
        );
        const hasMissingIvs = (metaResult!.ivsKeys || []).some(
          (k) => !Object.prototype.hasOwnProperty.call(assembled.ivsVariants || {}, k)
        );
        const hasMissingInternal = (metaResult!.internalIds || []).some(
          (id) => !Object.prototype.hasOwnProperty.call(assembled.internalGlyphs || {}, id)
        );
        if (
          actualGlyphs < expectedGlyphs ||
          actualIvs < expectedIvs ||
          actualInternal < expectedInternal ||
          hasMissingGlyph ||
          hasMissingIvs ||
          hasMissingInternal
        ) {
          fail(
            new Error(
              `IndexedDB v2 partial corruption: metadata expected ${expectedGlyphs} glyphs / ${expectedIvs} IVS / ${expectedInternal} internal glyphs, but found ${actualGlyphs} / ${actualIvs} / ${actualInternal} in ${STORE_GLYPHS}.`
            )
          );
          return;
        }
        const recordUpdatedAt =
          typeof metaResult!.updatedAt === 'number' && Number.isFinite(metaResult!.updatedAt) && metaResult!.updatedAt > 0
            ? metaResult!.updatedAt
            : 0;
        const projUpdatedAt =
          typeof assembled.updatedAt === 'number' && Number.isFinite(assembled.updatedAt) && assembled.updatedAt > 0
            ? assembled.updatedAt
            : 0;
        const fallbackUpdatedAt = recordUpdatedAt > 0 ? recordUpdatedAt : projUpdatedAt;
        settled = true;
        resolve({
          status: 'ok',
          project: assembled,
          updatedAt: fallbackUpdatedAt,
        });
      };

      glyphsReq.onerror = () => fail(glyphsReq.error);
    };

    metaReq.onerror = () => fail(metaReq.error);
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error || new Error('IndexedDB v2 read transaction aborted.'));
  });
}

export async function readLegacyV1Project(db: IDBDatabase): Promise<IndexedDBReadOutcome> {
  if (!getAvailableStores(db, [STORE_PROJECTS]).includes(STORE_PROJECTS)) {
    return { status: 'empty' };
  }

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const request = store.get(ACTIVE_PROJECT_ID);

    request.onsuccess = () => {
      if (request.result && request.result.project) {
        const rawProject = request.result.project as FontProject;
        const recordUpdatedAt =
          typeof request.result.updatedAt === 'number' && Number.isFinite(request.result.updatedAt) && request.result.updatedAt > 0
            ? request.result.updatedAt
            : 0;
        const projUpdatedAt =
          typeof rawProject?.updatedAt === 'number' && Number.isFinite(rawProject.updatedAt) && rawProject.updatedAt > 0
            ? rawProject.updatedAt
            : 0;
        const fallbackUpdatedAt = recordUpdatedAt > 0 ? recordUpdatedAt : projUpdatedAt;
        resolve({
          status: 'ok',
          project: rawProject,
          updatedAt: fallbackUpdatedAt,
        });
      } else {
        resolve({ status: 'empty' });
      }
    };

    request.onerror = () => {
      console.warn('Failed to read legacy project from IndexedDB:', request.error);
      resolve({ status: 'error' });
    };
    tx.onerror = () => {
      console.warn('IndexedDB legacy read transaction failed:', tx.error);
      resolve({ status: 'error' });
    };
    tx.onabort = () => {
      console.warn('IndexedDB legacy read transaction aborted:', tx.error);
      resolve({ status: 'error' });
    };
  });
}
