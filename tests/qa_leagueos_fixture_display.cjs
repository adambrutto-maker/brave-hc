"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const {spawn} = require("node:child_process");
const {setTimeout: delay} = require("node:timers/promises");

const widgets = path.resolve(__dirname, "../widgets");
const read = name => JSON.parse(fs.readFileSync(path.join(widgets, name), "utf8"));
const registry = "leagueos-source-qualified-current-fixtures-v4.json";
const discovery = "leagueos-fixture-discovery-v24.json";
const settled = "leagueos-settled-delta-v23.json";
const lifecycle = "leagueos-division-lifecycle-v25.json";
const live = {[registry]: read(registry), [discovery]: read(discovery), [lifecycle]: read(lifecycle)};
if (fs.existsSync(path.join(widgets, settled))) live[settled] = read(settled);
const playerForecast = read("hockeyos-player-projections-v25.json");
const routes = ["league-division-plan", "team-projections"];
const key = (league, id) => league + ":" + id;

// Build expectations directly from the two provider registries, independently of scheduleImpact.
function expectedRows(files) {
  const finals = new Set((files[settled]?.games || []).map(g => key(g.leagueId, g.gameId)));
  const names = new Map(files[discovery].teamDirectory.map(t => [key(t.leagueId, t.teamId), t.name]));
  const canonical = files[registry].fixtures.filter(g => g.status === "FUTURE_RECIPROCAL_FIXTURE");
  const additions = files[discovery].candidates.filter(g => g.status === "NEW_FUTURE_RECIPROCAL" && !g.missingFromCurrentSource);
  const games = [...canonical, ...additions].filter(g => !finals.has(key(g.league_id, g.game_id)));
  games.sort((a, b) => a.date.localeCompare(b.date) || (a.time || "").localeCompare(b.time || "") ||
    a.league_id - b.league_id || a.game_id - b.game_id);
  return games.map(g => {
    assert.equal(g.reciprocal, true);
    const team = id => names.get(key(g.league_id, id)) || "Team #" + id;
    const when = [g.date, g.night, g.time];
    if (g.status === "FUTURE_RECIPROCAL_FIXTURE" && g.rink_verified_by_home_schedule) when.push(g.rink);
    return [String(g.league_id), String(g.game_id), team(g.away_team_id) + " at " + team(g.home_team_id),
      when.filter(Boolean).join(" · "), g.status === "FUTURE_RECIPROCAL_FIXTURE" ? g.official_game_url : g.officialGameUrl];
  });
}

// Small in-memory responses guarantee the boundary cases even after the season ends.
function fixtureScenario(count) {
  const night = live[lifecycle].nights.find(n => n.proposedGroups.some(g => g.teamIds.length >= 2));
  const group = night.proposedGroups.find(g => g.teamIds.length >= 2);
  const [home, away] = group.teamIds;
  const sources = [], impacts = [];
  for (let i = 0; i < count; i++) {
    const gameId = 99000000 + i, date = i ? "2040-01-01" : "2040-01-02";
    const url = "https://leagues.sportsvillage.ca/gameinfo.aspx?leagueid=" + night.leagueId + "&gameid=" + gameId + "&page_type=Adult";
    const source = {league_id: night.leagueId, game_id: gameId, home_team_id: home, away_team_id: away,
      night: night.night, date, time: "20:30", reciprocal: true};
    sources.push(i ? {...source, status: "NEW_FUTURE_RECIPROCAL", officialGameUrl: url} :
      {...source, status: "FUTURE_RECIPROCAL_FIXTURE", official_game_url: url, rink: "Test rink", rink_verified_by_home_schedule: true});
    impacts.push({leagueId: night.leagueId, gameId, homeTeamId: home, awayTeamId: away, night: night.night, date,
      timeLocal: source.time, sourceUrl: url, rink: i ? null : "Test rink", rinkVerified: !i,
      sourceOrigin: i ? "NEW_RECIPROCAL_FUTURE_V24" : "CANONICAL_20261116",
      sourceFixtureCancelled: false, officialSourceUnchanged: true, newOfficialGameDate: null, needsConfirmedIceBeforeNewSchedule: true,
      modelCandidateImpact: "PRESERVE_SOURCE_MATCHUP_WITHIN_CANDIDATE_GROUP",
      hypotheticalNewGroupHome: group.name, hypotheticalNewGroupAway: group.name});
  }
  return {...live, [registry]: {...live[registry], fixtures: sources.slice(0, 1)},
    [discovery]: {...live[discovery], candidates: sources.slice(1)},
    [lifecycle]: {...live[lifecycle], scheduleImpact: impacts, summary: {...live[lifecycle].summary,
      publishedFutureSourceFixtureReferences: count, sourceMatchupsUnaffectedBySimulation: count,
      crossDivisionSourceMatchupsForCommissionerReview: 0, teamOutsideModeledOrProgramHold: 0}}};
}

const zero = fixtureScenario(0), one = fixtureScenario(1), mixed = fixtureScenario(2);
const wrongDate = {...one[lifecycle], scheduleImpact: [{...one[lifecycle].scheduleImpact[0], date: "2040-02-14"}]};
const scenarios = [
  {name: "committed", files: live}, {name: "two-sources", files: mixed}, {name: "one", files: one},
  {name: "empty", files: zero}, {name: "false-empty", files: {...one, [lifecycle]: zero[lifecycle]}, held: true},
  {name: "wrong-date", files: {...one, [lifecycle]: wrongDate}, held: true}
];

function serve() {
  const mime = {".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".css": "text/css"};
  return http.createServer((req, res) => {
    const [, name, ...rest] = new URL(req.url, "http://localhost").pathname.split("/");
    const scenario = scenarios.find(s => s.name === name);
    const relative = rest.join("/");
    const file = path.resolve(widgets, relative);
    if (!scenario || !file.startsWith(widgets + path.sep)) return res.writeHead(404).end();
    res.setHeader("Content-Type", mime[path.extname(file)] || "application/octet-stream");
    if (Object.hasOwn(scenario.files, relative)) return res.end(JSON.stringify(scenario.files[relative]));
    fs.readFile(file, (error, bytes) => error ? res.writeHead(404).end() : res.end(bytes));
  });
}

async function connect(profile, browser) {
  let diagnostic = "";
  browser.stderr.setEncoding("utf8").on("data", chunk => { diagnostic = (diagnostic + chunk).slice(-1800); });
  const portFile = path.join(profile, "DevToolsActivePort");
  const started = performance.now();
  const deadline = started + 30000;
  let port;
  while (!port) {
    const now = performance.now();
    const phase = " waiting for DevToolsActivePort after " + Math.round(now - started) + " ms: ";
    if (browser.exitCode !== null || browser.signalCode) throw Error("Chromium stopped" + phase + diagnostic);
    if (now >= deadline) throw Error("Chromium startup timed out" + phase + diagnostic);
    try {
      // A partial first line can look like a valid but different port.
      const line = /^([1-9]\d{0,4})\r?\n/.exec(fs.readFileSync(portFile, "utf8"));
      if (line && Number(line[1]) <= 65535) port = Number(line[1]);
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "EBUSY") throw error;
    }
    if (!port) await delay(Math.min(100, deadline - now));
  }
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  const socket = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
  const pending = new Map();
  let id = 0;
  socket.onmessage = ({data}) => {
    const m = JSON.parse(data);
    const callback = pending.get(m.id);
    if (callback) { pending.delete(m.id); callback(m); }
  };
  function call(method, params = {}, timeoutMs = 10000) {
    const request = ++id;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { pending.delete(request); reject(Error(method + " timed out")); }, timeoutMs);
      pending.set(request, m => {
        clearTimeout(timeout);
        if (m.error) reject(Error(m.error.message)); else resolve(m.result);
      });
      socket.send(JSON.stringify({id: request, method, params}));
    });
  }
  return {socket, call};
}

// Evaluated inside the page to inspect either its loading phase or its rendered panel.
function inspect(url, route) {
  if (location.href !== url) return {pending: "document"};
  const league = route === "league-division-plan";
  const root = document.querySelector(league ? "#leagueos-v25-competition-studio" : "#hockeyos-v25-projections");
  const fault = root?.querySelector(".v25-failed");
  if (fault) return {fault: fault.textContent, lists: root.querySelectorAll("details.v25-published-fixtures").length};
  if (!root?.querySelector(league ? ".v25-league" : ".v25-team-heading")) {
    // Deferred application scripts can still be loading while readyState is interactive.
    const navigation = performance.getEntriesByType("navigation")[0];
    const loaded = navigation?.domContentLoadedEventEnd > 0 || document.readyState === "complete";
    return {pending: loaded ? "panel" : "document"};
  }
  const lists = root.querySelectorAll("details.v25-published-fixtures");
  if (lists.length !== 1) return {lists: lists.length};
  const list = lists[0], summary = list.querySelector("summary");
  const collapsed = !list.open;
  summary.click();
  const rows = Array.from(list.querySelectorAll("[data-game-id]"), row =>
    [row.dataset.leagueId, row.dataset.gameId, row.querySelector("span").textContent,
      row.querySelector("b").textContent, row.querySelector("a").href]);
  const last = list.querySelector("[role=listitem]:last-child");
  last?.scrollIntoView({behavior: "instant", block: "center"});
  const rect = last?.getBoundingClientRect(), box = list.getBoundingClientRect();
  const metric = [...root.querySelectorAll(".v25-review-kpis>div")].find(n => n.querySelector("span")?.textContent === "Published future games");
  return {rows, collapsed, open: list.open, summary: summary.textContent, empty: list.querySelector("p")?.textContent,
    fits: box.left >= -1 && box.right <= innerWidth + 1 && list.scrollWidth <= list.clientWidth + 1,
    reachable: !rows.length || Boolean(rect && rect.height && rect.bottom > 0 && rect.top < innerHeight),
    panelCount: league ? Number(metric?.querySelector("b").textContent) : root.querySelectorAll(".v25-wide tbody tr").length};
}

async function checkView(call, base, scenario, width, route, expected) {
  const url = base + "/" + scenario.name + "/leagueos-team-os-demo.html?w=" + width + "#" + route;
  const label = scenario.name + " / " + route + " / " + width;
  const expression = "(" + inspect.toString() + ")(" + JSON.stringify(url) + "," + JSON.stringify(route) + ")";
  let phase = "document startup";
  let deadline = performance.now() + 30000;
  function remaining() {
    const ms = Math.ceil(deadline - performance.now());
    if (ms <= 0) throw Error("timed out");
    return ms;
  }
  let result;
  try {
    // A full document navigation exercises each route's initial source fetch.
    for (const destination of ["about:blank", url]) {
      const navigation = await call("Page.navigate", {url: destination}, remaining());
      if (navigation.errorText) throw Error(navigation.errorText);
    }
    while (!result) {
      const response = await call("Runtime.evaluate", {expression, returnByValue: true}, Math.min(10000, remaining()));
      if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
      const view = response.result.value;
      if (view && !view.pending) {
        result = view;
        break;
      }
      if (view?.pending === "panel" && phase === "document startup") {
        phase = "panel rendering";
        deadline = performance.now() + 12000;
      }
      await delay(Math.min(100, remaining()));
    }
  } catch (error) {
    throw new Error(label + " / " + phase + ": " + error.message, {cause: error});
  }
  if (scenario.held) {
    assert.match(result.fault || "", /source verification failed/i, label);
    assert.equal(result.lists, 0, label);
    return;
  }
  assert.ok(result.collapsed && result.open && result.fits && result.reachable, label + " failed schedule disclosure or layout");
  assert.deepEqual(result.rows, expected, label + " differs from eligible source games");
  assert.equal(result.summary, "Published league schedule (" + expected.length + (expected.length === 1 ? " game)" : " games)"), label);
  if (!expected.length) assert.equal(result.empty, "No upcoming games are listed in the verified schedule.", label);
  assert.equal(result.panelCount, route === "league-division-plan" ? expected.length : playerForecast.players.length, label);
}

async function stopBrowser(browser, closed, socket) {
  if (!browser?.pid) return;
  const waitForClose = ms => Promise.race([closed, delay(ms, false, {ref: false})]);
  if (socket?.readyState === WebSocket.OPEN) {
    // Chromium may disconnect the page before it acknowledges Browser.close.
    try {
      socket.send(JSON.stringify({id: 0, method: "Browser.close"}));
      if (await waitForClose(5000)) return;
    } catch {
      // The debugger may have disconnected; terminate only the child we launched.
    }
  }
  for (const signal of ["SIGTERM", "SIGKILL"]) {
    if (browser.exitCode === null && !browser.signalCode) browser.kill(signal);
    if (await waitForClose(3000)) return;
  }
  browser.stderr.destroy();
  browser.unref();
  throw Error("Chromium did not close after termination (PID " + browser.pid + ")");
}

async function removeProfile(profile) {
  // Rescan the whole tree when Chromium briefly recreates or locks a profile file.
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.promises.rm(profile, {recursive: true, force: true});
      return;
    } catch (error) {
      if (attempt === 8 || !["ENOTEMPTY", "EBUSY", "EPERM", "EACCES"].includes(error.code)) throw error;
      await delay(150 * (attempt + 1));
    }
  }
}

async function main() {
  const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  const executable = process.env.CHROME_PATH || (process.platform === "win32" ? edge : "google-chrome");
  const server = serve();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "leagueos-fixture-qa-"));
  let browser, closed, socket, failure;
  try {
    browser = spawn(executable, ["--headless=new", "--disable-gpu", "--disable-background-networking",
      "--no-first-run", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"],
      {stdio: ["ignore", "ignore", "pipe"], windowsHide: true});
    closed = new Promise(resolve => browser.once("close", () => resolve(true)));
    await new Promise((resolve, reject) => {
      browser.once("spawn", resolve);
      browser.once("error", reject);
    });
    const cdp = await connect(profile, browser);
    socket = cdp.socket;
    await cdp.call("Network.enable");
    await cdp.call("Network.setBlockedURLs", {urls: ["https://*"]});
    await cdp.call("Network.setCacheDisabled", {cacheDisabled: true});
    for (const width of [1280, 390]) {
      await cdp.call("Emulation.setDeviceMetricsOverride", {width, height: 850, deviceScaleFactor: 1, mobile: width === 390});
      for (const scenario of scenarios) {
        const expected = expectedRows(scenario.files);
        for (const route of routes) await checkView(cdp.call, base, scenario, width, route, expected);
        console.log("PASS", width, scenario.name, scenario.held ? "both routes held" : expected.length + " source games on both routes");
      }
    }
  } catch (error) {
    failure = error;
  } finally {
    try {
      await stopBrowser(browser, closed, socket);
      await removeProfile(profile);
    } catch (cleanupError) {
      if (failure) throw new AggregateError([failure, cleanupError], "Fixture verification and browser cleanup failed");
      throw cleanupError;
    } finally {
      socket?.close();
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  }
  if (failure) throw failure;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
