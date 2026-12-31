import { FontProject } from '../../types';
import {
  buildGlyphResolver,
  formatBareGlyphNameForFea,
  type FeaDiagnostic,
  type FeaGlyphRef,
  type FeaLigatureSubRule,
  type FeaMarkAttachRule,
  type FeaPairPosRule,
  type FeaSinglePosRule,
  type FeaSingleSubRule,
  type ParsedFeaResult,
} from './feaTypes';
import {
  generateFeaFromOpenTypeConfig,
  transformGlyphAnchorToFontSpace,
} from './feaGenerator';
import {
  processFeaStatement,
  tokenizeFeaSource,
  type FeaStatementContext,
  type FeaToken,
} from './feaStatements';

export {
  formatBareGlyphNameForFea,
  generateFeaFromOpenTypeConfig,
  transformGlyphAnchorToFontSpace,
  type FeaDiagnostic,
  type FeaGlyphRef,
  type FeaSingleSubRule,
  type FeaLigatureSubRule,
  type FeaPairPosRule,
  type FeaSinglePosRule,
  type FeaMarkAttachRule,
  type ParsedFeaResult,
};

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
  const tokens = tokenizeFeaSource(source);

  const stmtCtx: FeaStatementContext = {
    diagnostics,
    languageSystems,
    classes,
    classMarkAnchors,
    singleSubs,
    ligatureSubs,
    pairPos,
    singlePos,
    markRules,
    namedLookups,
    resolveToken,
  };

  let idx = 0;

  const readUntilSemicolon = (): FeaToken[] => {
    const stmt: FeaToken[] = [];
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
              processFeaStatement(stmtCtx, innerStmt, tag);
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
          processFeaStatement(stmtCtx, stmt, tag);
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
    processFeaStatement(stmtCtx, stmt, null);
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
