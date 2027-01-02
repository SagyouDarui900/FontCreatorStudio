import React from 'react';
import { FontMetadata, FontProject } from '../../types';
import { inferWeightClassFromStyleName } from '../../utils/font/compilerHelpers';
import { ThemeClasses } from '../../utils/theme';
import { JsonBackupSection } from './JsonBackupSection';
import { MetricsSettingsSection } from './MetricsSettingsSection';
import { STYLE_PRESET_CHIPS } from './fontInfoHelpers';

interface FontInfoBasicTabProps {
  isLight: boolean;
  themeClasses: ThemeClasses;
  formData: FontMetadata;
  handleNonUpmFormDataChange: React.Dispatch<React.SetStateAction<FontMetadata>>;
  familyNameInputRef: React.RefObject<HTMLInputElement | null>;
  styleNameInputRef: React.RefObject<HTMLInputElement | null>;
  ascenderInputRef?: React.RefObject<HTMLInputElement | null>;
  descenderInputRef?: React.RefObject<HTMLInputElement | null>;
  glyphCount: number;
  ivsCount: number;
  internalGlyphCount: number;
  handleDownloadJsonBackup: () => void;
  isDownloaded: boolean;
  project: FontProject;
  scaleGlyphsOnResize: boolean;
  setScaleGlyphsOnResize: React.Dispatch<React.SetStateAction<boolean>>;
  handleUpmChange: (newUpmVal: number) => void;
}

export const FontInfoBasicTab: React.FC<FontInfoBasicTabProps> = ({
  isLight,
  themeClasses,
  formData,
  handleNonUpmFormDataChange,
  familyNameInputRef,
  styleNameInputRef,
  ascenderInputRef,
  descenderInputRef,
  glyphCount,
  ivsCount,
  internalGlyphCount,
  handleDownloadJsonBackup,
  isDownloaded,
  project,
  scaleGlyphsOnResize,
  setScaleGlyphsOnResize,
  handleUpmChange,
}) => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start anim-fade">
    {/* Left column: Basic identity + Backup */}
    <div className="lg:col-span-6 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex flex-col space-y-1">
          <label htmlFor="font-family-name" className="font-bold text-[11px] sm:text-xs flex items-center justify-between">
            <span>フォント名 (Family Name)</span>
            <span className={`text-[10px] font-normal ${themeClasses.accentText}`}>必須</span>
          </label>
          <input
            ref={familyNameInputRef}
            id="font-family-name"
            type="text"
            required
            value={formData.familyName || ''}
            onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, familyName: e.target.value }))}
            placeholder="例: MyCustomFont"
            className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
          />
        </div>

        <div className="flex flex-col space-y-1">
          <label htmlFor="font-style-name" className="font-bold text-[11px] sm:text-xs flex items-center justify-between">
            <span>
              スタイル名 (Subfamily){' '}
              <span className={`text-[10px] font-normal ${themeClasses.accentText}`}>必須</span>
            </span>
            <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
              Weight: {formData.usWeightClass ?? inferWeightClassFromStyleName(formData.styleName)}
            </span>
          </label>
          <input
            ref={styleNameInputRef}
            id="font-style-name"
            type="text"
            required
            value={formData.styleName || ''}
            onChange={(e) => {
              const nextStyleName = e.target.value;
              const matchedChip = STYLE_PRESET_CHIPS.find(
                (c) => c.styleName.toLowerCase() === nextStyleName.trim().toLowerCase()
              );
              handleNonUpmFormDataChange((prev) => ({
                ...prev,
                styleName: nextStyleName,
                ...(matchedChip ? { usWeightClass: matchedChip.usWeightClass } : {}),
              }));
            }}
            placeholder="Regular, Bold, Medium など"
            className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {STYLE_PRESET_CHIPS.map((preset) => {
          const isActive = (formData.styleName || '').trim().toLowerCase() === preset.styleName.toLowerCase();
          return (
            <button
              key={preset.styleName}
              type="button"
              onClick={() =>
                handleNonUpmFormDataChange((prev) => ({
                  ...prev,
                  styleName: preset.styleName,
                  usWeightClass: preset.usWeightClass,
                }))
              }
              className={`px-2 py-1 min-h-[36px] sm:min-h-0 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                isActive
                  ? themeClasses.activeTool
                  : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
            >
              {preset.styleName}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex flex-col space-y-1">
          <label htmlFor="font-designer" className="font-bold text-[11px] sm:text-xs">
            作者・制作者名 (Designer)
          </label>
          <input
            id="font-designer"
            type="text"
            value={formData.designer || ''}
            onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, designer: e.target.value }))}
            placeholder="あなたのペンネーム / 組織名"
            className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
          />
        </div>

        <div className="flex flex-col space-y-1">
          <label htmlFor="font-version" className="font-bold text-[11px] sm:text-xs">
            バージョン (Version)
          </label>
          <input
            id="font-version"
            type="text"
            value={formData.version || ''}
            onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, version: e.target.value }))}
            placeholder="1.000"
            className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex flex-col space-y-1">
          <label htmlFor="font-designer-url" className="font-bold text-[11px] sm:text-xs">
            Webサイト / ポートフォリオ URL
          </label>
          <input
            id="font-designer-url"
            type="text"
            value={formData.designerUrl || ''}
            onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, designerUrl: e.target.value }))}
            placeholder="https://..."
            className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
          />
        </div>

        <div className="flex flex-col space-y-1">
          <label htmlFor="font-description" className="font-bold text-[11px] sm:text-xs">
            フォント説明 (Description)
          </label>
          <input
            id="font-description"
            type="text"
            value={formData.description || ''}
            onChange={(e) => handleNonUpmFormDataChange((prev) => ({ ...prev, description: e.target.value }))}
            placeholder="自作の日本語手書き風フォントです"
            className={`w-full border rounded-lg px-3 py-2 sm:py-1.5 text-sm sm:text-xs transition-colors focus:outline-none focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border}`}
          />
        </div>
      </div>

      <JsonBackupSection
        isLight={isLight}
        themeClasses={themeClasses}
        glyphCount={glyphCount}
        ivsCount={ivsCount}
        internalGlyphCount={internalGlyphCount}
        handleDownloadJsonBackup={handleDownloadJsonBackup}
        isDownloaded={isDownloaded}
      />
    </div>

    {/* Right column: EM Metrics */}
    <div className="lg:col-span-6">
      <MetricsSettingsSection
        isLight={isLight}
        themeClasses={themeClasses}
        formData={formData}
        setFormData={handleNonUpmFormDataChange}
        project={project}
        scaleGlyphsOnResize={scaleGlyphsOnResize}
        setScaleGlyphsOnResize={setScaleGlyphsOnResize}
        handleUpmChange={handleUpmChange}
        ascInputRef={ascenderInputRef}
        descInputRef={descenderInputRef}
      />
    </div>
  </div>
);
