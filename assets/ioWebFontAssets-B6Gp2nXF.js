import{aN as p}from"./index-SMgZI0hh.js";import"./ttfTables-DepS_asd.js";function u(e,t){const l=(e??"").trim();return l&&l.replace(/\.\.+/g,"_").replace(/[^a-zA-Z0-9_\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff-]/g,"_").replace(/^_+|_+$/g,"")||t}function g(e,t="otf",l){const i=u(e==null?void 0:e.familyName,"CustomFont"),s=u(e==null?void 0:e.styleName,"Regular"),f=u(e==null?void 0:e.version,"1.000"),o=l==null?void 0:l.trim();let n;if(!o||o==="{family}-{style}")n=`${i}-${s}`;else{const r=o.replace(/\{family\}/g,i).replace(/\{style\}/g,s).replace(/\{version\}/g,f);n=u(r,`${i}-${s}`)}return t==="web_kit_zip"?`${n}-webfont.zip`:`${n}.${t}`}function h(e){const l=((e==null?void 0:e.familyName)||"MyFont").replace(/[<>;&{}\r\n'"\\]/g,"").trim()||"MyFont",i=l.replace(/\\/g,"\\\\").replace(/'/g,"\\'"),s=e==null?void 0:e.usWeightClass,f=typeof s=="number"&&Number.isFinite(s)?Math.max(1,Math.min(1e3,Math.round(s))):p(e==null?void 0:e.styleName),o=((e==null?void 0:e.styleName)||"").toLowerCase(),n=o.includes("italic")||o.includes("oblique")||typeof(e==null?void 0:e.italicAngle)=="number"&&Number.isFinite(e.italicAngle)&&Math.abs(e.italicAngle)>.01,r=f===400?"normal":f===700?"bold":String(f);return{fontFamily:l,escapedFontFamily:i,cssFontWeight:r,cssFontStyle:n?"italic":"normal"}}function x(e,t){const l=(t==null?void 0:t.format)??"otf",i=(t==null?void 0:t.fallbackFormat)??"ttf",s=(t==null?void 0:t.urlPrefix)??(l==="web_kit_zip"?"./fonts/":""),{escapedFontFamily:f,cssFontWeight:o,cssFontStyle:n}=h(e.metadata);if(l==="web_kit_zip"){const b=g(e.metadata,"woff2",t==null?void 0:t.filenamePattern),m=g(e.metadata,i,t==null?void 0:t.filenamePattern),y=i==="ttf"?"truetype":"opentype";return`@font-face {
  font-family: '${f}';
  src: url('${s}${encodeURIComponent(b)}') format('woff2'),
       url('${s}${encodeURIComponent(m)}') format('${y}');
  font-weight: ${o};
  font-style: ${n};
  font-display: swap;
}`}const r=g(e.metadata,l,t==null?void 0:t.filenamePattern),a=l==="woff2"?"woff2":l==="ttf"?"truetype":"opentype";return`@font-face {
  font-family: '${f}';
  src: url('${s}${encodeURIComponent(r)}') format('${a}');
  font-weight: ${o};
  font-style: ${n};
  font-display: swap;
}`}function c(e){return e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function w(e,t="font.css"){const{fontFamily:l,escapedFontFamily:i,cssFontWeight:s,cssFontStyle:f}=h(e.metadata),o=Object.values(e.glyphs||{}).filter(r=>{var m,y;if(!r||!r.char||!Number.isFinite(r.unicode)||r.unicode<32||r.unicode===127)return!1;const a=(((m=r.contours)==null?void 0:m.length)??0)>0,b=Array.isArray((y=r.pixelData)==null?void 0:y.data)&&r.pixelData.data.some(F=>F!==0);return a||b}).map(r=>r.char).slice(0,64).join(""),n=o.length>0?o:"あいうえお いろはにほへと 漢字 ABC abc 0123";return`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${c(l)} - Web Font Demo</title>
  <link rel="stylesheet" href="./${c(t)}" />
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      padding: 2rem 1.25rem;
      font-family: system-ui, -apple-system, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      line-height: 1.6;
    }
    .wrap { max-width: 820px; margin: 0 auto; }
    .meta { font-size: 0.875rem; color: #94a3b8; margin-bottom: 1.5rem; }
    .sample-box {
      font-family: '${i}', sans-serif;
      font-weight: ${s};
      font-style: ${f};
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 1.25rem;
      margin-bottom: 1rem;
      word-break: break-word;
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      font-family: '${i}', sans-serif;
      font-weight: ${s};
      font-style: ${f};
      font-size: 28px;
      background: #1e293b;
      color: #f8fafc;
      border: 1px solid #475569;
      border-radius: 12px;
      padding: 1rem;
      min-height: 120px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>${c(l)} (${c(e.metadata.styleName||"Regular")})</h1>
    <p class="meta">収録文字数: ${Object.keys(e.glyphs||{}).length} / Generated Web Font Kit</p>
    <div class="sample-box" style="font-size: 40px;">${c(n)}</div>
    <div class="sample-box" style="font-size: 24px;">${c(n)}</div>
    <div class="sample-box" style="font-size: 16px;">${c(n)}</div>
    <label for="try-text" style="display:block;font-size:0.85rem;margin-bottom:0.5rem;">試し打ちテスト:</label>
    <textarea id="try-text">${c(n)}</textarea>
  </div>
</body>
</html>
`}export{x as a,g as b,w as c,h as r,u as s};
