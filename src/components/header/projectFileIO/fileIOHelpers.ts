import type {
  FontMetadata,
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  OpenTypeFeaturesConfig,
} from '../../../types';
import { createDefaultOpenTypeFeatures } from '../../../utils/font/projectDefaults';
import type { FontImportReport } from '../../../utils/font/io';
import type { PendingFontImportSummary } from '../ImportFontConfirmModal';
import type { PendingProjectLoadSummary } from '../LoadProjectConfirmModal';
import type { PendingTtcSelection } from '../TtcFacePickerModal';

export type NotifyFn = (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;

export interface PendingFontImportData {
  summary: PendingFontImportSummary;
  metadata: Partial<FontMetadata>;
  glyphs: Record<number, GlyphData>;
  ivsVariants?: Record<string, IvsGlyphVariant>;
  internalGlyphs?: Record<string, GlyphData>;
  kerning?: Record<string, number>;
  openTypeFeatures?: OpenTypeFeaturesConfig;
  report?: FontImportReport;
}

export interface PendingProjectLoadData {
  summary: PendingProjectLoadSummary;
  project: FontProject;
  rawJson: unknown;
  removed: boolean;
  removedNotice: string | null;
}

export interface PendingTtcData {
  file: File;
  selection: PendingTtcSelection;
}

/**
 * Notice for font data that loadFontFromFile could not carry over
 * (Unicode-less glyphs, duplicate Unicodes, kerning). Returns null
 * when nothing was dropped.
 */
export function formatFontImportDroppedNotice(report?: FontImportReport): string | null {
  if (!report) return null;
  const parts: string[] = [];
  if (report.noUnicodeGlyphs > 0) {
    parts.push(`Unicodeを持たないグリフ${report.noUnicodeGlyphs}件を除外しました`);
  }
  if (report.duplicateUnicodes > 0) {
    parts.push(`重複するUnicodeのグリフ${report.duplicateUnicodes}件を除外しました（先に読み込んだものを採用）`);
  }
  if (report.kerningPairsSkipped > 0) {
    parts.push(`カーニング${report.kerningPairsSkipped}件は読み込まれませんでした`);
  } else if (report.kerningTablesPresent && (report.kerningPairsImported ?? 0) === 0) {
    parts.push('カーニングは読み込まれませんでした');
  }
  if (parts.length === 0) return null;
  return `${parts.join('。')}。`;
}

/**
 * Merge incoming OpenType features (vertical substitutions, ligatures,
 * custom kerning pairs, palt/vpal) into the existing project configuration.
 */
export function mergeOpenTypeFeatures(
  prevConfig: OpenTypeFeaturesConfig | undefined,
  incoming: OpenTypeFeaturesConfig | undefined,
  preferIncoming: boolean
): OpenTypeFeaturesConfig | undefined {
  if (!incoming) return prevConfig;
  const base = prevConfig ?? createDefaultOpenTypeFeatures();
  const prevVertSubs = base.verticalWriting?.substitutions || [];
  const incVertSubs = incoming.verticalWriting?.substitutions || [];
  const nextVertMap = new Map<number, (typeof prevVertSubs)[number]>();
  for (const s of prevVertSubs) nextVertMap.set(s.sourceUnicode, s);
  for (const s of incVertSubs) {
    if (preferIncoming || !nextVertMap.has(s.sourceUnicode)) {
      nextVertMap.set(s.sourceUnicode, s);
    }
  }

  const prevLigs = base.ligatures || [];
  const incLigs = incoming.ligatures || [];
  const nextLigMap = new Map<string, (typeof prevLigs)[number]>();
  for (const l of prevLigs) nextLigMap.set(`${l.type}:${l.inputChars.join('\u0000')}`, l);
  for (const l of incLigs) {
    const key = `${l.type}:${l.inputChars.join('\u0000')}`;
    if (preferIncoming || !nextLigMap.has(key)) {
      nextLigMap.set(key, l);
    }
  }

  const prevCustomKern = base.customKerningPairs || [];
  const incCustomKern = incoming.customKerningPairs || [];
  const nextCustomKernMap = new Map<string, (typeof prevCustomKern)[number]>();
  for (const p of prevCustomKern) nextCustomKernMap.set(`${p.firstUnicode}_${p.secondUnicode}`, p);
  for (const p of incCustomKern) {
    const key = `${p.firstUnicode}_${p.secondUnicode}`;
    if (preferIncoming || !nextCustomKernMap.has(key)) {
      nextCustomKernMap.set(key, p);
    }
  }

  const prevPalt = base.palt;
  const incPalt = incoming.palt;
  const nextPalt = incPalt
    ? (() => {
        const paltMap = new Map<number, (typeof incPalt.paltList)[number]>();
        for (const item of prevPalt?.paltList ?? []) paltMap.set(item.unicode, item);
        for (const item of incPalt.paltList ?? []) {
          if (preferIncoming || !paltMap.has(item.unicode)) {
            paltMap.set(item.unicode, item);
          }
        }
        const vpalMap = new Map<number, (typeof incPalt.vpalList)[number]>();
        for (const item of prevPalt?.vpalList ?? []) vpalMap.set(item.unicode, item);
        for (const item of incPalt.vpalList ?? []) {
          if (preferIncoming || !vpalMap.has(item.unicode)) {
            vpalMap.set(item.unicode, item);
          }
        }
        return {
          ...(prevPalt ?? incPalt),
          ...(preferIncoming ? incPalt : {}),
          enabled: Boolean(prevPalt?.enabled || incPalt.enabled),
          autoDerivePalt: Boolean(prevPalt?.autoDerivePalt || incPalt.autoDerivePalt),
          autoDeriveVpal: Boolean(prevPalt?.autoDeriveVpal || incPalt.autoDeriveVpal),
          paltList: Array.from(paltMap.values()),
          vpalList: Array.from(vpalMap.values()),
        };
      })()
    : prevPalt;

  return {
    ...base,
    enabled: base.enabled || incoming.enabled,
    verticalWriting: {
      ...base.verticalWriting,
      enabled: base.verticalWriting?.enabled || incoming.verticalWriting?.enabled || false,
      substitutions: Array.from(nextVertMap.values()),
    },
    ligatures: Array.from(nextLigMap.values()),
    customKerningPairs: Array.from(nextCustomKernMap.values()),
    ...(nextPalt !== undefined ? { palt: nextPalt } : {}),
  };
}
