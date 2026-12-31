import { DiagnosticScope } from '../../utils/projectDiagnostics';

export type DiagnosticFilter = 'all_attention' | 'all' | 'empty' | 'critically_low' | 'draft' | 'complete';
export type DiagnosticSort = 'complexity_asc' | 'complexity_desc' | 'nodes_asc' | 'unicode' | 'severity';

export const isDiagnosticFilter = (value: string): value is DiagnosticFilter =>
  value === 'all_attention' ||
  value === 'all' ||
  value === 'empty' ||
  value === 'critically_low' ||
  value === 'draft' ||
  value === 'complete';

export const isDiagnosticSort = (value: string): value is DiagnosticSort =>
  value === 'complexity_asc' ||
  value === 'complexity_desc' ||
  value === 'nodes_asc' ||
  value === 'unicode' ||
  value === 'severity';

export const DIAGNOSTIC_SCOPE_OPTIONS: { id: DiagnosticScope; label: string }[] = [
  { id: 'standard_japanese', label: '基本和文 (かな・英数)' },
  { id: 'registered_only', label: '登録済みのみ' },
  { id: 'elementary_kanji', label: '小学校配当 (1,026字)' },
  { id: 'jis_level_1', label: 'JIS第1水準 (2,965字)' },
];
