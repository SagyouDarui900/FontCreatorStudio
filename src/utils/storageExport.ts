import { FontProject } from '../types';
import { downloadBlob } from './download';
import { ProjectBackupSnapshot, setLastBackupTimestamp } from './storageCore';
import { loadProjectFromSnapshot } from './storageSnapshots';

/**
 * Generate standard save data / backup filename according to format:
 * 年日付(バージョンとか)-プロジェクト名
 * e.g. 20260920(v1.0)-MyFont.fontproj.json
 */
function sanitizeFilenameSegment(value: string, replacement: string): string {
  return Array.from(value, (ch) =>
    ch.charCodeAt(0) <= 0x1f || '/\\?%*:|"<>'.includes(ch) ? replacement : ch
  )
    .join('')
    .replace(/[. ]+$/, '');
}

export function generateSaveFileName(
  projectName?: string,
  version?: string,
  extraSuffix?: string,
  extension: string = 'fontproj.json',
  dateInput: Date | number = new Date()
): string {
  const d = typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const dateStr = `${year}${month}${day}`;

  // Version normalization: ensure it is clean and formatted like "(v1.0)" or given version
  let rawVer = (version || '1.0').trim();
  // Remove outer parentheses if already present
  if (rawVer.startsWith('(') && rawVer.endsWith(')')) {
    rawVer = rawVer.slice(1, -1).trim();
  }
  let cleanVer = sanitizeFilenameSegment(rawVer, '');
  if (!cleanVer) {
    cleanVer = '1.0';
  }
  if (!cleanVer.startsWith('v') && !cleanVer.startsWith('V') && /^[0-9]/.test(cleanVer)) {
    cleanVer = `v${cleanVer}`;
  }

  // Safe project name
  const rawProjectName = (projectName || '手書きフォント').trim();
  const safeProject = sanitizeFilenameSegment(rawProjectName, '_') || '手書きフォント';

  // Suffix handling
  const cleanSuffix = extraSuffix ? sanitizeFilenameSegment(extraSuffix.trim(), '_') : '';
  const safeSuffix = cleanSuffix ? `_${cleanSuffix}` : '';

  return `${dateStr}(${cleanVer})-${safeProject}${safeSuffix}.${extension}`;
}

/**
 * Trigger download of project as a .fontproj.json file and record backup timestamp
 * Formatted as: 年日付(バージョンとか)-プロジェクト名.fontproj.json
 */
export function exportProjectJsonFile(
  project: FontProject,
  customFilename?: string,
  extraSuffix?: string
): { success: boolean; filename: string; sizeBytes: number } {
  try {
    const jsonStr = JSON.stringify(project);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const sizeBytes = blob.size;

    const projectName = customFilename || project.metadata?.familyName || project.name || '手書きフォント';
    const legacyVersion =
      'version' in project && typeof (project as { version?: unknown }).version === 'string'
        ? (project as { version?: string }).version
        : undefined;
    const version = project.metadata?.version || legacyVersion || '1.0';
    const finalFilename = generateSaveFileName(projectName, version, extraSuffix, 'fontproj.json');

    downloadBlob(blob, finalFilename);

    // Update backup timestamp
    const now = Date.now();
    setLastBackupTimestamp(now);

    return { success: true, filename: finalFilename, sizeBytes };
  } catch (err) {
    console.error('Failed to export project JSON file:', err);
    return { success: false, filename: '', sizeBytes: 0 };
  }
}

/**
 * Download a snapshot directly as a JSON file
 * Formatted as: 年日付(バージョンとか)-プロジェクト名_snapshot.fontproj.json
 */
export function downloadSnapshotJsonFile(snapshot: ProjectBackupSnapshot): boolean {
  try {
    const project = loadProjectFromSnapshot(snapshot.id);
    if (!project) {
      console.warn('スナップショットデータの取得に失敗しました。');
      return false;
    }
    const projectName = snapshot.familyName || project.metadata?.familyName || project.name || '手書きフォント';
    const version = project.metadata?.version || '1.0';
    const finalFilename = generateSaveFileName(
      projectName,
      version,
      'snapshot',
      'fontproj.json',
      snapshot.timestamp || Date.now()
    );

    const jsonStr = JSON.stringify(project, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    downloadBlob(blob, finalFilename);

    setLastBackupTimestamp(Date.now());
    return true;
  } catch (err) {
    console.error('Failed to download snapshot:', err);
    return false;
  }
}

/**
 * Export a single glyph as an individual JSON backup file
 * Formatted as: 年日付(バージョンとか)-プロジェクト名_文字_U+XXXX.glyph.json
 */
export function exportGlyphJsonFile(
  glyph: any,
  unicode: number,
  char: string,
  projectName: string = '手書きフォント',
  version: string = '1.0'
): { success: boolean; filename: string; sizeBytes: number } {
  try {
    const data = {
      format: 'single-glyph-backup',
      version: 2,
      exportedAt: new Date().toISOString(),
      projectName,
      unicode,
      char,
      glyph: glyph || {
        unicode,
        char,
        advanceWidth: 1000,
        contours: [],
        strokes: [],
        anchors: [],
      },
    };

    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const sizeBytes = blob.size;

    const hexCode = unicode.toString(16).toUpperCase().padStart(4, '0');
    const safeChar = sanitizeFilenameSegment(char || 'glyph', '_') || 'glyph';
    const finalFilename = generateSaveFileName(
      projectName,
      version,
      `${safeChar}_U+${hexCode}`,
      'glyph.json'
    );

    downloadBlob(blob, finalFilename);

    return { success: true, filename: finalFilename, sizeBytes };
  } catch (err) {
    console.error('Failed to export single glyph JSON:', err);
    return { success: false, filename: '', sizeBytes: 0 };
  }
}
