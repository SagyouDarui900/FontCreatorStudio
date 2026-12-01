import { CustomGuideline } from '../types';

/**
 * Custom guideline persistence (H1).
 *
 * Guidelines are NOT part of the FontProject object: they are editor
 * state, not font data, so they do not travel with the JSON backup,
 * IndexedDB auto-save or LocalStorage project copy. Instead each
 * project's guidelines live in localStorage under a per-project key,
 * so reloading restores them and switching projects loads that
 * project's own guidelines instead of leaking the previous ones.
 * Backup / restore deliberately does not include them.
 */

/** Maximum number of custom guidelines (L1). Additions past this are rejected. */
export const MAX_CUSTOM_GUIDELINES = 100;

export function getCustomGuidelinesStorageKey(projectId: string): string {
  return `fcs_custom_guidelines:${projectId}`;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function sanitizePoint(value: unknown): { x: number; y: number } | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const p = value as { x?: unknown; y?: unknown };
  if (!isFiniteNumber(p.x) || !isFiniteNumber(p.y)) return undefined;
  return { x: p.x, y: p.y };
}

/** Drop malformed entries and cap the list at MAX_CUSTOM_GUIDELINES. */
export function sanitizeCustomGuidelines(guides: unknown): CustomGuideline[] {
  if (!Array.isArray(guides)) return [];
  const out: CustomGuideline[] = [];
  for (const raw of guides) {
    if (out.length >= MAX_CUSTOM_GUIDELINES) break;
    if (!raw || typeof raw !== 'object') continue;
    const g = raw as Partial<CustomGuideline>;
    if (typeof g.id !== 'string' || g.id.length === 0) continue;
    if (g.type !== 'h' && g.type !== 'v' && g.type !== 'diagonal') continue;
    if (!isFiniteNumber(g.position)) continue;
    const next: CustomGuideline = { id: g.id, type: g.type, position: g.position };
    const p1 = sanitizePoint(g.p1);
    const p2 = sanitizePoint(g.p2);
    if (p1) next.p1 = p1;
    if (p2) next.p2 = p2;
    if (isFiniteNumber(g.angle)) next.angle = g.angle;
    if (typeof g.label === 'string') next.label = g.label;
    if (typeof g.color === 'string') next.color = g.color;
    out.push(next);
  }
  return out;
}

/** Load the stored guidelines for one project id. Returns [] when absent or corrupt. */
export function loadCustomGuidelines(projectId: string): CustomGuideline[] {
  if (!projectId) return [];
  try {
    const raw = localStorage.getItem(getCustomGuidelinesStorageKey(projectId));
    if (!raw) return [];
    return sanitizeCustomGuidelines(JSON.parse(raw));
  } catch {
    // Corrupt storage: start empty rather than crashing the canvas.
    return [];
  }
}

/** Save the guidelines for one project id. Failures (quota / private mode) are ignored. */
export function saveCustomGuidelines(projectId: string, guides: CustomGuideline[]): void {
  if (!projectId) return;
  try {
    localStorage.setItem(
      getCustomGuidelinesStorageKey(projectId),
      JSON.stringify(sanitizeCustomGuidelines(guides))
    );
  } catch {
    // Quota exceeded or private mode: guidelines stay in memory only.
  }
}
