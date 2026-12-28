import JSZip from 'jszip';
import { FontProject } from '../../types';
import { compileFont } from './compilerCore';
import { compileToWoff2, resolveCssWeightAndStyle, sanitizeFontFilenamePart } from './io';
import { buildTypeSpecimenHtml } from './specimenGenerator';

export type ReleaseLicenseId = 'ofl-1.1' | 'mit' | 'apache-2.0' | 'custom';

export interface ReleaseLicenseTemplate {
  id: ReleaseLicenseId;
  label: string;
  shortDesc: string;
}

export const RELEASE_LICENSE_TEMPLATES: ReleaseLicenseTemplate[] = [
  { id: 'ofl-1.1', label: 'SIL OFL 1.1', shortDesc: 'オープンフォントの標準（商用利用・改変可）' },
  { id: 'mit', label: 'MIT License', shortDesc: '非常に自由な利用許諾（著作権表記のみ）' },
  { id: 'apache-2.0', label: 'Apache 2.0', shortDesc: '特許許諾付きの標準オープンソース規約' },
  { id: 'custom', label: '独自規約', shortDesc: '配布条件・連絡先を自由記述' },
];

export interface ReleaseKitOptions {
  licenseId: ReleaseLicenseId;
  copyrightHolder?: string;
  reservedFontName?: string;
  customLicenseText?: string;
  includeTtf?: boolean;
  includeOtf?: boolean;
  includeWoff2?: boolean;
  includeSpecimen?: boolean;
  readmeNote?: string;
  year?: number;
}

export function generateLicenseText(
  project: FontProject,
  options: ReleaseKitOptions
): string {
  const year = options.year ?? new Date().getFullYear();
  const holder = (options.copyrightHolder?.trim() || project.metadata?.copyright?.trim() || project.metadata?.designer?.trim() || 'Author');
  const familyName = project.metadata?.familyName || project.name || 'CustomFont';
  const rfn = options.reservedFontName?.trim() || familyName;

  if (options.licenseId === 'ofl-1.1') {
    return [
      `Copyright (c) ${year}, ${holder},`,
      `with Reserved Font Name ${rfn}.`,
      '',
      'This Font Software is licensed under the SIL Open Font License, Version 1.1.',
      'This license is copied below, and is also available with a FAQ at:',
      'https://openfontlicense.org',
      '',
      '-----------------------------------------------------------',
      'SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007',
      '-----------------------------------------------------------',
      '',
      'PREAMBLE',
      'The goals of the Open Font License (OFL) are to stimulate worldwide',
      'development of collaborative font projects, to support the font creation',
      'efforts of academic and linguistic communities, and to provide a free and',
      'open framework in which fonts may be shared and improved in partnership',
      'with others.',
      '',
      'PERMISSION & CONDITIONS',
      'Permission is hereby granted, free of charge, to any person obtaining',
      'a copy of the Font Software, to use, study, copy, merge, embed, modify,',
      'redistribute, and sell modified and unmodified copies of the Font',
      'Software, subject to the following conditions:',
      '',
      '1) Neither the Font Software nor any of its individual components,',
      'in Original or Modified Versions, may be sold by itself.',
      '',
      '2) Original or Modified Versions of the Font Software may be bundled,',
      'redistributed and/or sold with any software, provided that each copy',
      'contains the above copyright notice and this license.',
      '',
      '3) No Modified Version of the Font Software may use the Reserved Font',
      'Name(s) unless explicit written permission is granted by the corresponding',
      'Copyright Holder.',
      '',
      '4) The name(s) of the Copyright Holder or the Author(s) of the Font',
      'Software shall not be used to promote, endorse or advertise any',
      'Modified Version, except to acknowledge the contribution(s).',
      '',
      '5) The Font Software, modified or unmodified, in part or in whole,',
      'must be distributed using this license, and must not be distributed',
      'under any other license.',
      '',
      'DISCLAIMER',
      'THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,',
      'EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF',
      'MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT',
      'OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT.',
    ].join('\n');
  }

  if (options.licenseId === 'mit') {
    return [
      'MIT License',
      '',
      `Copyright (c) ${year} ${holder}`,
      '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'of this software and associated documentation files (the "Software"), to deal',
      'in the Software without restriction, including without limitation the rights',
      'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
      'copies of the Software, and to permit persons to whom the Software is',
      'furnished to do so, subject to the following conditions:',
      '',
      'The above copyright notice and this permission notice shall be included in all',
      'copies or substantial portions of the Software.',
      '',
      'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
      'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
      'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.',
    ].join('\n');
  }

  if (options.licenseId === 'apache-2.0') {
    return [
      'Apache License',
      'Version 2.0, January 2004',
      'https://www.apache.org/licenses/',
      '',
      `Copyright ${year} ${holder}`,
      '',
      'Licensed under the Apache License, Version 2.0 (the "License");',
      'you may not use this file except in compliance with the License.',
      'You may obtain a copy of the License at',
      '',
      '    https://www.apache.org/licenses/LICENSE-2.0',
      '',
      'Unless required by applicable law or agreed to in writing, software',
      'distributed under the License is distributed on an "AS IS" BASIS,',
      'WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.',
      'See the License for the specific language governing permissions and',
      'limitations under the License.',
    ].join('\n');
  }

  return (
    options.customLicenseText?.trim() ||
    `${familyName} 利用規約\nCopyright (c) ${year} ${holder}\n\n利用条件をここに記載してください。`
  );
}

export function generateReadmeText(
  project: FontProject,
  options: ReleaseKitOptions,
  includedFiles: string[]
): string {
  const meta = project.metadata;
  const familyName = meta?.familyName || project.name || 'CustomFont';
  const styleName = meta?.styleName || 'Regular';
  const version = meta?.version || 'Version 1.000';
  const designer = meta?.designer || '—';
  const glyphCount = Object.values(project.glyphs || {}).filter(
    (g) =>
      g &&
      ((g.contours?.length ?? 0) > 0 ||
        (Array.isArray(g.pixelData?.data) && g.pixelData.data.some((d) => d !== 0)))
  ).length;
  const licenseLabel =
    RELEASE_LICENSE_TEMPLATES.find((t) => t.id === options.licenseId)?.label ?? options.licenseId;

  const lines = [
    `# ${familyName} (${styleName})`,
    '',
    `- Version: ${version}`,
    `- Designer: ${designer}`,
    `- License: ${licenseLabel}`,
    `- Glyph Count: ${glyphCount}`,
    meta?.designerUrl ? `- URL: ${meta.designerUrl}` : null,
    '',
    '## 同梱ファイル',
    ...includedFiles.map((f) => `- ${f}`),
    '',
    '## インストール方法',
    '- Windows: `.ttf` または `.otf` ファイルを右クリック →「インストール」',
    '- macOS: フォントファイルをダブルクリック → Font Book で「インストール」',
    '- Web: `webfont.css` と `.woff2` ファイルをサーバーに配置して読み込みます',
  ].filter((l): l is string => l !== null);

  if (options.readmeNote?.trim()) {
    lines.push('', '## 補足メモ', options.readmeNote.trim());
  }

  lines.push('', '詳細は同梱の `LICENSE.txt` をご確認ください。', '');
  return lines.join('\n');
}

export async function buildReleaseDistributionZip(
  project: FontProject,
  options: ReleaseKitOptions,
  compileOptions?: {
    scaleFactor?: number;
    mergeOverlaps?: boolean;
    balanceSideBearings?: boolean;
    ttfTolerance?: number;
    includeLegacyKern?: boolean;
    compileFontBuffer?: (format: 'ttf' | 'otf') => Promise<ArrayBuffer>;
    compileWoff2Buffer?: () => Promise<ArrayBuffer>;
    onProgress?: (stage: string) => void;
  }
): Promise<{ blob: Blob; filename: string; files: string[]; warnings: string[] }> {
  const safeFamily = sanitizeFontFilenamePart(project.metadata?.familyName, 'CustomFont');
  const safeStyle = sanitizeFontFilenamePart(project.metadata?.styleName, 'Regular');
  const baseName = `${safeFamily}-${safeStyle}`;
  const includeTtf = options.includeTtf !== false;
  const includeOtf = options.includeOtf !== false;
  const includeWoff2 = options.includeWoff2 !== false;
  const includeSpecimen = options.includeSpecimen !== false;

  if (!includeTtf && !includeOtf && !includeWoff2) {
    throw new Error('少なくとも1つのフォント形式（.TTF / .OTF / .WOFF2）を選択してください');
  }

  const zip = new JSZip();
  const folder = zip.folder(baseName) ?? zip;
  const files: string[] = [];
  const warnings: string[] = [];

  const commonOpts = {
    scaleFactor: compileOptions?.scaleFactor ?? 1.0,
    mergeOverlaps: compileOptions?.mergeOverlaps ?? true,
    balanceSideBearings: compileOptions?.balanceSideBearings ?? false,
    ...(compileOptions?.ttfTolerance !== undefined ? { ttfTolerance: compileOptions.ttfTolerance } : {}),
    ...(compileOptions?.includeLegacyKern !== undefined
      ? { includeLegacyKern: compileOptions.includeLegacyKern }
      : {}),
    normalizeWinding: true,
    skipBlobUrl: true,
  };

  const compileSfnt = async (format: 'ttf' | 'otf'): Promise<ArrayBuffer> => {
    if (compileOptions?.compileFontBuffer) {
      return compileOptions.compileFontBuffer(format);
    }
    return compileFont(project, { ...commonOpts, format }).buffer;
  };

  let ttfBuffer: ArrayBuffer | null = null;
  let otfBuffer: ArrayBuffer | null = null;
  let woff2Buffer: ArrayBuffer | null = null;
  let bundledFontCount = 0;

  if (includeTtf || (includeWoff2 && !compileOptions?.compileWoff2Buffer)) {
    compileOptions?.onProgress?.('TrueType (.ttf) をコンパイル中...');
    ttfBuffer = await compileSfnt('ttf');
    if (includeTtf) {
      const f = `${baseName}.ttf`;
      folder.file(`fonts/${f}`, ttfBuffer);
      files.push(`fonts/${f}`);
      bundledFontCount++;
    }
  }

  if (includeOtf) {
    compileOptions?.onProgress?.('OpenType (.otf) をコンパイル中...');
    otfBuffer = await compileSfnt('otf');
    const f = `${baseName}.otf`;
    folder.file(`fonts/${f}`, otfBuffer);
    files.push(`fonts/${f}`);
    bundledFontCount++;
  }

  if (includeWoff2) {
    compileOptions?.onProgress?.('Webフォント (.woff2) を圧縮中...');
    try {
      woff2Buffer = compileOptions?.compileWoff2Buffer
        ? await compileOptions.compileWoff2Buffer()
        : await compileToWoff2(ttfBuffer as ArrayBuffer);
      const f = `${baseName}.woff2`;
      folder.file(`fonts/${f}`, woff2Buffer);
      files.push(`fonts/${f}`);
      bundledFontCount++;

      const cssSources = [`url('./fonts/${encodeURIComponent(f)}') format('woff2')`];
      if (includeTtf) cssSources.push(`url('./fonts/${encodeURIComponent(`${baseName}.ttf`)}') format('truetype')`);
      if (includeOtf) cssSources.push(`url('./fonts/${encodeURIComponent(`${baseName}.otf`)}') format('opentype')`);
      const { escapedFontFamily, cssFontWeight, cssFontStyle } = resolveCssWeightAndStyle(project.metadata);

      const css = [
        '@font-face {',
        `  font-family: '${escapedFontFamily}';`,
        `  src: ${cssSources.join(',\n       ')};`,
        `  font-weight: ${cssFontWeight};`,
        `  font-style: ${cssFontStyle};`,
        '  font-display: swap;',
        '}',
        '',
      ].join('\n');
      folder.file('webfont.css', css);
      files.push('webfont.css');
    } catch (err) {
      if (bundledFontCount === 0) {
        const reason = err instanceof Error && err.message ? ` (${err.message})` : '';
        throw new Error(`WOFF2 の生成に失敗し、同梱できるフォントファイルがありません${reason}`, {
          cause: err,
        });
      }
      warnings.push('WOFF2 の生成に失敗したため、TTF/OTF のみを同梱しました。');
    }
  }

  if (bundledFontCount === 0) {
    throw new Error('同梱するフォントファイルを生成できませんでした');
  }

  if (includeSpecimen) {
    compileOptions?.onProgress?.('見本帳 HTML を生成中...');
    let specimenBuf = ttfBuffer ?? otfBuffer ?? woff2Buffer;
    let specimenFmt: 'ttf' | 'otf' | 'woff2' = ttfBuffer ? 'ttf' : otfBuffer ? 'otf' : 'woff2';
    if (!specimenBuf) {
      ttfBuffer = await compileSfnt('ttf');
      specimenBuf = ttfBuffer;
      specimenFmt = 'ttf';
    }
    const specimenHtml = buildTypeSpecimenHtml(project, {
      fontBuffer: specimenBuf,
      fontFormat: specimenFmt,
    });
    folder.file('specimen.html', specimenHtml);
    files.push('specimen.html');
  }

  const licenseText = generateLicenseText(project, options);
  folder.file('LICENSE.txt', licenseText);
  files.push('LICENSE.txt');

  const readmeText = generateReadmeText(project, options, files.concat('README.txt'));
  folder.file('README.txt', readmeText);
  files.push('README.txt');

  compileOptions?.onProgress?.('ZIP パッケージを圧縮中...');
  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `${baseName}-release.zip`;
  return { blob, filename, files, warnings };
}
