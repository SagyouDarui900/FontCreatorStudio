import { FontProject } from '../../types';
import { isAsymmetricOrPunctuationGlyph } from './constants';
import { buildEffectiveKerningByCodePair } from '../kerningPairs';

export interface FeaDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface FeaGlyphRef {
  token: string;
  unicode?: number;
  internalGlyphId?: string;
}

export interface FeaSingleSubRule {
  featureTag: string;
  sub: FeaGlyphRef;
  by: FeaGlyphRef;
}

export interface FeaLigatureSubRule {
  featureTag: string;
  inputs: FeaGlyphRef[];
  by: FeaGlyphRef;
}

export interface FeaPairPosRule {
  featureTag: string;
  left: FeaGlyphRef[];
  right: FeaGlyphRef[];
  xAdvance: number;
}

export interface FeaSinglePosRule {
  featureTag: string;
  target: FeaGlyphRef;
  xPlacement?: number;
  yPlacement?: number;
  xAdvance?: number;
  yAdvance?: number;
}

export interface FeaMarkAttachRule {
  featureTag: 'mark' | 'mkmk';
  baseOrPrevMark: FeaGlyphRef;
  mark: FeaGlyphRef;
  baseAnchor: { x: number; y: number };
  markAnchor: { x: number; y: number };
  anchorClass: string;
}

export interface ParsedFeaResult {
  ok: boolean;
  diagnostics: FeaDiagnostic[];
  languageSystems: Array<{ script: string; language: string }>;
  features: string[];
  classes: Record<string, string[]>;
  singleSubs: FeaSingleSubRule[];
  ligatureSubs: FeaLigatureSubRule[];
  pairPos: FeaPairPosRule[];
  singlePos: FeaSinglePosRule[];
  markRules: FeaMarkAttachRule[];
}

export function formatBareGlyphNameForFea(unicode: number): string {
  if (unicode >= 0x41 && unicode <= 0x5a) return String.fromCharCode(unicode);
  if (unicode >= 0x61 && unicode <= 0x7a) return String.fromCharCode(unicode);
  if (unicode >= 0x30 && unicode <= 0x39) {
    const digits = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    return digits[unicode - 0x30];
  }
  if (unicode === 0x20) return 'space';
  const hex = unicode.toString(16).toUpperCase().padStart(4, '0');
  return unicode <= 0xffff ? `uni${hex}` : `u${hex}`;
}

const ASCII_GLYPH_NAME_TO_UNICODE: Record<string, number> = {
  space: 0x20,
  exclam: 0x21,
  quotedbl: 0x22,
  numbersign: 0x23,
  dollar: 0x24,
  percent: 0x25,
  ampersand: 0x26,
  quotesingle: 0x27,
  parenleft: 0x28,
  parenright: 0x29,
  asterisk: 0x2a,
  plus: 0x2b,
  comma: 0x2c,
  hyphen: 0x2d,
  period: 0x2e,
  slash: 0x2f,
  zero: 0x30,
  one: 0x31,
  two: 0x32,
  three: 0x33,
  four: 0x34,
  five: 0x35,
  six: 0x36,
  seven: 0x37,
  eight: 0x38,
  nine: 0x39,
  colon: 0x3a,
  semicolon: 0x3b,
  less: 0x3c,
  equal: 0x3d,
  greater: 0x3e,
  question: 0x3f,
  at: 0x40,
  bracketleft: 0x5b,
  backslash: 0x5c,
  bracketright: 0x5d,
  underscore: 0x5f,
  braceleft: 0x7b,
  bar: 0x7c,
  braceright: 0x7d,
  asciitilde: 0x7e,
};

export function generateFeaFromOpenTypeConfig(project: FontProject): string {
  const lines: string[] = [
    '# Adobe OpenType Feature File (.fea)',
    `# Project: ${project.metadata?.familyName || 'CustomFont'} (${project.metadata?.styleName || 'Regular'})`,
    '',
    'languagesystem DFLT dflt;',
    'languagesystem hani dflt;',
    'languagesystem kana dflt;',
    'languagesystem latn dflt;',
    '',
  ];

  const cfg = project.openTypeFeatures;
  const internalGlyphs = project.internalGlyphs || {};

  // Vertical Writing ('vert')
  if (cfg?.verticalWriting?.enabled) {
    const subs = (cfg.verticalWriting.substitutions || []).filter((s) => s.enabled);
    if (subs.length > 0) {
      lines.push('feature vert {');
      for (const s of subs) {
        const src = formatBareGlyphNameForFea(s.sourceUnicode);
        const dst = s.vertInternalGlyphId
          ? (internalGlyphs[s.vertInternalGlyphId]?.name || s.vertInternalGlyphId)
          : formatBareGlyphNameForFea(s.vertUnicode);
        lines.push(`  sub ${src} by ${dst}; # vert substitution`);
      }
      lines.push('} vert;', '');
    }
  }

  // Ligatures / Compositions ('liga', 'dlig', 'rlig', 'ccmp')
  const ligGroups = new Map<'liga' | 'dlig' | 'rlig' | 'ccmp', NonNullable<typeof cfg>['ligatures']>();
  for (const lig of cfg?.ligatures || []) {
    if (!lig.enabled || lig.inputChars.length < 2) continue;
    const list = ligGroups.get(lig.type) ?? [];
    list.push(lig);
    ligGroups.set(lig.type, list);
  }
  for (const [tag, list] of ligGroups.entries()) {
    lines.push(`feature ${tag} {`);
    for (const lig of list) {
      const inputs = lig.inputChars
        .map((ch) => formatBareGlyphNameForFea(ch.codePointAt(0) ?? 0x20))
        .join(' ');
      const dst = lig.substituteInternalGlyphId
        ? (internalGlyphs[lig.substituteInternalGlyphId]?.name || lig.substituteInternalGlyphId)
        : formatBareGlyphNameForFea(lig.substituteUnicode);
      lines.push(`  sub ${inputs} by ${dst}; # ${lig.name}`);
    }
    lines.push(`} ${tag};`, '');
  }

  // Stylistic sets ('ss01'..'ss20', 'hkna', 'vkna')
  const ssByTag = new Map<string, NonNullable<NonNullable<typeof cfg>['stylisticSets']>>();
  for (const ss of cfg?.stylisticSets || []) {
    if (!ss.enabled) continue;
    const list = ssByTag.get(ss.tag) ?? [];
    list.push(ss);
    ssByTag.set(ss.tag, list);
  }
  for (const [tag, list] of Array.from(ssByTag.entries()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    lines.push(`feature ${tag} {`);
    for (const ss of list) {
      const src = formatBareGlyphNameForFea(ss.sourceUnicode);
      const dst = ss.substituteInternalGlyphId
        ? (internalGlyphs[ss.substituteInternalGlyphId]?.name || ss.substituteInternalGlyphId)
        : formatBareGlyphNameForFea(ss.substituteUnicode);
      lines.push(`  sub ${src} by ${dst}; # ${ss.name}`);
    }
    lines.push(`} ${tag};`, '');
  }

  // Proportional metrics ('palt' / 'pkna')
  if (cfg?.palt?.enabled && (cfg.palt.paltList || []).some((p) => p.enabled)) {
    const activePalt = cfg.palt.paltList.filter((p) => p.enabled);
    const paltNonKana = activePalt.filter(
      (p) => !(p.unicode >= 0x3041 && p.unicode <= 0x30ff)
    );
    const pknaKana = activePalt.filter(
      (p) => p.unicode >= 0x3041 && p.unicode <= 0x30ff
    );
    if (paltNonKana.length > 0) {
      lines.push('feature palt {');
      for (const p of paltNonKana.slice(0, 120)) {
        const delta = Math.round(p.proportionalAdvance - p.originalAdvance);
        if (delta !== 0) {
          lines.push(`  pos ${formatBareGlyphNameForFea(p.unicode)} <0 0 ${delta} 0>;`);
        }
      }
      lines.push('} palt;', '');
    }
    if (pknaKana.length > 0) {
      lines.push('feature pkna {');
      for (const p of pknaKana.slice(0, 120)) {
        const delta = Math.round(p.proportionalAdvance - p.originalAdvance);
        if (delta !== 0) {
          lines.push(`  pos ${formatBareGlyphNameForFea(p.unicode)} <0 0 ${delta} 0>;`);
        }
      }
      lines.push('} pkna;', '');
    }
  }

  // Kerning ('kern')
  const kernMap = buildEffectiveKerningByCodePair(
    project.kerning,
    cfg?.customKerningPairs,
    cfg?.enabled !== false,
    project.kerningGroups,
    project.kerningClassPairs
  );
  if (kernMap.size > 0) {
    lines.push('feature kern {');
    let written = 0;
    for (const [key, amount] of kernMap.entries()) {
      if (written >= 200) {
        lines.push(`  # ... 他 ${kernMap.size - written} 件のカーニングペア`);
        break;
      }
      const [lStr, rStr] = key.split(':');
      const l = Number(lStr);
      const r = Number(rStr);
      const val = Math.round(amount);
      if (Number.isInteger(l) && Number.isInteger(r) && val !== 0) {
        lines.push(
          `  pos ${formatBareGlyphNameForFea(l)} ${formatBareGlyphNameForFea(r)} ${val};`
        );
        written++;
      }
    }
    lines.push('} kern;', '');
  }

  // Mark positioning ('mark') from glyph anchors
  const upm = project.metadata?.unitsPerEm || 1000;
  const baselineY =
    typeof project.metadata?.ascender === 'number' && project.metadata.ascender > 0
      ? project.metadata.ascender
      : Math.round(upm * 0.8);
  const baseAnchorGlyphs = Object.values(project.glyphs || {}).filter((g) =>
    (g.anchors || []).some((a) => !a.role || a.role === 'base')
  );
  const markAnchorGlyphs = Object.values(project.glyphs || {}).filter((g) =>
    (g.anchors || []).some((a) => a.role && a.role !== 'base')
  );

  if (baseAnchorGlyphs.length > 0 && markAnchorGlyphs.length > 0) {
    lines.push('feature mark {');
    for (const mg of markAnchorGlyphs) {
      for (const ma of mg.anchors || []) {
        if (!ma.role || ma.role === 'base') continue;
        const fx = Math.round(ma.x);
        const fy = Math.round(baselineY - ma.y);
        lines.push(
          `  markClass ${formatBareGlyphNameForFea(mg.unicode)} <anchor ${fx} ${fy}> @MC_${ma.name};`
        );
      }
    }
    for (const bg of baseAnchorGlyphs) {
      for (const ba of bg.anchors || []) {
        if (ba.role && ba.role !== 'base') continue;
        const fx = Math.round(ba.x);
        const fy = Math.round(baselineY - ba.y);
        lines.push(
          `  pos base ${formatBareGlyphNameForFea(bg.unicode)} <anchor ${fx} ${fy}> mark @MC_${ba.name};`
        );
      }
    }
    lines.push('} mark;', '');
  }

  if (lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

function buildGlyphResolver(project: FontProject) {
  const byName = new Map<string, FeaGlyphRef>();
  const byChar = new Map<string, FeaGlyphRef>();
  const validUnicodes = new Set<number>();

  for (const g of Object.values(project.glyphs || {})) {
    if (!g) continue;
    validUnicodes.add(g.unicode);
    const bare = formatBareGlyphNameForFea(g.unicode);
    const ref: FeaGlyphRef = { token: g.name || bare, unicode: g.unicode };
    byName.set(bare, ref);
    if (g.name) byName.set(g.name, ref);
    const hex4 = g.unicode.toString(16).toUpperCase().padStart(4, '0');
    byName.set(`uni${hex4}`, ref);
    byName.set(`u${hex4}`, ref);
    if (g.char) {
      byChar.set(g.char, ref);
    }
  }

  for (const [id, ig] of Object.entries(project.internalGlyphs || {})) {
    if (!ig) continue;
    const ref: FeaGlyphRef = { token: ig.name || id, internalGlyphId: id };
    byName.set(id, ref);
    if (ig.name) byName.set(ig.name, ref);
  }

  const resolveToken = (rawToken: string): FeaGlyphRef | null => {
    const token = rawToken.trim().replace(/^['"]|['"]$/g, '');
    if (!token) return null;

    const named = byName.get(token);
    if (named) return named;

    const chRef = byChar.get(token);
    if (chRef) return chRef;

    if (token in ASCII_GLYPH_NAME_TO_UNICODE) {
      const cp = ASCII_GLYPH_NAME_TO_UNICODE[token];
      return { token, unicode: cp };
    }

    const uniMatch = token.match(/^(?:uni|U\+|\\u?)([0-9A-Fa-f]{4,6})$/);
    if (uniMatch) {
      const cp = parseInt(uniMatch[1], 16);
      if (Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff) {
        return { token, unicode: cp };
      }
    }

    if (token.length === 1) {
      const cp = token.codePointAt(0);
      if (cp !== undefined) return { token, unicode: cp };
    }

    const chars = Array.from(token);
    if (chars.length === 1) {
      const cp = chars[0].codePointAt(0);
      if (cp !== undefined) return { token, unicode: cp };
    }

    return null;
  };

  return { resolveToken, validUnicodes };
}

type FeaToken = { value: string; line: number; col: number };
const MAX_CLASS_EXPANSION_SIZE = 4096;

export function parseAndValidateFea(source: string, project: FontProject): ParsedFeaResult {
  const diagnostics: FeaDiagnostic[] = [];
  const languageSystems: Array<{ script: string; language: string }> = [];
  const classes: Record<string, string[]> = {};
  const classMarkAnchors = new Map<
    string,
    Array<{ mark: FeaGlyphRef; anchor: { x: number; y: number } }>
  >();
  const singleSubs: FeaSingleSubRule[] = [];
  const ligatureSubs: FeaLigatureSubRule[] = [];
  const pairPos: FeaPairPosRule[] = [];
  const singlePos: FeaSinglePosRule[] = [];
  const markRules: FeaMarkAttachRule[] = [];
  const featuresSet = new Set<string>();
  const namedLookups = new Map<string, FeaToken[][]>();

  const { resolveToken } = buildGlyphResolver(project);

  // Strip comments and split into lines tracking line numbers
  const rawLines = source.split(/\r?\n/);
  const tokens: Array<{ value: string; line: number; col: number }> = [];

  for (let li = 0; li < rawLines.length; li++) {
    const lineStr = rawLines[li];
    const hashIdx = lineStr.indexOf('#');
    const clean = hashIdx >= 0 ? lineStr.slice(0, hashIdx) : lineStr;
    let i = 0;
    while (i < clean.length) {
      const ch = clean[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      const col = i + 1;
      if (ch === '{' || ch === '}' || ch === ';' || ch === '[' || ch === ']' || ch === '=' || ch === '<' || ch === '>') {
        tokens.push({ value: ch, line: li + 1, col });
        i++;
        continue;
      }
      let j = i;
      while (
        j < clean.length &&
        !/[\s{};\[\]=<>]/.test(clean[j])
      ) {
        j++;
      }
      tokens.push({ value: clean.slice(i, j), line: li + 1, col });
      i = j;
    }
  }

  const expandTokenOrClass = (
    tok: string,
    line: number,
    col: number,
    visited = new Set<string>(),
    budget = { count: 0, steps: 0, truncated: false }
  ): FeaGlyphRef[] => {
    if (budget.truncated || budget.count >= MAX_CLASS_EXPANSION_SIZE || budget.steps >= MAX_CLASS_EXPANSION_SIZE * 2) {
      if (!budget.truncated) {
        budget.truncated = true;
        diagnostics.push({
          line,
          column: col,
          severity: 'error',
          message: `クラス展開の要素数が上限 (${MAX_CLASS_EXPANSION_SIZE}) を超えました`,
        });
      }
      return [];
    }
    budget.steps++;
    if (tok.startsWith('@')) {
      const members = classes[tok];
      if (!members) {
        diagnostics.push({
          line,
          column: col,
          severity: 'error',
          message: `未定義のクラス名 ${tok} が参照されています`,
        });
        return [];
      }
      if (visited.has(tok)) return [];
      visited.add(tok);
      const out: FeaGlyphRef[] = [];
      for (const m of members) {
        out.push(...expandTokenOrClass(m, line, col, visited, budget));
        if (budget.truncated || budget.count >= MAX_CLASS_EXPANSION_SIZE) break;
      }
      visited.delete(tok);
      return out;
    }
    const resolved = resolveToken(tok);
    if (!resolved) {
      diagnostics.push({
        line,
        column: col,
        severity: 'warning',
        message: `不明なグリフ識別子「${tok}」はスキップされます`,
      });
      return [];
    }
    budget.count++;
    return [resolved];
  };

  let idx = 0;

  const readUntilSemicolon = (): Array<{ value: string; line: number; col: number }> => {
    const stmt: Array<{ value: string; line: number; col: number }> = [];
    while (idx < tokens.length && tokens[idx].value !== ';' && tokens[idx].value !== '}') {
      stmt.push(tokens[idx]);
      idx++;
    }
    if (idx < tokens.length && tokens[idx].value === ';') {
      idx++;
    } else if (stmt.length > 0) {
      diagnostics.push({
        line: stmt[stmt.length - 1].line,
        column: stmt[stmt.length - 1].col,
        severity: 'error',
        message: '文末のセミコロン (;) が不足しています',
      });
    }
    return stmt;
  };

  const processStatement = (
    stmt: FeaToken[],
    currentFeature: string | null,
    activeLookups = new Set<string>()
  ) => {
    if (stmt.length === 0) return;
    const head = stmt[0];
    const kw = head.value;

    // @class = [a b c];
    if (kw.startsWith('@') && stmt[1]?.value === '=') {
      const openIdx = stmt.findIndex((t) => t.value === '[');
      const closeIdx = stmt.findIndex((t) => t.value === ']');
      if (openIdx < 0 || closeIdx < openIdx) {
        diagnostics.push({
          line: head.line,
          column: head.col,
          severity: 'error',
          message: `クラス定義 ${kw} は [ ... ] で囲む必要があります`,
        });
        return;
      }
      classes[kw] = stmt.slice(openIdx + 1, closeIdx).map((t) => t.value);
      return;
    }

    if (kw === 'languagesystem') {
      if (stmt.length < 3) {
        diagnostics.push({
          line: head.line,
          column: head.col,
          severity: 'error',
          message: 'languagesystem には script と language の指定が必要です',
        });
        return;
      }
      languageSystems.push({ script: stmt[1].value, language: stmt[2].value });
      return;
    }

    if (kw === 'script' || kw === 'language' || kw === 'lookupflag' || kw === 'featureNames') {
      return;
    }

    if (kw === 'lookup' && stmt.length >= 2) {
      if (!currentFeature) {
        diagnostics.push({
          line: head.line,
          column: head.col,
          severity: 'warning',
          message: `feature ブロック外の lookup 参照「${stmt[1].value}」は無視されました`,
        });
        return;
      }
      const targetName = stmt[1].value;
      if (activeLookups.has(targetName)) {
        diagnostics.push({
          line: head.line,
          column: head.col,
          severity: 'error',
          message: `lookup「${targetName}」の循環参照が検出されました`,
        });
        return;
      }
      const body = namedLookups.get(targetName);
      if (!body) {
        diagnostics.push({
          line: head.line,
          column: head.col,
          severity: 'warning',
          message: `参照された lookup「${targetName}」が定義されていません`,
        });
        return;
      }
      activeLookups.add(targetName);
      for (const s of body) {
        processStatement(s, currentFeature, activeLookups);
      }
      activeLookups.delete(targetName);
      return;
    }

    // markClass <glyph> <anchor x y> @MC_name;
    if (kw === 'markClass') {
      const anchorIdx = stmt.findIndex((t) => t.value === 'anchor');
      const classTok = stmt[stmt.length - 1];
      if (anchorIdx < 2 || anchorIdx + 2 >= stmt.length || !classTok.value.startsWith('@')) {
        diagnostics.push({
          line: head.line,
          column: head.col,
          severity: 'error',
          message: 'markClass 構文が不正です（例: markClass uni3099 <anchor 120 740> @MC_dakuten;）',
        });
        return;
      }
      const x = Number(stmt[anchorIdx + 1].value);
      const y = Number(stmt[anchorIdx + 2].value);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        diagnostics.push({
          line: stmt[anchorIdx].line,
          column: stmt[anchorIdx].col,
          severity: 'error',
          message: 'markClass の anchor 座標が数値ではありません',
        });
        return;
      }
      const markGlyphs = expandTokenOrClass(stmt[1].value, stmt[1].line, stmt[1].col);
      const list = classMarkAnchors.get(classTok.value) ?? [];
      for (const mg of markGlyphs) {
        list.push({ mark: mg, anchor: { x: Math.round(x), y: Math.round(y) } });
      }
      classMarkAnchors.set(classTok.value, list);
      return;
    }

    if (!currentFeature) {
      diagnostics.push({
        line: head.line,
        column: head.col,
        severity: 'warning',
        message: `feature ブロック外の命令「${kw}」は無視されました`,
      });
      return;
    }

    // sub / substitute
    if (kw === 'sub' || kw === 'substitute') {
      const byIdx = stmt.findIndex((t) => t.value === 'by');
      if (byIdx < 2 || byIdx >= stmt.length - 1) {
        diagnostics.push({
          line: head.line,
          column: head.col,
          severity: 'error',
          message: 'sub 文には "by" と置換後グリフの指定が必要です',
        });
        return;
      }
      const lhsTokens = stmt.slice(1, byIdx).filter((t) => t.value !== '[' && t.value !== ']');
      const rhsTokens = stmt.slice(byIdx + 1).filter((t) => t.value !== '[' && t.value !== ']');
      if (rhsTokens.length !== 1) {
        diagnostics.push({
          line: head.line,
          column: head.col,
          severity: 'error',
          message: 'by の右辺は1つのグリフ（または単一クラス）にしてください',
        });
        return;
      }
      const rhsList = expandTokenOrClass(rhsTokens[0].value, rhsTokens[0].line, rhsTokens[0].col);
      if (rhsList.length === 0) return;

      if (lhsTokens.length === 1) {
        const lhsList = expandTokenOrClass(lhsTokens[0].value, lhsTokens[0].line, lhsTokens[0].col);
        for (let i = 0; i < lhsList.length; i++) {
          const targetBy = rhsList[i] ?? rhsList[0];
          singleSubs.push({ featureTag: currentFeature, sub: lhsList[i], by: targetBy });
        }
      } else {
        // Multi-glyph input => Ligature substitution
        const inputRefs: FeaGlyphRef[] = [];
        let ok = true;
        for (const lt of lhsTokens) {
          const expanded = expandTokenOrClass(lt.value, lt.line, lt.col);
          if (expanded.length === 0) {
            ok = false;
            break;
          }
          inputRefs.push(expanded[0]);
        }
        if (ok && inputRefs.length >= 2) {
          ligatureSubs.push({ featureTag: currentFeature, inputs: inputRefs, by: rhsList[0] });
        }
      }
      return;
    }

    // pos / position
    if (kw === 'pos' || kw === 'position') {
      // pos base / pos mark
      if (stmt[1]?.value === 'base' || stmt[1]?.value === 'mark') {
        const attachKind: 'mark' | 'mkmk' = stmt[1].value === 'mark' ? 'mkmk' : 'mark';
        const baseTok = stmt[2];
        const anchorIdx = stmt.findIndex((t) => t.value === 'anchor');
        const markKwIdx = stmt.findIndex((t, idx2) => idx2 > 2 && t.value === 'mark');
        if (!baseTok || anchorIdx < 0 || markKwIdx < 0 || markKwIdx + 1 >= stmt.length) {
          diagnostics.push({
            line: head.line,
            column: head.col,
            severity: 'error',
            message: 'pos base / pos mark の構文が不正です',
          });
          return;
        }
        const ax = Number(stmt[anchorIdx + 1].value);
        const ay = Number(stmt[anchorIdx + 2].value);
        const markClassName = stmt[markKwIdx + 1].value;
        const markEntries = classMarkAnchors.get(markClassName) || [];
        const bases = expandTokenOrClass(baseTok.value, baseTok.line, baseTok.col);
        for (const b of bases) {
          for (const m of markEntries) {
            markRules.push({
              featureTag: attachKind,
              baseOrPrevMark: b,
              mark: m.mark,
              baseAnchor: { x: Math.round(ax), y: Math.round(ay) },
              markAnchor: m.anchor,
              anchorClass: markClassName.replace(/^@MC_?/, ''),
            });
          }
        }
        return;
      }

      // pos glyph <xP yP xA yA>;
      const ltIdx = stmt.findIndex((t) => t.value === '<');
      const gtIdx = stmt.findIndex((t) => t.value === '>');
      if (ltIdx === 2 && gtIdx > ltIdx + 4) {
        const vals = stmt.slice(ltIdx + 1, gtIdx).map((t) => Number(t.value));
        if (vals.length >= 4 && vals.every((v) => Number.isFinite(v))) {
          const targets = expandTokenOrClass(stmt[1].value, stmt[1].line, stmt[1].col);
          for (const tgt of targets) {
            singlePos.push({
              featureTag: currentFeature,
              target: tgt,
              xPlacement: Math.round(vals[0]),
              yPlacement: Math.round(vals[1]),
              xAdvance: Math.round(vals[2]),
              yAdvance: Math.round(vals[3]),
            });
          }
          return;
        }
      }

      // pos g1 g2 val;
      if (stmt.length === 4) {
        const val = Number(stmt[3].value);
        if (!Number.isFinite(val)) {
          diagnostics.push({
            line: stmt[3].line,
            column: stmt[3].col,
            severity: 'error',
            message: `位置調整値「${stmt[3].value}」が数値ではありません`,
          });
          return;
        }
        const left = expandTokenOrClass(stmt[1].value, stmt[1].line, stmt[1].col);
        const right = expandTokenOrClass(stmt[2].value, stmt[2].line, stmt[2].col);
        if (left.length > 0 && right.length > 0) {
          pairPos.push({
            featureTag: currentFeature,
            left,
            right,
            xAdvance: Math.round(val),
          });
        }
        return;
      }

      // pos g1 val;
      if (stmt.length === 3) {
        const val = Number(stmt[2].value);
        if (Number.isFinite(val)) {
          const targets = expandTokenOrClass(stmt[1].value, stmt[1].line, stmt[1].col);
          for (const tgt of targets) {
            singlePos.push({
              featureTag: currentFeature,
              target: tgt,
              xAdvance: Math.round(val),
            });
          }
          return;
        }
      }

      diagnostics.push({
        line: head.line,
        column: head.col,
        severity: 'error',
        message: '解釈できない pos 文です',
      });
      return;
    }

    diagnostics.push({
      line: head.line,
      column: head.col,
      severity: 'warning',
      message: `未サポートの命令「${kw}」はスキップされました`,
    });
  };

  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (tok.value === 'feature' || tok.value === 'lookup') {
      const isFeature = tok.value === 'feature';
      const nameTok = tokens[idx + 1];
      const braceTok = tokens[idx + 2];
      if (!nameTok || !braceTok || braceTok.value !== '{') {
        diagnostics.push({
          line: tok.line,
          column: tok.col,
          severity: 'error',
          message: `${tok.value} ブロックの構文が不正です（{ が見つかりません）`,
        });
        idx++;
        continue;
      }
      const tag = nameTok.value;
      if (isFeature) {
        if (!/^[A-Za-z0-9_ ]{4}$/.test(tag)) {
          diagnostics.push({
            line: nameTok.line,
            column: nameTok.col,
            severity: 'error',
            message: `Feature タグ「${tag}」は半角英数字4文字で指定してください`,
          });
        } else {
          featuresSet.add(tag);
        }
      }
      idx += 3;
      const collectedLookupStmts: FeaToken[][] = [];
      while (idx < tokens.length && tokens[idx].value !== '}') {
        if (tokens[idx].value === 'lookup' && tokens[idx + 1] && tokens[idx + 2]?.value === '{') {
          // Nested inline lookup inside feature/lookup
          const innerTag = tokens[idx + 1].value;
          idx += 3;
          while (idx < tokens.length && tokens[idx].value !== '}') {
            const innerStmt = readUntilSemicolon();
            if (isFeature) {
              processStatement(innerStmt, tag);
            } else if (innerStmt.length > 0) {
              collectedLookupStmts.push(innerStmt);
            }
          }
          if (tokens[idx]?.value === '}') idx++;
          if (tokens[idx]?.value === innerTag) idx++;
          if (tokens[idx]?.value === ';') idx++;
          continue;
        }
        const stmt = readUntilSemicolon();
        if (isFeature) {
          processStatement(stmt, tag);
        } else if (stmt.length > 0) {
          collectedLookupStmts.push(stmt);
        }
      }
      if (!isFeature) {
        namedLookups.set(tag, collectedLookupStmts);
      }
      if (idx >= tokens.length || tokens[idx].value !== '}') {
        diagnostics.push({
          line: tok.line,
          column: tok.col,
          severity: 'error',
          message: `${tok.value} ${tag} の閉じ括弧 (}) が見つかりません`,
        });
        break;
      }
      idx++; // skip '}'
      const closeTagTok = tokens[idx];
      if (!closeTagTok || closeTagTok.value !== tag) {
        diagnostics.push({
          line: closeTagTok?.line ?? tok.line,
          column: closeTagTok?.col ?? tok.col,
          severity: 'error',
          message: `閉じタグが一致しません（期待: ${tag}）`,
        });
      } else {
        idx++;
      }
      if (tokens[idx]?.value === ';') {
        idx++;
      } else {
        diagnostics.push({
          line: closeTagTok?.line ?? tok.line,
          column: closeTagTok?.col ?? tok.col,
          severity: 'error',
          message: `} ${tag}; のセミコロンが不足しています`,
        });
      }
      continue;
    }

    const stmt = readUntilSemicolon();
    processStatement(stmt, null);
  }

  return {
    ok: !diagnostics.some((d) => d.severity === 'error'),
    diagnostics,
    languageSystems,
    features: Array.from(featuresSet).sort(),
    classes,
    singleSubs,
    ligatureSubs,
    pairPos,
    singlePos,
    markRules,
  };
}

/**
 * Helper to compute transformed anchor coordinates in compiled font space
 * matching compilerCore.ts exportScaleFactor + optical centering + baselineY.
 */
export function transformGlyphAnchorToFontSpace(
  anchor: { x: number; y: number },
  glyphUnicode: number,
  glyphChar: string,
  origBbox: { width: number; height: number; centerX: number; minX: number; minY: number; maxX: number; maxY: number } | undefined,
  scaledBboxCenterX: number | undefined,
  advWidth: number,
  upm: number,
  baselineY: number,
  exportScaleFactor: number,
  shouldBalance: boolean,
  safeScale: number
): { x: number; y: number } {
  let ax = anchor.x;
  let ay = anchor.y;

  if (origBbox && origBbox.width > 0 && origBbox.height > 0) {
    if (Math.abs(exportScaleFactor - 1.0) > 0.001) {
      const isAsymmetric = isAsymmetricOrPunctuationGlyph(glyphUnicode, glyphChar);
      const cx = shouldBalance && !isAsymmetric ? origBbox.centerX : advWidth / 2;
      const cy = Math.round(upm * 0.45);
      ax = Math.round(cx + (ax - cx) * safeScale);
      ay = Math.round(cy + (ay - cy) * safeScale);
    }
    if (shouldBalance && !isAsymmetricOrPunctuationGlyph(glyphUnicode, glyphChar) && typeof scaledBboxCenterX === 'number') {
      const dx = Math.round(advWidth / 2 - scaledBboxCenterX);
      ax += dx;
    }
  }

  return {
    x: Math.round(ax),
    y: Math.round(baselineY - ay),
  };
}
