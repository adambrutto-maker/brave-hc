'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
require('../widgets/player-links.js');
const api = require('../widgets/player-highlight-videos.js');
const data = require('../widgets/game-video-index.json');
const games = api.validate(data);
const current = games.filter(g => g.season === 'Winter 2026/27' && g.date <= '2026-12-27');
const latest = api.gameFor(current,3384270);
const fixture = games => ({schema:data.schema,games});
const read = name => fs.readFileSync(path.join(__dirname,'../widgets',name),'utf8');

test('Published video index maps each current game once without private production records', () => {
  assert.equal(games.length,data.games.length);
  for (const g of data.games) {
    const published = api.gameFor(games,g.gameId);
    assert.equal(published.segments.length,g.segments.length,'unexpectedly dropped a segment for game '+g.gameId);
    for (const s of published.segments) {
      assert.equal(api.videoIdFor(published,s),s.videoId ?? published.videoId);
      for (const p of [s.scorer,s.player,...s.assists || []].filter(p=>p?.playerID)) {
        assert.deepEqual(BravePlayerLinks.identityById(p.playerID),{name:p.name,playerID:p.playerID});
      }
    }
  }
  assert.equal(current.length,14);
  assert.equal(current.flatMap(g => g.segments).length,109);
  assert.doesNotMatch(JSON.stringify(data), /source[s]?"|\.mp4|[A-Z]:\\\\|LiveBarn|clockSource|startFrame|note"/i);
  assert.equal(api.gameFor(current,'3384270'),latest);
  assert.equal(api.gameFor(current,'3384270/'),null);
  assert.equal(latest.videoId,'-9pztgWHxIk');
  assert.equal(api.gameFor(current,3375601).segments.find(s=>s.id==='G08').finishVerified,false);
  const old = {...latest,segments:[],durationSeconds:undefined};
  assert.equal(api.validate(fixture([old])).length,1);
});

test('Player plays count goals, assists and penalties once per published clip using HTO ID and exact name', () => {
  const people = new Map();
  for (const game of current) for (const s of game.segments) {
    if (s.team !== 'Brave H.C.') continue;
    for (const p of [s.scorer,s.player,...s.assists || []].filter(Boolean)) {
      assert.deepEqual(BravePlayerLinks.identityById(p.playerID),{name:p.name,playerID:p.playerID});
      people.set(p.playerID,p.name);
    }
  }
  const all = Array.from(people,([id,name])=>api.playsFor(current,id,name)).flat();
  for (const [role,n] of Object.entries({goal:30,assist:49,penalty:10})) assert.equal(all.filter(x=>x.role===role).length,n);
  const forPlayer = name => all.filter(x=>x.game===latest && x.player.name===name).map(x=>x.role);
  assert.deepEqual(forPlayer('Justin Carosi'),['goal','penalty']);
  assert.deepEqual(forPlayer('Keith Pearsoll'),['assist']);
  assert.deepEqual(forPlayer('Dev Leong'),['assist']);
  assert.deepEqual(forPlayer('Ryan Logue'),['penalty']);
  assert.deepEqual(forPlayer('Marco Congiusti'),['penalty']);
  assert.deepEqual(api.playsFor(games,354060,'Keith Pearsoll'),[]);
  assert.deepEqual(api.playsFor(games,'0354060','Justin Carosi'),[]);
  const carosi = api.playsFor(current,354060,'Justin Carosi');
  assert.equal(carosi.length,14);
  assert.equal(carosi[0].segment.clock,'9:58');
  assert.equal(api.youtubeUrl(latest.videoId,carosi[0].segment.startSeconds),'https://www.youtube.com/watch?v=-9pztgWHxIk&t=31s');
  assert.match(api.embedUrl(latest.videoId,31.03,45.67),/youtube-nocookie\.com\/embed\/-9pztgWHxIk\?start=31&end=46&/);
});

test('Invalid, ambiguous or untrusted records do not generate links or player credits', () => {
  assert.deepEqual(api.validate(null),[]);
  assert.deepEqual(api.validate(fixture([latest,latest])),[]);
  assert.deepEqual(api.validate(fixture([latest,{...latest,gameId:9}])),[]);
  for (const g of [{date:'2026-02-30'},{videoId:'bad/videoID'},{opponent:'<script>'},{gameId:0}]) {
    assert.deepEqual(api.validate(fixture([{...latest,...g}])),[]);
  }
  const goal = latest.segments[1];
  for (const part of [{startSeconds:-1},{startSeconds:90},{endSeconds:999},{clock:'0:66'},
    {team:latest.opponent},{scorer:{name:'Keith Pearsoll',playerID:354060}},
    {assists:[goal.scorer]},{assists:[{name:'<svg>'}]},{team:null}]) {
    const [g] = api.validate(fixture([{...latest,segments:[{...goal,...part}]}]));
    assert.deepEqual(g.segments,[]);
  }
  assert.equal(api.youtubeUrl('evil/abcdef',0),null);
  assert.equal(api.embedUrl(latest.videoId,'31'),null);
  assert.equal(api.embedUrl(latest.videoId,12,11),null);
});

async function widget(search,ok=true,records=current) {
  const elements = [];
  class Element {
    constructor(tag) {
      this.tag=tag;
      this.style={};
      this.children=[];
      this.events={};
      this.attrs={};
      elements.push(this);
    }
    append(...nodes) { this.children.push(...nodes); for (const n of nodes) n.parent=this; }
    showModal() { this.open=true; }
    close() { this.open=false; this.events.close?.(); }
    remove() { this.parent.children=this.parent.children.filter(n=>n!==this); }
    focus() { document.activeElement=this; }
    click() { this.clicked=true; }
    replaceChildren() { this.children=[]; }
    addEventListener(event,fn) { this.events[event]=fn; }
    setAttribute(k,v) { this.attrs[k]=v; }
  }
  const panel = new Element('details'), plays = new Element('div'), count = new Element('span');
  panel.hidden=true;
  panel.querySelector=id=>id==='#playerVideoPlays'?plays:count;
  const document = {body:new Element('body'),documentElement:new Element('html'),getElementById:()=>panel,createElement:tag=>new Element(tag)};
  document.documentElement.style.overflow='auto';
  const window = {location:{search},scrollX:0,scrollY:180,scrollTo({left,top}){this.scrollX=left;this.scrollY=top;},document,BravePlayerLinks,fetch:async()=>({ok,json:async()=>fixture(records)})};
  vm.runInNewContext(read('player-highlight-videos.js'),{window,URLSearchParams});
  await new Promise(resolve=>setImmediate(resolve));
  return {panel,count,document,window,all:tag=>elements.filter(e=>e.tag===tag)};
}

test('Profile dialog loads on demand and restores user focus and position on dismissal',async () => {
  const html = read('player-highlights.html');
  assert.match(html,/<details id="playerHighlightVideos" class="ph-videos" hidden>/);
  assert.match(html,/player-highlight-videos\.css/);
  assert.match(html,/player-highlight-videos\.js/);
  const {panel,count,all,document,window}=await widget('?playerID=354060');
  assert.equal(panel.hidden,false);
  assert.equal(count.textContent,'14 plays');
  assert.equal(all('iframe').length,0);
  assert.equal(all('a')[0].href,'https://www.youtube.com/watch?v=-9pztgWHxIk&t=31s');
  const [first,second] = all('button');
  assert.equal(first.attrs['aria-haspopup'],'dialog');
  first.events.click();
  const dialog=all('dialog')[0];
  const screen=all('div').find(e=>e.className==='brave-replay-screen');
  const close=all('button').find(e=>e.className==='brave-replay-close');
  assert.ok(dialog.open);
  assert.equal(document.activeElement,close);
  assert.equal(document.documentElement.style.overflow,'hidden');
  assert.equal(dialog.attrs['aria-labelledby'],all('h2').at(-1).id);
  assert.equal(all('h2').at(-1).textContent,'Justin Carosi · Goal');
  assert.match(screen.children[0].src,/start=31&end=46&/);
  assert.equal(all('a').at(-1).href,all('a')[0].href);
  dialog.events.click({target:screen});
  assert.ok(dialog.open);
  window.scrollY=0;
  close.events.click();
  assert.equal(screen.children.length,0);
  assert.equal(document.body.children.length,0);
  assert.equal(document.documentElement.style.overflow,'auto');
  assert.equal(document.activeElement,first);
  assert.equal(window.scrollY,180);
  second.events.click();
  assert.equal(all('h2').at(-1).textContent,'Justin Carosi · Penalty');
  const secondDialog=all('dialog').at(-1);
  secondDialog.events.cancel({preventDefault(){}});
  assert.equal(document.activeElement,second);
  assert.equal(secondDialog.open,false);
  first.events.click();
  const third=all('dialog').at(-1);
  third.events.click({target:third});
  assert.equal(document.body.children.length,0);
  first.events.click();
  panel.events.toggle();
  assert.equal(document.body.children.length,0);
  const create=document.createElement;
  document.createElement=tag=>Object.assign(create(tag),{showModal:undefined});
  first.events.click();
  assert.equal(all('a')[0].clicked,true);
  for (const query of ['','?playerID=1','?playerID=354060&playerID=354046']) assert.equal((await widget(query)).panel.hidden,true);
  assert.equal((await widget('?playerID=354060',false)).panel.hidden,true);
});

test('Historical starts can repeat or arrive out of order, with no invented stop time', async () => {
  const shot = {...latest.segments[1],startSeconds:95,endSeconds:null};
  const call = {...latest.segments[2],startSeconds:95,endSeconds:undefined};
  const first = {...call,id:'P01',startSeconds:10};
  const sample = {...latest,segments:[shot,call,first],durationSeconds:undefined};
  const [game] = api.validate(fixture([sample]));
  const plays = api.playsFor([game],354060,'Justin Carosi');
  assert.deepEqual(plays.map(p=>[p.segment.id,p.segment.startSeconds]),[['P01',10],['G02',95],['G03',95]]);
  const {all,count} = await widget('?playerID=354060',true,[sample]);
  assert.equal(count.textContent,'3 plays');
  assert.equal(new Set(all('button').map(b=>b.id)).size,3);
  all('button')[1].events.click();
  const url = new URL(all('iframe')[0].src);
  assert.equal(url.searchParams.get('start'),'95');
  assert.equal(url.searchParams.has('end'),false);
  assert.equal(api.videoIdFor(game,{startSeconds:5,endSeconds:5}),null);
  assert.equal(api.videoIdFor(latest,{startSeconds:latest.durationSeconds}),null);
});

test('The March 17 full game uses its own timeline and only the published alternate video', async () => {
  const old = api.gameFor(games,2071756);
  const alt = 'TZY_MaKmM6E';
  const s = {videoId:alt,startSeconds:356};
  assert.equal(api.videoIdFor(old),'_lZIwHYFUo4');
  assert.equal(api.videoIdFor(old,s),alt);
  assert.equal(api.videoIdFor(old,{startSeconds:356}),null);
  assert.equal(api.videoIdFor(old,{...s,videoId:latest.videoId}),null);
  assert.equal(api.videoIdFor({...old,otherVideos:[{videoId:alt,durationSeconds:356}]},s),null);
  assert.equal(api.videoIdFor({...old,otherVideos:[alt,alt]},s),null);
  // Substitute a known test credit to exercise the player UI independently of historical credits.
  const sample = {...old,segments:[{...latest.segments[1],...s,endSeconds:undefined}]};
  for (const otherVideos of [old.otherVideos,[alt]]) {
    const {all} = await widget('?playerID=354060',true,[{...sample,otherVideos},latest]);
    assert.deepEqual(all('h2').map(h=>h.textContent),[latest.season,old.season]);
    assert.equal(all('a').at(-1).href,'https://www.youtube.com/watch?v=TZY_MaKmM6E&t=356s');
    all('button').at(-1).events.click();
    assert.match(all('iframe')[0].src,/embed\/TZY_MaKmM6E\?start=356&autoplay=1/);
  }
  const [conflict] = api.validate(fixture([{...sample,otherVideos:[latest.videoId],
    segments:[{...sample.segments[0],videoId:latest.videoId}]},latest])).filter(g=>g.gameId===old.gameId);
  assert.deepEqual(conflict.segments,[]);
});

test('The video section stays hidden for an empty archive or no matched player credits',async()=>{
  for (const records of [[],[{...latest,segments:[]}],[{...latest,segments:[latest.segments[0]]}]]) {
    const {panel,all}=await widget('?playerID=354060',true,records);
    assert.equal(panel.hidden,true);
    assert.equal(all('iframe').length,0);
    assert.equal(all('a').length,0);
  }
});

test('A bounded historical replay may omit an unknown rink clock without showing a false time',async()=>{
  const goal = {...latest.segments[1],clock:null,clockUnavailable:true,startSeconds:7,endSeconds:16};
  const sample = {...latest,segments:[goal]};
  for(const patch of [{clockUnavailable:undefined},{clock:'0:00'},{endSeconds:undefined},
                      {startSeconds:16},{approximate:true}]) {
    const [g]=api.validate(fixture([{...sample,segments:[{...goal,...patch}]}]));
    assert.equal(g.segments.length,0);
  }
  const {all}=await widget('?playerID=354060',true,[sample]);
  const trigger=all('button')[0];
  assert.doesNotMatch(trigger.attrs['aria-label'],/null|undefined|0:00/);
  assert.match(trigger.attrs['aria-label'],/P[123]/);
  trigger.events.click();
  const frame=all('iframe')[0];
  assert.match(frame.src,/start=7&end=16&/);
  assert.doesNotMatch(frame.title,/null|undefined|0:00/);
});
