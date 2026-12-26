import{a2 as oe,c5 as re,a6 as le,b as de,c as ce,ag as T,X as pe}from"./index-DiX3ckoQ.js";import"./vendor-paper-Cv2U0-XJ.js";const fe=[{id:"iroha",label:"いろは歌",description:"仮名47字の伝統的なパングラム",text:"いろはにほへと ちりぬるを わかよたれそ つねならむ うゐのおくやま けふこえて あさきゆめみし ゑひもせす"},{id:"ihatov",label:"イーハトーヴォ",description:"和文・カナ・漢字混植の見本文章",text:"あのイーハトーヴォのすきとおった風、夏でも底に冷たさをもつ青いそら、うつくしい森で飾られたモリーオ市、郊外のぎらぎらひかる草の波。"},{id:"pangram",label:"The Quick Brown...",description:"A〜Z 全英字＋数字パングラム",text:"The quick brown fox jumps over the lazy dog. 0123456789"}];function me(i,a,e){if(i==="custom"){const s=a==null?void 0:a.trim();return s||(e==null?void 0:e.trim())||""}const n=fe.find(s=>s.id===i);return n?n.text:(a==null?void 0:a.trim())||(e==null?void 0:e.trim())||""}function r(i){return i.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function he(i){const a=new Uint8Array(i),e=32768;let n="";for(let s=0;s<a.length;s+=e)n+=String.fromCharCode(...a.subarray(s,s+e));return typeof btoa=="function"?btoa(n):Buffer.from(a).toString("base64")}function ue(i,a={}){var F,C,M,z,k,N;const e=i.metadata,n=e!=null&&e.unitsPerEm&&e.unitsPerEm>0?e.unitsPerEm:1e3,s=(e==null?void 0:e.familyName)||i.name||"CustomFont",p=(e==null?void 0:e.styleName)||"Regular",m=(e==null?void 0:e.designer)||"—",f=(e==null?void 0:e.version)||"Version 1.000",l=typeof(e==null?void 0:e.ascender)=="number"&&Number.isFinite(e.ascender)?e.ascender:Math.round(n*.8),o=typeof(e==null?void 0:e.descender)=="number"&&Number.isFinite(e.descender)?e.descender:Math.round(n*-.2),h=typeof(e==null?void 0:e.usWeightClass)=="number"&&Number.isFinite(e.usWeightClass)?e.usWeightClass:400,S=Object.values(i.glyphs||{}).filter(t=>t&&typeof t.unicode=="number"&&Number.isFinite(t.unicode)).sort((t,c)=>t.unicode-c.unicode).map(t=>({glyph:t,contours:oe(t,e,i.pixelFontSettings)})).filter(t=>t.contours.length>0),g=S.map(t=>t.glyph),H=g.map(t=>t.char).filter(t=>!!(t&&t.trim())).slice(0,24).join(""),X=a.pattern&&a.pattern!=="custom"?me(a.pattern):void 0,u=((F=a.sampleText)==null?void 0:F.trim())||X||H||"永青木あいうえおカキクケコ AaBbCc 012345",Y=!!((M=(C=i.openTypeFeatures)==null?void 0:C.verticalWriting)!=null&&M.enabled),V=/[\u3040-\u30ff\u4e00-\u9fff]/.test(u),G=a.includeVerticalSection??(Y||V),{cssFontWeight:v,cssFontStyle:y}=re(e),O=(()=>{if(!a.fontBuffer||a.fontBuffer.byteLength===0)return"";const t=a.fontFormat||"otf",c=t==="woff2"?"font/woff2":t==="ttf"?"font/ttf":"font/otf",$=t==="woff2"?"woff2":t==="ttf"?"truetype":"opentype",d=he(a.fontBuffer);return`
      @font-face {
        font-family: 'SpecimenFont';
        src: url('data:${c};base64,${d}') format('${$}');
        font-weight: ${v};
        font-style: ${y};
        font-display: swap;
      }
    `})(),U=[12,16,22,30,42,56].map(t=>`
      <div class="waterfall-row">
        <span class="size-label">${t}pt</span>
        <div class="waterfall-sample" style="font-size:${t}pt;">${r(u)}</div>
      </div>`).join(`
`),L=S.slice(0,400).map(({glyph:t,contours:c})=>{const $=typeof t.advanceWidth=="number"&&Number.isFinite(t.advanceWidth)&&t.advanceWidth>0?t.advanceWidth:n,d=c.length>0?le(c):null,B=Math.round(n*.1),W=Math.round(n*.1),b=Math.floor(Math.min(0,d?d.minX:0)-B),x=Math.floor(Math.min(0,d?d.minY:0)-W),w=Math.ceil(Math.max(n,$,d?d.maxX:n)+B),Q=l-Math.min(0,o),P=Math.ceil(Math.max(n,l,Q,d?d.maxY:n)+W),E=Number.isFinite(b)?b:0,Z=Number.isFinite(x)?x:0,j=Number.isFinite(w)?w:n,ee=Number.isFinite(w-b)?w-b:n,te=Number.isFinite(P-x)?P-x:n,ae=`${E} ${Z} ${ee} ${te}`,ne=de(c).map(R=>{const se=R.fillRule==="evenodd"?"evenodd":"nonzero";return`<path d="${r(R.d)}" fill="#0f172a" fill-rule="${se}" />`}).join("")||`<path d="${r(ce(c))}" fill="#0f172a" />`,A=`U+${t.unicode.toString(16).toUpperCase().padStart(4,"0")}`,ie=r(t.char||"");return`
      <div class="glyph-cell">
        <div class="glyph-svg-wrap">
          <svg viewBox="${ae}" xmlns="http://www.w3.org/2000/svg">
            <line x1="${E}" y1="${l}" x2="${j}" y2="${l}" stroke="#cbd5e1" stroke-width="${Math.max(2,Math.round(n*.008))}" />
            ${ne}
          </svg>
        </div>
        <div class="glyph-meta">
          <span class="glyph-char">${ie||A}</span>
          <span class="glyph-code">${A}</span>
          <span class="glyph-adv">w:${Math.round(t.advanceWidth||n)}</span>
        </div>
      </div>`}).join(`
`),q=Object.keys(i.kerning||{}).length,D=(i.kerningClassPairs||[]).filter(t=>t.enabled).length,I=(((z=i.openTypeFeatures)==null?void 0:z.ligatures)||[]).filter(t=>t.enabled).length,J=(((k=i.openTypeFeatures)==null?void 0:k.contextualAlternates)||[]).filter(t=>t.enabled).length,K=(((N=i.openTypeFeatures)==null?void 0:N.stylisticSets)||[]).filter(t=>t.enabled).length,_=Object.keys(i.ivsVariants||{}).length;return`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <title>${r(s)} ${r(p)} — Type Specimen</title>
  <style>
    ${O}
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
      font-weight: ${v};
      font-style: ${y};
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
      font-weight: ${v};
      font-style: ${y};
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
      font-weight: ${v};
      font-style: ${y};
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
    }
  </style>
</head>
<body>
  <div class="page">
    <header>
      <div class="title-block">
        <h1>${r(s)}</h1>
        <div class="subtitle">${r(p)} — Type Specimen Sheet</div>
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div>Designer: ${r(m)}</div>
        <div>${r(f)}</div>
      </div>
    </header>

    <div class="meta-grid">
      <div class="meta-item"><strong>UPM / Weight</strong><span>${n} / ${h}</span></div>
      <div class="meta-item"><strong>Ascender / Descender</strong><span>${l} / ${o}</span></div>
      <div class="meta-item"><strong>収録グリフ / IVS</strong><span>${g.length}字 / ${_}</span></div>
      <div class="meta-item"><strong>Kern / Class / OT</strong><span>${q}p / ${D}c / L${I} C${J} S${K}</span></div>
    </div>

    <section>
      <h2>Waterfall Size Samples (横組み見本)</h2>
      ${U}
    </section>

    <section>
      <h2>OpenType Feature Comparison (プロポーショナル詰め・約物比較)</h2>
      <div class="feature-compare-grid">
        <div class="feature-card">
          <div class="feature-card-label">ベタ組 ("palt" 0, "chws" 0, "halt" 0)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'palt' 0, 'chws' 0, 'halt' 0;">${r(u)}</div>
        </div>
        <div class="feature-card">
          <div class="feature-card-label">和文詰め ("palt" 1, "chws" 1, "kern" 1)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'palt' 1, 'chws' 1, 'kern' 1;">${r(u)}</div>
        </div>
        <div class="feature-card">
          <div class="feature-card-label">半角約物詰め ("halt" 1, "kern" 1)</div>
          <div class="feature-card-sample" style="font-feature-settings: 'halt' 1, 'kern' 1;">「東京、あいう。」・（Abc 123）</div>
        </div>
      </div>
    </section>

    ${G?`
    <section>
      <h2>Vertical Typesetting Sample (縦書き見本)</h2>
      <div class="vertical-grid">
        <div>
          <div class="feature-card-label">vertical-rl / text-orientation: mixed ("vert" 1, "vchw" 1)</div>
          <div class="vertical-box" style="text-orientation: mixed; font-feature-settings: 'vert' 1, 'vchw' 1;">${r(u)}</div>
        </div>
        <div>
          <div class="feature-card-label">vertical-rl / text-orientation: upright ("vert" 1, "vpal" 1, "vhal" 1)</div>
          <div class="vertical-box" style="text-orientation: upright; font-feature-settings: 'vert' 1, 'vpal' 1, 'vhal' 1;">${r(u)}</div>
        </div>
      </div>
    </section>`:""}

    <section>
      <h2>Glyph Repertoire (${g.length}${g.length>400?" / 先頭400字表示":"字"})</h2>
      <div class="glyph-grid">
        ${L}
      </div>
    </section>
  </div>
</body>
</html>`}async function $e(i){if(typeof document>"u")return!1;document.querySelectorAll('iframe[data-specimen-print="true"]').forEach(e=>e.remove());const a=document.createElement("iframe");return a.setAttribute("data-specimen-print","true"),a.setAttribute("aria-hidden","true"),a.setAttribute("sandbox","allow-modals allow-same-origin"),a.style.position="fixed",a.style.right="0",a.style.bottom="0",a.style.width="0",a.style.height="0",a.style.border="0",a.style.opacity="0",a.style.pointerEvents="none",new Promise(e=>{let n=!1;const s=()=>{n||(n=!0,a.remove())},p=async()=>{var m,f,l;try{const o=a.contentWindow;if(!o){s(),e(!1);return}const h=o.document.fonts;h!=null&&h.ready&&await h.ready.catch(()=>{}),(m=o.addEventListener)==null||m.call(o,"afterprint",s,{once:!0}),(f=o.focus)==null||f.call(o),(l=o.print)==null||l.call(o),setTimeout(s,6e4),e(!0)}catch{s(),e(!1)}};a.addEventListener("load",()=>{p()},{once:!0}),a.srcdoc=i,document.body.appendChild(a)})}function Se(i,a={}){var f,l;const e=ue(i,a),n=T((f=i.metadata)==null?void 0:f.familyName,"CustomFont"),s=T((l=i.metadata)==null?void 0:l.styleName,"Regular"),p=`${n}-${s}-specimen.html`,m=new Blob([e],{type:"text/html;charset=utf-8"});return pe(m,p),p}export{fe as S,ue as b,Se as d,$e as p,me as r};
