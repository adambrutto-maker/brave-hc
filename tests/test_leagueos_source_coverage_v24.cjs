/* LeagueOS V24 source expansion, pending tier history and public demo safety. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),
 fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),crypto=require("node:crypto");
const root=path.resolve(__dirname,"../widgets");
const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),"utf8"));
const discovery=read("leagueos-fixture-discovery-v24.json");
const history=read("leagueos-strength-level-history-v24.json");
const model=read("leagueos-division-recommendations-v23.json");
const tiers=read("leagueos-division-strength-levels-v23.json");
const baseline=read("leagueos-source-qualified-current-fixtures-v4.json");
const clone=x=>JSON.parse(JSON.stringify(x));
const initial=discovery.lastMaterialChangeToronto==="2026-11-17";
const env={window:{},console,document:{getElementById:()=>null}};
vm.runInNewContext(fs.readFileSync(path.join(root,"leagueos-source-coverage-v24.js"),"utf8"),env,
 {filename:"leagueos-source-coverage-v24.js"});
const api=env.window.LeagueOSCoverageV24._test;
test("new public coverage and unassigned historical tier source pass unmodified",()=>{
 const old=JSON.stringify({discovery,history});
 const result=api.validate(discovery,history);
 assert.equal(result.discovery,discovery);assert.equal(result.history,history);
 assert.equal(JSON.stringify({discovery,history}),old);
 assert.equal(discovery.officialRecordsEdited,false);
 assert.equal(history.officialChanges,false);
});
test("scanned 102 team pages, original 411 reference plus 61 verified new IDs",()=>{
 assert.equal(baseline.counts.total,411);
 assert.ok(discovery.counts.currentLeagueTeams>=102);
 assert.equal(discovery.counts.sourcePagesAccepted,discovery.counts.currentLeagueTeams);
 assert.equal(discovery.counts.sourcePagesHeld,0);
 assert.ok(discovery.counts.sourceGameIDsObserved>=411);
 assert.ok(discovery.counts.newCandidateCount>=61);
 assert.equal(discovery.counts.newCandidateCount,discovery.candidates.length);
 assert.equal(discovery.counts.newSettled+discovery.counts.currentNewFuture+
  discovery.counts.newHeld,discovery.candidates.length);
 if(initial){
  assert.equal(discovery.counts.currentLeagueTeams,102);
  assert.equal(discovery.counts.sourceGameIDsObserved,472);
  assert.equal(discovery.counts.newCandidateCount,61);
  assert.equal(discovery.counts.newSettled,0);
  assert.equal(discovery.counts.currentNewFuture,61);
 }
 assert.equal(discovery.counts.sourceNights,4);
});
test("new future published references are all Sunday after Nov 22 and have no invented results",()=>{
 if(initial){
  assert.ok(discovery.candidates.every(x=>x.night==="Sunday"&&x.date>="2026-11-29"));
  assert.ok(discovery.candidates.every(x=>x.status==="NEW_FUTURE_RECIPROCAL"));
 }
 assert.ok(discovery.candidates.every(x=>x.officialWriteAllowed===false));
 assert.equal(new Set(discovery.candidates.map(x=>x.league_id+":"+x.game_id)).size,
  discovery.candidates.length);
});
test("every published game uses exact allowlisted SVHL ID and independent two-team evidence",()=>{
 for(const g of discovery.candidates){
  assert.equal(api.safeHref(g),g.officialGameUrl);
  assert.equal(g.sourceCount,2);
  assert.equal(g.reciprocal,true);
  assert.equal(g.statusEvidence,"EXACT_TWO_TEAM_SOURCE_GAME_ID_PARITY");
  assert.equal(g.sourceTeamPageSHA256.length,2);
  assert.ok(g.sourceTeamPageSHA256.every(x=>/^[a-f0-9]{64}$/.test(x)));
 }
});
test("six unrated source teams remain separate from the 96-team rating model",()=>{
 assert.equal(model.teams.length,96);
 assert.ok(discovery.unratedTeams.length>=6);
 assert.equal(discovery.counts.unratedByCurrentDivisionModel,discovery.unratedTeams.length);
 const rated=new Set(model.teams.map(t=>t.leagueId+":"+t.teamId));
 assert.ok(discovery.unratedTeams.every(t=>!rated.has(t.leagueId+":"+t.teamId)));
 if(initial)assert.ok(discovery.unratedTeams.every(t=>/playoff/i.test(t.division)));
});
test("one invalid standings source row does not hide the exact published team directory",()=>{
 assert.ok(discovery.counts.sourceInvalidStandingsRows>=0);
 assert.equal(discovery.teamDirectory.length,discovery.counts.currentLeagueTeams);
 assert.equal(new Set(discovery.teamDirectory.map(t=>t.leagueId+":"+t.teamId)).size,
  discovery.counts.currentLeagueTeams);
 if(initial)assert.equal(discovery.counts.sourceInvalidStandingsRows,1);
});
test("V23 recommendation gains source coverage evidence without new unverified goals",()=>{
 assert.ok(model.verifiedNewSettledGames>=0);
 assert.ok(model.overview.newlyDiscoveredSourceFixtures>=61);
 assert.ok(model.overview.expandedPublicTeamDirectory>=102);
 assert.ok(model.overview.sourceUnratedTeamCount>=6);
 assert.equal(model.officialCompetitionChanged,false);
 assert.equal(model.officialStandingsChanged,false);
});
test("current division strength remains unassigned for all fifteen source groups",()=>{
 assert.equal(history.counts.currentDivisions,15);
 assert.equal(history.counts.officialCurrentAssignments,0);
 assert.equal(history.currentDivisions.length,15);
 assert.ok(history.currentDivisions.every(x=>x.officialStrengthLevel===null&&
 x.approvalStatus==="CURRENT_LEVEL_UNASSIGNED"&&x.effectiveFrom===null&&
 x.officialApprovalRef===null&&x.schedulePlacementAuthorized===false));
 assert.equal(tiers.assignments.length,15);
});
test("historical division labels match the qualified Sunday archive without invented tiers",()=>{
 const roster=read("svhl-roster-intelligence.json");
 const expectedKeys=new Set();
 for(const team of roster.teams){
  for(const player of team.players){
   if(!/^\d{3,9}$/.test(String(player.playerId)))continue;
   for(const row of player.previousOfficialObservations||[]){
    if(row.statStatus==="PUBLISHED_ARITHMETICALLY_CONSISTENT"&&Number.isInteger(row.gp)&&row.gp>0&&
     Number.isInteger(row.leagueId)&&typeof row.season==="string"&&
     typeof row.division==="string"&&row.division.trim())
     expectedKeys.add([row.leagueId,row.season,row.division].join("|"));
   }
  }
 }
 assert.ok(expectedKeys.size>=18);
 assert.equal(history.counts.historicalDivisionSeasonLabels,expectedKeys.size);
 assert.equal(history.counts.officialHistoricalAssignments,0);
 assert.deepEqual(history.historicalEvidence.map(x=>x.key).sort(),[...expectedKeys].sort());
 assert.ok(history.historicalEvidence.every(x=>x.officialAssignedStrengthLevel===null&&
 x.permittedToCalibrateCrossNight===false&&x.approvalStatus==="HISTORICAL_LEVEL_NOT_VERIFIED"));
 assert.equal(history.officialAssignmentEvents.length,0);
 assert.equal(history.officialApprovalsConnected,false);
});
test("strength ledger SHA matches exact approved-source snapshots, not player name joins",()=>{
 const pairs=[
  ["currentTiers","leagueos-division-strength-levels-v23.json"],
  ["historicalSundayRoster","svhl-roster-intelligence.json"]
 ];
 for(const [k,file] of pairs){
  const digest=crypto.createHash("sha256").update(fs.readFileSync(path.join(root,file))).digest("hex");
  assert.equal(history.sourceSha256[k],digest);
 }
 assert.equal(history.policy.sourceIdentity.includes("leagueId"),true);
});
test("published discovery SHA is grounded to frozen original source fixture registry",()=>{
 const sha=crypto.createHash("sha256").update(fs.readFileSync(path.join(root,
  "leagueos-source-qualified-current-fixtures-v4.json"))).digest("hex");
 assert.equal(discovery.baseFixtureSha256,sha);
 const digest=crypto.createHash("sha256").update(fs.readFileSync(path.join(root,
    "leagueos-fixture-discovery-v24.json"))).digest("hex");
 assert.match(model.sources.discovery.sha256,/^[a-f0-9]{64}$/);
 if(initial||model.overview.verifiedNewSettledGames>0){
  // Model may be older if discovery-only additions occurred without a settled score;
  // the mismatch is not authority to silently recalculate numeric strength.
  if(model.sources.discovery.sha256!==digest)
    assert.ok(discovery.lastMaterialChangeToronto>=model.sources.discovery.capturedAt);
 }
});
test("forged approval and official standings modifications are rejected",()=>{
 const a=clone(discovery);a.officialRecordsEdited=true;
 assert.throws(()=>api.validate(a,history),/fixture source/);
 const b=clone(history);b.officialApprovalsConnected=true;
 assert.throws(()=>api.validate(discovery,b),/tier history/);
 const c=clone(history);c.currentDivisions[0].officialStrengthLevel=2;
 assert.throws(()=>api.validate(discovery,c),/tier history/);
});
test("fake score and spoofed source host are held before display",()=>{
 const a=clone(discovery);a.candidates[0].officialWriteAllowed=true;
 assert.throws(()=>api.validate(a,history),/Discovered source game ID/);
 const b=clone(discovery);b.candidates[0].officialGameUrl=
  "https://leagues.sportsvillage.ca.evil.test/gameinfo.aspx?gameid=123";
 assert.equal(api.safeHref(b.candidates[0]),null);
 assert.throws(()=>api.validate(b,history),/Discovered source game ID/);
});
test("duplicate or missing exact game identity fails closed",()=>{
 const a=clone(discovery);a.candidates[1].game_id=a.candidates[0].game_id;
 assert.throws(()=>api.validate(a,history),/Discovered source game ID/);
 const b=clone(discovery);b.teamDirectory.pop();b.counts.currentLeagueTeams--;
 assert.throws(()=>api.validate(b,history),/Discovered source game ID|Unrated team|fixture source/);
});
test("source collection and placement rules do not infer player eligibility or ice inventory",()=>{
 assert.equal(discovery.noAvailableIceInference,true);
 assert.equal(/separate/i.test(history.policy.eligibility),true);
 assert.equal(model.bridgeEvidence.numericTierCalibrationEnabled,false);
 assert.equal(model.policy.rosterWeightInPlacement,0);
 assert.equal(model.policy.crossNightWeightInPlacement,0);
});

test("refreshing historical division evidence preserves recorded league decisions", t => {
 const folder=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"leagueos-history-"));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const widgets=path.join(folder,"widgets"),scripts=path.join(folder,"scripts");
 fs.mkdirSync(widgets);
 fs.mkdirSync(scripts);
 for(const file of ["leagueos-division-strength-levels-v23.json","svhl-roster-intelligence.json",
                    "leagueos-strength-level-history-v24.json"]){
  fs.copyFileSync(path.join(root,file),path.join(widgets,file));
 }
 const seed=path.join(scripts,"seed_leagueos_strength_history_v24.cjs");
 fs.copyFileSync(path.join(__dirname,"../scripts",path.basename(seed)),seed);
 const ledger=path.join(widgets,"leagueos-strength-level-history-v24.json");
 const run=()=>require("node:child_process").spawnSync(process.execPath,[seed],{encoding:"utf8"});
 const first=run();
 assert.equal(first.status,0,first.stderr);
 const rebuilt=fs.readFileSync(ledger,"utf8");
 assert.equal(JSON.parse(rebuilt).sourceSha256.historicalSundayRoster,
  crypto.createHash("sha256").update(fs.readFileSync(path.join(widgets,"svhl-roster-intelligence.json"))).digest("hex"));
 assert.equal(run().status,0);
 assert.equal(fs.readFileSync(ledger,"utf8"),rebuilt);
 for(const mark of [x=>x.officialAssignmentEvents.push({ref:"test-decision"}),
                    x=>{x.currentDivisions[0].officialStrengthLevel=3},
                    x=>{x.historicalEvidence[0].officialApprovalRef="test-decision"}]){
  const protectedLedger=JSON.parse(rebuilt);
  mark(protectedLedger);
  const before=JSON.stringify(protectedLedger);
  fs.writeFileSync(ledger,before);
  const rejected=run();
  assert.notEqual(rejected.status,0);
  assert.match(rejected.stderr,/Existing strength history contains decisions/);
  assert.equal(fs.readFileSync(ledger,"utf8"),before);
 }
});

function exampleGame(gameId, status, night = "Wednesday") {
 const [home, away] = discovery.teamDirectory.filter(team => team.night === night);
 const posted = status === "NEW_RECIPROCAL_SETTLED";
 const leagueId = home.leagueId;
 const sourceURL = team => "https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=" +
  leagueId + "&teamid=" + team.teamId + "&page_type=Adult";
 return {
  league_id: leagueId, game_id: gameId, night, date: night === "Wednesday" ? "2026-12-02" : "2026-11-26",
  time: "21:00", home_team_id: home.teamId, away_team_id: away.teamId, status,
  homeGoals: posted ? 3 : null, awayGoals: posted ? 1 : null, reciprocal: true, sourceCount: 2,
  statusEvidence: "EXACT_TWO_TEAM_SOURCE_GAME_ID_PARITY", officialWriteAllowed: false,
  sourceTeamPageSHA256: ["a".repeat(64), "b".repeat(64)], sourceURLs: [sourceURL(home), sourceURL(away)],
  officialGameUrl: "https://leagues.sportsvillage.ca/gameinfo.aspx?leagueid=" + leagueId +
   "&gameid=" + gameId + "&page_type=Adult", missingFromCurrentSource: status === "SOURCE_MISSING_REVIEW_HOLD"
 };
}

const gameKey = game => game.league_id + ":" + game.game_id;

function exampleModel(applied = [], excluded = []) {
 const review = {
  appliedGameKeys: applied.map(gameKey),
  heldGames: excluded.map(([game, reason]) => ({
   leagueId: game.league_id, gameId: game.game_id, homeTeamId: game.home_team_id,
   awayTeamId: game.away_team_id, reason
  }))
 };
 const counts = {
  verifiedNewSettledGames: applied.length + excluded.length,
  appliedNewSettledGames: applied.length,
  heldNewSettledGames: excluded.length
 };
 return {
  ...model, ...counts, settlementReview: review, overview: {...model.overview, ...counts},
  sources: {...model.sources, settled: {...model.sources.settled,
   verifiedGames: counts.verifiedNewSettledGames, appliedToPlacement: applied.length, heldFromPlacement: excluded.length}}
 };
}

async function mountCoverage(games, recommendation) {
 const panel = {isConnected: true, innerHTML: ""};
 const data = {...discovery, candidates: games, counts: {...discovery.counts,
  newCandidateCount: games.length, newSettled: games.filter(g => g.status === "NEW_RECIPROCAL_SETTLED").length,
  currentNewFuture: games.filter(g => g.status === "NEW_FUTURE_RECIPROCAL").length,
  newHeld: games.filter(g => g.status.endsWith("_HOLD")).length, sourceGameIDsObserved: 411 + games.length}};
 const files = {"./leagueos-fixture-discovery-v24.json": data, "./leagueos-strength-level-history-v24.json": history};
 const context = {
  window: {LeagueOSDivisionV23: {_test: {getSource: () => recommendation}}},
  document: {getElementById: id => id === "leagueos-v24-fixture-coverage" ? panel : null},
  fetch: async url => ({ok: Object.hasOwn(files, url), json: async () => files[url]})
 };
 vm.runInNewContext(fs.readFileSync(path.join(root, "leagueos-source-coverage-v24.js"), "utf8"), context);
 context.window.LeagueOSCoverageV24.mount();
 await new Promise(resolve => setImmediate(resolve));
 assert.match(panel.innerHTML, /Inspect newly discovered game IDs/);
 return panel.innerHTML;
}

function renderedRow(html, game) {
 const link = game.officialGameUrl.replaceAll("&", "&amp;");
 const rows = html.split('<div class="v24-game-row">').slice(1).map(row => row.split("</a>")[0]);
 const row = rows.find(value => value.includes('href="' + link + '"'));
 assert.ok(row, "Missing official game link for " + gameKey(game));
 assert.ok(row.includes("Source game #" + game.game_id));
 return row.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

test("posted fixtures show the score and the current rating decision for that league and game", async () => {
 const used = exampleGame(900001, "NEW_RECIPROCAL_SETTLED");
 const excluded = exampleGame(900002, "NEW_RECIPROCAL_SETTLED");
 const pending = exampleGame(900001, "NEW_RECIPROCAL_SETTLED", "Thursday");
 pending.homeGoals = 0;
 pending.awayGoals = 4;
 const html = await mountCoverage([used, excluded, pending], exampleModel([used], [[excluded, "PROGRAM_DIFFERS"]]));
 const cases = [
  [used, "Final posted · 3–1", "Used for ratings"],
  [excluded, "Final posted · 3–1", "Excluded from ratings"],
  [pending, "Final posted · 0–4", "Awaiting rating update"]
 ];
 for (const [game, score, decision] of cases) {
  const row = renderedRow(html, game);
  assert.ok(row.includes(score), row);
  assert.ok(row.includes(decision), row);
  assert.equal(row.match(/Used for ratings|Excluded from ratings|Awaiting rating update|Rating status unavailable/g).length, 1);
 }
});

test("a valid empty rating review differs from unavailable or contradictory evidence", async () => {
 const game = exampleGame(900003, "NEW_RECIPROCAL_SETTLED");
 const pending = renderedRow(await mountCoverage([game], exampleModel()), game);
 assert.match(pending, /Awaiting rating update/);
 const updated = renderedRow(await mountCoverage([game], exampleModel([game])), game);
 assert.match(updated, /Used for ratings/);
 const legacy = exampleModel();
 delete legacy.settlementReview;
 const incomplete = exampleModel([game]);
 incomplete.settlementReview.appliedGameKeys = [];
 const malformed = exampleModel([game]);
 malformed.settlementReview.appliedGameKeys[0] = String(game.game_id);
 for (const source of [null, legacy, incomplete, malformed, exampleModel([game, game]),
                       exampleModel([game], [[game, "COMPONENT_ID_DIFFERS"]])]) {
  const row = renderedRow(await mountCoverage([game], source), game);
  assert.match(row, /Final posted · 3–1/);
  assert.match(row, /Rating status unavailable/);
  assert.doesNotMatch(row, /Used for ratings|Excluded from ratings|Awaiting rating update/);
 }
});

test("scheduled games and held sources display their status without claiming a final or rating decision", async () => {
 const cases = [
  ["NEW_FUTURE_RECIPROCAL", "Scheduled"],
  ["NEW_PAST_ZERO_ZERO_HOLD", "Awaiting final score"],
  ["NEW_SAME_DAY_SCORE_HOLD", "Game-day score under review"],
  ["SOURCE_MISSING_REVIEW_HOLD", "Source listing under review"]
 ].map(([state, label], i) => [exampleGame(900010 + i, state), label]);
 const games = cases.map(([game]) => game);
 // A previously published rating can outlive a listing that has returned to review.
 const html = await mountCoverage(games, exampleModel(games));
 for (const [game, label] of cases) {
  const row = renderedRow(html, game);
  assert.ok(row.includes(label), row);
  assert.doesNotMatch(row, /Final posted|0[–-]0|Used for ratings|Excluded from ratings|Awaiting rating update|Rating status unavailable/i);
 }
 const empty = await mountCoverage([], exampleModel());
 assert.doesNotMatch(empty, /class="v24-game-row"/);
 assert.match(empty, /No additional source-listed games/);
});

test("negative goals cannot qualify a score as posted even with a positive total", () => {
 const game = exampleGame(900020, "NEW_RECIPROCAL_SETTLED");
 for (const [homeGoals, awayGoals] of [[-1, 3], [3, -1]]) {
  const candidate = {...game, homeGoals, awayGoals};
  const data = {...discovery, candidates: [candidate], counts: {...discovery.counts, newCandidateCount: 1}};
  assert.throws(() => api.validate(data, history));
 }
});
