import React from 'react';
import { Check } from 'lucide-react';
import { FontMetadata } from '../../types';
import { ThemeClasses } from '../../utils/theme';

export interface LicensePreset {
  id: string;
  name: string;
  badge: string;
  desc: string;
  license: string;
  licenseUrl: string;
}

export const LICENSE_PRESETS: LicensePreset[] = [
  {
    id: 'ofl',
    name: 'SIL Open Font License 1.1 (OFL)',
    badge: '推奨・国際標準',
    desc: 'フォント界の標準オープンソース。商用利用・改変・Webフォント・製品組み込み自由。',
    license:
      'This Font Software is licensed under the SIL Open Font License, Version 1.1. This Font Software is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND.',
    licenseUrl: 'https://openfontlicense.org/',
  },
  {
    id: 'commercial_free',
    name: '商用フリー・ロイヤリティフリー (Free for Commercial)',
    badge: '商用利用自由',
    desc: '個人・法人・同人・商業出版・ゲーム・映像問わずクレジット表記不要で自由利用可能。',
    license:
      '本フォントは商用・非商用問わず無償で自由に利用（印刷物・同人誌・ゲーム・アプリ・映像・Web等への組み込み）が可能です。ロイヤリティフリー。',
    licenseUrl: '',
  },
  {
    id: 'cc0',
    name: 'CC0 1.0 全世界 パブリック・ドメイン',
    badge: '著作権放棄',
    desc: '権利を放棄し共有財産（パブリックドメイン）として誰でも無制限に利用可能。',
    license:
      'To the extent possible under law, the author has waived all copyright and related rights to this work under Creative Commons CC0 1.0 Universal.',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
  {
    id: 'mit',
    name: 'MIT License',
    badge: '汎用オープンソース',
    desc: 'ソフトウェアやフォントに広く使われる自由度の高いオープンソースライセンス。',
    license:
      'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated font files to use, copy, modify, merge, publish, distribute without restriction.',
    licenseUrl: 'https://opensource.org/licenses/MIT',
  },
  {
    id: 'custom',
    name: 'カスタム独自ライセンス / 独自利用規約',
    badge: '独自設定',
    desc: 'ご自身で作成したオリジナルの利用規約や販売条件を自由に記述・設定できます。',
    license: '',
    licenseUrl: '',
  },
];

export function detectSelectedLicensePresetId(formData: FontMetadata): string {
  const lic = (formData.license || '').trim().toLowerCase();
  const url = (formData.licenseUrl || '').trim().toLowerCase();

  if (!lic && !url) {
    return 'custom';
  }
  if (
    lic.includes('sil open font license') ||
    lic === 'ofl' ||
    /\bofl\b/.test(lic) ||
    url.includes('openfontlicense.org')
  ) {
    return 'ofl';
  }
  if (
    lic.includes('本フォントは商用・非商用') ||
    lic.includes('ロイヤリティフリー') ||
    lic.includes('free for commercial')
  ) {
    return 'commercial_free';
  }
  if (
    lic.includes('cc0 1.0') ||
    lic.includes('creative commons cc0') ||
    url.includes('creativecommons.org/publicdomain/zero/1.0')
  ) {
    return 'cc0';
  }
  if (
    lic.includes('mit license') ||
    lic.includes('permission is hereby granted') ||
    url.includes('opensource.org/licenses/mit')
  ) {
    return 'mit';
  }
  return 'custom';
}

interface LicensePresetSectionProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  formData: FontMetadata;
  onApplyPreset: (presetId: string) => void;
  onOpenBundledFontsModal: () => void;
}

export const LicensePresetSection: React.FC<LicensePresetSectionProps> = ({
  isLight,
  themeClasses,
  formData,
  onApplyPreset,
  onOpenBundledFontsModal,
}) => {
  const selectedPresetId = detectSelectedLicensePresetId(formData);
  const containerClass = themeClasses
    ? `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
    : isLight
    ? 'bg-stone-50 border-stone-200 text-stone-900'
    : 'bg-zinc-900/60 border-zinc-700 text-zinc-100';
  const mutedClass = themeClasses ? themeClasses.textMuted : 'opacity-80';
  const dividerClass = themeClasses
    ? themeClasses.border
    : isLight
    ? 'border-stone-200'
    : 'border-zinc-700';

  return (
    <div className={`p-3 sm:p-3.5 rounded-xl border ${containerClass}`}>
      <div className="flex items-center gap-1.5 font-bold text-xs mb-1">
        <span>ライセンス プリセットから選択</span>
      </div>
      <p className={`text-[11px] leading-relaxed mb-3 ${mutedClass}`}>
        出力フォントファイル（OTF）の OpenType name テーブル（ID 13: License, ID 14: URL, ID 0:
        Copyright）に正式に埋め込まれます。タップで即時適用されます。
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {LICENSE_PRESETS.map((p) => {
          const isSelected = selectedPresetId === p.id;

          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onApplyPreset(p.id)}
              aria-pressed={isSelected}
              className={`text-left p-3 min-h-[44px] sm:min-h-0 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between relative active:scale-[0.99] ${
                isSelected
                  ? themeClasses
                    ? `${themeClasses.cardBg} ${themeClasses.accentBorder} ring-1 ring-current/25 shadow-xs`
                    : isLight
                    ? 'bg-white border-emerald-600 ring-1 ring-emerald-600/25 shadow-xs'
                    : 'bg-zinc-900 border-emerald-400 ring-1 ring-emerald-400/25 shadow-xs'
                  : themeClasses
                  ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  : isLight
                  ? 'bg-white/90 border-stone-200 hover:border-stone-300 hover:bg-white'
                  : 'bg-zinc-950/60 border-zinc-700 hover:border-zinc-600'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isSelected && (
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${
                          themeClasses ? themeClasses.accentText : 'text-emerald-500'
                        }`}
                      />
                    )}
                    <span
                      className={`font-bold text-xs leading-snug break-words ${
                        themeClasses ? themeClasses.textPrimary : ''
                      }`}
                    >
                      {p.name}
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-semibold shrink-0 whitespace-nowrap ${
                      themeClasses ? themeClasses.accentText : mutedClass
                    }`}
                  >
                    {p.badge}
                  </span>
                </div>
                <p className={`text-[11px] leading-relaxed break-words ${mutedClass}`}>
                  {p.desc}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      <div
        className={`mt-3 pt-2.5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${dividerClass}`}
      >
        <span className={`text-[11px] ${mutedClass}`}>
          アプリ内蔵の下絵・部首用フォントの権利・利用条件を確認
        </span>
        <button
          type="button"
          onClick={onOpenBundledFontsModal}
          className={`inline-flex items-center justify-center sm:justify-start min-h-[44px] sm:min-h-0 px-1 py-1 text-[11px] font-bold hover:underline cursor-pointer ${
            themeClasses ? themeClasses.accentText : ''
          }`}
        >
          <span>内蔵フォント一覧 &amp; ライセンス (OFL 1.1)</span>
        </button>
      </div>
    </div>
  );
};
