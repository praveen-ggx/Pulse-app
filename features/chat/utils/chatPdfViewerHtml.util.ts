/**
 * Self-contained pdf.js page used by chat PDF previews.
 *
 *  • `thumb` — first page only, fitted to the card width, no scrolling.
 *  • `full`  — every page, lazily rendered as it nears the viewport, with
 *              page tracking + zoom commands from the host.
 *
 * Host ⇄ page messages (JSON):
 *   page → host: { channel, type: "loaded", pages } | { channel, type: "rendered" }
 *                | { channel, type: "page", page } | { channel, type: "error", message }
 *   host → page: { channel, cmd: "zoom", value } | { channel, cmd: "goto", page }
 *
 * Rendered in an <iframe srcDoc> on web and a WebView on native, so the same
 * code path previews PDFs everywhere without opening a browser tab.
 */

export const PDFJS_VERSION = "3.11.174";
const PDFJS_BASE = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}`;

export type ChatPdfViewerMode = "thumb" | "full";

export type ChatPdfViewerEvent =
  | { type: "loaded"; pages: number }
  | { type: "rendered" }
  | { type: "page"; page: number }
  | { type: "error"; message: string };

/** Parse a message from the pdf page; returns null for foreign messages. */
export function parseChatPdfViewerEvent(
  raw: unknown,
  channel: string,
): ChatPdfViewerEvent | null {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.channel !== channel || typeof d.type !== "string") return null;
  switch (d.type) {
    case "loaded":
      return { type: "loaded", pages: Number(d.pages) || 0 };
    case "rendered":
      return { type: "rendered" };
    case "page":
      return { type: "page", page: Number(d.page) || 1 };
    case "error":
      return { type: "error", message: String(d.message ?? "Could not load PDF") };
    default:
      return null;
  }
}

export function buildChatPdfViewerHtml(params: {
  url: string;
  mode: ChatPdfViewerMode;
  channel: string;
  background?: string;
}): string {
  const bg = params.background ?? (params.mode === "full" ? "#1f2430" : "#eef1f5");
  const config = JSON.stringify({
    url: params.url,
    mode: params.mode,
    channel: params.channel,
    worker: `${PDFJS_BASE}/pdf.worker.min.js`,
  }).replace(/</g, "\\u003c");

  return `<!doctype html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=5">
<style>
html,body{margin:0;padding:0;background:${bg};-webkit-tap-highlight-color:transparent;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
body{overflow:${params.mode === "thumb" ? "hidden" : "auto"}}
#pages{display:flex;flex-direction:column;align-items:center;
  gap:${params.mode === "full" ? "14px" : "0"};padding:${params.mode === "full" ? "16px 12px 48px" : "0"}}
.page{position:relative;background:#fff;overflow:hidden;
  ${params.mode === "full" ? "border-radius:4px;box-shadow:0 4px 18px rgba(0,0,0,.35);" : ""}}
.page canvas{display:block;width:100%;height:100%}
.ph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
  color:#94a3b8;font-size:12px;font-weight:600}
.num{position:absolute;right:8px;bottom:8px;background:rgba(15,23,42,.66);color:#fff;
  font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px}
#status{color:${params.mode === "full" ? "#cbd5e1" : "#64748b"};font-size:13px;font-weight:600;
  text-align:center;padding:${params.mode === "full" ? "64px 16px" : "40px 8px"}}
</style></head>
<body><div id="status">Loading PDF&#8230;</div><div id="pages"></div>
<script src="${PDFJS_BASE}/pdf.min.js"></script>
<script>
(function(){
  var C=${config};
  var statusEl=document.getElementById('status');
  var pagesEl=document.getElementById('pages');
  function post(msg){
    msg.channel=C.channel;
    try{
      if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(msg));}
      else if(window.parent&&window.parent!==window){window.parent.postMessage(msg,'*');}
    }catch(e){}
  }
  function fail(e){
    statusEl.style.display='block';
    statusEl.textContent='Could not load this PDF';
    post({type:'error',message:String((e&&e.message)||e||'error')});
  }
  if(!window.pdfjsLib){fail('pdf.js unavailable');return;}
  pdfjsLib.GlobalWorkerOptions.workerSrc=C.worker;

  var pdf=null,zoom=1,slots=[],sizes=[],rendered={},generation=0,lastPage=0;
  var ratio=1.4142;
  function baseWidth(){
    var w=document.documentElement.clientWidth||window.innerWidth||320;
    return C.mode==='thumb'?w:Math.min(w-24,980);
  }
  function pageWidth(){return Math.max(120,Math.round(baseWidth()*zoom));}

  function layout(){
    var w=pageWidth();
    for(var i=0;i<slots.length;i++){
      var r=sizes[i]||ratio;
      slots[i].style.width=w+'px';
      slots[i].style.height=Math.round(w*r)+'px';
    }
  }

  function renderPage(n){
    if(!pdf||rendered[n])return;
    rendered[n]=true;
    var gen=generation;
    pdf.getPage(n).then(function(page){
      if(gen!==generation)return;
      var base=page.getViewport({scale:1});
      sizes[n-1]=base.height/base.width;
      var w=pageWidth();
      var dpr=Math.min(window.devicePixelRatio||1,C.mode==='thumb'?2:2.5);
      var vp=page.getViewport({scale:(w/base.width)*dpr});
      var canvas=document.createElement('canvas');
      canvas.width=Math.floor(vp.width);canvas.height=Math.floor(vp.height);
      var slot=slots[n-1];
      slot.style.width=w+'px';
      slot.style.height=Math.round(w*sizes[n-1])+'px';
      return page.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise.then(function(){
        if(gen!==generation)return;
        slot.innerHTML='';
        slot.appendChild(canvas);
        if(C.mode==='full'){
          var num=document.createElement('div');num.className='num';
          num.textContent=n+' / '+pdf.numPages;slot.appendChild(num);
        }
        if(n===1)post({type:'rendered'});
      });
    }).catch(function(e){rendered[n]=false;if(n===1)fail(e);});
  }

  var observer=null;
  function build(){
    generation++;
    rendered={};
    pagesEl.innerHTML='';
    slots=[];
    var count=C.mode==='thumb'?1:pdf.numPages;
    for(var i=1;i<=count;i++){
      var slot=document.createElement('div');
      slot.className='page';slot.setAttribute('data-page',String(i));
      var ph=document.createElement('div');ph.className='ph';ph.textContent='Page '+i;
      slot.appendChild(ph);
      pagesEl.appendChild(slot);slots.push(slot);
    }
    layout();
    if(observer)observer.disconnect();
    if(C.mode==='full'&&'IntersectionObserver' in window){
      observer=new IntersectionObserver(function(entries){
        entries.forEach(function(en){
          if(en.isIntersecting)renderPage(Number(en.target.getAttribute('data-page')));
        });
      },{rootMargin:'900px 0px'});
      slots.forEach(function(s){observer.observe(s);});
    }else{
      for(var j=1;j<=Math.min(count,C.mode==='thumb'?1:4);j++)renderPage(j);
    }
    renderPage(1);
  }

  function currentPage(){
    var mid=window.innerHeight/2,best=1,bestDist=1e9;
    for(var i=0;i<slots.length;i++){
      var r=slots[i].getBoundingClientRect();
      var d=Math.abs((r.top+r.bottom)/2-mid);
      if(d<bestDist){bestDist=d;best=i+1;}
    }
    return best;
  }
  if(C.mode==='full'){
    var ticking=false;
    window.addEventListener('scroll',function(){
      if(ticking)return;ticking=true;
      requestAnimationFrame(function(){
        ticking=false;
        var p=currentPage();
        if(p!==lastPage){lastPage=p;post({type:'page',page:p});}
      });
    },{passive:true});
  }

  function setZoom(z){
    var page=currentPage();
    zoom=Math.max(0.5,Math.min(3,Number(z)||1));
    build();
    requestAnimationFrame(function(){goto(page,false);});
  }
  function goto(n,smooth){
    var s=slots[Math.max(1,Math.min(slots.length,n))-1];
    if(s)s.scrollIntoView({behavior:smooth?'smooth':'auto',block:'start'});
  }
  function onCommand(d){
    if(!d||d.channel!==C.channel)return;
    if(d.cmd==='zoom')setZoom(d.value);
    if(d.cmd==='goto')goto(Number(d.page)||1,true);
  }
  window.__pulsePdfCommand=onCommand;
  window.addEventListener('message',function(e){
    var d=e.data;
    if(typeof d==='string'){try{d=JSON.parse(d);}catch(_){return;}}
    onCommand(d);
  });
  var resizeTimer=null;
  window.addEventListener('resize',function(){
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(function(){if(pdf)build();},180);
  });

  pdfjsLib.getDocument({url:C.url}).promise.then(function(doc){
    pdf=doc;
    statusEl.style.display='none';
    post({type:'loaded',pages:doc.numPages});
    build();
    if(C.mode==='full'){lastPage=1;post({type:'page',page:1});}
  }).catch(fail);
})();
</script></body></html>`;
}
