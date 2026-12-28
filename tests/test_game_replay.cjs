'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const data = require('../widgets/game-video-index.json');
const read = name => fs.readFileSync(path.join(__dirname,'../widgets',name),'utf8');

function setup(search) {
  let observe;
  const stage = {replaceChildren(frame){ this.frame=frame;this.textContent=''; }};
  const env = {
    document:{getElementById:id=>id==='replay'?stage:null,createElement:()=>({style:{}})},
    location:{search}, addEventListener(){}, URLSearchParams,
    fetch:async()=>({ok:true,json:async()=>data}),
    IntersectionObserver:class {constructor(cb){observe=cb;}observe(){}}
  };
  env.window=env;
  vm.createContext(env);
  for (const file of ['player-highlight-videos.js','game-replay.js']) vm.runInContext(read(file),env);
  const show = on => observe([{isIntersecting:on,intersectionRect:{height:on?350:0,width:620}}]);
  return {stage,show};
}
const settle = () => new Promise(resolve=>setImmediate(resolve));

test('HTO pop-up opens only the selected play, closes cleanly and can reopen', async()=>{
  const {stage,show} = setup('?game=3384270&play=G02');
  assert.equal(stage.frame,undefined);
  show(true);
  await settle();
  assert.match(stage.frame.src,/embed\/-9pztgWHxIk\?start=31&end=46&/);
  const first=stage.frame;
  show(false);
  assert.equal(stage.frame,undefined);
  show(true);
  await settle();
  assert.notEqual(stage.frame,first);
  assert.equal(stage.frame.src,first.src);
});
test('Dismissal while loading, unknown games, malformed links and ambiguous plays do not load a player',async()=>{
  const {stage,show} = setup('?game=3384270&play=G02');
  show(true);show(false);
  await settle();assert.equal(stage.frame,undefined);
  for(const search of ['?game=3384270&play=G02&play=G03','?game=999&play=G01','?game=3384270&play=bad','?game=3384270&play=//example.org']){
    const x=setup(search);x.show(true);await settle();assert.equal(x.stage.frame,undefined);
  }
});
