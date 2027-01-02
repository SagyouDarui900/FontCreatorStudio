import{ab as ce,R as pe,b as fe,c as me,a6 as ue}from"./index-BVAXht6q.js";import"./ttfTables-DepS_asd.js";import{r as he,s as V}from"./ioWebFontAssets-BCMCW_4J.js";function ge(i,t,e){return`    ${i}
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
      font-weight: ${t};
      font-style: ${e};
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
      font-weight: ${t};
      font-style: ${e};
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
      font-weight: ${t};
      font-style: ${e};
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
    }`}async function Te(i){if(typeof document>"u")return!1;document.querySelectorAll('iframe[data-specimen-print="true"]').forEach(e=>e.remove());const t=document.createElement("iframe");return t.setAttribute("data-specimen-print","true"),t.setAttribute("aria-hidden","true"),t.setAttribute("sandbox","allow-modals allow-same-origin"),t.style.position="fixed",t.style.right="0",t.style.bottom="0",t.style.width="0",t.style.height="0",t.style.border="0",t.style.opacity="0",t.style.pointerEvents="none",new Promise(e=>{let a=!1,s=!1,l=null,f=null;const g=()=>{l!==null&&(clearTimeout(l),l=null),f!==null&&(clearTimeout(f),f=null)},r=()=>{a||(a=!0,g(),t.remove())},u=y=>{s||(s=!0,e(y))},S=async()=>{var y,b,h;if(l!==null&&(clearTimeout(l),l=null),!a)try{const d=t.contentWindow;if(!d){r(),u(!1);return}const v=d.document.fonts;if(v!=null&&v.ready){let c=null;await Promise.race([v.ready.catch(()=>{}),new Promise(M=>{c=setTimeout(M,5e3)})]),c!==null&&clearTimeout(c)}if(a)return;(y=d.addEventListener)==null||y.call(d,"afterprint",r,{once:!0}),(b=d.focus)==null||b.call(d),(h=d.print)==null||h.call(d),f=setTimeout(r,6e4),u(!0)}catch{r(),u(!1)}};l=setTimeout(()=>{r(),u(!1)},15e3),t.addEventListener("load",()=>{S()},{once:!0}),t.srcdoc=i,document.body.appendChild(t)})}const ve=[{id:"iroha",label:"いろは歌",description:"仮名47字の伝統的なパングラム",text:"いろはにほへと ちりぬるを わかよたれそ つねならむ うゐのおくやま けふこえて あさきゆめみし ゑひもせす"},{id:"ihatov",label:"イーハトーヴォ",description:"和文・カナ・漢字混植の見本文章",text:"あのイーハトーヴォのすきとおった風、夏でも底に冷たさをもつ青いそら、うつくしい森で飾られたモリーオ市、郊外のぎらぎらひかる草の波。"},{id:"pangram",label:"The Quick Brown...",description:"A〜Z 全英字＋数字パングラム",text:"The quick brown fox jumps over the lazy dog. 0123456789"}];function ye(i,t,e){if(i==="custom"){const s=t==null?void 0:t.trim();return s||(e==null?void 0:e.trim())||""}const a=ve.find(s=>s.id===i);return a?a.text:(t==null?void 0:t.trim())||(e==null?void 0:e.trim())||""}const G=15*1024*1024;function o(i){return i.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function be(i){const t=new Uint8Array(i),e=32768;let a="";for(let s=0;s<t.length;s+=e)a+=String.fromCharCode(...t.subarray(s,s+e));return typeof btoa=="function"?btoa(a):Buffer.from(t).toString("base64")}function xe(i,t={}){var N,B,k,E,P,A,W;const e=i.metadata,a=e!=null&&e.unitsPerEm&&e.unitsPerEm>0?e.unitsPerEm:1e3,s=(e==null?void 0:e.familyName)||i.name||"CustomFont",l=(e==null?void 0:e.styleName)||"Regular",f=(e==null?void 0:e.designer)||"—",g=(e==null?void 0:e.version)||"Version 1.000",r=typeof(e==null?void 0:e.ascender)=="number"&&Number.isFinite(e.ascender)?e.ascender:Math.round(a*.8),u=typeof(e==null?void 0:e.descender)=="number"&&Number.isFinite(e.descender)?e.descender:Math.round(a*-.2),S=typeof(e==null?void 0:e.usWeightClass)=="number"&&Number.isFinite(e.usWeightClass)?e.usWeightClass:400,b=Object.values(i.glyphs||{}).filter(n=>n&&typeof n.unicode=="number"&&Number.isFinite(n.unicode)).sort((n,m)=>n.unicode-m.unicode).map(n=>({glyph:n,contours:ce(n,e,i.pixelFontSettings)})).filter(n=>n.contours.length>0),h=b.map(n=>n.glyph),d=h.map(n=>n.char).filter(n=>!!(n&&n.trim())).slice(0,24).join(""),v=t.pattern&&t.pattern!=="custom"?ye(t.pattern):void 0,c=((N=t.sampleText)==null?void 0:N.trim())||v||d||"永青木あいうえおカキクケコ AaBbCc 012345",M=!!((k=(B=i.openTypeFeatures)==null?void 0:B.verticalWriting)!=null&&k.enabled),O=/[\u3040-\u30ff\u4e00-\u9fff]/.test(c),U=t.includeVerticalSection??(M||O),{cssFontWeight:F,cssFontStyle:T}=he(e),z=!!t.fontBuffer&&(((E=t.fontBuffer)==null?void 0:E.byteLength)??0)>G,_=(()=>{if(!t.fontBuffer||t.fontBuffer.byteLength===0||z)return"";const n=t.fontFormat||"otf",m=n==="woff2"?"font/woff2":n==="ttf"?"font/ttf":"font/otf",C=n==="woff2"?"woff2":n==="ttf"?"truetype":"opentype",p=be(t.fontBuffer);return`
      @font-face {
        font-family: 'SpecimenFont';
        src: url('data:${m};base64,${p}') format('${C}');
        font-weight: ${F};
        font-style: ${T};
        font-display: swap;
      }
    `})(),q=[12,16,22,30,42,56].map(n=>`
      <div class="waterfall-row">
        <span class="size-label">${n}pt</span>
        <div class="waterfall-sample" style="font-size:${n}pt;">${o(c)}</div>
      </div>`).join(`
`),D=b.slice(0,400).map(({glyph:n,contours:m})=>{const C=typeof n.advanceWidth=="number"&&Number.isFinite(n.advanceWidth)&&n.advanceWidth>0?n.advanceWidth:a,p=m.length>0?pe(m):null,R=Math.round(a*.1),H=Math.round(a*.1),x=Math.floor(Math.min(0,p?p.minX:0)-R),w=Math.floor(Math.min(0,p?p.minY:0)-H),$=Math.ceil(Math.max(a,C,p?p.maxX:a)+R),te=r-Math.min(0,u),I=Math.ceil(Math.max(a,r,te,p?p.maxY:a)+H),X=Number.isFinite(x)?x:0,ne=Number.isFinite(w)?w:0,ae=Number.isFinite($)?$:a,ie=Number.isFinite($-x)?$-x:a,se=Number.isFinite(I-w)?I-w:a,re=`${X} ${ne} ${ie} ${se}`,oe=fe(m).map(L=>{const de=L.fillRule==="evenodd"?"evenodd":"nonzero";return`<path d="${o(L.d)}" fill="#0f172a" fill-rule="${de}" />`}).join("")||`<path d="${o(me(m))}" fill="#0f172a" />`,Y=`U+${n.unicode.toString(16).toUpperCase().padStart(4,"0")}`,le=o(n.char||"");return`
      <div class="glyph-cell">
        <div class="glyph-svg-wrap">
          <svg viewBox="${re}" xmlns="http://www.w3.org/2000/svg">
            <line x1="${X}" y1="${r}" x2="${ae}" y2="${r}" stroke="#cbd5e1" stroke-width="${Math.max(2,Math.round(a*.008))}" />
            ${oe}
          </svg>
        </div>
        <div class="glyph-meta">
          <span class="glyph-char">${le||Y}</span>
          <span class="glyph-code">${Y}</span>
          <span class="glyph-adv">w:${Math.round(n.advanceWidth||a)}</span>
        </div>
      </div>`}).join(`
`),J=Object.keys(i.kerning||{}).length,K=(i.kerningClassPairs||[]).filter(n=>n.enabled).length,Q=(((P=i.openTypeFeatures)==null?void 0:P.ligatures)||[]).filter(n=>n.enabled).length,Z=(((A=i.openTypeFeatures)==null?void 0:A.contextualAlternates)||[]).filter(n=>n.enabled).length,j=(((W=i.openTypeFeatures)==null?void 0:W.stylisticSets)||[]).filter(n=>n.enabled).length,ee=Object.keys(i.ivsVariants||{}).length;return`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>${o(s)} ${o(l)} — Type Specimen</title>
  <style>
${ge(_,F,T)}
  </style>
</head>
<body>
  <div class="page">
    <header>
      <div class="title-block">
        <h1>${o(s)}</h1>
        <div class="subtitle">${o(l)} — Type Specimen Sheet</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div>Designer: ${o(f)}</div>
        <div>${o(g)}</div>
      </div>
    </header>

    <div class="meta-grid">
      <div class="meta-item"><strong>UPM / Weight</strong><span>${a} / ${S}</span></div>
      <div class="meta-item"><strong>Ascender / Descender</strong><span>${r} / ${u}</span></div>
      <div class="meta-item"><strong>収録グリフ / IVS</strong><span>${h.length}字 / ${ee}</span></div>
      <div class="meta-item"><strong>Kern / Class / OT</strong><span>${J}p / ${K}c / L${Q} C${Z} S${j}</span></div>
    </div>
    ${z?`<p style="margin:0 0 14px 0;padding:8px 10px;border:1px solid #f59e0b;border-radius:6px;background:#fffbeb;color:#92400e;font-size:11px;">フォントデータが大容量（${Math.round(G/(1024*1024))}MB超）のため、HTMLへのフォント埋め込みを省略し、グリフSVGおよびシステム代替フォントで表示しています。</p>`:""}

    <section>
      <h2>Waterfall Size Samples (横組み見本)</h2>
      ${q}
    </section>

    <section>
      <h2>OpenType Feature Comparison (プロポーショナル詰め・約物比較)</h2>
      <div class="feature-compare-grid">
        <div class="feature-card">
          <div class="feature-card-label">ベタ組 ("palt" 0, "chws" 0, "halt" 0)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'palt' 0, 'chws' 0, 'halt' 0;">${o(c)}</div>
        </div>
        <div class="feature-card">
          <div class="feature-card-label">和文詰め ("palt" 1, "chws" 1, "kern" 1)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'palt' 1, 'chws' 1, 'kern' 1;">${o(c)}</div>
        </div>
        <div class="feature-card">
          <div class="feature-card-label">半角約物詰め ("halt" 1, "kern" 1)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'halt' 1, 'kern' 1;">「東京、あいう。」・（Abc 123）</div>
        </div>
      </div>
    </section>

    ${U?`
    <section>
      <h2>Vertical Typesetting Sample (縦書き見本)</h2>
      <div class="vertical-grid">
        <div>
          <div class="feature-card-label">vertical-rl / text-orientation: mixed ("vert" 1, "vchw" 1)</div>
          <div class="vertical-box" style="text-orientation: mixed; font-feature-settings: 'vert' 1, 'vchw' 1;">${o(c)}</div>
        </div>
        <div>
          <div class="feature-card-label">vertical-rl / text-orientation: upright ("vert" 1, "vpal" 1, "vhal" 1)</div>
          <div class="vertical-box" style="text-orientation: upright; font-feature-settings: 'vert' 1, 'vpal' 1, 'vhal' 1;">${o(c)}</div>
        </div>
      </div>
    </section>`:""}

    <section>
      <h2>Glyph Repertoire (${h.length}${h.length>400?" / 先頭400字表示":"字"})</h2>
      <div class="glyph-grid">
        ${D}
      </div>
    </section>
  </div>
</body>
</html>`}function ze(i,t={}){var g,r;const e=xe(i,t),a=V((g=i.metadata)==null?void 0:g.familyName,"CustomFont"),s=V((r=i.metadata)==null?void 0:r.styleName,"Regular"),l=`${a}-${s}-specimen.html`,f=new Blob([e],{type:"text/html;charset=utf-8"});return ue(f,l),l}export{ve as S,xe as b,ze as d,Te as p,ye as r};
