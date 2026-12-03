"""Public-only Brave H.C. canonical identity integrity contract.

Checks saved *published* feed semantics without access to private Master
Workbook or official HTO account. The offline proof cannot itself authorize
new franchise mergers; it prevents regression of already source-admitted data.

Fails closed on source-key rewrites, accidental league-name display, duplicate
matchup games, false no-history records and missing original same-game proof.
"""
from __future__ import annotations
from argparse import ArgumentParser
from datetime import datetime,timezone,timedelta
from pathlib import Path
from urllib.parse import parse_qs,urlparse
import json,re,sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from reviewed_sugo_games import is_reviewed_sugo_entry, valid_sugo_proof

LEAGUE="Braves HC"
CANONICAL="Brave H.C."
EXPECTED={"Mohawks HC":("Mohawks H.C.","VERIFIED_HISTORICAL_NAME_VARIANT"),
          "Sugo Sundays":("Michelob Morts","VERIFIED_CURRENT_NAME_ALIAS_ONLY")}
EXACT_CORE={"Mid Ice Crisis","Big Bastones","Zamboner Crew","Dateline Predators"}
MAPLEWOLVES_HISTORICAL={"gp":10,"w":3,"l":6,"t":1,"gf":39,"ga":56}
MAPLEWOLVES_PLAYOFFS={"gp":2,"w":1,"l":1,"t":0,"gf":11,"ga":12}
ORIGINAL_MOHAWKS={"gp":49,"w":19,"l":19,"t":11,"gf":190,"ga":170}
ORIGINAL_MOHAWKS_RS={"gp":42,"w":16,"l":18,"t":8,"gf":161,"ga":155}
MOHAWKS_PLAYOFFS={"gp":7,"w":3,"l":1,"t":3,"gf":29,"ga":15}

class IdentityHold(ValueError):pass
def require(cond,code):
    if not cond:raise IdentityHold(code)
def load(path):return json.loads(Path(path).read_text(encoding="utf8"))
def total(contract,label):
    require(type(contract) is dict, "MISSING_TOTAL_"+label)
    for key in ("gp","w","l","t","gf","ga"):
        require(type(contract.get(key)) is int and contract[key]>=0,
                "NEGATIVE_OR_INVALID_TOTAL_"+label+"_"+key)
    require(contract["gp"]==contract["w"]+contract["l"]+contract["t"],
            "UNBALANCED_WLT_"+label)
    return contract
def sum_scores(a,b):
    return {k:a[k]+b[k] for k in ("gp","w","l","t","gf","ga")}
def source_url_is(url,kind,gid=None):
    if not isinstance(url,str):return False
    u=urlparse(url)
    q=parse_qs(u.query)
    if kind=="league":
        return u.scheme=="https" and u.hostname=="leagues.sportsvillage.ca" and u.path=="/TeamInfo.aspx" and q.get("leagueid")==["570"] and q.get("teamid") in (["13680"],["13709"])
    return (u.scheme=="https" and u.hostname=="www.htosports.com"
            and u.path=="/teams/default.asp" and q.get("u")==["BRAVESHOCKEY"]
            and q.get("p")==["boxscore"] and q.get("gameID")==[str(gid)])
def load_other_way_evidence(widgets,feed):
    if feed["coverage"]["currentSeasonGames"]<7:
        return None
    return (load(widgets/"hockeyos-hto-games-v21.json"),
            load(widgets/"leagueos-source-qualified-current-fixtures-v4.json"))

def other_way_meetings(evidence):
    require(evidence is not None,"OTHER_WAY_INDEPENDENT_SOURCES_REQUIRED")
    hto,league=evidence
    require(hto.get("schema")=="bruttech-hockeyos-hto-games/v21" and hto.get("team")==CANONICAL and
            hto.get("season")=="Winter 2026/2027" and hto.get("sourceReadOnly") is True and
            hto.get("officialRecordEdited") is False and league.get("schema")=="bruttech-svhl-current-fixture-window/v4",
            "OTHER_WAY_SOURCE_SCOPE_INVALID")
    fixtures={}
    league_ids=[f.get("game_id") for f in league["fixtures"] if f.get("league_id")==570]
    clubs={"Other Way":13704,LEAGUE:13679}
    for f in league["fixtures"]:
        if (f.get("league_id")!=570 or {f.get("home"),f.get("away")}!=set(clubs) or
                f.get("status")!="COMPLETED_SOURCE_VERIFIED"):
            continue
        gid=f["game_id"]
        key=(f["date"],f["time"])
        require(type(gid) is int and gid>0 and league_ids.count(gid)==1 and key not in fixtures and
                f.get("reciprocal") is True and f.get("source_count")==2 and
                f.get("home_team_id")==clubs[f["home"]] and f.get("away_team_id")==clubs[f["away"]] and
                f.get("official_game_url")==f"https://leagues.sportsvillage.ca/gameinfo.aspx?leagueid=570&gameid={gid}&page_type=Adult",
                "OTHER_WAY_LEAGUE_GAME_NOT_QUALIFIED")
        fixtures[key]=f
    cards=[g for g in hto["games"] if g.get("opponent")=="Other Way" and g.get("status")=="COMPLETED_HTO_BOX_SCORE"]
    hto_ids=[g.get("htoGameId") for g in hto["games"]]
    meetings=[]
    first_found=False
    for g in sorted(cards,key=lambda row:(row["date"],row["timeLocal"])):
        gid=g["htoGameId"]
        key=(g["date"],g["timeLocal"])
        f=fixtures.pop(key,None)
        require(f is not None and isinstance(gid,str) and re.fullmatch(r"[1-9]\d*",gid) and
                hto_ids.count(gid)==1 and source_url_is(g.get("sourceUrl"),"hto",gid) and
                g.get("club")==CANONICAL and g.get("season")==hto["season"] and g.get("gameType")=="REGULAR SEASON",
                "OTHER_WAY_HTO_GAME_NOT_QUALIFIED")
        date=datetime.strptime(g["date"],"%Y-%m-%d").date()
        require(date<=datetime.fromisoformat(hto["sourceCapturedAt"]).date() and
                date<=datetime.strptime(league["captured_date"],"%Y-%m-%d").date(),
                "OTHER_WAY_FUTURE_SOURCE_CLAIM")
        home=f["home"]==LEAGUE
        details="Other Way vs. Brave H.C." if home else "Brave H.C. vs. Other Way"
        score=g["score"]
        gf,ga=score["club"],score["opponent"]
        source_scores=f["scores"]
        expected=(source_scores["home"],source_scores["away"]) if home else (source_scores["away"],source_scores["home"])
        periods=(score.get("clubPeriods"),score.get("opponentPeriods"))
        require(all(isinstance(values,list) and values and
                    all(type(v) is int and v>=0 for v in values) for values in periods) and
                len(periods[0])==len(periods[1]) and g.get("sourceDetails")==details and
                all(type(v) is int and v>=0 for v in (gf,ga,*expected)) and (gf,ga)==expected and
                (gf or ga) and score.get("periodSumMatchesFinal") is True and
                sum(score["clubPeriods"])==gf and sum(score["opponentPeriods"])==ga,
                "OTHER_WAY_SCORE_OR_HOME_AWAY_CONFLICT")
        result="W" if gf>ga else "L" if gf<ga else "T"
        require(g.get("result")==result,"OTHER_WAY_HTO_RESULT_CONFLICT")
        if gid=="3375684" or f["game_id"]==127954 or key==("2026-11-08","21:15"):
            require(not meetings and (gid,f["game_id"],key,home,gf,ga)==("3375684",127954,("2026-11-08","21:15"),True,5,6),
                    "OTHER_WAY_FIRST_MEETING_SOURCE_DRIFT")
            first_found=True
        meetings.append({"date":g["date"],"result":result,"gf":gf,"ga":ga})
    require(first_found and meetings[0]["date"]=="2026-11-08" and not fixtures,
            "OTHER_WAY_MATCHUP_MISSING_OR_AMBIGUOUS")
    return meetings

def validate_other_way(entries,current_games,evidence):
    entry=next((row for row in entries if row.get("name")=="Other Way"),None)
    # Nov 8 was the seventh completed HTO game. Earlier feeds had zero exact meetings.
    if current_games<7:
        if entry is not None:
            require(entry.get("verification")=="NO_EXACT_HISTORY" and entry.get("sourceHTOGames",0)==0 and
                    not any(k in entry for k in ("regularSeason","allTime","playoffs","lastFive","canonicalName")),
                    "NO_HISTORY_MUST_NOT_BECOME_ZERO_GAME_RECORD")
        return
    require(entry is not None and entry.get("verification")=="VERIFIED_EXACT_NAME" and
            entry.get("identityScope")=="EXACT_NAME_ONLY_NO_UNREVIEWED_ALIASES" and
            not any(k in entry for k in ("canonicalName","leagueDisplayAlias","sourceNames","historicalWorkbookReport")),
            "OTHER_WAY_EXACT_NAME_REQUIRED")
    games=other_way_meetings(evidence)
    require(type(entry.get("sourceHTOGames")) is int and entry["sourceHTOGames"]==len(games)<=current_games,
            "OTHER_WAY_GAME_COUNT_CONFLICT")
    regular={"gp":len(games),"w":sum(g["result"]=="W" for g in games),
             "l":sum(g["result"]=="L" for g in games),"t":sum(g["result"]=="T" for g in games),
             "gf":sum(g["gf"] for g in games),"ga":sum(g["ga"] for g in games)}
    for field,expected in (("allTime",regular),("regularSeason",regular),("playoffs",dict.fromkeys(regular,0))):
        require(total(entry.get(field),"OTHER_WAY_"+field)==expected,"OTHER_WAY_VERIFIED_TOTALS_CHANGED")
    require(entry.get("lastFive")==games[-5:],"OTHER_WAY_RECENT_MEETINGS_CHANGED")

def validate(standings,opponents,proof,html,js,now=None,check_fresh=False,other_way_evidence=None):
    now=now or datetime.now(timezone.utc)
    require(standings.get("schema")=="brave-hc-svhl-standings/v1" and
            standings.get("division")=="Cristillo" and standings.get("team")==LEAGUE,
            "SVHL_SOURCE_IDENTIFIER_MUST_REMAIN_UNCHANGED")
    teams=standings.get("teams")
    require(isinstance(teams,list) and len(teams)>=2 and
            len({t.get("name") for t in teams})==len(teams) and
            all(isinstance(t.get("name"),str) and t["name"].strip() for t in teams) and
            sum(t["name"]==LEAGUE for t in teams)==1,
            "DIVISION_TEAM_SOURCE_IDENTITIES_CHANGED")
    for t in teams:
        require(type(t.get("gp")) is int and type(t.get("w")) is int and
                type(t.get("l")) is int and type(t.get("t")) is int and
                all(t[k]>=0 for k in ("gp","w","l","t")) and
                t["gp"]==t["w"]+t["l"]+t["t"],"SVHL_STANDINGS_STAT_ARITHMETIC_CHANGED")
    require(opponents.get("schema")=="brave-hc-opponent-intelligence/v1" and
            opponents.get("status")=="PUBLIC_VERIFIED_SOURCE_IDENTITY" and
            opponents.get("publishable") is True and
            opponents.get("sourceTeamCanonical")==CANONICAL and
            opponents.get("sourceLeagueTeamAlias")==LEAGUE,
            "CANONICAL_TEAM_SOURCE_AUTHORITY_REGRESSED")
    coverage=opponents.get("coverage",{})
    entries=opponents.get("teams")
    require(type(coverage) is dict and isinstance(entries,list) and
            type(coverage.get("seasonOpponentArchives")) is int and
            0<=coverage["seasonOpponentArchives"]<=min(24,coverage.get("currentSeasonGames",0)) and
            coverage.get("currentDivisionOpponents")==len(teams)-1 and
            len(entries)==len(teams)-1+coverage["seasonOpponentArchives"] and
            len({x.get("name") for x in entries})==len(entries),
            "OPPONENT_VS_DIVISION_MEMBERSHIP_MISMATCH")
    current_keys={x["name"] for x in teams if x["name"]!=LEAGUE}
    present_division={x["name"] for x in entries if x.get("membershipStatus")=="CURRENT_DIVISION"}
    archived={x["name"] for x in entries if x.get("membershipStatus")=="SEASON_OPPONENT_ARCHIVE"}
    require(present_division==current_keys and
            not current_keys.intersection(archived) and
            len(archived)==coverage["seasonOpponentArchives"] and
            current_keys|archived=={x["name"] for x in entries},
            "OPPONENT_VS_DIVISION_MEMBERSHIP_MISMATCH")
    require(coverage.get("historicalGameRecords")==358 and
            type(coverage.get("currentSeasonGames")) is int and
            coverage["currentSeasonGames"]>=5 and
            coverage.get("aliasesNeedingReview")==0 and
            coverage.get("canonicalHistoricalLinks")==1 and
            coverage.get("verifiedCurrentGameAliases")==1 and
            coverage.get("historicalContinuityNotEstablished")==1,
            "PUBLIC_SOURCE_COVERAGE_SCOPE_DRIFT")
    identities={entry["name"]:entry for entry in entries}
    for name in archived:
        entry=identities[name]
        require(entry.get("verification") in
                ("VERIFIED_EXACT_NAME","VERIFIED_HISTORICAL_NAME_VARIANT",
                 "VERIFIED_CURRENT_NAME_ALIAS_ONLY") and
                type(entry.get("sourceHTOGames")) is int and
                1<=entry["sourceHTOGames"]<=coverage["currentSeasonGames"] and
                isinstance(entry.get("allTime"),dict) and
                type(entry["allTime"].get("gp")) is int and
                entry["allTime"]["gp"]>=entry["sourceHTOGames"],
                "ARCHIVED_OPPONENT_NEEDS_SOURCE_QUALIFIED_HTO_HISTORY_"+name)
    for name in EXACT_CORE | {"Maplewolves"}:
        if name not in identities:continue
        e=identities[name]
        require(e.get("verification")=="VERIFIED_EXACT_NAME" and
                e.get("identityScope")=="EXACT_NAME_ONLY_NO_UNREVIEWED_ALIASES" and
                not e.get("canonicalName"),"EXACT_OPPONENT_ARBITRARILY_RENAMED_"+name)
    if "Maplewolves" in identities:
        m=identities["Maplewolves"]
        require(m.get("allTime") is not None and m.get("regularSeason") is not None and
                m.get("playoffs")==MAPLEWOLVES_PLAYOFFS and
                m["allTime"].get("gp")==MAPLEWOLVES_HISTORICAL["gp"]+m.get("sourceHTOGames",0) and
                m["regularSeason"].get("gp")==8+m.get("sourceHTOGames",0),
                "MAPLEWOLVES_TEN_GAME_MASTER_HISTORY_DRIFT")
        if m.get("sourceHTOGames")==0:
            require(m["allTime"]==MAPLEWOLVES_HISTORICAL,
                    "MAPLEWOLVES_ORIGINAL_WORKBOOK_RESULTS_CHANGED")
    validate_other_way(entries,coverage["currentSeasonGames"],other_way_evidence)
    sugo_entry = identities.get("Sugo Sundays", {})
    reviewed_sugo = sugo_entry.get("canonicalName") == "Sugo Sundays" or "reviewedGameIds" in sugo_entry
    for name,(canonical,status) in EXPECTED.items():
        if reviewed_sugo and name=="Sugo Sundays":
            canonical="Sugo Sundays"
        require(name in identities,"APPROVED_CANONICAL_IDENTITY_MISSING_"+name)
        e=identities[name]
        require(e.get("canonicalName")==canonical and
                e.get("leagueDisplayAlias")==name and
                e.get("verification")==status and
                e.get("sourceNames",{}).get("hto")==canonical and
                e.get("sourceHTOGames",0)>=1,
                "APPROVED_CANONICAL_IDENTITY_DRIFT_"+name)
        totals=[total(e.get(k),name+"_"+k) for k in ("regularSeason","allTime","playoffs")]
        rs,alltime,playoff=totals
        require(alltime==sum_scores(rs,playoff),"PLAYOFF_PLUS_REGULAR_SEASON_DO_NOT_SUM_"+name)
        links=e.get("sourceLinks",{})
        require(source_url_is(links.get("svhl"),"league") and
                source_url_is(links.get("hto"),"hto",3356178 if name=="Mohawks HC" else 3369564),
                "OFFICIAL_SOURCE_IDENTITY_LINK_DRIFT_"+name)
    moh=identities["Mohawks HC"]
    require(moh.get("historicalWorkbookReport")=="Master Schedule!J317" and
            moh.get("identityScope")=="WORKBOOK_HISTORY_AND_HTO_CURRENT_GAME" and
            moh["sourceNames"].get("workbook")=="Mohawks HC" and
            moh["allTime"]["gp"]==ORIGINAL_MOHAWKS["gp"]+moh["sourceHTOGames"] and
            moh["regularSeason"]["gp"]==ORIGINAL_MOHAWKS_RS["gp"]+moh["sourceHTOGames"] and
            moh["playoffs"]==MOHAWKS_PLAYOFFS,
            "MOHAWKS_49_GAME_WORKBOOK_LINEAGE_OR_DEDUPLICATION_BROKEN")
    # The first HTO addition is known from two independently grounded 2026
    # source pages, including GP/GF/GA and final result. Future approved games
    # can change totals only with new individually source-admitted provenance.
    if moh["sourceHTOGames"]==1:
        expected=sum_scores(ORIGINAL_MOHAWKS,{"gp":1,"w":0,"l":1,"t":0,"gf":3,"ga":6})
        require(moh["allTime"]==expected,"MOHAWKS_50_GAME_SOURCE_SCORE_CHANGED")
    sugo=identities["Sugo Sundays"]
    require(sugo.get("historicalRecordsAreLimited") is True and
            sugo.get("identityScope")=="HTO_CURRENT_GAME_ONLY" and
            sugo["sourceNames"].get("workbook") is None and
            sugo["allTime"]["gp"]==sugo["sourceHTOGames"] and
            sugo["playoffs"]["gp"]==0,
            "MICHELOB_CURRENT_ONLY_SCOPE_OR_INVENTED_HISTORY")
    if sugo["sourceHTOGames"]==1:
        require(sugo["allTime"]=={"gp":1,"w":0,"l":1,"t":0,"gf":2,"ga":3},
                "MICHELOB_FIRST_OFFICIAL_RESULT_DRIFT")
    require(coverage.get("sourceQualifiedOpponents")==
            sum(x.get("verification")!="NO_EXACT_HISTORY" for x in entries) and
            coverage.get("noExactHistory")==
            sum(x.get("verification")=="NO_EXACT_HISTORY" for x in entries),
            "CANONICAL_PUBLIC_RECORD_COUNT_REGRESSED")
    for name in EXPECTED:
        e=identities[name]
        require(e.get("membershipStatus")==
                ("CURRENT_DIVISION" if name in current_keys else "SEASON_OPPONENT_ARCHIVE"),
                "CANONICAL_CURRENT_VS_ARCHIVE_MEMBERSHIP_DRIFT_"+name)
    require(proof.get("schema")=="brave-hc-2026-single-game-identity-proof/v1" and
            proof.get("status")=="OFFICIAL_SAME_GAME_PROOF_VERIFIED" and
            proof.get("franchiseHistoryMerged") is False,
            "OFFICIAL_GAME_IDENTITY_PROOFS_NOT_SOURCE_QUALIFIED")
    pairs=proof.get("sameGamePairs",[])
    require(len(pairs)==2 and {g.get("divisionName") for g in pairs}==set(EXPECTED),
            "OFFICIAL_GAME_PROOF_SET_CHANGED")
    for g in pairs:
        recorded_name = EXPECTED[g["divisionName"]][0]
        require(g.get("htoRecordedOpponent")==recorded_name and
                g.get("scope")=="THIS_COMPLETED_GAME_ONLY" and
                g.get("historicalFranchiseMergeAuthorized") is False and
                (g["htogameId"],g["date"],g["bravesGoals"],g["opponentGoals"])==
                ((3356178,"2026-09-27",3,6) if g["divisionName"]=="Mohawks HC"
                 else (3369564,"2026-10-04",2,3)) and
                g.get("result")=="L",
                "HTO_SVHL_ONE_GAME_PROOF_DRIFT")
    if reviewed_sugo or "sugoReviewedGames" in proof:
        require(valid_sugo_proof(proof), "REVIEWED_SUGO_GAME_PROOF_INVALID")
    if reviewed_sugo:
        require(is_reviewed_sugo_entry(sugo), "REVIEWED_SUGO_GAME_EVIDENCE_INVALID")
    require(re.search(r'src=["\'][^"\']*home-premium\.js\?v=[0-9][\w.-]+["\']',html) and
            'home-premium.css?v=20261026-readability' in html,
            "HTML_JS_CSS_RELEASE_VERSION_NOT_PINNED")
    require('t.name===d.team?"Brave H.C.":(alias?.canonicalName||t.name)' in js and
            '["PUBLIC_VERIFIED_EXACT_ONLY","PUBLIC_VERIFIED_SOURCE_IDENTITY"]' in js and
            't.w/t.gp).toFixed(3).replace(/^0(?=\\.)/,"")' in js,
            "CANONICAL_UI_OR_DECIMAL_WIN_PCT_REGRESSION")
    if check_fresh:
        try:stamp=datetime.fromisoformat(opponents["asOf"].replace("Z","+00:00")).astimezone(timezone.utc)
        except (ValueError,KeyError,TypeError) as ex:raise IdentityHold("PUBLIC_CANONICAL_SOURCE_TIMESTAMP_BAD") from ex
        require(timedelta(0)<=now-stamp<=timedelta(days=10),
                "PUBLIC_CANONICAL_SOURCE_STALE_OVER_TEN_DAYS")
    return {"status":"CANONICAL_PUBLIC_IDENTITY_CONTRACT_PASS",
            "teamName":CANONICAL,"leagueSourceKey":LEAGUE,
            "divisionTeams":len(teams),            "verifiedOpponents":coverage["sourceQualifiedOpponents"],
            "currentDivisionOpponents":len(current_keys),
            "seasonOpponentArchives":len(archived),
            "mohawksAllTimeGames":moh["allTime"]["gp"],
            "mohawksSourceHTOGames":moh["sourceHTOGames"],
            "michelobCurrentGames":0 if reviewed_sugo else sugo["allTime"]["gp"],
            "sugoCurrentGames":sugo["allTime"]["gp"] if reviewed_sugo else 0,
            "unmatchedOpponents":[e["name"] for e in entries if e.get("verification")=="NO_EXACT_HISTORY"],"franchiseHistoryNotInvented":True}
def main():
    p=ArgumentParser()
    p.add_argument("--widgets",default=str(Path(__file__).resolve().parents[1]/"widgets"))
    p.add_argument("--check-fresh",action="store_true")
    opt=p.parse_args()
    root=Path(opt.widgets)
    try:
        opponents=load(root/"opponent-intelligence.json")
        result=validate(load(root/"standings.json"),opponents,
            load(root/"current-opponent-identity-bridges.json"),
            (root/"home-panels.html").read_text(encoding="utf8"),
            (root/"home-premium.js").read_text(encoding="utf8"),
            check_fresh=opt.check_fresh,
            other_way_evidence=load_other_way_evidence(root,opponents))
        print(json.dumps(result));return 0
    except (IdentityHold,KeyError,TypeError,ValueError,OSError) as e:
        print(json.dumps({"status":"HOLD","reason":str(e),
            "franchiseMerged":False,"sourceWorkbookChanged":False}),file=sys.stderr)
        return 2
if __name__=="__main__":sys.exit(main())
