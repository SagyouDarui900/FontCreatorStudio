import { ThemeMode } from '../../utils/theme';

export function getInkColors(
  theme: ThemeMode,
  isLight: boolean,
  customColors?: { fill?: string; stroke?: string }
) {
  let fill = isLight ? '#1f2937' : '#ecfdf5';
  let stroke = isLight ? '#065f46' : '#34d399';

  if (theme === 'gray-light') {
    fill = '#111827';
    stroke = '#1d4ed8';
  } else if (theme === 'cool-light') {
    fill = '#0f172a';
    stroke = '#0369a1';
  } else if (theme === 'sepia') {
    fill = '#2d2217';
    stroke = '#8c673b';
  } else if (theme === 'warm') {
    fill = '#292019';
    stroke = '#ea580c';
  } else if (theme === 'nord') {
    fill = '#eceff4';
    stroke = '#88c0d0';
  } else if (theme === 'navy') {
    fill = '#f8fafc';
    stroke = '#38bdf8';
  } else if (theme === 'slate') {
    fill = '#e4e4e7';
    stroke = '#93c5fd';
  } else if (theme === 'monochrome') {
    fill = '#000000';
    stroke = '#000000';
  } else if (theme === 'monochrome-dark') {
    fill = '#ffffff';
    stroke = '#ffffff';
  }

  const customFill = customColors?.fill?.trim();
  const customStroke = customColors?.stroke?.trim();
  if (customFill) fill = customFill;
  if (customStroke) stroke = customStroke;

  return { fill, stroke };
}
