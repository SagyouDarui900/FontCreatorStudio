import{Y as Z,a1 as j,b as ee,c as te,Q as ne}from"./index-BC9rS1rS.js";import"./vendor-paper-Cv2U0-XJ.js";import{sanitizeFontFilenamePart as N}from"./io-BdyvmO9X.js";const ae=[{id:"iroha",label:"いろは歌",description:"仮名47字の伝統的なパングラム",text:"いろはにほへと ちりぬるを わかよたれそ つねならむ うゐのおくやま けふこえて あさきゆめみし ゑひもせす"},{id:"ihatov",label:"イーハトーヴォ",description:"和文・カナ・漢字混植の見本文章",text:"あのイーハトーヴォのすきとおった風、夏でも底に冷たさをもつ青いそら、うつくしい森で飾られたモリーオ市、郊外のぎらぎらひかる草の波。"},{id:"pangram",label:"The Quick Brown...",description:"A〜Z 全英字＋数字パングラム",text:"The quick brown fox jumps over the lazy dog. 0123456789"}];function ie(a,n,e){if(a==="custom"){const o=n==null?void 0:n.trim();return o||(e==null?void 0:e.trim())||""}const i=ae.find(o=>o.id===a);return i?i.text:(n==null?void 0:n.trim())||(e==null?void 0:e.trim())||""}function d(a){return a.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function oe(a){const n=new Uint8Array(a),e=32768;let i="";for(let o=0;o<n.length;o+=e)i+=String.fromCharCode(...n.subarray(o,o+e));return typeof btoa=="function"?btoa(i):Buffer.from(n).toString("base64")}function se(a,n={}){var x,w,$,S,C,M;const e=a.metadata,i=e!=null&&e.unitsPerEm&&e.unitsPerEm>0?e.unitsPerEm:1e3,o=(e==null?void 0:e.familyName)||a.name||"CustomFont",c=(e==null?void 0:e.styleName)||"Regular",f=(e==null?void 0:e.designer)||"—",m=(e==null?void 0:e.version)||"Version 1.000",r=(e==null?void 0:e.ascender)??Math.round(i*.8),s=(e==null?void 0:e.descender)??Math.round(i*-.2),h=(e==null?void 0:e.usWeightClass)??400,v=Object.values(a.glyphs||{}).filter(t=>t&&typeof t.unicode=="number"&&Number.isFinite(t.unicode)).sort((t,p)=>t.unicode-p.unicode).map(t=>({glyph:t,contours:Z(t,e,a.pixelFontSettings)})).filter(t=>t.contours.length>0),g=v.map(t=>t.glyph),W=g.map(t=>t.char).filter(t=>!!(t&&t.trim())).slice(0,24).join(""),A=n.pattern&&n.pattern!=="custom"?ie(n.pattern):void 0,u=((x=n.sampleText)==null?void 0:x.trim())||A||W||"永青木あいうえおカキクケコ AaBbCc 012345",R=!!(($=(w=a.openTypeFeatures)==null?void 0:w.verticalWriting)!=null&&$.enabled),T=/[\u3040-\u30ff\u4e00-\u9fff]/.test(u),H=n.includeVerticalSection??(R||T),Y=(()=>{if(!n.fontBuffer||n.fontBuffer.byteLength===0)return"";const t=n.fontFormat||"otf",p=t==="woff2"?"font/woff2":t==="ttf"?"font/ttf":"font/otf",y=t==="woff2"?"woff2":t==="ttf"?"truetype":"opentype",l=oe(n.fontBuffer);return`
      @font-face {
        font-family: 'SpecimenFont';
        src: url('data:${p};base64,${l}') format('${y}');
        font-display: swap;
      }
    `})(),V=[12,16,22,30,42,56].map(t=>`
      <div class="waterfall-row">
        <span class="size-label">${t}pt</span>
        <div class="waterfall-sample" style="font-size:${t}pt;">${d(u)}</div>
      </div>`).join(`
`),G=v.slice(0,400).map(({glyph:t,contours:p})=>{const y=typeof t.advanceWidth=="number"&&Number.isFinite(t.advanceWidth)&&t.advanceWidth>0?t.advanceWidth:i,l=p.length>0?j(p):null,F=Math.round(i*.1),z=Math.round(i*.1),b=Math.floor(Math.min(0,l?l.minX:0)-F),B=Math.floor(Math.min(0,l?l.minY:0)-z),k=Math.ceil(Math.max(i,y,l?l.maxX:i)+F),I=r-Math.min(0,s),J=Math.ceil(Math.max(i,r,I,l?l.maxY:i)+z),K=`${b} ${B} ${k-b} ${J-B}`,Q=ee(p).map(E=>`<path d="${E.d}" fill="#0f172a" fill-rule="${E.fillRule}" />`).join("")||`<path d="${te(p)}" fill="#0f172a" />`,P=`U+${t.unicode.toString(16).toUpperCase().padStart(4,"0")}`,_=d(t.char||"");return`
      <div class="glyph-cell">
        <div class="glyph-svg-wrap">
          <svg viewBox="${K}" xmlns="http://www.w3.org/2000/svg">
            <line x1="${b}" y1="${r}" x2="${k}" y2="${r}" stroke="#cbd5e1" stroke-width="${Math.max(2,Math.round(i*.008))}" />
            ${Q}
          </svg>
        </div>
        <div class="glyph-meta">
          <span class="glyph-char">${_||P}</span>
          <span class="glyph-code">${P}</span>
          <span class="glyph-adv">w:${Math.round(t.advanceWidth||i)}</span>
        </div>
      </div>`}).join(`
`),U=Object.keys(a.kerning||{}).length,X=(a.kerningClassPairs||[]).filter(t=>t.enabled).length,O=(((S=a.openTypeFeatures)==null?void 0:S.ligatures)||[]).filter(t=>t.enabled).length,L=(((C=a.openTypeFeatures)==null?void 0:C.contextualAlternates)||[]).filter(t=>t.enabled).length,q=(((M=a.openTypeFeatures)==null?void 0:M.stylisticSets)||[]).filter(t=>t.enabled).length,D=Object.keys(a.ivsVariants||{}).length;return`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>${d(o)} ${d(c)} — Type Specimen</title>
  <style>
    ${Y}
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
      overflow-wrap: anywhere;
      word-break: normal;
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
        <h1>${d(o)}</h1>
        <div class="subtitle">${d(c)} — Type Specimen Sheet</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div>Designer: ${d(f)}</div>
        <div>${d(m)}</div>
      </div>
    </header>

    <div class="meta-grid">
      <div class="meta-item"><strong>UPM / Weight</strong><span>${i} / ${h}</span></div>
      <div class="meta-item"><strong>Ascender / Descender</strong><span>${r} / ${s}</span></div>
      <div class="meta-item"><strong>収録グリフ / IVS</strong><span>${g.length}字 / ${D}</span></div>
      <div class="meta-item"><strong>Kern / Class / OT</strong><span>${U}p / ${X}c / L${O} C${L} S${q}</span></div>
    </div>

    <section>
      <h2>Waterfall Size Samples (横組み見本)</h2>
      ${V}
    </section>

    ${H?`
    <section>
      <h2>Vertical Typesetting Sample (縦書き見本)</h2>
      <div class="vertical-box">${d(u)}</div>
    </section>`:""}

    <section>
      <h2>Glyph Repertoire (${g.length}${g.length>400?" / 先頭400字表示":"字"})</h2>
      <div class="glyph-grid">
        ${G}
      </div>
    </section>
  </div>
</body>
</html>`}async function he(a){if(typeof document>"u")return!1;document.querySelectorAll('iframe[data-specimen-print="true"]').forEach(e=>e.remove());const n=document.createElement("iframe");return n.setAttribute("data-specimen-print","true"),n.setAttribute("aria-hidden","true"),n.style.position="fixed",n.style.right="0",n.style.bottom="0",n.style.width="0",n.style.height="0",n.style.border="0",n.style.opacity="0",n.style.pointerEvents="none",new Promise(e=>{let i=!1;const o=()=>{i||(i=!0,n.remove())},c=async()=>{var f,m,r;try{const s=n.contentWindow;if(!s){o(),e(!1);return}const h=s.document.fonts;h!=null&&h.ready&&await h.ready.catch(()=>{}),(f=s.addEventListener)==null||f.call(s,"afterprint",o,{once:!0}),(m=s.focus)==null||m.call(s),(r=s.print)==null||r.call(s),setTimeout(o,6e4),e(!0)}catch{o(),e(!1)}};n.addEventListener("load",()=>{c()},{once:!0}),n.srcdoc=a,document.body.appendChild(n)})}function ge(a,n={}){var m,r;const e=se(a,n),i=N((m=a.metadata)==null?void 0:m.familyName,"CustomFont"),o=N((r=a.metadata)==null?void 0:r.styleName,"Regular"),c=`${i}-${o}-specimen.html`,f=new Blob([e],{type:"text/html;charset=utf-8"});return ne(f,c),c}export{ae as S,se as b,ge as d,he as p,ie as r};
