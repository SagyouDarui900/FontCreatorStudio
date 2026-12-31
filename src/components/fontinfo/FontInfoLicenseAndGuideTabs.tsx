import React from 'react';
import { Check, Info, ShieldCheck } from 'lucide-react';
import { FontMetadata } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { LicensePresetSection } from './LicensePresetSection';

interface FontInfoLicenseTabProps {
  isLight: boolean;
  themeClasses: ThemeClasses;
  formData: FontMetadata;
  handleNonUpmFormDataChange: React.Dispatch<React.SetStateAction<FontMetadata>>;
  onApplyPreset: (presetId: string) => void;
  onOpenBundledFontsModal: () => void;
}

export const FontInfoLicenseTab: React.FC<FontInfoLicenseTabProps> = ({
  isLight,
  themeClasses,
  formData,
  handleNonUpmFormDataChange,
  onApplyPreset,
  onOpenBundledFontsModal,
}) => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start anim-fade">
    <div className="lg:col-span-7">
      <LicensePresetSection
        isLight={isLight}
        themeClasses={themeClasses}
        formData={formData}
        onApplyPreset={onApplyPreset}
        onOpenBundledFontsModal={onOpenBundledFontsModal}
      />
    </div>

    {/* Editable License Fields */}
    <div className="lg:col-span-5 space-y-3">
      <div className="flex flex-col space-y-1">
        <label htmlFor="font-copyright" className="font-bold text-[11px] sm:text-xs">
          著作権表記 (Copyright String - Name ID 0)
        </label>
        <input
          id="font-copyright"
          type="text"
          value={formData.copyright || ''}
          onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, copyright: e.target.value }))}
          placeholder={`Copyright (c) ${new Date().getFullYear()} by ${formData.designer || 'Your Name'}. All rights reserved.`}
          className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 break-all ${themeClasses.cardBg} ${themeClasses.border}`}
        />
      </div>

      <div className="flex flex-col space-y-1">
        <label htmlFor="font-license" className="font-bold text-[11px] sm:text-xs">
          ライセンス規約文 (License Description - Name ID 13)
        </label>
        <textarea
          id="font-license"
          rows={6}
          value={formData.license || ''}
          onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, license: e.target.value }))}
          placeholder="フォントの利用規約文・配布条件を入力..."
          className={`w-full border rounded-lg p-2.5 focus:outline-none focus:ring-1 focus:ring-current/30 font-mono text-[11px] sm:text-xs leading-relaxed break-all resize-y min-h-[120px] ${themeClasses.cardBg} ${themeClasses.border}`}
        />
      </div>

      <div className="flex flex-col space-y-1">
        <label htmlFor="font-license-url" className="font-bold text-[11px] sm:text-xs">
          ライセンス案内 URL (License Info URL - Name ID 14)
        </label>
        <input
          id="font-license-url"
          type="text"
          value={formData.licenseUrl || ''}
          onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, licenseUrl: e.target.value }))}
          placeholder="https://..."
          className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 break-all ${themeClasses.cardBg} ${themeClasses.border}`}
        />
      </div>
    </div>
  </div>
);

interface FontInfoGuideTabProps {
  themeClasses: ThemeClasses;
}

export const FontInfoGuideTab: React.FC<FontInfoGuideTabProps> = ({ themeClasses }) => (
  <div className="space-y-3 anim-fade text-[11px]">
    <div className={`p-3 rounded-xl border ${themeClasses.accentBadge}`}>
      <div className="flex items-center gap-1.5 font-bold text-xs mb-1">
        <ShieldCheck className="w-4 h-4 shrink-0" />
        <span>作成フォントの著作権・商用利用についての保証</span>
      </div>
      <p className="leading-relaxed opacity-90">
        本フォント作成ツールで作成されたすべての文字・ベクター輪郭・書き出されたフォントファイル（OTF / SVG）の権利は、<strong>100%作成者であるあなたに帰属します</strong>。
      </p>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
      <div className={`p-3 rounded-xl border ${themeClasses.cardBg}`}>
        <h4 className={`font-bold flex items-center gap-1 text-xs ${themeClasses.accentText}`}>
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>Q. 作成したフォントは商用利用できますか？</span>
        </h4>
        <p className="mt-1.5 opacity-85 leading-relaxed">
          <strong>A. はい、商用利用可能です。</strong>
          同人誌や商業出版、ポスター・チラシ、WebサイトでのWebフォント利用、YouTubeやTV番組のテロップ、ゲームやスマートフォンアプリ、LINEスタンプ、グッズ販売、社名・ブランドロゴなど、あらゆる用途で自由に無制限にご活用いただけます。
        </p>
      </div>

      <div className={`p-3 rounded-xl border ${themeClasses.cardBg}`}>
        <h4 className={`font-bold flex items-center gap-1 text-xs ${themeClasses.accentText}`}>
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>Q. 作成したフォントを有料で販売・無償配布できますか？</span>
        </h4>
        <p className="mt-1.5 opacity-85 leading-relaxed">
          <strong>A. はい、Boothや自サイト等での有料販売・無償配布も自由に行えます。</strong>
          当ツール運営側がロイヤリティや利用料を請求することは一切ございません。
        </p>
      </div>

      <div className={`p-3 rounded-xl border ${themeClasses.cardBg}`}>
        <h4 className={`font-bold flex items-center gap-1 text-xs ${themeClasses.accentText}`}>
          <Info className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <span>Q. 下絵（トレース機能）を使う場合の注意点はありますか？</span>
        </h4>
        <p className="mt-1.5 opacity-85 leading-relaxed">
          <strong>A. ご自身の手書き文字・スケッチ、または権利のクリアな素材をご利用ください。</strong>
          他者が制作した著作権のあるフォントをトレースして再配布する行為は権利侵害となります。独自の手書き原稿またはパブリックドメイン資料から作成してください。
        </p>
      </div>
    </div>
  </div>
);
