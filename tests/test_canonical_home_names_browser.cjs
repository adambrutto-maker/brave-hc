/* Isolated browser regression for source-qualified opponent names. An optional
 * candidate JSON exercises the full local standings against that exact feed. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const puppeteer = require(process.env.BRAVE_PUPPETEER_MODULE || "puppeteer");
const root = path.resolve(__dirname, "../widgets");
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
const standings = read("standings.json");
const opponents = read("opponent-intelligence.json");
const bridges = read("current-opponent-identity-bridges.json");
const target = "Sugo Sundays";
const other = "Mohawks HC";
const earlier = bridges.sameGamePairs.find(game => game.divisionName === target);
const currentFeed = process.argv[2] && JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const eligible = new Set([target, other]);
const club = team => eligible.has(team.name) || team.name === standings.team;
const reduced = {...standings, teams: standings.teams.filter(club)};
const fixture = structuredClone(opponents);
fixture.teams = fixture.teams.filter(team => eligible.has(team.name));
fixture.coverage = {...fixture.coverage, currentDivisionOpponents: 2, seasonOpponentArchives: 0};
fixture.asOf = new Date().toISOString();
const sugo = fixture.teams.find(team => team.name === target);
const october = {date:"2026-10-04",result:"L",gf:2,ga:3};
const november = {date:"2026-11-15",result:"L",gf:4,ga:6};
const twoGameRecord = {gp:2,w:0,l:2,t:0,gf:6,ga:9};
const octoberRecord = {gp:1,w:0,l:1,t:0,gf:2,ga:3};
const playoffRecord = {gp:0,w:0,l:0,t:0,gf:0,ga:0};
Object.assign(sugo, {canonicalName: target, leagueDisplayAlias: target, historicalRecordsAreLimited: true,
  sourceNames: {hto: target, workbook: null}, reviewedGameIds: [3369564,3375685],
  earlierHtoLabel: {htoGameId:3369564, label:"Michelob Morts", observedAt:bridges.generatedUTC},
  membershipStatus:"CURRENT_DIVISION", regularSeason:twoGameRecord, allTime:twoGameRecord,
  playoffs:playoffRecord, sourceHTOGames:2, lastFive:[october,november],
  notice:"Two source-verified current-season HTO games only."});
const mime = {".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json; charset=utf-8",".png":"image/png"};
async function verify() {
  let selectedFeed = currentFeed || fixture;
  let selectedStandings = currentFeed ? standings : reduced;
  const server = http.createServer((req,res) => {
    const name = new URL(req.url,"http://localhost").pathname.slice(1);
    if (!name || name !== path.basename(name)) {res.writeHead(404).end();return;}
    res.setHeader("Content-Type", mime[path.extname(name)] || "application/octet-stream");
    if (name === "opponent-intelligence.json") {res.end(JSON.stringify(selectedFeed));return;}
    if (name === "standings.json") {res.end(JSON.stringify(selectedStandings));return;}
    fs.readFile(path.join(root,name),(error,data) => error ? res.writeHead(404).end() : res.end(data));
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  let browser;
  try {
    browser = await puppeteer.launch({headless:true,executablePath:process.env.BRAVE_CHROME_BIN || process.env.CHROME_BIN || undefined,
      args:process.platform==="linux"?["--no-sandbox","--disable-background-networking"]:[]});
    const page = await browser.newPage();
    const text = selector => page.$eval(selector,el => el.textContent);
    async function choose(name) {await page.select("#opponent",name);}
    async function assertHeadToHead(record, recent) {
      assert.equal(await page.$eval("#headtohead-section",el=>el.hidden),false);
      const cards=await page.$$eval("#headtohead > div",items=>items.map(el=>
        Array.from(el.children,child=>child.textContent)));
      const played=[`${record.w}\u2013${record.l}\u2013${record.t}`,`${record.gp} GP \u00b7 ${record.gf} GF \u00b7 ${record.ga} GA`];
      assert.deepEqual(cards,[["REGULAR SEASON",...played],["ALL MEETINGS",...played],
        ["PLAYOFFS","0\u20130\u20130","0 GP \u00b7 0 GF \u00b7 0 GA"]]);
      const note=await text("#intel-note");
      for(const game of recent) assert.ok(note.includes(`${game.date} ${game.result} ${game.gf}\u2013${game.ga}`));
    }
    async function open() {
      await page.goto("http://127.0.0.1:"+server.address().port+"/home-panels.html?panel=standings&full=1",{waitUntil:"networkidle0"});
      await page.click("#tab-intel");
      await choose(target);
    }
    for (const width of [1280,390]) {
      await page.setViewport({width,height:844});
      await open();
      assert.equal(await text("#opponent option:checked"),target);
      assert.equal(await text("#intel-team"),target);
      assert.match(await text("#intel-metrics"),/HTO and SVHL list Sugo Sundays\./);
      assert.match(await text("#intel-metrics"),/October 4, 2026 game, HTO previously listed Michelob Morts\./);
      assert.doesNotMatch(await text("#intel-metrics"),/HTO \/ workbook/);
      assert.equal(await page.$$eval("#standings-rows td.team span:last-child",ws=>ws.filter(e=>e.textContent==="Sugo Sundays").length),1);
      await assertHeadToHead(twoGameRecord,[october,november]);
      await choose(other);
      assert.equal(await text("#opponent option:checked"),"Mohawks H.C. (SVHL: Mohawks HC)");
      assert.match(await text("#intel-metrics"),/HTO \/ workbook: Mohawks H\.C\./);
      assert.doesNotMatch(await text("#intel-metrics"),/Michelob/);
      console.log("PASS qualified Sugo and Mohawks at width",width);
    }
    selectedStandings = reduced;
    selectedFeed = structuredClone(fixture);
    const legacy = selectedFeed.teams.find(t=>t.name===target);
    legacy.canonicalName=earlier.htoRecordedOpponent;
    legacy.sourceNames.hto=earlier.htoRecordedOpponent;
    Object.assign(legacy,{regularSeason:octoberRecord,allTime:octoberRecord,playoffs:playoffRecord,
      sourceHTOGames:1,lastFive:[october],notice:"One source-verified current game only."});
    delete legacy.earlierHtoLabel;
    delete legacy.reviewedGameIds;
    await open();
    assert.equal(await text("#opponent option:checked"),"Michelob Morts (SVHL: Sugo Sundays)");
    assert.match(await text("#intel-metrics"),/HTO lists Michelob Morts\. SVHL lists Sugo Sundays\./);
    assert.doesNotMatch(await text("#intel-metrics"),/previously listed/);
    await assertHeadToHead(octoberRecord,[october]);
    assert.doesNotMatch(await text("#intel-note"),/2026-11-15/);
    selectedFeed.asOf = "2000-01-01T00:00:00Z";
    await open();
    assert.equal(await text("#opponent option:checked"),target);
    assert.equal(await text("#opponent-date"),"HISTORY ON HOLD");
    assert.equal(await page.$eval("#headtohead-section",el=>el.hidden),true);
    assert.doesNotMatch(await text("#intel-metrics"),/Michelob/);
    console.log("PASS historical one-game format and stale-feed hold");
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
verify().catch(error => {console.error(error);process.exitCode=1;});
