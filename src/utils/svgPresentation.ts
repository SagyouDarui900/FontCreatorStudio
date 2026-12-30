const NON_RENDERING_CONTAINERS = new Set([
  'defs',
  'symbol',
  'clippath',
  'mask',
  'pattern',
  'marker',
]);

export function isInNonRenderingContainer(el: Element): boolean {
  let current: Element | null = el.parentElement;
  while (current) {
    if (NON_RENDERING_CONTAINERS.has(current.tagName.toLowerCase())) return true;
    current = current.parentElement;
  }
  return false;
}

/** True when a non-rendering container (<defs>, <symbol>, <clipPath>, etc.) sits between `el` and `stopExclusive`. */
export function hasNonRenderingAncestorBelow(el: Element, stopExclusive: Element): boolean {
  let current: Element | null = el.parentElement;
  while (current && current !== stopExclusive) {
    if (NON_RENDERING_CONTAINERS.has(current.tagName.toLowerCase())) return true;
    current = current.parentElement;
  }
  return false;
}

function parseStyleDeclarations(style: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!style) return out;
  for (const decl of style.split(';')) {
    const idx = decl.indexOf(':');
    if (idx > 0) {
      out[decl.slice(0, idx).trim().toLowerCase()] = decl.slice(idx + 1).trim();
    }
  }
  return out;
}

function getOwnPresentationAttr(el: Element, name: string): string | null {
  const fromStyle = parseStyleDeclarations(el.getAttribute('style'))[name];
  if (fromStyle !== undefined && fromStyle !== '') return fromStyle;
  const attr = el.getAttribute(name);
  if (attr !== null && attr.trim() !== '') return attr.trim();
  return null;
}

export function hasDisplayNoneInChain(el: Element): boolean {
  let current: Element | null = el;
  while (current) {
    const val = getOwnPresentationAttr(current, 'display');
    if (val !== null && val.toLowerCase() === 'none') return true;
    current = current.parentElement;
  }
  return false;
}

function hasZeroOpacityInChain(el: Element): boolean {
  let current: Element | null = el;
  while (current) {
    const val = getOwnPresentationAttr(current, 'opacity');
    if (val !== null) {
      const parsed = parseFloat(val);
      if (Number.isFinite(parsed) && parsed <= 0) return true;
    }
    current = current.parentElement;
  }
  return false;
}

/**
 * Effective presentation attribute, following SVG inheritance: the element
 * itself first, then its ancestors. Inline `style` overrides presentation
 * attributes per the CSS/SVG specification. `fallbackEl` (the <use> element
 * that references this element) is consulted after the element's own chain.
 */
export function getEffectivePresentationAttr(
  el: Element,
  name: 'fill' | 'stroke' | 'visibility' | 'fill-opacity',
  fallbackEl?: Element | null
): string | null {
  let current: Element | null = el;
  while (current) {
    const own = getOwnPresentationAttr(current, name);
    if (own !== null) return own;
    current = current.parentElement;
  }
  if (fallbackEl) {
    return getEffectivePresentationAttr(fallbackEl, name);
  }
  return null;
}

export function isElementHidden(el: Element, useEl?: Element | null): boolean {
  if (hasDisplayNoneInChain(el)) return true;
  if (useEl && hasDisplayNoneInChain(useEl)) return true;
  if (hasZeroOpacityInChain(el)) return true;
  if (useEl && hasZeroOpacityInChain(useEl)) return true;
  const visibility = getEffectivePresentationAttr(el, 'visibility', useEl);
  if (visibility !== null) {
    const v = visibility.toLowerCase();
    if (v === 'hidden' || v === 'collapse') return true;
  }
  return false;
}

export function isNoneValue(value: string | null): boolean {
  return value !== null && value.toLowerCase() === 'none';
}

export function isTransparentPaint(value: string | null): boolean {
  if (value === null) return false;
  const v = value.trim().toLowerCase();
  if (v === 'transparent') return true;
  const rgbaMatch = v.match(/^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,\s*([+-]?(?:\d+\.?\d*|\.\d+)(%)?)\s*\)$/);
  if (rgbaMatch) {
    const alpha = parseFloat(rgbaMatch[1]);
    if (Number.isFinite(alpha) && alpha <= 0) return true;
  }
  return false;
}

export function parseSvgLengthPx(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const match = trimmed.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|pt|pc|in|cm|mm)?$/i);
  if (!match) return fallback;
  const value = parseFloat(match[1]);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  const unit = (match[2] || 'px').toLowerCase();
  switch (unit) {
    case 'pt': return (value * 96) / 72;
    case 'pc': return value * 16;
    case 'in': return value * 96;
    case 'cm': return (value * 96) / 2.54;
    case 'mm': return (value * 96) / 25.4;
    default: return value;
  }
}

/** Removes the DOCTYPE declaration before parsing, so external DTDs are never fetched. */
export function stripSvgDoctype(svgString: string): string {
  return svgString.replace(/<!DOCTYPE(?:[^>"'[]|\[[^\]]*\])*>/gi, '');
}
