'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require(process.env.BRAVE_PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 const file=path.resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);
 if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end('Blocked');}
 fs.readFile(file,(e,b)=>{if(e){res.writeHead(404);return res.end('Not found');}
  res.setHeader('Content-Type',types[path.extname(file)]||'text/plain');res.end(b);});
});
const proposal=require('../widgets/projection.json'),disp=require('../widgets/hockeyos-team-dispersion-v365.json');
const adapt=require('../widgets/hockeyos-adaptive-trend-v365.js');
const workbook=require('../widgets/player-bio-projection-trend.js');
const appearances=require('../widgets/player-form-appearances-v364.json');
const crossSeason=require('../widgets/player-form-cross-season-v367.json');
const official=require('../widgets/player-actuals-hourly.json');
const recent=require('../widgets/player-bio-form-model-v364.js');
const cases=[
 {id:'354060',name:'Carosi, Justin'},
 {id:'738846',name:'Saindon, Stephane'},
 {id:'354045',name:'Provenzano, Mario'},
 {id:'354058',name:'Pagnotta, Alex'},
 {id:'586425',name:'Duffy, Lorcan'}
];
(async()=>{
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.BRAVE_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 const results=[],failures=[];
 try{
  for(const width of [320,390,625,1280]){
   for(const x of cases){
    const page=await browser.newPage({viewport:{width,height:920}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    try{
     await page.goto(base+'/widgets/player-bio.html?playerID='+x.id+'&embed=1',{waitUntil:'domcontentloaded',timeout:18000});
     await page.locator('#bioProjectionTrend .v365-adaptive').waitFor({timeout:17000});
     const b=await page.evaluate(()=>{
      const h=document.querySelector('#bioProjectionTrend');
      const e=h.querySelector('.v365-adaptive');
      const arrow=e.querySelector('.v36-arrow-shape');
      const m=arrow.getScreenCTM();
      const tip=new DOMPoint(50,29).matrixTransform(m);
      const ctr=new DOMPoint(50,50).matrixTransform(m);
      return{word:h.querySelector('.bio-trend-main').textContent,
       label:h.dataset.visualLevel,source:h.dataset.trendState,modelMode:e.dataset.adaptiveMode,
       pct:Number(e.dataset.percentage),angle:Number(e.dataset.deg),
       rotAngle:Number(e.querySelector('.v36-arrow-rotor').dataset.arrowAngle),
       tipDeltaX:tip.x-ctr.x,tipDeltaY:tip.y-ctr.y,
       panel:document.querySelector('#bioProjectionSummarySlot').dataset.panelTone,
       evidenceTier:e.dataset.evidenceTier,
       evidenceGP:e.dataset.verifiedGp,
       evidenceShared:e.dataset.sharedModelOutput,
       bandIntensity:Number(e.dataset.bandIntensity),
       evidenceText:h.querySelector('.bio-trend-evidence')?.textContent,
       order:[...document.querySelector('#bioProjectionSection').children].map(n=>n.id||n.className),
       overflow:document.documentElement.scrollWidth>innerWidth+1};
     });
     const row=proposal.players.find(p=>p.name===x.name);
     const expected=adapt.classify(row,proposal,disp),original=workbook.classify(row,proposal);
     const display=expected.level,evidence=expected.evidence;
     assert.equal(expected.status,'VERIFIED');
     assert.equal(b.source,original.name);assert.equal(b.label,display);
     assert.ok(b.word.startsWith(display+' · '));
     assert.ok(Math.abs(b.angle-expected.angle)<1e-6);
     assert.ok(Math.abs(b.angle-b.rotAngle)<1e-8);
     assert.equal(b.modelMode,'HISTORICAL_REFERENCE_ONLY');
     assert.equal(b.panel,display.toLowerCase());
     assert.equal(b.evidenceTier,evidence.tier);
     assert.equal(b.evidenceGP,evidence.verifiedGP===null?'':String(evidence.verifiedGP));
     assert.equal(b.evidenceShared,String(evidence.sharedZeroScoringOutput));
     if(['COLD','HOT'].includes(display))assert.ok(b.bandIntensity>=.78,'extreme artwork must have pronounced colour');
     if(display==='NEUTRAL')assert.equal(b.bandIntensity,0);
     if(['COOL','WARM'].includes(display))assert.ok(b.bandIntensity>=.1&&b.bandIntensity<=.7);
     if(evidence.status==='VERIFIED'){
      assert.ok(b.evidenceText?.includes(String(evidence.verifiedGP)+' verified GP'));
      assert.equal(b.evidenceText.includes('shared zero-scoring model output'),evidence.sharedZeroScoringOutput);
     }else assert.match(b.evidenceText,/GP evidence unavailable/);
     assert.deepEqual(b.order.slice(0,2),['bio-projection-hero','bioProjectionSummarySlot']);
     assert.equal(await page.locator('.bio-projection-hero > #bioCareerModelStrip').count(),1,
       'The career reference stays inside the projected-season card');
     if(display==='NEUTRAL')assert.ok(Math.abs(b.angle-90)<=5.00001,'near-horizontal geometry has no artificial pixel minimum');
     else if(b.pct<0)assert.ok(b.tipDeltaY>0.15,'negative arrowhead must be below center');
     else if(b.pct>0)assert.ok(b.tipDeltaY< -0.15,'positive arrowhead must be above center');
     assert.equal(b.overflow,false);
     assert.deepEqual(errors,[]);
     if(width===390&&x.id==='738846'&&process.env.BRAVE_ENG61_SHOTS)
      await page.screenshot({path:path.join(process.env.BRAVE_ENG61_SHOTS,'ENG61-bio-stephane-390.png'),fullPage:true});
     await page.locator('#bioTabs button[data-bio-view="trends"]').click();
     await page.locator('#bioTeamDispersion .team-dispersion-grid').waitFor({timeout:12000});
     await page.locator('#bioRecentFormGrid .bio-form-card').first().waitFor({timeout:12000});
     const trend=await page.evaluate(()=>{
      const ds=document.querySelector('#bioTeamDispersion');
      const cards=[...document.querySelectorAll('#bioRecentFormGrid .bio-form-card')].map(x=>({
       status:x.dataset.sourceStatus,
       value:x.querySelector('.bio-form-value').textContent,
       icon:x.querySelector('.v365-adaptive')?.dataset.visualLevel||null
      }));
      return {dsStatus:ds.dataset.status,thresholds:ds.textContent,cardData:cards,
       currentVisible:!document.querySelector('#bioRecentFormSection').hidden};
     });
     assert.equal(trend.dsStatus,'HISTORICAL_REFERENCE_ONLY');
     assert.match(trend.thresholds,/Current model update held/);
     assert.equal(trend.cardData.length,5);
     const person=appearances.players[x.id];
     assert.ok(person,'Native HTO appearance identity exists '+x.id);
     const actor=official.players.find(z=>z.name===person.name);
     assert.ok(actor,'Matching official season stat source '+person.name);
     for(const [idx,n] of [3,5,10].entries()){
       const across=recent.getCrossSeasonWindow(crossSeason,appearances,x.id,n);
       const local=recent.getRecentWindow(appearances,x.id,appearances.season,actor,n);
       const sourceRecent=across.status==='VERIFIED'?across:local;
       const displayed=trend.cardData[idx+2];
       assert.equal(displayed.status,sourceRecent.status,'Last '+n+' status');
       if(sourceRecent.status==='VERIFIED'){
         assert.equal(displayed.value,sourceRecent.rate.toFixed(2),'Last '+n+' actual P/GP');
         assert.ok(displayed.icon,'Source-qualified scoring rate receives adaptive badge');
       }else{
         assert.equal(displayed.value,'—','Insufficient source appearances stay held');
         assert.equal(displayed.icon,null,'No icon for unqualified appearances');
       }
     }
     assert.equal(trend.currentVisible,true);
     results.push({width,surface:'bio',name:x.name,word:b.label,angle:b.angle});
    }catch(e){failures.push({width,surface:'bio',id:x.id,reason:e.message});}
    finally{await page.close();}
   }
   const page=await browser.newPage({viewport:{width,height:900}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   try{
    // Homepage is actuals-only while the workbook projection is held.
    // Freeze browser time to the accepted source rather than relaxing freshness.
    await page.clock.setFixedTime(new Date(Date.parse(official.asOf)+60_000));
    await page.goto(base+'/widgets/home-panels.html?panel=projection',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#projection-state').textContent.includes('HTO ACTUALS CURRENT'));
    const h=await page.evaluate(()=>{
     const rows=[...document.querySelectorAll('#projection-rows tr')];
     const shell=document.querySelector('.shell'),table=document.querySelector('.projection-table');
     return {rows:rows.map(r=>[...r.cells].slice(1,5).map(c=>Number(c.textContent))),
      trends:rows.map(r=>r.cells[6].textContent),
      badges:document.querySelectorAll('#projection-rows .v365-adaptive').length,
      legendHidden:document.querySelector('.projection-legend-disclosure').hidden,
      note:document.querySelector('#projection-note').textContent,
      games:Number(document.querySelector('#proj-games').textContent),
      overflow:shell.scrollWidth>shell.clientWidth+1,
      tableOverflow:table.scrollWidth>table.clientWidth+1};
    });
    const source=official.players.slice().sort((a,b)=>a.name.localeCompare(b.name));
    assert.deepEqual(h.rows,source.map(p=>[p.gp,p.g,p.a,p.pts]));
    assert.equal(h.games,official.teamGP);
    assert.ok(h.trends.every(t=>t==='Held'));
    assert.equal(h.badges,0);
    assert.equal(h.legendHidden,true);
    assert.match(h.note,/Forecasts, projected ranking and trend labels are withheld/);
    assert.equal(h.overflow,false);assert.equal(h.tableOverflow,false);
    assert.deepEqual(errors,[]);
    results.push({width,surface:'home',skaters:h.rows.length,forecast:'HELD'});
   }catch(e){failures.push({width,surface:'home',reason:e.message});}
   finally{await page.close();}
  }
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
 console.log('ENG61_ADAPTIVE_BROWSER_QA',JSON.stringify({passed:results.length,failures,examples:results.filter(x=>x.width===390)}));
 if(failures.length)process.exitCode=1;
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
