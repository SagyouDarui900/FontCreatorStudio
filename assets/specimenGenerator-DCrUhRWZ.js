import{P as E,a0 as Z,b as j,c as ee}from"./index-B2gxqze7.js";import"./vendor-paper-CCtFQ5z4.js";import{sanitizeFontFilenamePart as N}from"./io-BxyZnpCu.js";import{d as te}from"./download-D4AIoZRS.js";const ne=[{id:"iroha",label:"いろは歌",description:"仮名47字の伝統的なパングラム",text:"いろはにほへと ちりぬるを わかよたれそ つねならむ うゐのおくやま けふこえて あさきゆめみし ゑひもせす"},{id:"ihatov",label:"イーハトーヴォ",description:"和文・カナ・漢字混植の見本文章",text:"あのイーハトーヴォのすきとおった風、夏でも底に冷たさをもつ青いそら、うつくしい森で飾られたモリーオ市、郊外のぎらぎらひかる草の波。"},{id:"pangram",label:"The Quick Brown...",description:"A〜Z 全英字＋数字パングラム",text:"The quick brown fox jumps over the lazy dog. 0123456789"}];function ae(a,t,e){if(a==="custom"){const o=t==null?void 0:t.trim();return o||(e==null?void 0:e.trim())||""}const i=ne.find(o=>o.id===a);return i?i.text:(t==null?void 0:t.trim())||(e==null?void 0:e.trim())||""}function d(a){return a.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function ie(a){const t=new Uint8Array(a),e=32768;let i="";for(let o=0;o<t.length;o+=e)i+=String.fromCharCode(...t.subarray(o,o+e));return typeof btoa=="function"?btoa(i):Buffer.from(t).toString("base64")}function oe(a,t={}){var v,x,w,$,S,C;const e=a.metadata,i=e!=null&&e.unitsPerEm&&e.unitsPerEm>0?e.unitsPerEm:1e3,o=(e==null?void 0:e.familyName)||a.name||"CustomFont",c=(e==null?void 0:e.styleName)||"Regular",f=(e==null?void 0:e.designer)||"—",m=(e==null?void 0:e.version)||"Version 1.000",r=(e==null?void 0:e.ascender)??Math.round(i*.8),s=(e==null?void 0:e.descender)??Math.round(i*-.2),h=(e==null?void 0:e.usWeightClass)??400,g=Object.values(a.glyphs||{}).filter(n=>n&&typeof n.unicode=="number"&&Number.isFinite(n.unicode)).sort((n,p)=>n.unicode-p.unicode).filter(n=>E(n,e,a.pixelFontSettings).length>0),W=g.map(n=>n.char).filter(n=>!!(n&&n.trim())).slice(0,24).join(""),A=t.pattern&&t.pattern!=="custom"?ae(t.pattern):void 0,u=((v=t.sampleText)==null?void 0:v.trim())||A||W||"永青木あいうえおカキクケコ AaBbCc 012345",R=!!((w=(x=a.openTypeFeatures)==null?void 0:x.verticalWriting)!=null&&w.enabled),T=/[\u3040-\u30ff\u4e00-\u9fff]/.test(u),H=t.includeVerticalSection??(R||T),V=(()=>{if(!t.fontBuffer||t.fontBuffer.byteLength===0)return"";const n=t.fontFormat||"otf",p=n==="woff2"?"font/woff2":n==="ttf"?"font/ttf":"font/otf",y=n==="woff2"?"woff2":n==="ttf"?"truetype":"opentype",l=ie(t.fontBuffer);return`
      @font-face {
        font-family: 'SpecimenFont';
        src: url('data:${p};base64,${l}') format('${y}');
        font-display: swap;
      }
    `})(),Y=[12,16,22,30,42,56].map(n=>`
      <div class="waterfall-row">
        <span class="size-label">${n}pt</span>
        <div class="waterfall-sample" style="font-size:${n}pt;">${d(u)}</div>
      </div>`).join(`
`),G=g.slice(0,400).map(n=>{const p=E(n,e,a.pixelFontSettings),y=typeof n.advanceWidth=="number"&&Number.isFinite(n.advanceWidth)&&n.advanceWidth>0?n.advanceWidth:i,l=p.length>0?Z(p):null,M=Math.round(i*.1),F=Math.round(i*.1),b=Math.floor(Math.min(0,l?l.minX:0)-M),z=Math.floor(Math.min(0,l?l.minY:0)-F),B=Math.ceil(Math.max(i,y,l?l.maxX:i)+M),I=r-Math.min(0,s),J=Math.ceil(Math.max(i,r,I,l?l.maxY:i)+F),K=`${b} ${z} ${B-b} ${J-z}`,_=j(p).map(P=>`<path d="${P.d}" fill="#0f172a" fill-rule="${P.fillRule}" />`).join("")||`<path d="${ee(p)}" fill="#0f172a" />`,k=`U+${n.unicode.toString(16).toUpperCase().padStart(4,"0")}`,Q=d(n.char||"");return`
      <div class="glyph-cell">
        <div class="glyph-svg-wrap">
          <svg viewBox="${K}" xmlns="http://www.w3.org/2000/svg">
            <line x1="${b}" y1="${r}" x2="${B}" y2="${r}" stroke="#cbd5e1" stroke-width="${Math.max(2,Math.round(i*.008))}" />
            ${_}
          </svg>
        </div>
        <div class="glyph-meta">
          <span class="glyph-char">${Q||k}</span>
          <span class="glyph-code">${k}</span>
          <span class="glyph-adv">w:${Math.round(n.advanceWidth||i)}</span>
        </div>
      </div>`}).join(`
`),U=Object.keys(a.kerning||{}).length,X=(a.kerningClassPairs||[]).filter(n=>n.enabled).length,O=((($=a.openTypeFeatures)==null?void 0:$.ligatures)||[]).filter(n=>n.enabled).length,L=(((S=a.openTypeFeatures)==null?void 0:S.contextualAlternates)||[]).filter(n=>n.enabled).length,q=(((C=a.openTypeFeatures)==null?void 0:C.stylisticSets)||[]).filter(n=>n.enabled).length,D=Object.keys(a.ivsVariants||{}).length;return`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>${d(o)} ${d(c)} — Type Specimen</title>
  <style>
    ${V}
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
      ${Y}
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
</html>`}async function he(a){if(typeof document>"u")return!1;document.querySelectorAll('iframe[data-specimen-print="true"]').forEach(e=>e.remove());const t=document.createElement("iframe");return t.setAttribute("data-specimen-print","true"),t.setAttribute("aria-hidden","true"),t.style.position="fixed",t.style.right="0",t.style.bottom="0",t.style.width="0",t.style.height="0",t.style.border="0",t.style.opacity="0",t.style.pointerEvents="none",new Promise(e=>{let i=!1;const o=()=>{i||(i=!0,t.remove())},c=async()=>{var f,m,r;try{const s=t.contentWindow;if(!s){o(),e(!1);return}const h=s.document.fonts;h!=null&&h.ready&&await h.ready.catch(()=>{}),(f=s.addEventListener)==null||f.call(s,"afterprint",o,{once:!0}),(m=s.focus)==null||m.call(s),(r=s.print)==null||r.call(s),setTimeout(o,6e4),e(!0)}catch{o(),e(!1)}};t.addEventListener("load",()=>{c()},{once:!0}),t.srcdoc=a,document.body.appendChild(t)})}function ge(a,t={}){var m,r;const e=oe(a,t),i=N((m=a.metadata)==null?void 0:m.familyName,"CustomFont"),o=N((r=a.metadata)==null?void 0:r.styleName,"Regular"),c=`${i}-${o}-specimen.html`,f=new Blob([e],{type:"text/html;charset=utf-8"});return te(f,c),c}export{ne as S,oe as b,ge as d,he as p,ae as r};
