'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto');
const engine=require('../widgets/hockeyos-adaptive-trend-v365.js');
const generator=require('../scripts/hockeyos-dispersion-v365.cjs');
const projection=require('../widgets/projection.json');
const actual=require('../widgets/player-actuals-hourly.json');
const doc=require('../widgets/hockeyos-team-dispersion-v365.json');
const currentRows=projection.players.filter(p=>!p.trendInputs?.firstSeasonOrNoCareer&&Number.isFinite(p.trend));
const recent=require('../widgets/player-form-appearances-v364.json');
const crossSeason=require('../widgets/player-form-cross-season-v367.json');
test('approved five-degree neutral with 3.5% cap and 0.5 dispersion outer with 20% cap',()=>{
 assert.equal(engine.BAND_POLICY.key,'NEUTRAL_5DEG_MAX_3P5_OUTER_HALF_D_MAX_20');
 for(const D of [.1293830181,.20,.3143095874713521,.50,.6531944]){
  const t=engine.thresholdsFor(D);
  assert.ok(t.neutral>0&&t.neutral<=.035+1e-12);
  assert.ok(t.hot>0&&t.hot<=.20+1e-12);
  assert.ok(t.cold>t.neutral);
  assert.equal(t.hot,t.cold);
  assert.ok(Math.abs(t.neutral-Math.min(D*Math.tan(5*Math.PI/180),.035))<1e-12);
  assert.ok(Math.abs(t.hot-Math.min(D*.5,.20))<1e-12);
  const dev=Math.abs(engine.angleFromPercentage(t.neutral,D)-90);
  assert.ok(dev<=5+1e-10,'Neutral arrow no more than 5 degrees off horizontal');
  const p=t.neutral+.00001;
  assert.equal(engine.levelFor(p,t),'WARM');
  assert.equal(engine.levelFor(-p,t),'COOL');
  assert.equal(engine.levelFor(t.hot,t),'HOT');
  assert.equal(engine.levelFor(-t.cold,t),'COLD');
  assert.equal(engine.levelFor(t.neutral,t),'NEUTRAL');
  assert.equal(engine.levelFor(-t.neutral,t),'NEUTRAL');
 }
 assert.equal(engine.thresholdsFor(0),null);
 assert.equal(engine.thresholdsFor(Infinity),null);
});
test('published team scale is historically qualified but the band values are adaptive, symmetrical and capped',()=>{
 assert.equal(doc.version,'3.6.8');
 assert.equal(doc.status,'HISTORICAL_REFERENCE_ONLY');
 const r=engine.validate(doc,projection);assert.equal(r.status,'VERIFIED');
 assert.equal(r.mode,'HISTORICAL_REFERENCE_ONLY');
 assert.equal(doc.effective.weight,0);
 assert.ok(Math.abs(r.thresholds.neutral-.027498525741253107)<1e-10);
 assert.ok(Math.abs(r.thresholds.cold-.15715479373567606)<1e-10);
 assert.equal(r.thresholds.cold,r.thresholds.hot);
 assert.equal(doc.effective.bandPolicy.outerMaximumFraction,.20);
 const old=doc.historical.playerWeightedQuantiles;
 assert.ok(old.negativeAbsP50>r.thresholds.cold);
 assert.ok(old.positiveAbsP50>r.thresholds.hot);
 const invalid=structuredClone(doc);invalid.effective.thresholds.neutral=.13;
 assert.equal(engine.validate(invalid,projection).status,'HELD','tampered restored huge neutral rejected');
 const changed=structuredClone(doc);changed.effective.bandPolicy.outerMaximumFraction=.35;
 assert.equal(engine.validate(changed,projection).status,'HELD','unapproved wider extreme rejected');
});
test('current cohort temperatures agree with their actual model percentages and approved boundaries',()=>{
 const D=doc.effective.dispersion;
 const neutral=Math.min(D*Math.tan(Math.PI/36),.035),outer=Math.min(D/2,.2);
 assert.ok(currentRows.length>=12);
 for(const row of currentRows){
  const state=engine.classify(row,projection,doc),p=row.trend;
  const level=p<=-outer?'COLD':p<-neutral?'COOL':p<=neutral?'NEUTRAL':p<outer?'WARM':'HOT';
  assert.equal(state.status,'VERIFIED',row.name);
  assert.equal(state.percentage,p,'source percentage unchanged');
  assert.ok(Math.abs(state.angle-engine.angleFromPercentage(p,D))<1e-10);
  assert.equal(state.level,level,row.name);
 }
});
const fixtureClock=new Date('2026-10-29T20:00:00Z');
function qualifiedInputs(){
 const m=structuredClone(projection);
 m.modelCurrent=true;m.projectionComplete=true;m.sourceInputs.htoRecordedTeamGP=10;
 m.players=[-.20,-.15,-.10,-.05,.05,.10,.15,.20].map((trend,i)=>({
  name:'Fixture skater '+i,currentGP:8,currentG:3,currentA:2,trend,
  trendInputs:{careerScoringRate:1,projectedScoringRate:1+trend,seasonScoringRate:5/8}
 }));
 const f={schema:actual.schema,status:actual.status,season:m.season,teamGP:10,
  asOf:fixtureClock.toISOString(),players:m.players.map(({name})=>({name,gp:8,g:3,a:2,pts:5}))};
 return {m,f};
}
test('same shared trend has the same angle with distinct independent GP evidence tiers',()=>{
 const {m,f}=qualifiedInputs();
 m.modelCurrent=false;m.projectionComplete=false;
 for(const [i,gp] of [8,1,4].entries()){
  const p=m.players[i],row=f.players[i];
  Object.assign(p,{currentGP:gp,currentG:0,currentA:0,trend:-.3});
  Object.assign(p.trendInputs,{projectedScoringRate:.7,seasonScoringRate:0});
  Object.assign(row,{gp,g:0,a:0,pts:0});
 }
 const output=generator.build({projection:m,actual:f,now:fixtureClock});
 const rows=m.players.slice(0,3).map(p=>engine.classify(p,m,output));
 assert.ok(rows.every(r=>r.level==='COLD'&&r.percentage===-.3&&r.angle===rows[0].angle));
 assert.deepEqual(rows.map(r=>r.evidence.tier),['MORE_OBSERVED_GAMES','LIMITED_SAMPLE','DEVELOPING_SAMPLE']);
 assert.deepEqual(rows.map(r=>r.evidence.verifiedGP),[8,1,4]);
 assert.ok(rows.every(r=>r.evidence.groupSize===3&&r.evidence.sharedZeroScoringOutput&&r.evidence.forecastProvisional));
});
test('actual GP traceability is separate from forecast confidence and source mismatches stay held',()=>{
 const assessment=generator.playerEvidence(projection,actual);
 assert.deepEqual(assessment,doc.playerEvidence,'generated certificate exact source parity');
 if(actual.teamGP!==projection.sourceInputs.htoRecordedTeamGP){
  assert.equal(assessment.reason,'OFFICIAL_CURRENT_GP_SOURCE_OR_TEAM_GAMES_MISMATCH');
  assert.deepEqual(assessment.players,[]);
 }
 const {m,f}=qualifiedInputs();
 assert.equal(generator.playerEvidence(m,f).status,'VERIFIED_CURRENT_HTO_GP_ONLY');
 const duplicate=structuredClone(f);duplicate.players.push(duplicate.players[0]);
 assert.equal(generator.playerEvidence(m,duplicate).reason,'DUPLICATE_OR_INVALID_HTO_PLAYER_ACTUAL');
 const wrong=structuredClone(f);wrong.players[0].gp+=1;
 assert.equal(generator.playerEvidence(m,wrong).reason,'PROJECTION_CURRENT_GP_OR_STATS_DISAGREE_WITH_HTO');
 const base=engine.classify(currentRows[0],projection,doc);
 const uncertified=structuredClone(doc);uncertified.playerEvidence={status:'HELD'};
 const held=engine.classify(currentRows[0],projection,uncertified);
 assert.equal(held.evidence.status,'HELD');
 assert.equal(held.level,base.level,'proof of GP does not rewrite performance temperature');
});
test('live dynamic calibration preserves independent model evidence and does not normalize everyone to Neutral',()=>{
 const {m,f}=qualifiedInputs();
 const verified=generator.build({projection:m,actual:f,now:fixtureClock});
 assert.equal(verified.status,'LIVE_DYNAMIC_VERIFIED');
 assert.equal(engine.validate(verified,m).status,'VERIFIED');
 assert.ok(verified.effective.thresholds.neutral<=.035);
 assert.ok(verified.effective.thresholds.hot<=.2);
 assert.ok(verified.current.independentModelSignals<=verified.current.qualifiedPlayers);
 for(const sign of [-.4,.4]){
  const changed=structuredClone(m);
  for(const row of changed.players){
   if(row.trendInputs?.firstSeasonOrNoCareer)continue;
   const c=row.trendInputs?.careerScoringRate;
   if(c>0){row.trend=sign;row.trendInputs.projectedScoringRate=c*(1+sign);}
  }
  const next=generator.build({projection:changed,actual:f,now:fixtureClock});
  assert.equal(next.status,'LIVE_DYNAMIC_VERIFIED');
  const qualified=changed.players.filter(x=>x.trendInputs?.firstSeasonOrNoCareer!==true&&x.trendInputs?.careerScoringRate>0);
  const states=qualified.map(x=>engine.classify(x,changed,next));
  assert.ok(states.every(x=>x.status==='VERIFIED'));
  assert.ok(states.every(x=>x.level===(sign<0?'COLD':'HOT')),
   'whole team may be COLD or HOT without forced ranks');
  assert.equal(Math.sign(next.current.teamMedianDirection),Math.sign(sign));
 }
});
test('original workbook arrow model and verified form contracts remain unchanged',()=>{
 assert.equal(projection.conditionalFormatting.arrowIconSet.type,'5Arrows');
 assert.equal(projection.modelCurrent,false);
 assert.equal(recent.status,'VERIFIED_COMPLETE_PLAYER_APPEARANCES');
 assert.equal(crossSeason.status,'VERIFIED_SEASON_SCOPED_CROSS_SEASON_APPEARANCES');
 assert.ok(fs.readFileSync(require.resolve('../widgets/projection.json')).length>5000);
});
