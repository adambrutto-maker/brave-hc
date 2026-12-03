/* LeagueOS V23: four-night division engine and governance unit tests. No network. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),
 fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),
 crypto=require("node:crypto");
const root=path.resolve(__dirname,"../widgets");
const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),"utf8"));
const src=read("leagueos-division-recommendations-v23.json");
const tier=read("leagueos-division-strength-levels-v23.json");
const roster=read("leagueos-cross-night-player-bridge-v23.json");
const base=read("leagueos_division_alignment_public_v2.json");
const clones=()=>[JSON.parse(JSON.stringify(src)),JSON.parse(JSON.stringify(tier))];
const env={window:{},document:{addEventListener:()=>{}},console};
vm.runInNewContext(fs.readFileSync(path.join(root,"leagueos-division-plan-v23.js"),"utf8"),
 env,{filename:"leagueos-division-plan-v23.js"});
const api=env.window.LeagueOSDivisionV23._test;
const p=n=>src.nights.find(x=>x.night===n);
test("source schema is certified without declaring an official league approval",()=>{
 const [d,t]=clones();
 const v=api.validate(d,t);
 assert.equal(v.recommendations,d);
 assert.equal(d.officialCompetitionChanged,false);
 assert.equal(d.officialStandingsChanged,false);
 assert.equal(d.tiersState,"ALL_OFFICIAL_DIVISION_STRENGTH_LEVELS_UNASSIGNED");
 assert.equal(d.overview.officialApprovedTiers,0);
 assert.equal(d.policy.crossNightWeightInPlacement,0);
});
test("all four nights are shown and source scope is conserved at 96 teams",()=>{
 assert.deepEqual(src.nights.map(x=>x.night),["Sunday","Tuesday","Wednesday","Thursday"]);
 assert.deepEqual(src.nights.map(x=>x.sourceTeamCount),[26,16,20,34]);
 assert.equal(src.nights.reduce((s,n)=>s+n.sourceTeamCount,0),96);
 assert.equal(new Set(src.teams.map(x=>x.leagueId+":"+x.teamId)).size,96);
});
test("source division assignments start unassigned and retain all fifteen public divisions",()=>{
 assert.equal(tier.assignments.length,15);
 assert.ok(tier.assignments.every(x=>x.level===null&&x.approval==="UNASSIGNED"));
 assert.equal(new Set(tier.assignments.map(x=>x.key)).size,15);
 assert.deepEqual(tier.assignmentLevels.map(x=>x.level),[1,2,3,4,5]);
 assert.ok(tier.assignments.some(x=>x.program==="Masters"));
 assert.ok(tier.assignments.some(x=>x.program==="Separate program"));
});
test("source model validation rejected unsupported player priors before numeric placement",()=>{
 assert.equal(base.validation.roster_prior_selected,false);
 assert.equal(src.policy.rosterWeightInPlacement,0);
 assert.equal(src.policy.crossNightWeightInPlacement,0);
 assert.match(src.policy.reasonForZeroWeights,/validation/i);
});
test("all original source groupings and recommended groups conserve their exact source teams",()=>{
 for(const n of src.nights){
  const current=n.pools.flatMap(p=>p.current.flatMap(g=>g.teamIds));
  const recommended=n.pools.flatMap(p=>p.proposed.flatMap(g=>g.teams));
  assert.equal(current.length,n.sourceTeamCount);
  assert.equal(recommended.length,n.sourceTeamCount);
  assert.deepEqual(current.slice().sort(),recommended.slice().sort());
  for(const pool of n.pools){
   assert.ok(pool.current.length>=1&&pool.proposed.length>=1);
   assert.ok(pool.currentDivisionSizes.every(x=>x>=1));
   assert.ok(pool.recommendedDivisionSizes.every(x=>x>=1&&x<=10));
   assert.equal(pool.currentDivisionSizes.reduce((a,b)=>a+b,0),pool.sourceTeamCount);
   assert.equal(pool.recommendedDivisionSizes.reduce((a,b)=>a+b,0),pool.sourceTeamCount);
   assert.equal(pool.reviewRequired,true);
  }
 }
});
test("Sunday open can model unconventional 8/8/6 instead of current 5/7/10",()=>{
 const x=p("Sunday").pools.find(x=>x.program==="Open");
 assert.deepEqual(x.currentDivisionSizes,[5,7,10]);
 if(src.verifiedNewSettledGames===0)assert.deepEqual(x.recommendedDivisionSizes,[8,8,6]);
 if(src.verifiedNewSettledGames===0)assert.equal(x.status,"PROVISIONAL_COMPETITIVE_REALIGNMENT");
 if(x.status==="PROVISIONAL_COMPETITIVE_REALIGNMENT")
  assert.ok(x.currentMeanPairwiseMismatchPP>x.proposedMeanPairwiseMismatchPP);
});
test("Tuesday open can propose two eight-team divisions instead of three",()=>{
 const x=p("Tuesday").pools.find(x=>x.program==="Open");
 assert.deepEqual(x.currentDivisionSizes,[6,5,5]);
 if(src.verifiedNewSettledGames===0)assert.deepEqual(x.recommendedDivisionSizes,[8,8]);
 assert.ok(x.relativeObjectiveGain>=0);
 if(x.status==="PROVISIONAL_COMPETITIVE_REALIGNMENT")assert.ok(x.relativeObjectiveGain>0);
});
test("Wednesday open evaluates the entire connected twenty-team pool",()=>{
 const x=p("Wednesday").pools.find(x=>x.program==="Open");
 assert.equal(x.sourceTeamCount,20);
 assert.deepEqual(x.currentDivisionSizes,[6,8,6]);
 assert.ok(x.proposed.length>=2);
 assert.ok(x.proposedMeanPairwiseMismatchPP<=x.currentMeanPairwiseMismatchPP);
});
test("Thursday open may split a nine-team pool into 4/5 while holding disconnected source groups",()=>{
 const pool=p("Thursday").pools.find(x=>x.program==="Open"&&x.sourceTeamCount===9);
 assert.deepEqual(pool.currentDivisionSizes,[9]);
 if(src.verifiedNewSettledGames===0)assert.deepEqual(pool.recommendedDivisionSizes,[4,5]);
 const holds=p("Thursday").pools.filter(x=>x.status==="SOURCE_QUALITY_HOLD_KEEP_CURRENT");
 assert.equal(holds.length,2);
 assert.ok(holds.some(x=>x.sourceHolds.some(e=>e.reason==="DIVISION_SPANS_DISCONNECTED_SOURCE_COMPONENTS")));
});
test("Sunday separate program remains protected when four public rosters are unqualified",()=>{
 const pool=p("Sunday").pools.find(x=>x.program==="Separate program");
 assert.equal(pool.sourceTeamCount,4);
 assert.ok(["SOURCE_QUALITY_HOLD_KEEP_CURRENT","CURRENT_GROUPS_RETAINED_NO_MATERIAL_GAIN"].includes(pool.status));
 assert.deepEqual(pool.currentDivisionSizes,[4]);
 assert.deepEqual(pool.recommendedDivisionSizes,[4]);
});
test("Thursday Masters groups remain protected and never merge across disconnected components",()=>{
 const pools=p("Thursday").pools.filter(x=>x.program==="Masters");
 assert.equal(pools.length,2);
 assert.deepEqual(pools.map(x=>x.sourceTeamCount).sort(),[5,6]);
 assert.ok(pools.every(x=>x.currentDivisionSizes.join(",")===x.recommendedDivisionSizes.join(",")));
});
test("every recommended team is from the exact night, program, component as its source",()=>{
 const byId=new Map(src.teams.map(x=>[x.leagueId+":"+x.teamId,x]));
 for(const n of src.nights)for(const pool of n.pools){
  for(const g of pool.proposed)for(const id of g.teams){
   const t=byId.get(n.leagueId+":"+id);
   assert.ok(t);assert.equal(t.night,pool.night);
   assert.equal(t.program,pool.program);
   assert.equal(t.component,pool.component);
  }
 }
});
test("70 current player IDs bridge nights using direct player IDs, not names",()=>{
 assert.ok(roster.counts.crossNightPlayerIDsWithPublishedGP>=60);
 assert.equal(src.overview.crossNightVerifiedPlayerIDs,roster.counts.crossNightPlayerIDsWithPublishedGP);
 assert.equal(roster.counts.qualifiedTeams+roster.counts.heldTeams,96);
 assert.ok(roster.counts.qualifiedTeams>=88);
 assert.ok(roster.counts.heldTeams<=8);
 assert.ok(roster.bridges.every(x=>x.samePlayerIdDirectPublicEvidence&&x.observations.length>=2));
 assert.equal(roster.counts.crossProgramBridgeIDs,1);
});
test("no public cross-night numeric calibration is claimed without league-authorized tiers",()=>{
 assert.equal(src.bridgeEvidence.numericTierCalibrationEnabled,false);
 assert.ok(src.bridgeEvidence.divisionPairEvidence.length>=20);
 assert.ok(src.bridgeEvidence.divisionPairEvidence.every(x=>x.appliedToPlacementModel===false));
 assert.ok(src.bridgeEvidence.divisionPairEvidence.some(x=>x.exactSourcePlayerIds>=5));
});
test("personal roster scoring sample/strength context is present but not mistaken for registration",()=>{
 const cases=src.teams.filter(x=>x.priorRosterSamples>=8);
 assert.ok(cases.length>=20);
 assert.ok(src.teams.some(x=>x.crossNightRosterIDs>=2));
 assert.ok(src.teams.every(x=>typeof x.sourceDivision==="string"&&typeof x.night==="string"));
 assert.match(src.policy.sideSignals,/roster/i);
});
test("current source fingerprints cover model, player IDs, official tier policy and fixtures",()=>{
 for(const key of ["model","roster","historical","tiers","fixtures"]){
  const entry=src.sources[key];
  assert.match(entry.sha256,/^[a-f0-9]{64}$/);
  const bytes=fs.readFileSync(path.join(root,entry.file));
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),entry.sha256);
 }
});
test("Sunday exact archived player IDs carry source division and season experience but not invented official tiers",()=>{
 assert.ok(src.overview.sundayTeamPlayerHistoryLinks>=200);
 const team=src.teams.find(t=>t.name==="Braves HC"&&t.night==="Sunday");
 assert.ok(team);
 assert.ok(team.archivedDivisionEvidence.exactHistoryPlayerIds>=10);
 assert.ok(team.archivedDivisionEvidence.divisions.some(x=>x.season==="Sunday Winter 2025/26"));
 assert.ok(team.archivedDivisionEvidence.divisions.every(x=>x.approvedHistoricalDivisionTier===null));
 assert.ok(src.teams.filter(x=>x.night!=="Sunday").every(x=>x.archivedDivisionEvidence.exactHistoryPlayerIds===0));
});
test("no new daily settled result is fabricated before its Toronto game night",()=>{
 if(src.verifiedNewSettledGames===0){
  assert.equal(src.dailyRefreshStatus,"NO_NEW_RECIPROCAL_SETTLED_GAME_SOURCE");
  assert.equal(src.overview.verifiedNewSettledGames,0);
 }
 assert.equal(src.officialStandingsChanged,false);
});
test("tampered source-authority flags and invented tier levels fail closed",()=>{
 const [a,t]=clones();a.officialCompetitionChanged=true;
 assert.throws(()=>api.validate(a,t),/qualification|authority/);
 const [b,t2]=clones();t2.assignments[0].level=1;
 assert.throws(()=>api.validate(b,t2),/not officially authorized/);
 const [c,t3]=clones();c.policy.crossNightWeightInPlacement=0.5;
 assert.throws(()=>api.validate(c,t3),/qualification|authority/);
});
test("team omitted or duplicated in a proposed division fails before any UI",()=>{
 const [a,t]=clones();
 const group=a.nights[0].pools[0].proposed[0];
 group.teams[0]=group.teams[1];
 assert.throws(()=>api.validate(a,t),/conserve|qualification|authority/);
});
test("browser-local division tier draft ignores malformed state",()=>{
 const snap=api.readDraft({getItem:()=>"{bad"});
 assert.equal(snap,null);
 const wrong=api.readDraft({getItem:()=>JSON.stringify({version:2,drafts:{"k":1}})});
 assert.equal(wrong,null);
 const good=api.readDraft({getItem:()=>JSON.stringify({version:1,sourceTierDigest:"abc",drafts:{"x":2}})});
 assert.equal(good.drafts.x,2);
});
test("official business rule never changes Masters/Separate program eligibility",()=>{
 assert.ok(src.policy.currentModelComponents.includes("Masters"));
 assert.ok(src.policy.currentModelComponents.includes("source-connected"));
 assert.ok(src.overview.programsProtected.includes("Masters"));
 assert.ok(src.overview.programsProtected.includes("Separate program"));
});

test("placement keeps verified crossover scores and applies only eligible games", t => {
 const {mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync} = fs;
 const folder = mkdtempSync(path.join(require("node:os").tmpdir(), "leagueos-placement-"));
 t.after(() => rmSync(folder, {recursive: true, force: true}));
 const widgets = path.join(folder, "widgets");
 const scripts = path.join(folder, "scripts");
 mkdirSync(widgets);
 mkdirSync(scripts);
 const builder = "build_leagueos_division_recommendations_v23.cjs";
 copyFileSync(path.join(__dirname, "..", "scripts", builder), path.join(scripts, builder));
 for (const key of ["model", "roster", "historical", "tiers", "fixtures", "discovery"]) {
  const file = src.sources[key].file;
  copyFileSync(path.join(root, file), path.join(widgets, file));
 }

 const leagueId = 569;
 const hashes = ["a".repeat(64), "b".repeat(64)];
 const teamURL = id => "https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=569&teamid=" + id + "&page_type=Adult";
 function settlement(gameId, date, homeTeamId, awayTeamId, homeGoals, awayGoals, sourceOrigin) {
  return {leagueId, gameId, date, homeTeamId, awayTeamId, homeGoals, awayGoals, sourceOrigin,
   homeSourceSha256: hashes[0], awaySourceSha256: hashes[1],
   recipientCoverage: "RECIPROCAL_TEAM_SCHEDULES_VERIFIED",
   sourceURLs: [teamURL(homeTeamId), teamURL(awayTeamId)]};
 }
 // The first three rows use actual game identities. The final two rows are synthetic
 // cases for a directory team explicitly marked unrated and a nonexistent team ID.
 const crossover = settlement(128088, "2026-11-19", 13624, 13732, 2, 7, "CANONICAL_V4");
 const eligible = settlement(128322, "2026-11-26", 13655, 13732, 2, 10, "DISCOVERY_V24");
 const disconnected = settlement(128334, "2026-11-26", 13653, 13630, 5, 0, "DISCOVERY_V24");
 const unrated = settlement(99999001, "2026-11-27", 13660, 13732, 2, 1, "DISCOVERY_V24");
 const unknown = settlement(99999002, "2026-11-27", 99999000, 13732, 2, 1, "DISCOVERY_V24");
 const discovery = read(src.sources.discovery.file);
 assert.ok(discovery.unratedTeams.some(row => row.leagueId === leagueId && row.teamId === unrated.homeTeamId));
 assert.ok(!discovery.teamDirectory.some(row => row.leagueId === leagueId && row.teamId === unknown.homeTeamId));
 const extra = [eligible, disconnected, unrated];
 function writeDiscovery(rows) {
  const fixtures = structuredClone(discovery);
  for (const row of rows) {
   const index = fixtures.candidates.findIndex(g => g.league_id === leagueId && g.game_id === row.gameId);
   const item = {league_id: leagueId, game_id: row.gameId, night: "Thursday", date: row.date, time: "19:30",
    home_team_id: row.homeTeamId, away_team_id: row.awayTeamId, homeGoals: row.homeGoals, awayGoals: row.awayGoals,
    reciprocal: true, sourceCount: 2, sourceURLs: row.sourceURLs, sourceTeamPageSHA256: hashes,
    officialGameUrl: "https://leagues.sportsvillage.ca/gameinfo.aspx?leagueid=569&gameid=" + row.gameId + "&page_type=Adult",
    officialWriteAllowed: false, status: "NEW_RECIPROCAL_SETTLED", statusEvidence: "EXACT_TWO_TEAM_SOURCE_GAME_ID_PARITY",
    firstSeenAt: row.date, lastChangedAt: "2026-12-02", missingFromCurrentSource: false};
   if (index < 0) fixtures.candidates.push(item);
   else fixtures.candidates[index] = item;
  }
  fixtures.counts.newCandidateCount = fixtures.candidates.length;
  fixtures.counts.newSettled = fixtures.candidates.filter(g => g.status === "NEW_RECIPROCAL_SETTLED").length;
  fixtures.counts.currentNewFuture = fixtures.candidates.filter(g => g.status === "NEW_FUTURE_RECIPROCAL").length;
  writeFileSync(path.join(widgets, src.sources.discovery.file), JSON.stringify(fixtures));
 }
 writeDiscovery(extra);
 const resultPath = path.join(widgets, "leagueos-division-recommendations-v23.json");
 function build(games) {
  const settled = {schema: "bruttech-leagueos-settled-results/v23", status: "RECIPROCAL_SETTLED_GAMES_ONLY",
   asOfToronto: "2026-12-02", baseFixtureSha256: src.sources.fixtures.sha256, officialRecordsEdited: false, games};
  writeFileSync(path.join(widgets, "leagueos-settled-delta-v23.json"), JSON.stringify(settled));
  const run = require("node:child_process").spawnSync(process.execPath, [path.join(scripts, builder)], {encoding: "utf8"});
  if (run.error) throw run.error;
  return run;
 }
 function accepted(games) {
  const run = build(games);
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(fs.readFileSync(resultPath, "utf8"));
 }
 const none = accepted([]);
 const eligibleOnly = accepted([eligible]);
 const heldOnly = accepted([disconnected, unrated, crossover]);
 const mixed = accepted([disconnected, unrated, eligible, crossover]);
 const team = data => data.teams.find(row => row.leagueId === leagueId && row.teamId === eligible.awayTeamId);
 assert.notEqual(team(none).resultAdjustedRating, team(eligibleOnly).resultAdjustedRating);
 assert.equal(team(eligibleOnly).playedGames,team(none).playedGames);
 assert.equal(team(eligibleOnly).appliedGamesSinceBaseline,1);
 assert.equal(team(heldOnly).appliedGamesSinceBaseline,0);
 assert.equal(eligibleOnly.teams.reduce((sum,row)=>sum+row.appliedGamesSinceBaseline,0),2);
 assert.deepEqual(heldOnly.teams, none.teams);
 assert.deepEqual(heldOnly.nights, none.nights);
 assert.deepEqual(mixed.teams, eligibleOnly.teams);
 assert.deepEqual(mixed.nights, eligibleOnly.nights);
 for (const [data, count, applied, held] of [[none,0,0,0], [eligibleOnly,1,1,0], [heldOnly,3,0,3], [mixed,4,1,3]]) {
  assert.equal(data.verifiedNewSettledGames, count);
  assert.equal(data.appliedNewSettledGames, applied);
  assert.equal(data.heldNewSettledGames, held);
  assert.equal(data.appliedNewSettledGames + data.heldNewSettledGames, count);
  assert.equal(data.officialCompetitionChanged, false);
  assert.equal(data.officialStandingsChanged, false);
 }
 assert.equal(heldOnly.dailyRefreshStatus, "RECIPROCAL_SETTLED_GAMES_HELD_FROM_PLACEMENT");
 assert.deepEqual(heldOnly.settlementReview.appliedGameKeys, []);
 assert.deepEqual(mixed.settlementReview.appliedGameKeys, ["569:128322"]);
 const reasons = mixed.settlementReview.heldGames.map(({leagueId, gameId, reason}) => [leagueId, gameId, reason]);
 assert.deepEqual(reasons.sort((first, second) => first[1] - second[1]), [
  [569,128088,"PROGRAM_DIFFERS"], [569,128334,"COMPONENT_ID_DIFFERS"], [569,99999001,"UNRATED_TEAM"]
 ]);
 const acceptedBytes = fs.readFileSync(resultPath);
 function rejected(games) {
  const run = build(games);
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /V23 SOURCE HOLD/);
  assert.deepEqual(fs.readFileSync(resultPath), acceptedBytes);
 }
 rejected([{...crossover, homeTeamId: crossover.awayTeamId, awayTeamId: crossover.homeTeamId}]);
 rejected([{...crossover, homeSourceSha256: "unverified"}]);
 rejected([crossover, crossover]);
 writeDiscovery([...extra, unknown]);
 rejected([unknown]);
});

test("rating game counts distinguish current, historical and incomplete team cards",()=>{
 const label=api.ratingGameLabel;
 assert.equal(label({playedGames:8,appliedGamesSinceBaseline:2}),"10 games in rating (8 baseline + 2 added)");
 assert.equal(label({playedGames:1,appliedGamesSinceBaseline:0}),"1 game in rating");
 assert.equal(label({playedGames:0,appliedGamesSinceBaseline:0}),"0 games in rating");
 assert.equal(label({playedGames:1}),"1 baseline game");
 assert.equal(label({playedGames:8}),"8 baseline games");
 for(const invalid of [undefined,null,"8",-1,1.5]){
  assert.equal(label({playedGames:invalid,appliedGamesSinceBaseline:2}),"Game count unavailable");
  assert.equal(label({playedGames:8,appliedGamesSinceBaseline:invalid}),"8 baseline games");
 }
});
test("published per-team game counts match distinct applied home and away appearances",()=>{
 const games=read("leagueos-settled-delta-v23.json").games;
 const applied=new Set(src.settlementReview.appliedGameKeys);
 const counts=new Map();
 for(const game of games){
  if(!applied.has(game.leagueId+":"+game.gameId))continue;
  for(const id of [game.homeTeamId,game.awayTeamId]){
   const key=game.leagueId+":"+id;
   counts.set(key,(counts.get(key)||0)+1);
  }
 }
 for(const team of src.teams){
  assert.equal(team.appliedGamesSinceBaseline,counts.get(team.leagueId+":"+team.teamId)||0);
 }
 assert.equal(src.teams.reduce((sum,team)=>sum+team.appliedGamesSinceBaseline,0),2*applied.size);
});
