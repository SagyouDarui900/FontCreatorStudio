import React, { useEffect, useState } from 'react';
import {
  BurasagariMode,
  KinsokuAdjustMode,
  KinsokuSetId,
  MojikumiTable,
  ParagraphIndentPresetId,
} from '../../types';
import { MojikumiSidebarTab } from './types';

export const MOJIKUMI_RULE_GROUPS: {
  id: 'mid' | 'latin' | 'lineEnd';
  label: string;
  items: { key: keyof MojikumiTable; label: string }[];
}[] = [
  {
    id: 'mid',
    label: '行中設定',
    items: [
      { key: 'kuten_to_nonYakumono', label: '句点の後 (。あ)' },
      { key: 'kuten_to_startBracket', label: '句点＋始め括弧 (。「)' },
      { key: 'touten_to_nonYakumono', label: '読点の後 (、あ)' },
      { key: 'touten_to_startBracket', label: '読点＋始め括弧 (、「)' },
      { key: 'nonYakumono_to_startBracket', label: '始め括弧の前 (あ「)' },
      { key: 'endBracket_to_nonYakumono', label: '終わり括弧の後 (」あ)' },
      { key: 'endBracket_to_startBracket', label: '終わり括弧＋始め括弧 (」「)' },
      { key: 'middleDot_around', label: '中点の前後 (・)' },
    ],
  },
  {
    id: 'latin',
    label: '和欧・和数字',
    items: [
      { key: 'halfLatin_around_nonYakumono', label: '和欧文間 (あA / Aあ)' },
      { key: 'halfDigit_around_nonYakumono', label: '和数字間 (あ1 / 1あ)' },
    ],
  },
  {
    id: 'lineEnd',
    label: '行末設定',
    items: [
      { key: 'kuten_to_lineEnd', label: '行末の句点 (。)' },
      { key: 'touten_to_lineEnd', label: '行末の読点 (、)' },
      { key: 'endBracket_to_lineEnd', label: '行末の終わり括弧 (」)' },
      { key: 'middleDot_to_lineEnd', label: '行末の中点 (・)' },
    ],
  },
];

interface RuleNumberInputProps {
  value: number;
  min: number;
  max: number;
  step: number;
  isRangeValid: (candidate: number) => boolean;
  onCommit: (value: number) => void;
  className?: string;
}

/**
 * Draft-buffered numeric input so users can type multi-digit values or clear
 * the field without immediate cross-field min/optimal/max clamping clobbering
 * sibling values mid-keystroke.
 */
export const RuleNumberInput: React.FC<RuleNumberInputProps> = ({
  value,
  min,
  max,
  step,
  isRangeValid,
  onCommit,
  className,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={focused ? draft : value}
      onFocus={() => {
        setFocused(true);
        setDraft(String(value));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === '') return;
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= min && parsed <= max && isRangeValid(parsed)) {
          onCommit(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const raw = draft.trim();
        if (raw !== '') {
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) {
            onCommit(parsed);
            return;
          }
        }
        setDraft(String(value));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};

export const SIDEBAR_TABS: { id: MojikumiSidebarTab; label: string }[] = [
  { id: 'text', label: '文学作品' },
  { id: 'dimensions', label: 'Q・H設計' },
  { id: 'mojikumi', label: 'アキ量' },
  { id: 'kinsoku', label: '禁則設定' },
];

export const KINSOKU_OPTIONS: { id: KinsokuSetId; name: string }[] = [
  { id: 'weak_v2', name: '弱い禁則 v2 (推奨)' },
  { id: 'strong', name: '強い禁則' },
  { id: 'weak', name: '弱い禁則' },
  { id: 'none', name: '禁則なし' },
];

export const BURASAGARI_OPTIONS: { id: BurasagariMode; name: string }[] = [
  { id: 'standard', name: 'あり (標準)' },
  { id: 'forced', name: '強制ぶら下がり' },
  { id: 'none', name: 'なし' },
];

export const PARAGRAPH_INDENT_OPTIONS: { id: ParagraphIndentPresetId; name: string }[] = [
  { id: 'visual_half', name: '見た目半角下がり（既定）' },
  { id: 'visual_full', name: '見た目全角下がり' },
  { id: 'visual_full_half', name: '見た目全角半下がり' },
  { id: 'none', name: 'なし' },
];

export const KINSOKU_ADJUST_OPTIONS: { id: KinsokuAdjustMode; name: string }[] = [
  { id: 'push_out', name: '追い出し' },
  { id: 'push_in', name: '追い込み' },
];
