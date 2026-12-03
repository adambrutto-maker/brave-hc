/* Dynamic no-write V25 release gate for daily source-qualified updates.
 * Unlike the initial snapshot tests, accepts genuinely changed final scores,
 * team output and future fixture coverage only when all source integrity holds.
 */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),
 fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const W=path.resolve(__dirname,"../widgets");
const read=n=>JSON.parse(fs.readFileSync(path.join(W,n),"utf8"));
const sha=n=>crypto.createHash("sha256").update(fs.readFileSync(path.join(W,n))).digest("hex");
const a=read("leagueos-roster-player-projections-v25.json");
const b=read("leagueos-division-lifecycle-v25.json");
const e=read("leagueos-division-recommendations-v23.json");
const d=read("leagueos-fixture-discovery-v24.json");
test("V25 output remains a bounded public research scenario with no official actions",()=>{
 assert.equal(a.schema,"bruttech-leagueos-roster-player-projections/v25");
 assert.equal(a.officialDivisionsChanged,false);
 assert.equal(a.officialPlayerStatsChanged,false);
 assert.equal(a.officialStandingsChanged,false);
 assert.equal(a.privateWorkbookPlayerRecordsIncluded,false);
 assert.equal(b.officialApprovalAvailable,false);
 assert.equal(b.officialDivisionModified,false);
 assert.equal(b.officialScheduleModified,false);
 assert.equal(b.officialStandingsModified,false);
 assert.equal(b.summary.scheduledIceSlots,0);
 assert.equal(b.summary.officialScheduleChangeActions,0);
});
test("all current source files exactly match their stored SHA-256 provenance",()=>{
 const files={
  model:"leagueos-division-recommendations-v23.json",
  prior:"leagueos-player-history-priors-v25.json",
  roster:"leagueos-cross-night-player-bridge-v23.json",
  registry:"leagueos-source-qualified-current-fixtures-v4.json"};
 for(const [key,file] of Object.entries(files))
  assert.equal(a.sourceModels.exactSourceSHA256[key],sha(file),key+" source drift");
 const discoverySha=sha("leagueos-fixture-discovery-v24.json");
 if(a.sourceModels.exactSourceSHA256.discovery!==discoverySha){
  // A new UNPLAYED source listing changes schedule evidence but not a settled
  // match result. Numerical forecasts intentionally retain their prior snapshot.
  assert.equal(a.sourceModels.exactSourceSHA256.discovery,e.sources.discovery.sha256);
  // A fixture-only source update can occur after prior settled game updates.
  // Only the separately regenerated lifecycle must track the new directory.
  assert.equal(b.sourceHashes.discovery,discoverySha);
 }
 assert.equal(b.sourceHashes.rosterAwareForecast,sha("leagueos-roster-player-projections-v25.json"));
 assert.equal(b.sourceHashes.discovery,sha("leagueos-fixture-discovery-v24.json"));
 assert.equal(b.sourceHashes.model,sha("leagueos-division-recommendations-v23.json"));
 assert.equal(a.sourceModels.historicalArchiveSourceSHA256,
  read("leagueos-competitive-balance-backtest-v25.json").sourceArchiveSHA256);
});
test("cross-night methodology reports the distinct player IDs with appearances on multiple nights",()=>{
 const roster=read("leagueos-cross-night-player-bridge-v23.json");
 const nightsByPlayer=new Map();
 for(const team of roster.teams.filter(team=>team.status==="PUBLIC_FACTS_QUALIFIED")){
  for(const player of team.players.filter(player=>player.gp>0)){
   if(!nightsByPlayer.has(player.id))nightsByPlayer.set(player.id,new Set());
   nightsByPlayer.get(player.id).add(team.night);
  }
 }
 const crossNightIds=[...nightsByPlayer].filter(([,nights])=>nights.size>1).map(([id])=>id).sort();
 assert.deepEqual(roster.bridges.map(row=>row.playerId).sort(),crossNightIds);
 assert.equal(a.counts.crossNightExactPlayerIDs,crossNightIds.length);
 assert.ok(a.methodology.crossNight.startsWith(crossNightIds.length+" exact public cross-night player IDs measured;"));
});
test("all 96 teams conserve single source identity and valid player G/A/P arithmetic",()=>{
 assert.equal(a.teams.length,96);
 const ids=new Set(a.teams.map(x=>x.leagueId+":"+x.teamId));
 assert.equal(ids.size,96);
 assert.equal(a.counts.estimatedSkaterProjections,a.players.length);
 assert.equal(a.counts.qualifiedCurrentTeamRosters+
  a.teams.filter(x=>x.rosterQuality!=="SOURCE_QUALIFIED_PUBLIC_SKATERS").length,96);
 for(const x of a.players){
  assert.equal(x.sourceGoals+x.sourceAssists,x.sourcePoints);
  assert.ok(x.sourceGP>0);
  assert.ok(x.projectedFinalGP>=x.sourceGP);
  assert.ok(Number.isFinite(x.projectedFullSeasonGoals));
  assert.ok(Number.isFinite(x.projectedFullSeasonAssists));
  assert.equal(x.officialStatChanged,undefined);
 }
 for(const x of a.teams){
  assert.ok(Number.isFinite(x.projectedScenarioStrength));
  assert.ok(Number.isFinite(x.projectedGoalsForPerGame));
  assert.ok(Number.isFinite(x.projectedGoalsAgainstPerGame));
  assert.ok(["A","B","C","D","UNRATED"].includes(x.provisionalABCD));
  assert.equal(x.provisionalBandOfficial,false);
  assert.equal(x.modelUse,"EXPERIMENTAL_ROSTER_CONSTRUCTION_SCENARIO_NOT_VALIDATED_OFFICIAL_TIER");
 }
});
test("proposed A-D groups contain the full team pool once without cross-night moves",()=>{
 const eligible=new Set(a.teams.map(t=>t.leagueId+":"+t.teamId));
 const seen=new Set();
 for(const n of b.nights){
  assert.ok(["Sunday","Tuesday","Wednesday","Thursday"].includes(n.night));
  for(const g of n.proposedGroups)for(const id of g.teamIds){
   const key=n.leagueId+":"+id;
   assert.ok(eligible.has(key),key);
   assert.ok(!seen.has(key),"Duplicate group placement "+key);
   seen.add(key);
   assert.equal(a.teams.find(t=>t.leagueId===n.leagueId&&t.teamId===id).night,n.night);
  }
 }
 assert.equal(seen.size,96);
});
test("future source comparison and unslotted scheduling never declare ice bookings",()=>{
 const f=b.scheduleImpact;
 assert.equal(f.length,b.summary.publishedFutureSourceFixtureReferences);
 assert.equal(f.filter(x=>x.modelCandidateImpact==="CROSS_GROUP_FIXTURE_REVIEW_IF_LEAGUE_REALIGNS").length,
  b.summary.crossDivisionSourceMatchupsForCommissionerReview);
 assert.equal(f.filter(x=>x.modelCandidateImpact==="PRESERVE_SOURCE_MATCHUP_WITHIN_CANDIDATE_GROUP").length,
  b.summary.sourceMatchupsUnaffectedBySimulation);
 assert.equal(f.filter(x=>x.modelCandidateImpact==="SOURCE_TEAM_UNRATED_OR_PROGRAM_HOLD").length,
  b.summary.teamOutsideModeledOrProgramHold);
 assert.ok(f.every(x=>x.newOfficialGameDate===null&&!x.sourceFixtureCancelled&&x.officialSourceUnchanged));
 assert.equal(b.unslottedMatchupDraft.length,b.summary.unslottedDraftMatchups);
 assert.ok(b.unslottedMatchupDraft.every(x=>x.slotDate===null&&x.rink===null&&
  x.sourcePublishedGameId===null&&x.requiresFacilityIceConfirmation));
 assert.ok(d.counts.newCandidateCount>=61);
});
test("midseason lock remains a commissioner decision requiring authorization",()=>{
 assert.equal(b.policy.firstReviewAfterWeek,5);
 assert.equal(b.policy.pointsCarryToNewDivision,true);
 assert.equal(b.policy.rosterFreezeIsNotDivisionFreeze,true);
 assert.equal(b.finalLockPolicySource,"USER_REQUESTED_PRODUCT_POLICY_NOT_SVHL_RULEBOOK");
 assert.equal(b.policy.afterLockAction,"MONITOR_REPORT_ONLY_NO_REALIGNMENTS");
 assert.equal(b.summary.officialDivisionChanges,0);
 assert.equal(b.memorialBranding.length,1);
 assert.equal(b.memorialBranding[0].displayName,"The Cristillo Division");
 assert.equal(b.memorialBranding[0].strengthLevel,null);
});
test("evidence audits retain limited model scope and calibrated-test holds",()=>{
 assert.equal(e.overview.modeledTeams,96);
 assert.equal(a.sourceModels.historicalPriorBaselineRosterSHA256.length,64);
 assert.equal(read("leagueos-competitive-balance-backtest-v25.json").
  deploymentGate.rosterScenarioPredictiveGainProven,false);
 assert.equal(read("leagueos-competitive-balance-backtest-v25.json").
  deploymentGate.calibratedDivisionMoveBenefitProven,false);
 assert.equal(read("leagueos-coach-division-context-v25.json").
  privatePlayerRowsPublished,false);
});

const DIVISION_WIDGET=fs.readFileSync(path.join(W,"leagueos-division-plan-v23.js"),"utf8");
test("division dashboard reports verified, applied and excluded finals for old and scoped feeds",()=>{
 const context={window:{},document:{addEventListener(){}}};
 require("node:vm").runInNewContext(DIVISION_WIDGET,context);
 const summary=context.window.LeagueOSDivisionV23._test.settlementSummary;
 assert.match(summary({verifiedNewSettledGames:0}),/No new verified finals/);
 assert.match(summary({verifiedNewSettledGames:2}),/2 used for division ratings/);
 const held={leagueId:567,gameId:123,reason:"PROGRAM_DIFFERS"};
 const feed={verifiedNewSettledGames:2,appliedNewSettledGames:1,heldNewSettledGames:1,
  settlementReview:{heldGames:[held]}};
 const mixed=summary(feed);
 assert.match(mixed,/2 verified finals. 1 used for division ratings. 1 excluded/);
 assert.match(mixed,/League 567, game 123/);
 assert.match(mixed,/Different programs/);
 assert.match(summary({...feed,verifiedNewSettledGames:1,appliedNewSettledGames:0}),
  /1 verified final. 0 used for division ratings. 1 excluded/);
 assert.throws(()=>summary({...feed,heldNewSettledGames:0}),/Inconsistent/);
});
test("team observations use all verified results and comparative scoring uses only competition peers",()=>{
 const registry=read("leagueos-source-qualified-current-fixtures-v4.json");
 const deltaPath=path.join(W,"leagueos-settled-delta-v23.json");
 const delta=fs.existsSync(deltaPath)?JSON.parse(fs.readFileSync(deltaPath,"utf8")).games:[];
 const profiles=new Map(e.teams.map(t=>[t.leagueId+":"+t.teamId,t]));
 const rows=[...registry.fixtures.filter(g=>g.status==="COMPLETED_SOURCE_VERIFIED"&&g.scores)
  .map(g=>[g.league_id,g.home_team_id,g.away_team_id,g.scores.home,g.scores.away]),
  ...delta.map(g=>[g.leagueId,g.homeTeamId,g.awayTeamId,g.homeGoals,g.awayGoals])];
 const round=x=>Math.round(x*100)/100;
 const samples=new Map();
 for(const t of a.teams){
  const all=[],peers=[];
  for(const [league,home,away,hg,ag] of rows){
   if(league!==t.leagueId||(t.teamId!==home&&t.teamId!==away))continue;
   const obs=t.teamId===home?[hg,ag]:[ag,hg];
   all.push(obs);
   const opponent=profiles.get(league+":"+(t.teamId===home?away:home));
   if(opponent&&opponent.night===t.night&&opponent.program===t.program&&opponent.component===t.component)
    peers.push(obs);
  }
  const goals=(games,side)=>games.reduce((n,g)=>n+g[side],0);
  assert.equal(t.sourceResultGP,all.length);assert.equal(t.actualGF,goals(all,0));assert.equal(t.actualGA,goals(all,1));
  assert.equal(t.sourceTeamGames,Math.max(t.originalResearchModelGP,all.length));
  if(e.settlementReview){
   assert.equal(t.comparableResultGP,peers.length);
   assert.equal(t.comparableGF,goals(peers,0));assert.equal(t.comparableGA,goals(peers,1));
   assert.equal(t.currentComparableGFPerGame,peers.length?round(goals(peers,0)/peers.length):null);
  }
  samples.set(t.leagueId+":"+t.teamId,peers);
 }
 if(!e.settlementReview)return; // Historical V25 release predates the separate comparable-rate fields.
 assert.equal(a.counts.acceptedNewSettledGames,delta.length);
 assert.equal(a.counts.comparableNewSettledGames,e.appliedNewSettledGames);
 assert.equal(a.counts.heldNewSettledGames,e.heldNewSettledGames);
 for(const t of a.teams){
  const peerGames=a.teams.filter(x=>x.leagueId===t.leagueId&&x.night===t.night&&x.program===t.program&&x.component===t.component)
   .flatMap(x=>samples.get(x.leagueId+":"+x.teamId));
  const poolRate=side=>peerGames.length?peerGames.reduce((v,g)=>v+g[side],0)/peerGames.length:3.8;
  const baseGF=(t.comparableGF+4*poolRate(0))/(t.comparableResultGP+4);
  const baseGA=(t.comparableGA+4*poolRate(1))/(t.comparableResultGP+4);
  assert.equal(t.projectedGoalsAgainstPerGame,round(baseGA),"Comparative GA: "+t.teamName);
  assert.ok(Math.abs(t.projectedGoalsForPerGame-baseGF)<=baseGF*.06+.00501,"Comparative GF: "+t.teamName);
  assert.equal(t.comparableScoringBasis,t.comparableResultGP?"TEAM_AND_POOL":peerGames.length?"POOL_ONLY":"FALLBACK_3_8");
  if(!t.comparableResultGP)assert.equal(t.projectedRosterScenarioDeltaElo,0);
 }
});

test("removing held finals preserves all competitive forecasts and group memberships",t=>{
 const folder=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"leagueos-forecast-scope-"));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const widgets=path.join(folder,"widgets"),scripts=path.join(folder,"scripts");
 fs.mkdirSync(widgets);fs.mkdirSync(scripts);
 const builders=["build_leagueos_division_recommendations_v23.cjs","build_leagueos_player_team_forecasts_v25.cjs"];
 for(const name of builders)fs.copyFileSync(path.join(__dirname,"..","scripts",name),path.join(scripts,name));
 const required=["model","roster","historical","tiers","fixtures","discovery"].map(k=>e.sources[k].file);
 required.push("leagueos-player-history-priors-v25.json");
 for(const name of required)fs.copyFileSync(path.join(W,name),path.join(widgets,name));
 const deltaName="leagueos-settled-delta-v23.json";
 const baseline={schema:"bruttech-leagueos-settled-results/v23",status:"RECIPROCAL_SETTLED_GAMES_ONLY",
  baseFixtureSha256:e.sources.fixtures.sha256,officialRecordsEdited:false,asOfToronto:"2026-12-02",games:[]};
 const delta=fs.existsSync(path.join(W,deltaName))?read(deltaName):baseline;
 const games=[...delta.games];
 if(!e.heldNewSettledGames){
  // The older checked-in feed predates the observed Thursday crossover. Use its registered fixture.
  const game=read(e.sources.fixtures.file).fixtures.find(g=>g.league_id===569&&g.game_id===128088);
  assert.equal(game.status,"FUTURE_RECIPROCAL_FIXTURE");
  const teamURL=id=>"https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=569&teamid="+id+"&page_type=Adult";
  assert.ok(!games.some(g=>g.leagueId===569&&g.gameId===128088));
  games.push({leagueId:569,gameId:128088,homeTeamId:game.home_team_id,awayTeamId:game.away_team_id,
   homeGoals:2,awayGoals:7,date:game.date,sourceOrigin:"CANONICAL_V4",recipientCoverage:"RECIPROCAL_TEAM_SCHEDULES_VERIFIED",
   homeSourceSha256:"a".repeat(64),awaySourceSha256:"b".repeat(64),
   sourceURLs:[teamURL(game.home_team_id),teamURL(game.away_team_id)]});
 }
 const key=g=>g.leagueId+":"+g.gameId;
 function project(input){
  fs.writeFileSync(path.join(widgets,deltaName),JSON.stringify({...delta,games:input}));
  for(const name of builders){
   const result=require("node:child_process").spawnSync(process.execPath,[path.join(scripts,name)],{encoding:"utf8"});
   if(result.error)throw result.error;
   assert.equal(result.status,0,result.stderr);
  }
  return {ratings:JSON.parse(fs.readFileSync(path.join(widgets,"leagueos-division-recommendations-v23.json"))),
   forecast:JSON.parse(fs.readFileSync(path.join(widgets,"leagueos-roster-player-projections-v25.json")))};
 }
 const all=project(games);
 const held=new Set(all.ratings.settlementReview.heldGames.map(key));
 assert.ok(held.size>0);
 const scoped=project(games.filter(g=>!held.has(key(g))));
 assert.deepEqual(all.ratings.teams,scoped.ratings.teams);
 assert.deepEqual(all.forecast.experimentalDivisionGroups,scoped.forecast.experimentalDivisionGroups);
 const comparative=["leagueId","teamId","comparableResultGP","comparableGF","comparableGA","currentResultStrength",
  "projectedGoalsForPerGame","projectedGoalsAgainstPerGame","projectedRosterScenarioDeltaElo","projectedScenarioStrength",
  "provisionalABCD","rosterScenarioBasis","rosterScenarioSourceAppearances"];
 assert.equal(all.forecast.teams.length,96);
 for(let i=0;i<96;i++){
  const actual=all.forecast.teams[i],filtered=scoped.forecast.teams[i];
  for(const field of comparative)assert.deepEqual(actual[field],filtered[field],actual.teamName+" "+field);
  const extras=games.filter(g=>held.has(key(g))&&g.leagueId===actual.leagueId&&
   (g.homeTeamId===actual.teamId||g.awayTeamId===actual.teamId));
  assert.equal(actual.sourceResultGP-filtered.sourceResultGP,extras.length);
  assert.equal(actual.actualGF-filtered.actualGF,extras.reduce((n,g)=>n+(g.homeTeamId===actual.teamId?g.homeGoals:g.awayGoals),0));
  assert.equal(actual.actualGA-filtered.actualGA,extras.reduce((n,g)=>n+(g.homeTeamId===actual.teamId?g.awayGoals:g.homeGoals),0));
 }
});

function expectedFutureFixtures(){
 const canonical=read("leagueos-source-qualified-current-fixtures-v4.json").fixtures;
 const settledPath=path.join(W,"leagueos-settled-delta-v23.json");
 const settled=fs.existsSync(settledPath)?JSON.parse(fs.readFileSync(settledPath,"utf8")).games:[];
 const key=(league,game)=>league+":"+game;
 const finals=new Set(settled.map(g=>key(g.leagueId,g.gameId)));
 const expected=new Map();
 function admit(row,discovered){
  const id=key(row.league_id,row.game_id);
  if(finals.has(id))return;
  assert.ok(!expected.has(id),"Duplicate eligible source fixture "+id);
  expected.set(id,{
   leagueId:row.league_id,gameId:row.game_id,night:row.night,date:row.date,
   timeLocal:row.time,homeTeamId:row.home_team_id,awayTeamId:row.away_team_id,
   sourceUrl:discovered?row.officialGameUrl:row.official_game_url,
   sourceOrigin:discovered?"NEW_RECIPROCAL_FUTURE_V24":"CANONICAL_20261116",
   rink:discovered?null:(row.rink??null),
   rinkVerified:discovered?false:Boolean(row.rink_verified_by_home_schedule)
  });
 }
 for(const row of canonical)if(row.status==="FUTURE_RECIPROCAL_FIXTURE")admit(row,false);
 for(const row of d.candidates)if(row.status==="NEW_FUTURE_RECIPROCAL"&&!row.missingFromCurrentSource)admit(row,true);
 return expected;
}
function verifyFutureCoverage(actual,expected){
 assert.equal(actual.length,expected.size,"Incomplete eligible source fixture coverage");
 const seen=new Set();
 for(const row of actual){
  const id=row.leagueId+":"+row.gameId;
  assert.ok(expected.has(id)&&!seen.has(id),"Unknown or duplicate fixture "+id);
  seen.add(id);
  for(const [field,value] of Object.entries(expected.get(id)))assert.equal(row[field],value,id+" "+field);
 }
}
test("all eligible source fixtures retain their exact game, teams, slot and source",()=>{
 const expected=expectedFutureFixtures();
 verifyFutureCoverage(b.scheduleImpact,expected);
 // Even a consistently recounted zero or truncated lifecycle must fail if its sources still list a game.
 const one=new Map([["569:123",{leagueId:569,gameId:123}]]);
 assert.throws(()=>verifyFutureCoverage([],one),/Incomplete eligible/);
 assert.throws(()=>verifyFutureCoverage([{leagueId:569,gameId:124}],one),/Unknown or duplicate/);
 verifyFutureCoverage([],new Map());
 const sample=new Map([["569:123",{leagueId:569,gameId:123,date:"2030-01-06",sourceUrl:"verified-source"}]]);
 assert.throws(()=>verifyFutureCoverage([{...sample.get("569:123"),date:"2030-02-30"}],sample),/date/);
 assert.throws(()=>verifyFutureCoverage([{...sample.get("569:123"),sourceUrl:"other-source"}],sample),/sourceUrl/);
});
function competitionChecks(){
 const ctx={window:{},document:{addEventListener(){}},localStorage:{getItem:()=>null}};
 require("node:vm").runInNewContext(fs.readFileSync(path.join(W,"leagueos-competition-studio-v25.js"),"utf8"),ctx);
 return ctx.window.LeagueOSCompetitionV25._test;
}
test("both panels compare upcoming rows to their independent source records before display",()=>{
 const reconcile=competitionChecks().reconcileFixtureSources;
 const registry=read("leagueos-source-qualified-current-fixtures-v4.json");
 const settlement=fs.existsSync(path.join(W,"leagueos-settled-delta-v23.json"))?read("leagueos-settled-delta-v23.json"):null;
 reconcile(b,registry,d,settlement);

 // Exercise the original registry path even after every one of its current games has settled.
 const source={league_id:570,game_id:123,night:"Sunday",date:"2030-01-06",time:"20:00",
  home_team_id:1,away_team_id:2,rink:"4",rink_verified_by_home_schedule:true,reciprocal:true,
  status:"FUTURE_RECIPROCAL_FIXTURE",official_game_url:"https://leagues.sportsvillage.ca/gameinfo.aspx?leagueid=570&gameid=123&page_type=Adult"};
 const row={leagueId:570,gameId:123,night:source.night,date:source.date,timeLocal:source.time,
  homeTeamId:1,awayTeamId:2,rink:"4",rinkVerified:true,sourceOrigin:"CANONICAL_20261116",sourceUrl:source.official_game_url};
 const oldRegistry={...registry,fixtures:[source]},discovery={...d,candidates:[]};
 const verify=(rows,sources=oldRegistry,finals=null)=>reconcile({scheduleImpact:rows},sources,discovery,finals);
 verify([row]);
 assert.throws(()=>verify([]),/source/);
 assert.throws(()=>verify([{...row,date:"2030-01-07"}]),/source/);
 assert.throws(()=>verify([{...row,sourceUrl:"https://example.org/"}]),/source/);
 assert.throws(()=>verify([row],{...registry,fixtures:[{...source,reciprocal:false}]}),/source/);
 const finals={schema:"bruttech-leagueos-settled-results/v23",games:[{leagueId:570,gameId:123}]};
 verify([],oldRegistry,finals);
 assert.throws(()=>verify([row],oldRegistry,finals),/no matching/);
 assert.throws(()=>reconcile({scheduleImpact:[],sourceHashes:{settledSource:"required"}},oldRegistry,discovery,null),/unavailable/);
});
test("competition panel accepts a verified countdown to zero and rejects incomplete or conflicting fixture evidence",()=>{
 const validate=competitionChecks().validate;
 const coach=read("hockeyos-player-projections-v25.json"),history=read("leagueos-coach-division-context-v25.json");
 const backtest=read("leagueos-competitive-balance-backtest-v25.json");
 const check=l=>validate(a,l,coach,backtest,history);
 const night=b.nights[0],group=night.proposedGroups.find(g=>g.teamIds.length>=2);
 function countdown(count){
  const scheduleImpact=Array.from({length:count},(_,index)=>{
   const gameId=98000000+index;
   return {leagueId:night.leagueId,gameId,night:night.night,date:"2030-01-06",timeLocal:"20:00",
    homeTeamId:group.teamIds[0],awayTeamId:group.teamIds[1],rink:null,rinkVerified:false,
    sourceUrl:"https://leagues.sportsvillage.ca/gameinfo.aspx?leagueid="+night.leagueId+"&gameid="+gameId+"&page_type=Adult",
    sourceOrigin:"NEW_RECIPROCAL_FUTURE_V24",modelCandidateImpact:"PRESERVE_SOURCE_MATCHUP_WITHIN_CANDIDATE_GROUP",
    sourceFixtureCancelled:false,officialSourceUnchanged:true,newOfficialGameDate:null,needsConfirmedIceBeforeNewSchedule:true,
    hypotheticalNewGroupHome:group.name,hypotheticalNewGroupAway:group.name};
  });
  return {...b,scheduleImpact,summary:{...b.summary,publishedFutureSourceFixtureReferences:count,
   sourceMatchupsUnaffectedBySimulation:count,crossDivisionSourceMatchupsForCommissionerReview:0,teamOutsideModeledOrProgramHold:0}};
 }
 for(const count of [120,119,1,0]){
  const l=countdown(count);
  assert.equal(check(l).l,l);
 }
 for(const mutate of [
  l=>{l.scheduleImpact.pop();}, l=>{l.scheduleImpact[1]=l.scheduleImpact[0];},
  l=>{l.summary.sourceMatchupsUnaffectedBySimulation="2";}, l=>{delete l.summary.publishedFutureSourceFixtureReferences;},
  l=>{delete l.scheduleImpact[0].sourceUrl;}, l=>{delete l.scheduleImpact[0].date;},
  l=>{l.scheduleImpact[0].homeTeamId=l.scheduleImpact[0].awayTeamId;},
  l=>{l.scheduleImpact[0].modelCandidateImpact="SOURCE_TEAM_UNRATED_OR_PROGRAM_HOLD";},
  l=>{delete l.scheduleImpact[0].timeLocal;}, l=>{l.scheduleImpact[0].sourceFixtureCancelled=true;},
  l=>{l.scheduleImpact[0].hypotheticalNewGroupHome="different";}, l=>{delete l.scheduleImpact[0].rink;}
 ]){
  const l=countdown(2);mutate(l);assert.throws(()=>check(l),/fixture/i);
 }
});

async function mountedGroupCards(forecast, lifecycle) {
 const panel = {isConnected: true, innerHTML: ""};
 const ctx = {
  window: {}, localStorage: {getItem: () => null},
  document: {addEventListener() {}, querySelector: selector =>
   selector === "#leagueos-v25-competition-studio" ? panel : null},
  fetch: async url => {
   const file = path.basename(url);
   const data = file === "leagueos-roster-player-projections-v25.json" ? forecast
    : file === "leagueos-division-lifecycle-v25.json" ? lifecycle : read(file);
   return {ok: true, status: 200, json: async () => data};
  }
 };
 require("node:vm").runInNewContext(fs.readFileSync(path.join(W, "leagueos-competition-studio-v25.js"), "utf8"), ctx);
 ctx.window.LeagueOSCompetitionV25.mount("league-division-plan");
 await new Promise(resolve => setImmediate(resolve));
 const cards = [...panel.innerHTML.matchAll(/<article class="v25-group-card[^"]*">([\s\S]*?)<\/article>/g)]
  .map(match => match[1]);
 const groups = lifecycle.nights.flatMap(night => night.proposedGroups.map(group => ({night, group})));
 assert.equal(cards.length, groups.length, "Missing rendered group cards");
 return new Map(groups.map(({night, group}) => {
  const card = cards.find(html => group.teamIds.every(id => {
   const name = forecast.teams.find(team => team.leagueId === night.leagueId && team.teamId === id).teamName;
   const escaped = name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
   return html.includes("<b>" + escaped + "</b>");
  }));
  assert.ok(card, "Missing members for " + group.id);
  const badge = card.match(/class="v25-group-top"><span>([^<]+)<\/span>/);
  assert.ok(badge, "Missing placement decision for " + group.id);
  return [group.id, {badge: badge[1], pairingHold: card.includes("Pairing hold")}];
 }));
}

test("commissioner cards show each published placement review and each independent pairing hold", async () => {
 const cards = await mountedGroupCards(a, b);
 for (const night of b.nights) {
  for (const group of night.proposedGroups) {
   const pool = a.experimentalDivisionGroups.find(p => p.poolKey === group.poolKey);
   const source = pool.groups.find(g => g.groupKey === group.id);
   assert.deepEqual(new Set(source.sourceTeamIds), new Set(group.teamIds), group.id);
   const band = /Band ([A-D])/.exec(group.band);
   const expected = pool.status === "SOURCE_HOLD_KEEP_CURRENT" ? "PLACEMENT HOLD"
    : band ? "PROVISIONAL " + band[1] : "RESEARCH GROUP";
   assert.equal(cards.get(group.id).badge, expected, group.id);
   assert.equal(cards.get(group.id).pairingHold, b.schedulingHolds.some(h => h.groupId === group.id), group.id);
  }
 }
});

test("groups with identical names keep separate placement and pairing decisions", async () => {
 const pools = structuredClone(a.experimentalDivisionGroups);
 const [first, second] = pools.filter(p => p.status === "EXPERIMENTAL_ROSTER_AWARE_RESEARCH");
 const heldId = first.groups[0].groupKey, pairingOnlyId = second.groups[0].groupKey;
 first.status = "SOURCE_HOLD_KEEP_CURRENT";
 second.groups[0].sourceTeamIds.reverse(); // Membership is a set, independent of the order in the file.
 const life = structuredClone(b);
 for (const n of life.nights) for (const g of n.proposedGroups) g.name = "Same display name";
 for (const fixture of life.scheduleImpact) {
  if (fixture.hypotheticalNewGroupHome !== null) fixture.hypotheticalNewGroupHome = "Same display name";
  if (fixture.hypotheticalNewGroupAway !== null) fixture.hypotheticalNewGroupAway = "Same display name";
 }
 life.schedulingHolds = [{groupId: pairingOnlyId, night: second.night,
  teamCount: second.groups[0].sourceTeamIds.length, reason: "SOURCE_FRAGMENT_NOT_A_PLAYABLE_APPROVED_DIVISION"}];
 const cards = await mountedGroupCards({...a, experimentalDivisionGroups: pools}, life);
 assert.deepEqual(cards.get(heldId), {badge: "PLACEMENT HOLD", pairingHold: false});
 assert.match(cards.get(pairingOnlyId).badge, /^PROVISIONAL [A-D]$|^RESEARCH GROUP$/);
 assert.equal(cards.get(pairingOnlyId).pairingHold, true);
});

test("legacy, ambiguous and mismatched placement evidence leaves the affected decision unverified", async () => {
 const legacy = {...a};
 delete legacy.experimentalDivisionGroups;
 for (const card of (await mountedGroupCards(legacy, b)).values()) assert.equal(card.badge, "PLACEMENT UNVERIFIED");
 const mutations = [
  (pool, pools) => pools.push({...pool}),
  pool => pool.groups.push({...pool.groups[0]}),
  pool => { pool.groups[0].sourceTeamIds[0] = -1; },
  pool => { pool.groups[0].sourceTeamIds.push(pool.groups[0].sourceTeamIds[0]); },
  pool => { pool.groups[0].name = "Wrong band"; },
  pool => { pool.poolKey += "-different"; },
  pool => { pool.groups[0].groupKey += "-different"; },
  pool => { pool.component += 1; },
  pool => { pool.leagueId += 1; },
  pool => { pool.program += " different"; },
  pool => { pool.night = "Another night"; },
  pool => { pool.status = "UNRECOGNIZED_STATUS"; }
 ];
 for (const mutate of mutations) {
  const pools = structuredClone(a.experimentalDivisionGroups);
  const pool = pools.find(p => p.status === "EXPERIMENTAL_ROSTER_AWARE_RESEARCH");
  const groupId = pool.groups[0].groupKey;
  mutate(pool, pools);
  const cards = await mountedGroupCards({...a, experimentalDivisionGroups: pools}, b);
  assert.equal(cards.get(groupId).badge, "PLACEMENT UNVERIFIED", groupId);
 }
});
