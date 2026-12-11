import{O as F,b as D,c as I}from"./index-mxPB9PsB.js";import"./vendor-paper-IsAtwPBh.js";import{sanitizeFontFilenamePart as z}from"./io-4SLAFLT5.js";import{d as J}from"./download-BooRC4M7.js";function r(a){return a.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function K(a){const n=new Uint8Array(a),e=32768;let s="";for(let o=0;o<n.length;o+=e)s+=String.fromCharCode(...n.subarray(o,o+e));return typeof btoa=="function"?btoa(s):Buffer.from(n).toString("base64")}function q(a,n={}){var u,y,b,x,v,w;const e=a.metadata,s=e!=null&&e.unitsPerEm&&e.unitsPerEm>0?e.unitsPerEm:1e3,o=(e==null?void 0:e.familyName)||a.name||"CustomFont",d=(e==null?void 0:e.styleName)||"Regular",c=(e==null?void 0:e.designer)||"—",p=(e==null?void 0:e.version)||"Version 1.000",l=(e==null?void 0:e.ascender)??Math.round(s*.8),i=(e==null?void 0:e.descender)??Math.round(s*-.2),f=(e==null?void 0:e.usWeightClass)??400,g=Object.values(a.glyphs||{}).filter(t=>t&&typeof t.unicode=="number"&&Number.isFinite(t.unicode)).sort((t,m)=>t.unicode-m.unicode).filter(t=>F(t,e,a.pixelFontSettings).length>0),T=g.map(t=>t.char).filter(t=>!!(t&&t.trim())).slice(0,24).join(""),h=((u=n.sampleText)==null?void 0:u.trim())||T||"永青木あいうえおカキクケコ AaBbCc 012345",B=!!((b=(y=a.openTypeFeatures)==null?void 0:y.verticalWriting)!=null&&b.enabled),M=/[\u3040-\u30ff\u4e00-\u9fff]/.test(h),P=n.includeVerticalSection??(B||M),N=(()=>{if(!n.fontBuffer||n.fontBuffer.byteLength===0)return"";const t=n.fontFormat||"otf",m=t==="woff2"?"font/woff2":t==="ttf"?"font/ttf":"font/otf",$=t==="woff2"?"woff2":t==="ttf"?"truetype":"opentype",S=K(n.fontBuffer);return`
      @font-face {
        font-family: 'SpecimenFont';
        src: url('data:${m};base64,${S}') format('${$}');
        font-display: swap;
      }
    `})(),R=[12,16,22,30,42,56].map(t=>`
      <div class="waterfall-row">
        <span class="size-label">${t}pt</span>
        <div class="waterfall-sample" style="font-size:${t}pt;">${r(h)}</div>
      </div>`).join(`
`),E=g.slice(0,400).map(t=>{const m=F(t,e,a.pixelFontSettings),W=D(m).map(k=>`<path d="${k.d}" fill="#0f172a" fill-rule="${k.fillRule}" />`).join("")||`<path d="${I(m)}" fill="#0f172a" />`,C=`U+${t.unicode.toString(16).toUpperCase().padStart(4,"0")}`,L=r(t.char||"");return`
      <div class="glyph-cell">
        <div class="glyph-svg-wrap">
          <svg viewBox="0 0 ${s} ${s}" xmlns="http://www.w3.org/2000/svg">
            <line x1="0" y1="${l}" x2="${s}" y2="${l}" stroke="#cbd5e1" stroke-width="${Math.max(2,Math.round(s*.008))}" />
            ${W}
          </svg>
        </div>
        <div class="glyph-meta">
          <span class="glyph-char">${L||C}</span>
          <span class="glyph-code">${C}</span>
          <span class="glyph-adv">w:${Math.round(t.advanceWidth||s)}</span>
        </div>
      </div>`}).join(`
`),H=Object.keys(a.kerning||{}).length,V=(a.kerningClassPairs||[]).filter(t=>t.enabled).length,A=(((x=a.openTypeFeatures)==null?void 0:x.ligatures)||[]).filter(t=>t.enabled).length,G=(((v=a.openTypeFeatures)==null?void 0:v.contextualAlternates)||[]).filter(t=>t.enabled).length,O=(((w=a.openTypeFeatures)==null?void 0:w.stylisticSets)||[]).filter(t=>t.enabled).length,U=Object.keys(a.ivsVariants||{}).length;return`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>${r(o)} ${r(d)} — Type Specimen</title>
  <style>
    ${N}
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
      word-break: break-all;
      line-height: 1.3;
    }
    .vertical-box {
      writing-mode: vertical-rl;
      font-family: 'SpecimenFont', serif, sans-serif;
      font-size: 20pt;
      line-height: 1.7;
      height: 190px;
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
    }
  </style>
</head>
<body>
  <div class="page">
    <header>
      <div class="title-block">
        <h1>${r(o)}</h1>
        <div class="subtitle">${r(d)} — Type Specimen Sheet</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div>Designer: ${r(c)}</div>
        <div>${r(p)}</div>
      </div>
    </header>

    <div class="meta-grid">
      <div class="meta-item"><strong>UPM / Weight</strong><span>${s} / ${f}</span></div>
      <div class="meta-item"><strong>Ascender / Descender</strong><span>${l} / ${i}</span></div>
      <div class="meta-item"><strong>収録グリフ / IVS</strong><span>${g.length}字 / ${U}</span></div>
      <div class="meta-item"><strong>Kern / Class / OT</strong><span>${H}p / ${V}c / L${A} C${G} S${O}</span></div>
    </div>

    <section>
      <h2>Waterfall Size Samples (横組み見本)</h2>
      ${R}
    </section>

    ${P?`
    <section>
      <h2>Vertical Typesetting Sample (縦書き見本)</h2>
      <div class="vertical-box">${r(h)}</div>
    </section>`:""}

    <section>
      <h2>Glyph Repertoire (${g.length}${g.length>400?" / 先頭400字表示":"字"})</h2>
      <div class="glyph-grid">
        ${E}
      </div>
    </section>
  </div>
</body>
</html>`}async function ee(a){if(typeof document>"u")return!1;const n=document.createElement("iframe");return n.setAttribute("aria-hidden","true"),n.style.position="fixed",n.style.right="0",n.style.bottom="0",n.style.width="0",n.style.height="0",n.style.border="0",n.style.opacity="0",n.style.pointerEvents="none",new Promise(e=>{let s=!1;const o=()=>{s||(s=!0,n.remove())},d=async()=>{var c,p,l;try{const i=n.contentWindow;if(!i){o(),e(!1);return}const f=i.document.fonts;f!=null&&f.ready&&await f.ready.catch(()=>{}),(c=i.addEventListener)==null||c.call(i,"afterprint",o,{once:!0}),(p=i.focus)==null||p.call(i),(l=i.print)==null||l.call(i),setTimeout(o,1500),e(!0)}catch{o(),e(!1)}};n.addEventListener("load",()=>{d()},{once:!0}),n.srcdoc=a,document.body.appendChild(n)})}function te(a,n={}){var p,l;const e=q(a,n),s=z((p=a.metadata)==null?void 0:p.familyName,"CustomFont"),o=z((l=a.metadata)==null?void 0:l.styleName,"Regular"),d=`${s}-${o}-specimen.html`,c=new Blob([e],{type:"text/html;charset=utf-8"});return J(c,d),d}export{q as b,te as d,ee as p};
