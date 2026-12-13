import{O as P,X as Z,b as _,c as j}from"./index-D2_nKW2s.js";import"./vendor-paper-BlMSn0xc.js";import{sanitizeFontFilenamePart as N}from"./io-C-ccUs3J.js";import{d as ee}from"./download-BooRC4M7.js";function d(a){return a.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function te(a){const n=new Uint8Array(a),e=32768;let o="";for(let s=0;s<n.length;s+=e)o+=String.fromCharCode(...n.subarray(s,s+e));return typeof btoa=="function"?btoa(o):Buffer.from(n).toString("base64")}function ne(a,n={}){var x,v,$,w,S,C;const e=a.metadata,o=e!=null&&e.unitsPerEm&&e.unitsPerEm>0?e.unitsPerEm:1e3,s=(e==null?void 0:e.familyName)||a.name||"CustomFont",p=(e==null?void 0:e.styleName)||"Regular",m=(e==null?void 0:e.designer)||"—",f=(e==null?void 0:e.version)||"Version 1.000",r=(e==null?void 0:e.ascender)??Math.round(o*.8),i=(e==null?void 0:e.descender)??Math.round(o*-.2),h=(e==null?void 0:e.usWeightClass)??400,g=Object.values(a.glyphs||{}).filter(t=>t&&typeof t.unicode=="number"&&Number.isFinite(t.unicode)).sort((t,c)=>t.unicode-c.unicode).filter(t=>P(t,e,a.pixelFontSettings).length>0),W=g.map(t=>t.char).filter(t=>!!(t&&t.trim())).slice(0,24).join(""),u=((x=n.sampleText)==null?void 0:x.trim())||W||"永青木あいうえおカキクケコ AaBbCc 012345",E=!!(($=(v=a.openTypeFeatures)==null?void 0:v.verticalWriting)!=null&&$.enabled),R=/[\u3040-\u30ff\u4e00-\u9fff]/.test(u),A=n.includeVerticalSection??(E||R),H=(()=>{if(!n.fontBuffer||n.fontBuffer.byteLength===0)return"";const t=n.fontFormat||"otf",c=t==="woff2"?"font/woff2":t==="ttf"?"font/ttf":"font/otf",y=t==="woff2"?"woff2":t==="ttf"?"truetype":"opentype",l=te(n.fontBuffer);return`
      @font-face {
        font-family: 'SpecimenFont';
        src: url('data:${c};base64,${l}') format('${y}');
        font-display: swap;
      }
    `})(),V=[12,16,22,30,42,56].map(t=>`
      <div class="waterfall-row">
        <span class="size-label">${t}pt</span>
        <div class="waterfall-sample" style="font-size:${t}pt;">${d(u)}</div>
      </div>`).join(`
`),Y=g.slice(0,400).map(t=>{const c=P(t,e,a.pixelFontSettings),y=typeof t.advanceWidth=="number"&&Number.isFinite(t.advanceWidth)&&t.advanceWidth>0?t.advanceWidth:o,l=c.length>0?Z(c):null,k=Math.round(o*.1),F=Math.round(o*.1),b=Math.floor(Math.min(0,l?l.minX:0)-k),M=Math.floor(Math.min(0,l?l.minY:0)-F),z=Math.ceil(Math.max(o,y,l?l.maxX:o)+k),q=r-Math.min(0,i),I=Math.ceil(Math.max(o,r,q,l?l.maxY:o)+F),J=`${b} ${M} ${z-b} ${I-M}`,K=_(c).map(B=>`<path d="${B.d}" fill="#0f172a" fill-rule="${B.fillRule}" />`).join("")||`<path d="${j(c)}" fill="#0f172a" />`,T=`U+${t.unicode.toString(16).toUpperCase().padStart(4,"0")}`,Q=d(t.char||"");return`
      <div class="glyph-cell">
        <div class="glyph-svg-wrap">
          <svg viewBox="${J}" xmlns="http://www.w3.org/2000/svg">
            <line x1="${b}" y1="${r}" x2="${z}" y2="${r}" stroke="#cbd5e1" stroke-width="${Math.max(2,Math.round(o*.008))}" />
            ${K}
          </svg>
        </div>
        <div class="glyph-meta">
          <span class="glyph-char">${Q||T}</span>
          <span class="glyph-code">${T}</span>
          <span class="glyph-adv">w:${Math.round(t.advanceWidth||o)}</span>
        </div>
      </div>`}).join(`
`),G=Object.keys(a.kerning||{}).length,O=(a.kerningClassPairs||[]).filter(t=>t.enabled).length,U=(((w=a.openTypeFeatures)==null?void 0:w.ligatures)||[]).filter(t=>t.enabled).length,X=(((S=a.openTypeFeatures)==null?void 0:S.contextualAlternates)||[]).filter(t=>t.enabled).length,L=(((C=a.openTypeFeatures)==null?void 0:C.stylisticSets)||[]).filter(t=>t.enabled).length,D=Object.keys(a.ivsVariants||{}).length;return`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>${d(s)} ${d(p)} — Type Specimen</title>
  <style>
    ${H}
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
        <h1>${d(s)}</h1>
        <div class="subtitle">${d(p)} — Type Specimen Sheet</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div>Designer: ${d(m)}</div>
        <div>${d(f)}</div>
      </div>
    </header>

    <div class="meta-grid">
      <div class="meta-item"><strong>UPM / Weight</strong><span>${o} / ${h}</span></div>
      <div class="meta-item"><strong>Ascender / Descender</strong><span>${r} / ${i}</span></div>
      <div class="meta-item"><strong>収録グリフ / IVS</strong><span>${g.length}字 / ${D}</span></div>
      <div class="meta-item"><strong>Kern / Class / OT</strong><span>${G}p / ${O}c / L${U} C${X} S${L}</span></div>
    </div>

    <section>
      <h2>Waterfall Size Samples (横組み見本)</h2>
      ${V}
    </section>

    ${A?`
    <section>
      <h2>Vertical Typesetting Sample (縦書き見本)</h2>
      <div class="vertical-box">${d(u)}</div>
    </section>`:""}

    <section>
      <h2>Glyph Repertoire (${g.length}${g.length>400?" / 先頭400字表示":"字"})</h2>
      <div class="glyph-grid">
        ${Y}
      </div>
    </section>
  </div>
</body>
</html>`}async function pe(a){if(typeof document>"u")return!1;document.querySelectorAll('iframe[data-specimen-print="true"]').forEach(e=>e.remove());const n=document.createElement("iframe");return n.setAttribute("data-specimen-print","true"),n.setAttribute("aria-hidden","true"),n.style.position="fixed",n.style.right="0",n.style.bottom="0",n.style.width="0",n.style.height="0",n.style.border="0",n.style.opacity="0",n.style.pointerEvents="none",new Promise(e=>{let o=!1;const s=()=>{o||(o=!0,n.remove())},p=async()=>{var m,f,r;try{const i=n.contentWindow;if(!i){s(),e(!1);return}const h=i.document.fonts;h!=null&&h.ready&&await h.ready.catch(()=>{}),(m=i.addEventListener)==null||m.call(i,"afterprint",s,{once:!0}),(f=i.focus)==null||f.call(i),(r=i.print)==null||r.call(i),setTimeout(s,6e4),e(!0)}catch{s(),e(!1)}};n.addEventListener("load",()=>{p()},{once:!0}),n.srcdoc=a,document.body.appendChild(n)})}function fe(a,n={}){var f,r;const e=ne(a,n),o=N((f=a.metadata)==null?void 0:f.familyName,"CustomFont"),s=N((r=a.metadata)==null?void 0:r.styleName,"Regular"),p=`${o}-${s}-specimen.html`,m=new Blob([e],{type:"text/html;charset=utf-8"});return ee(m,p),p}export{ne as b,fe as d,pe as p};
