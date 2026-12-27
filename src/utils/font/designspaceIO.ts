import type { MultiAxisConfigItem, VariableAxisTag } from './variableFont';

export interface DesignspaceSourceEntry {
  filename: string;
  name: string;
  familyName?: string;
  styleName?: string;
  location: Record<string, number>;
  copyLib?: boolean;
  copyInfo?: boolean;
  copyGroups?: boolean;
  copyFeatures?: boolean;
}

export interface DesignspaceInstanceEntry {
  familyName: string;
  styleName: string;
  filename?: string;
  location: Record<string, number>;
}

export interface DesignspaceDocument {
  formatVersion: string;
  axes: MultiAxisConfigItem[];
  sources: DesignspaceSourceEntry[];
  instances: DesignspaceInstanceEntry[];
  warnings: string[];
}

const KNOWN_AXIS_NAMES: Record<VariableAxisTag, string> = {
  wght: 'Weight',
  wdth: 'Width',
  slnt: 'Slant',
  opsz: 'Optical Size',
};

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeFileStem(name: string, fallback: string): string {
  const cleaned = (name || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function formatAxisNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 1000) / 1000;
  return String(rounded);
}

/**
 * Generate a standard OpenType / FontTools `.designspace` v5.0 XML document
 * describing the font's active variation axes, master sources (as `.ufo` references),
 * and named instances.
 */
export function buildDesignspaceXml(options: {
  familyName: string;
  axes: MultiAxisConfigItem[];
  masterSlotLabels?: Array<{ slot: string; name: string; axisTag: VariableAxisTag; value: number }>;
  includeNamedInstances?: boolean;
}): string {
  const familyName = (options.familyName || 'CustomFont').trim();
  const familyStem = safeFileStem(familyName, 'CustomFont');
  const activeAxes = options.axes.filter(
    (a) => a.enabled && Number.isFinite(a.minValue) && Number.isFinite(a.maxValue) && a.minValue < a.maxValue
  );

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<designspace format="5.0">',
    '  <axes>',
  ];

  for (const ax of activeAxes) {
    const label = KNOWN_AXIS_NAMES[ax.tag] ?? ax.tag;
    lines.push(
      `    <axis tag="${escapeXmlAttr(ax.tag)}" name="${escapeXmlAttr(label)}" minimum="${formatAxisNumber(ax.minValue)}" default="${formatAxisNumber(ax.defaultValue)}" maximum="${formatAxisNumber(ax.maxValue)}"/>`
    );
  }
  lines.push('  </axes>');

  // Sources
  lines.push('  <sources>');
  const defaultLocXml = activeAxes
    .map(
      (ax) =>
        `        <dimension name="${escapeXmlAttr(KNOWN_AXIS_NAMES[ax.tag] ?? ax.tag)}" xvalue="${formatAxisNumber(ax.defaultValue)}"/>`
    )
    .join('\n');

  lines.push(
    `    <source filename="${escapeXmlAttr(`${familyStem}-Regular.ufo`)}" name="master.default" familyname="${escapeXmlAttr(familyName)}" stylename="Regular">`,
    '      <lib copy="1"/>',
    '      <info copy="1"/>',
    '      <groups copy="1"/>',
    '      <features copy="1"/>',
    '      <location>',
    ...(defaultLocXml ? [defaultLocXml] : []),
    '      </location>',
    '    </source>'
  );

  const addedMasterKeys = new Set<string>();
  for (const slotEntry of options.masterSlotLabels || []) {
    const axis = activeAxes.find((a) => a.tag === slotEntry.axisTag);
    if (!axis) continue;
    // Skip duplicates of the default master already emitted above
    if (Math.abs(slotEntry.value - axis.defaultValue) < 1e-6) continue;
    const key = `${slotEntry.axisTag}:${slotEntry.value}`;
    if (addedMasterKeys.has(key)) continue;
    addedMasterKeys.add(key);

    const styleStem = safeFileStem(slotEntry.name, slotEntry.slot);
    lines.push(
      `    <source filename="${escapeXmlAttr(`${familyStem}-${styleStem}.ufo`)}" name="master.${escapeXmlAttr(slotEntry.slot)}" familyname="${escapeXmlAttr(familyName)}" stylename="${escapeXmlAttr(slotEntry.name)}">`,
      '      <location>'
    );
    for (const ax of activeAxes) {
      const val = ax.tag === slotEntry.axisTag ? slotEntry.value : ax.defaultValue;
      lines.push(
        `        <dimension name="${escapeXmlAttr(KNOWN_AXIS_NAMES[ax.tag] ?? ax.tag)}" xvalue="${formatAxisNumber(val)}"/>`
      );
    }
    lines.push('      </location>', '    </source>');
  }

  // Emit synthesized extreme sources for enabled axes when no explicit master was provided for that extreme
  for (const ax of activeAxes) {
    const extremes: Array<{ label: string; value: number }> = [];
    if (ax.minValue < ax.defaultValue) {
      extremes.push({
        label: ax.tag === 'wght' ? 'Light' : ax.tag === 'wdth' ? 'Condensed' : ax.tag === 'slnt' ? 'Italic' : 'Caption',
        value: ax.minValue,
      });
    }
    if (ax.maxValue > ax.defaultValue) {
      extremes.push({
        label: ax.tag === 'wght' ? 'Bold' : ax.tag === 'wdth' ? 'Expanded' : ax.tag === 'slnt' ? 'Oblique' : 'Display',
        value: ax.maxValue,
      });
    }
    for (const ext of extremes) {
      const key = `${ax.tag}:${ext.value}`;
      if (addedMasterKeys.has(key)) continue;
      addedMasterKeys.add(key);
      lines.push(
        `    <source filename="${escapeXmlAttr(`${familyStem}-${ext.label}.ufo`)}" name="master.${ax.tag}.${safeFileStem(ext.label, 'ext')}" familyname="${escapeXmlAttr(familyName)}" stylename="${escapeXmlAttr(ext.label)}">`,
        '      <location>'
      );
      for (const a2 of activeAxes) {
        const val = a2.tag === ax.tag ? ext.value : a2.defaultValue;
        lines.push(
          `        <dimension name="${escapeXmlAttr(KNOWN_AXIS_NAMES[a2.tag] ?? a2.tag)}" xvalue="${formatAxisNumber(val)}"/>`
        );
      }
      lines.push('      </location>', '    </source>');
    }
  }
  lines.push('  </sources>');

  // Instances
  if (options.includeNamedInstances !== false) {
    lines.push('  <instances>');
    const emitInstance = (styleName: string, locMap: Record<string, number>) => {
      const fileStem = safeFileStem(styleName, 'Regular');
      lines.push(
        `    <instance familyname="${escapeXmlAttr(familyName)}" stylename="${escapeXmlAttr(styleName)}" filename="instances/${escapeXmlAttr(`${familyStem}-${fileStem}.ufo`)}">`,
        '      <location>'
      );
      for (const ax of activeAxes) {
        const val = locMap[ax.tag] ?? ax.defaultValue;
        lines.push(
          `        <dimension name="${escapeXmlAttr(KNOWN_AXIS_NAMES[ax.tag] ?? ax.tag)}" xvalue="${formatAxisNumber(val)}"/>`
        );
      }
      lines.push('      </location>', '    </instance>');
    };

    emitInstance('Regular', {});
    for (const ax of activeAxes) {
      if (ax.minValue < ax.defaultValue) {
        const lbl = ax.tag === 'wght' ? 'Light' : ax.tag === 'wdth' ? 'Condensed' : ax.tag === 'slnt' ? 'Italic' : 'Caption';
        emitInstance(lbl, { [ax.tag]: ax.minValue });
      }
      if (ax.maxValue > ax.defaultValue) {
        const lbl = ax.tag === 'wght' ? 'Bold' : ax.tag === 'wdth' ? 'Expanded' : ax.tag === 'slnt' ? 'Oblique' : 'Display';
        emitInstance(lbl, { [ax.tag]: ax.maxValue });
      }
    }
    lines.push('  </instances>');
  }

  lines.push('</designspace>');
  return `${lines.join('\n')}\n`;
}

function unescapeXmlEntity(text: string): string {
  return text
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrText)) !== null) {
    attrs[m[1]] = unescapeXmlEntity(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

const MAX_DESIGNSPACE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Safely parse a `.designspace` XML file without executing external entities or DOMParser quirks.
 * Extracts supported axes (`wght`, `wdth`, `slnt`, `opsz`), sources, and instances.
 */
export function parseDesignspaceXml(xmlText: string): DesignspaceDocument {
  if (typeof xmlText !== 'string' || xmlText.length === 0) {
    throw new Error('空の .designspace ファイルです。');
  }
  if (xmlText.length > MAX_DESIGNSPACE_BYTES) {
    throw new Error('.designspace ファイルが大きすぎます（上限 2MB）。');
  }
  // Reject DOCTYPE / ENTITY declarations to avoid XXE-style payloads
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xmlText)) {
    throw new Error('セキュリティ保護のため DOCTYPE / ENTITY 宣言を含むファイルは読み込めません。');
  }

  // Strip XML comments so commented-out elements are never parsed as active definitions
  const cleanedXml = xmlText.replace(/<!--[\s\S]*?-->/g, '');

  const rootMatch = /<designspace\b([^>]*)>/i.exec(cleanedXml);
  if (!rootMatch) {
    throw new Error('有効な <designspace> ルート要素が見つかりません。');
  }
  const rootAttrs = parseAttributes(rootMatch[1]);
  const formatVersion = rootAttrs.format || '5.0';
  const warnings: string[] = [];

  const supportedTags = new Set<VariableAxisTag>(['wght', 'wdth', 'slnt', 'opsz']);
  const axisNameToTag = new Map<string, VariableAxisTag>();
  const parsedAxes: MultiAxisConfigItem[] = [];
  const seenAxisTags = new Set<VariableAxisTag>();

  const parseStrictNumber = (raw: string | undefined): number => {
    if (typeof raw !== 'string' || raw.trim() === '') return NaN;
    return Number(raw.trim());
  };

  const axisRegex = /<axis\b([^>]*)\/?\s*>/gi;
  let am: RegExpExecArray | null;
  while ((am = axisRegex.exec(cleanedXml)) !== null) {
    const attrs = parseAttributes(am[1]);
    const tag = (attrs.tag || '').trim() as VariableAxisTag;
    const name = (attrs.name || tag).trim();
    const minValue = parseStrictNumber(attrs.minimum);
    const defaultValue = parseStrictNumber(attrs.default);
    const maxValue = parseStrictNumber(attrs.maximum);

    if (!supportedTags.has(tag)) {
      warnings.push(`未対応の軸タグ「${tag || name}」をスキップしました（対応: wght / wdth / slnt / opsz）。`);
      continue;
    }
    if (!Number.isFinite(minValue) || !Number.isFinite(defaultValue) || !Number.isFinite(maxValue)) {
      warnings.push(`軸「${tag}」の数値範囲が無効なためスキップしました。`);
      continue;
    }
    if (minValue >= maxValue) {
      warnings.push(`軸「${tag}」は minimum < maximum を満たさないためスキップしました。`);
      continue;
    }
    if (seenAxisTags.has(tag)) continue;
    seenAxisTags.add(tag);
    axisNameToTag.set(name.toLowerCase(), tag);
    axisNameToTag.set(tag.toLowerCase(), tag);
    parsedAxes.push({
      tag,
      enabled: true,
      minValue,
      defaultValue: Math.max(minValue, Math.min(maxValue, defaultValue)),
      maxValue,
      ...(tag === 'wght' ? { weightDelta: 65 } : {}),
    });
  }

  // Merge in disabled defaults for any missing supported axis so UI keeps all 4 slots consistent
  const defaultsByTag: Record<VariableAxisTag, MultiAxisConfigItem> = {
    wght: { tag: 'wght', enabled: false, minValue: 300, defaultValue: 400, maxValue: 700, weightDelta: 65 },
    wdth: { tag: 'wdth', enabled: false, minValue: 75, defaultValue: 100, maxValue: 125 },
    slnt: { tag: 'slnt', enabled: false, minValue: -12, defaultValue: 0, maxValue: 0 },
    opsz: { tag: 'opsz', enabled: false, minValue: 8, defaultValue: 14, maxValue: 36 },
  };
  const finalAxes: MultiAxisConfigItem[] = (['wght', 'wdth', 'slnt', 'opsz'] as VariableAxisTag[]).map(
    (tag) => parsedAxes.find((a) => a.tag === tag) ?? defaultsByTag[tag]
  );

  const parseLocation = (body: string): Record<string, number> => {
    const loc: Record<string, number> = {};
    const dimRe = /<dimension\b([^>]*)\/?\s*>/gi;
    let dm: RegExpExecArray | null;
    while ((dm = dimRe.exec(body)) !== null) {
      const da = parseAttributes(dm[1]);
      const dimName = (da.name || '').trim();
      const val = Number(da.xvalue);
      if (!dimName || !Number.isFinite(val)) continue;
      const mappedTag = axisNameToTag.get(dimName.toLowerCase()) ?? dimName;
      loc[mappedTag] = val;
    }
    return loc;
  };

  const sources: DesignspaceSourceEntry[] = [];
  const srcRegex = /<source\b([^>]*?)(?:\/>|>([\s\S]*?)<\/source>)/gi;
  let sm: RegExpExecArray | null;
  while ((sm = srcRegex.exec(cleanedXml)) !== null) {
    const sa = parseAttributes(sm[1]);
    const body = sm[2] || '';
    sources.push({
      filename: sa.filename || '',
      name: sa.name || sa.filename || 'source',
      familyName: sa.familyname,
      styleName: sa.stylename,
      location: parseLocation(body),
      copyLib: /<lib\b[^>]*copy\s*=\s*["']1["']/i.test(body),
      copyInfo: /<info\b[^>]*copy\s*=\s*["']1["']/i.test(body),
      copyGroups: /<groups\b[^>]*copy\s*=\s*["']1["']/i.test(body),
      copyFeatures: /<features\b[^>]*copy\s*=\s*["']1["']/i.test(body),
    });
  }

  const instances: DesignspaceInstanceEntry[] = [];
  const instRegex = /<instance\b([^>]*?)(?:\/>|>([\s\S]*?)<\/instance>)/gi;
  let im: RegExpExecArray | null;
  while ((im = instRegex.exec(cleanedXml)) !== null) {
    const ia = parseAttributes(im[1]);
    instances.push({
      familyName: ia.familyname || '',
      styleName: ia.stylename || 'Regular',
      filename: ia.filename,
      location: parseLocation(im[2] || ''),
    });
  }

  if (parsedAxes.length === 0) {
    warnings.push('有効なバリエーション軸が見つかりませんでした。');
  }

  return {
    formatVersion,
    axes: finalAxes,
    sources,
    instances,
    warnings,
  };
}
