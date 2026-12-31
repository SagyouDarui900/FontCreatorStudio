import type {
  FeaDiagnostic,
  FeaGlyphRef,
  FeaLigatureSubRule,
  FeaMarkAttachRule,
  FeaPairPosRule,
  FeaSinglePosRule,
  FeaSingleSubRule,
} from './feaTypes';

export type FeaToken = { value: string; line: number; col: number };
export const MAX_CLASS_EXPANSION_SIZE = 4096;

export function tokenizeFeaSource(source: string): FeaToken[] {
  const rawLines = source.split(/\r?\n/);
  const tokens: FeaToken[] = [];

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
        !/[\s{};[\]=<>]/.test(clean[j])
      ) {
        j++;
      }
      tokens.push({ value: clean.slice(i, j), line: li + 1, col });
      i = j;
    }
  }

  return tokens;
}

export interface FeaStatementContext {
  diagnostics: FeaDiagnostic[];
  languageSystems: Array<{ script: string; language: string }>;
  classes: Record<string, string[]>;
  classMarkAnchors: Map<
    string,
    Array<{ mark: FeaGlyphRef; anchor: { x: number; y: number } }>
  >;
  singleSubs: FeaSingleSubRule[];
  ligatureSubs: FeaLigatureSubRule[];
  pairPos: FeaPairPosRule[];
  singlePos: FeaSinglePosRule[];
  markRules: FeaMarkAttachRule[];
  namedLookups: Map<string, FeaToken[][]>;
  resolveToken: (rawToken: string) => FeaGlyphRef | null;
}

export function expandFeaTokenOrClass(
  ctx: FeaStatementContext,
  tok: string,
  line: number,
  col: number,
  visited = new Set<string>(),
  budget = { count: 0, steps: 0, truncated: false }
): FeaGlyphRef[] {
  if (budget.truncated || budget.count >= MAX_CLASS_EXPANSION_SIZE || budget.steps >= MAX_CLASS_EXPANSION_SIZE * 2) {
    if (!budget.truncated) {
      budget.truncated = true;
      ctx.diagnostics.push({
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
    const members = ctx.classes[tok];
    if (!members) {
      ctx.diagnostics.push({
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
      out.push(...expandFeaTokenOrClass(ctx, m, line, col, visited, budget));
      if (budget.truncated || budget.count >= MAX_CLASS_EXPANSION_SIZE) break;
    }
    visited.delete(tok);
    return out;
  }
  const resolved = ctx.resolveToken(tok);
  if (!resolved) {
    ctx.diagnostics.push({
      line,
      column: col,
      severity: 'warning',
      message: `不明なグリフ識別子「${tok}」はスキップされます`,
    });
    return [];
  }
  budget.count++;
  return [resolved];
}

export function processFeaStatement(
  ctx: FeaStatementContext,
  stmt: FeaToken[],
  currentFeature: string | null,
  activeLookups = new Set<string>()
): void {
  const { diagnostics, languageSystems, classes, classMarkAnchors, singleSubs, ligatureSubs, pairPos, singlePos, markRules, namedLookups } = ctx;
  const expandTokenOrClass = (tok: string, line: number, col: number) =>
    expandFeaTokenOrClass(ctx, tok, line, col);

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
      processFeaStatement(ctx, s, currentFeature, activeLookups);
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
}
