function c(r){if(r)try{URL.revokeObjectURL(r)}catch{}}function v(r){let u=null,f=null;const d=()=>{var e;if(u&&typeof document<"u"&&document.fonts){try{document.fonts.delete(u)}catch{}u=null}typeof document<"u"&&((e=document.getElementById(r))==null||e.remove()),f&&(c(f),f=null)};return{release:d,loadFromBlobUrl:(e,F,m,t)=>{var l;const y=F.replace(/['"\\<>;{}\r\n]/g,"").trim()||"PreviewFont",h=(t==null?void 0:t.format)==="truetype"?"truetype":"opentype";try{if(m())return e!==f&&c(e),Promise.resolve(!1);if(typeof FontFace<"u")return new FontFace(y,`url('${e}')`).load().then(a=>{var i;return m()?(e!==f&&c(e),!1):(d(),typeof document<"u"&&document.fonts&&document.fonts.add(a),u=a,f=e,(i=t==null?void 0:t.onApplied)==null||i.call(t),!0)}).catch(a=>{throw e!==f&&c(e),a});if(d(),f=e,typeof document<"u"){let n=document.getElementById(r);n||(n=document.createElement("style"),n.id=r,document.head.appendChild(n)),n.textContent=`
          @font-face {
            font-family: '${y}';
            src: url('${e}') format('${h}');
            font-weight: normal;
            font-style: normal;
          }
        `}return(l=t==null?void 0:t.onApplied)==null||l.call(t),Promise.resolve(!0)}catch(n){return e!==f&&c(e),Promise.reject(n)}}}}export{v as c};
