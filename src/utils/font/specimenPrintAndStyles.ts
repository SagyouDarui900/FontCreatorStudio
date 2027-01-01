export function buildTypeSpecimenCss(
  fontFaceCss: string,
  cssFontWeight: number | string,
  cssFontStyle: string
): string {
  return `    ${fontFaceCss}
    @page {
      size: A4;
      margin: 14mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      color: #0f172a;
      background: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page {
      max-width: 900px;
      margin: 0 auto;
    }
    header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      flex-wrap: wrap;
    }
    .title-block h1 {
      margin: 0;
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .title-block .subtitle {
      font-size: 13px;
      color: #047857;
      font-weight: 700;
      margin-top: 2px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(110px, 1fr));
      gap: 8px;
      margin-bottom: 20px;
      padding: 10px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      background: #f8fafc;
      font-size: 11px;
    }
    .meta-item strong {
      display: block;
      color: #475569;
      font-size: 10px;
    }
    .meta-item span {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-weight: 700;
    }
    section {
      margin-bottom: 22px;
      break-inside: avoid-page;
    }
    h2 {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #475569;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
      margin: 0 0 10px 0;
    }
    .waterfall-row {
      display: flex;
      align-items: baseline;
      gap: 12px;
      padding: 6px 0;
      border-bottom: 1px dashed #e2e8f0;
    }
    .size-label {
      width: 44px;
      flex-shrink: 0;
      font-size: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #64748b;
    }
    .waterfall-sample {
      font-family: 'SpecimenFont', serif, sans-serif;
      font-weight: ${cssFontWeight};
      font-style: ${cssFontStyle};
      overflow-wrap: anywhere;
      word-break: normal;
      line-height: 1.3;
    }
    .feature-compare-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 10px;
    }
    .feature-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 12px;
      background: #f8fafc;
    }
    .feature-card-label {
      font-size: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #475569;
      margin-bottom: 4px;
      font-weight: 700;
    }
    .feature-card-sample {
      font-family: 'SpecimenFont', serif, sans-serif;
      font-weight: ${cssFontWeight};
      font-style: ${cssFontStyle};
      font-size: 18pt;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    .vertical-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 12px;
    }
    .vertical-box {
      writing-mode: vertical-rl;
      font-family: 'SpecimenFont', serif, sans-serif;
      font-weight: ${cssFontWeight};
      font-style: ${cssFontStyle};
      font-size: 18pt;
      line-height: 1.7;
      height: 200px;
      width: 100%;
      padding: 12px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
    }
    .glyph-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
      gap: 6px;
    }
    .glyph-cell {
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 4px;
      text-align: center;
      break-inside: avoid;
    }
    .glyph-svg-wrap {
      width: 48px;
      height: 48px;
      margin: 0 auto 2px auto;
    }
    .glyph-svg-wrap svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .glyph-meta {
      display: flex;
      flex-direction: column;
      font-size: 9px;
      line-height: 1.25;
    }
    .glyph-char {
      font-weight: 700;
      font-size: 10px;
    }
    .glyph-code, .glyph-adv {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #64748b;
    }
    @media print {
      body { padding: 0; }
      .page { max-width: none; }
    }`;
}

export async function printTypeSpecimenHtml(html: string): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  document.querySelectorAll('iframe[data-specimen-print="true"]').forEach((el) => el.remove());

  const iframe = document.createElement('iframe');
  iframe.setAttribute('data-specimen-print', 'true');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  return new Promise<boolean>((resolve) => {
    let cleaned = false;
    let settled = false;
    let loadTimeoutId: ReturnType<typeof setTimeout> | null = null;
    let cleanupTimeoutId: ReturnType<typeof setTimeout> | null = null;

    const clearTimers = () => {
      if (loadTimeoutId !== null) {
        clearTimeout(loadTimeoutId);
        loadTimeoutId = null;
      }
      if (cleanupTimeoutId !== null) {
        clearTimeout(cleanupTimeoutId);
        cleanupTimeoutId = null;
      }
    };

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      clearTimers();
      iframe.remove();
    };

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    const triggerPrint = async () => {
      if (loadTimeoutId !== null) {
        clearTimeout(loadTimeoutId);
        loadTimeoutId = null;
      }
      if (cleaned) return;
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          finish(false);
          return;
        }
        const docFonts = (win.document as unknown as { fonts?: { ready?: Promise<unknown> } }).fonts;
        if (docFonts?.ready) {
          let fontTimeoutId: ReturnType<typeof setTimeout> | null = null;
          await Promise.race([
            docFonts.ready.catch(() => undefined),
            new Promise<void>((r) => {
              fontTimeoutId = setTimeout(r, 5000);
            }),
          ]);
          if (fontTimeoutId !== null) clearTimeout(fontTimeoutId);
        }
        if (cleaned) return;
        win.addEventListener?.('afterprint', cleanup, { once: true });
        win.focus?.();
        win.print?.();
        cleanupTimeoutId = setTimeout(cleanup, 60000);
        finish(true);
      } catch {
        cleanup();
        finish(false);
      }
    };

    loadTimeoutId = setTimeout(() => {
      cleanup();
      finish(false);
    }, 15000);

    iframe.addEventListener('load', () => {
      void triggerPrint();
    }, { once: true });
    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}
