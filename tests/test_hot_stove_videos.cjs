'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../widgets',file),'utf8');
const data=JSON.parse(read('hot-stove-approved.json')), index=JSON.parse(read('game-video-index.json'));
const article=[data.latestArticle,...data.archive.map(x=>x.article)].find(a=>a.gameId===3384270);
const game=index.games.find(g=>g.gameId===article.gameId);
const p=article.paragraphs.findIndex(t=>t.includes('Keith Pearsoll slid'));
const refs=[{p,text:'Keith Pearsoll',occurrence:0,segment:'G02'},{p,text:'Carosi',occurrence:0,segment:'G02'}];
class El {
  constructor(tag) {
    this.tag=tag;this.children=[];this.events={};this.dataset={};this.style={};this.classList={add:()=>{}};
  }
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes;this.textContent=''}
  setAttribute(name,value){this[name]=value}
  addEventListener(name,fn){this.events[name]=fn}
  all(){return [this,...this.children.flatMap(child=>child.all())]}
  find(cls){return this.all().filter(child=>child.className===cls)}
  scrollIntoView(){this.scrolled=true}
  focus(){this.focused=true}
}
async function render(games,search='',feed=data) {
  const root=new El('div');
  const document={
    documentElement:{dataset:{review:'false',feed:'./hot-stove-approved.json'}},body:new El('body'),
    createElement:t=>new El(t),createTextNode:text=>Object.assign(new El('text'),{textContent:text}),
    getElementById:()=>null,querySelector:()=>root
  };
  const fetch=async file=>{
    const payload=file==='./hot-stove-approved.json'?feed:file==='./game-video-index.json'&&games?{...index,games}:null;
    return {ok:!!payload,json:async()=>payload};
  };
  const window={document,fetch},location={search,origin:'https://local.test',pathname:'/widgets/hot-stove.html'};
  const env=vm.createContext({document,window,location,fetch,URL,URLSearchParams,setTimeout,clearTimeout});
  for(const file of ['player-highlight-videos.js','hot-stove.js'])vm.runInContext(read(file),env);
  await new Promise(resolve=>setImmediate(resolve));
  return root;
}
const archive='?tab=archive&article='+article.id;
const src=root=>root.all().find(n=>n.tag==='iframe')?.src;
const oldLink=root=>root.all().find(n=>n.textContent==='Watch the game highlights');

test('One paused player below score, exact text links, ordinary clicks replay and modifier clicks use the timestamped URL',async()=>{
  const root=await render([{...game,articleLinks:refs}],archive);
  const page=root.find('page')[0], box=root.find('recap-video')[0];
  assert.equal(page.children[page.children.indexOf(root.find('score')[0])+1],box);
  assert.match(src(root),/embed\/-9pztgWHxIk\?start=0&autoplay=0/);
  assert.equal(oldLink(root),undefined);
  const mentions=root.find('recap-video-mention');
  assert.deepEqual(mentions.map(a=>a.textContent),['Keith Pearsoll','Carosi']);
  assert.equal(mentions[0].href,'https://www.youtube.com/watch?v=-9pztgWHxIk&t=31s');
  const click=mentions[0].events.click;
  click({button:0,ctrlKey:true,preventDefault:()=>assert.fail()});
  assert.match(src(root),/autoplay=0/);
  let prevented=false;
  click({button:0,preventDefault:()=>{prevented=true}});
  assert.ok(prevented && box.scrolled);
  assert.match(src(root),/start=31&end=46&autoplay=1/);
  assert.equal(root.find('recap-video-external')[0].href,mentions[0].href);
  assert.equal(root.all().filter(n=>n.tag==='iframe').length,1);
  root.find('recap-video-restart')[0].events.click();
  assert.match(src(root),/start=0&autoplay=1/);
  root.find('tab').find(b=>b.dataset.tab==='archive').events.click();
  assert.equal(src(root),undefined);
});

test('No wrong-game video or duplicate links, stale and overlapping mentions are left alone',async()=>{
  for(const input of [null,[{...game,date:'2026-12-26'}],[{...game,gameId:10}],[{...game,videoId:'a'.repeat(11)}]]){
    const root=await render(input,archive);
    assert.equal(src(root),undefined);
    assert.equal(oldLink(root).href,'https://www.youtube.com/watch?v=-9pztgWHxIk');
  }
  const invalid=[refs[0],{...refs[0],text:'Pearsoll'},{...refs[1],occurrence:10},{...refs[1],segment:'missing'}];
  const root=await render([{...game,articleLinks:invalid}],archive);
  assert.equal(root.find('recap-video-mention').length,0);
  assert.ok(root.all().some(n=>n.textContent===article.paragraphs[p]));
});

test('Every indexed article on the approved feed renders its own game, with all curated links intact',async()=>{
  for(const a of [data.latestArticle,...data.archive.map(x=>x.article)]){
    const g=index.games.find(g=>g.gameId===a.gameId&&g.date===a.date);
    if(!g)continue;
    const root=await render(index.games,a===data.latestArticle?'':'?tab=archive&article='+a.id);
    assert.equal(new URL(src(root)).pathname,'/embed/'+g.videoId);
    assert.equal(root.find('recap-video-mention').length,g.articleLinks?.length||0,'mentions for '+a.gameId);
    assert.equal(oldLink(root),undefined);
  }
});
