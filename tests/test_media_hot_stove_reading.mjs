import {spawn} from "node:child_process";
import {promises as fs} from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../widgets");
const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".png":"image/png"};
const server=http.createServer(async(req,res)=>{
 const name=new URL(req.url,"http://localhost").pathname;
 if(name==="/fixture"){res.setHeader("Content-Type","text/html");res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}</style><iframe title="HTO test" scrolling="no" style="display:block;width:100%;height:100vh;border:0;overflow:hidden" src="/media-hot-stove.html?embed=1"></iframe>');return}
 const f=path.resolve(dir,"."+name);
 if(!f.startsWith(dir+path.sep)){res.writeHead(404);res.end();return}
 try{const b=await fs.readFile(f);res.setHeader("Content-Type",mime[path.extname(f)]||"application/octet-stream");res.end(b)}catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base="http://127.0.0.1:"+server.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),"BraveMediaQA-"));
const edge="C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const browser=spawn(edge,["--headless=new","--disable-gpu","--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore",windowsHide:true});
const nap=n=>new Promise(r=>setTimeout(r,n));
let ws;
try{
 let port;for(let n=0;n<80;n++){try{port=Number((await fs.readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0]);if(port)break}catch{}await nap(150)}
 assert.ok(port,"Browser starts");
 const tabs=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();
 ws=new WebSocket(tabs.find(t=>t.type==="page").webSocketDebuggerUrl);
 await new Promise((ok,bad)=>{ws.addEventListener("open",ok,{once:true});ws.addEventListener("error",bad,{once:true})});
 let id=0;const pending=new Map();
 ws.addEventListener("message",e=>{const m=JSON.parse(e.data);if(pending.has(m.id)){const [ok,bad]=pending.get(m.id);pending.delete(m.id);m.error?bad(Error(m.error.message)):ok(m.result)}});
 const call=(method,params={})=>new Promise((ok,bad)=>{const n=++id;pending.set(n,[ok,bad]);ws.send(JSON.stringify({id:n,method,params}))});
 const ev=async expression=>{const r=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};
 await call("Page.enable");await call("Runtime.enable");
 const publication=JSON.parse(await fs.readFile(path.join(dir,"hot-stove-approved.json"),"utf8"));
 for(const [width,height] of [[850,900],[625,900],[390,800],[358,800]]){
  await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<480});
  await call("Page.navigate",{url:base+"/fixture"});
  const result=await ev("(async()=>{let d;for(let n=0;n<80;n++){d=document.querySelector('iframe')?.contentDocument;if(d?.querySelector('.excerpt'))break;await new Promise(r=>setTimeout(r,125))}const w=d.defaultView,r=d.querySelector('#media-root'),e=d.querySelector('.excerpt'),a=d.querySelector('.card-actions .full-article'),lib=d.querySelector('#golden-video-library');const recap={headline:d.querySelector('.article-card h2')?.textContent,excerpt:e?.textContent,clamp:w.getComputedStyle(e).webkitLineClamp,clip:e.scrollHeight-e.clientHeight,link:a.href,linkFirst:!!(a.compareDocumentPosition(e)&4),collapsed:!lib.open,videoCount:lib.querySelectorAll('a').length,overflow:r.scrollWidth-r.clientWidth,height:r.clientHeight};lib.open=true;const expanded=r.scrollHeight;lib.open=false;const collapsed=r.scrollHeight;r.scrollTop=r.scrollHeight;const foot=d.querySelector('.media-footer');const bottom=foot.getBoundingClientRect().bottom-r.getBoundingClientRect().bottom;d.querySelector('[data-tab=next]').click();const next={heading:d.querySelector('.article-card h2')?.textContent,excerpt:d.querySelector('.excerpt')?.textContent,link:d.querySelector('#story-panel .full-article')?.href};d.querySelector('[data-tab=archive]').click();const archive={count:d.querySelectorAll('.archive-link').length,link:[...d.querySelectorAll('a')].some(a=>a.textContent==='View Full Archive')};return {recap,expanded,collapsed,bottom,next,archive}})()");
  assert.equal(result.recap.headline,publication.latestArticle.headline);assert.equal(result.recap.excerpt,publication.latestArticle.paragraphs[0]);assert.equal(result.recap.clamp,"none");assert.ok(result.recap.clip<=1);assert.ok(result.recap.linkFirst);assert.ok(result.recap.collapsed);assert.ok(result.recap.videoCount>=1);assert.ok(result.recap.overflow<=1);assert.ok(result.expanded>result.collapsed);assert.ok(result.bottom<=1);assert.ok(result.recap.link.includes("tab=feature"));assert.equal(result.next.heading,publication.gamePreview.headline);assert.equal(result.next.excerpt,publication.gamePreview.paragraphs[1]);assert.ok(result.next.link.includes("tab=preview"));assert.equal(result.archive.count,3);assert.ok(result.archive.link);
  console.log("PASS",width+"x"+height,JSON.stringify({clamp:result.recap.clamp,clip:result.recap.clip,overflow:result.recap.overflow,footerBottom:result.bottom,videoLinks:result.recap.videoCount,archive:result.archive.count}));
 }
 await call("Page.navigate",{url:base+"/media-hot-stove.html"});
 const standalone=await ev("(async()=>{for(let n=0;n<80&&!document.querySelector('.excerpt');n++)await new Promise(r=>setTimeout(r,125));return {embedded:document.body.classList.contains('embedded'),overflow:getComputedStyle(document.querySelector('#media-root')).overflowY,clamp:getComputedStyle(document.querySelector('.excerpt')).webkitLineClamp}})()");
 assert.equal(standalone.embedded,false);assert.equal(standalone.clamp,"none");console.log("PASS standalone",JSON.stringify(standalone));
}finally{ws?.close();browser.kill();server.close();await nap(250);try{await fs.rm(profile,{recursive:true,force:true})}catch{}}
