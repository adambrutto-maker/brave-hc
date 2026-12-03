"""Canonical Brave H.C. public identity invariants — no private workbook input."""
from __future__ import annotations
from copy import deepcopy
from datetime import datetime,timezone,timedelta
from pathlib import Path
import importlib.util,json,unittest

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("identities",ROOT/"scripts"/"check_public_canonical_identities.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
W=ROOT/"widgets"
def data():
    return (m.load(W/"standings.json"),m.load(W/"opponent-intelligence.json"),
            m.load(W/"current-opponent-identity-bridges.json"),
            (W/"home-panels.html").read_text(encoding="utf8"),
            (W/"home-premium.js").read_text(encoding="utf8"))
def validate(standings,feed,proof,html,js,**kwargs):
    return m.validate(standings,feed,proof,html,js,
                      other_way_evidence=m.load_other_way_evidence(W,feed),**kwargs)

def admitted_league_games(feed,name):
    # Compare with the independent league results through this feed's admitted game count.
    league=m.load(W/"league-intelligence.json")
    team=next(t for t in league["teams"] if t["sourceTeamId"]==13679)
    count=feed["coverage"]["currentSeasonGames"]
    games=sorted(team["completedGames"],key=lambda g:g["date"])
    if len(games)<count:
        raise AssertionError("League results do not cover the admitted HTO game count")
    return [g for g in games[:count] if g["opponent"]==name]

def with_games(baseline,games):
    totals=dict(baseline)
    for game in games:
        totals["gp"]+=1
        totals[game["result"].lower()]+=1
        totals["gf"]+=game["gf"]
        totals["ga"]+=game["ga"]
    return totals

class IdentityContractQA(unittest.TestCase):
    def test_current_both_canonical_histories_are_qualified(self):
        a,b,c,d,e=data()
        result=validate(a,b,c,d,e)
        self.assertEqual(result["status"],"CANONICAL_PUBLIC_IDENTITY_CONTRACT_PASS")
        self.assertEqual(result["teamName"],"Brave H.C.")
        self.assertEqual(result["leagueSourceKey"],"Braves HC")
        self.assertEqual(result["mohawksAllTimeGames"],49+len(admitted_league_games(b,"Mohawks HC")))
        sugo=admitted_league_games(b,"Sugo Sundays")
        if len(sugo)==1:
            self.assertEqual((result["michelobCurrentGames"],result["sugoCurrentGames"]),(1,0))
        else:
            self.assertEqual((result["michelobCurrentGames"],result["sugoCurrentGames"]),(0,2))
            self.assertEqual(len(sugo),2)
    def test_league_source_id_must_not_be_rewritten_to_canonical(self):
        args=list(data());args[0]["team"]="Brave H.C."
        with self.assertRaisesRegex(m.IdentityHold,"SVHL_SOURCE_IDENTIFIER"):validate(*args)
    def test_home_canonical_brand_cannot_regress(self):
        args=list(data());args[1]["sourceTeamCanonical"]="Braves HC"
        with self.assertRaisesRegex(m.IdentityHold,"CANONICAL_TEAM_SOURCE_AUTHORITY"):validate(*args)
    def test_mohawks_cannot_split_49_workbook_games_from_current_hto(self):
        args=list(data());entry=next(x for x in args[1]["teams"] if x["name"]=="Mohawks HC")
        entry["allTime"]["gp"]-=1
        with self.assertRaises(m.IdentityHold):validate(*args)
    def test_mohawks_source_name_cannot_be_assigned_from_league(self):
        args=list(data());entry=next(x for x in args[1]["teams"] if x["name"]=="Mohawks HC")
        entry["sourceNames"]["hto"]="Mohawks HC"
        with self.assertRaisesRegex(m.IdentityHold,"APPROVED_CANONICAL_IDENTITY"):validate(*args)
    def test_michelob_old_history_cannot_be_fabricated(self):
        args=list(data());entry=next(x for x in args[1]["teams"] if x["name"]=="Sugo Sundays")
        for key in ("allTime","regularSeason"):
            entry[key]["gp"]=20
            entry[key]["l"]=20
        with self.assertRaisesRegex(m.IdentityHold,"MICHELOB_CURRENT_ONLY_SCOPE"):validate(*args)
    def test_michelob_status_must_retain_one_game_scope(self):
        args=list(data());entry=next(x for x in args[1]["teams"] if x["name"]=="Sugo Sundays")
        entry["identityScope"]="ASSUMED_FRANCHISE_HISTORY"
        with self.assertRaisesRegex(m.IdentityHold,"MICHELOB_CURRENT_ONLY_SCOPE"):validate(*args)
    def test_other_way_unverified_history_cannot_be_published_as_zero(self):
        args=list(data());entry=next(x for x in args[1]["teams"] if x["name"]=="Other Way")
        entry["allTime"]={"gp":0,"w":0,"l":0,"t":0,"gf":0,"ga":0}
        with self.assertRaisesRegex(m.IdentityHold,"NO_HISTORY_MUST_NOT_BECOME_ZERO|OTHER_WAY_VERIFIED_TOTALS_CHANGED"):validate(*args)
    def other_way_candidate(self):
        args=list(data())
        feed=args[1]
        entry=next(t for t in feed["teams"] if t["name"]=="Other Way")
        membership=entry["membershipStatus"]
        if entry.get("verification")=="NO_EXACT_HISTORY":
            feed["coverage"]["sourceQualifiedOpponents"]+=1
            feed["coverage"]["noExactHistory"]-=1
        score={"gp":1,"w":0,"l":1,"t":0,"gf":5,"ga":6}
        entry.clear()
        entry.update(name="Other Way",membershipStatus=membership,verification="VERIFIED_EXACT_NAME",
                     identityScope="EXACT_NAME_ONLY_NO_UNREVIEWED_ALIASES",sourceHTOGames=1,
                     regularSeason=score.copy(),allTime=score.copy(),playoffs=dict.fromkeys(score,0),
                     lastFive=[{"date":"2026-11-08","result":"L","gf":5,"ga":6}])
        feed["coverage"]["currentSeasonGames"]=10
        evidence=m.load_other_way_evidence(W,feed)
        return args,entry,evidence

    def test_other_way_first_meeting_needs_the_exact_two_source_case(self):
        args,entry,evidence=self.other_way_candidate()
        self.assertNotIn("Other Way",m.validate(*args,other_way_evidence=evidence)["unmatchedOpponents"])
        import sys
        sys.path.insert(0,str(ROOT/"scripts"))
        from publish_dynamic_exact_opponent_feed import require_public_scope
        self.assertTrue(require_public_scope(args[1],args[0],other_way_evidence=evidence))
        with self.assertRaisesRegex(ValueError,"OTHER_WAY_INDEPENDENT_SOURCES_REQUIRED"):
            require_public_scope(args[1],args[0])

    def test_other_way_rejects_conflicting_incomplete_or_duplicate_sources(self):
        args,entry,evidence=self.other_way_candidate()
        def cases():
            hto,league=deepcopy(evidence)
            g=next(g for g in hto["games"] if g.get("htoGameId")=="3375684")
            f=next(f for f in league["fixtures"] if f.get("game_id")==127954)
            return hto,league,g,f
        for target,changes in (
                ("hto",{"htoGameId":"17"}),("hto",{"opponent":"Other Team"}),("hto",{"timeLocal":"20:15"}),
                ("hto",{"date":"2026-11-09"}),("hto",{"sourceDetails":"Brave H.C. vs. Other Way"}),
                ("hto",{"gameType":"PLAYOFFS"}),("hto",{"sourceUrl":"https://example.com/invalid"}),
                ("league",{"home_team_id":13704}),("league",{"reciprocal":False}),
                ("league",{"scores":{"home":6,"away":5}}),("league",{"official_game_url":"https://example.com/invalid"})):
            h,l,g,f=cases()
            (g if target=="hto" else f).update(changes)
            with self.subTest(target=target,changes=changes),self.assertRaises(m.IdentityHold):
                m.validate(*args,other_way_evidence=(h,l))
        for duplicate_hto in (True,False):
            h,l,g,f=cases()
            (h["games"] if duplicate_hto else l["fixtures"]).append(deepcopy(g if duplicate_hto else f))
            with self.assertRaises(m.IdentityHold):
                m.validate(*args,other_way_evidence=(h,l))

    def test_second_corroborated_regular_season_game_advances_totals(self):
        args,entry,(hto,league)=self.other_way_candidate()
        h=deepcopy(next(g for g in hto["games"] if g.get("htoGameId")=="3375684"))
        f=deepcopy(next(g for g in league["fixtures"] if g.get("game_id")==127954))
        day="2026-11-14"
        h.update(htoGameId="900001",date=day,sourceDetails="Brave H.C. vs. Other Way",
                 sourceUrl=h["sourceUrl"].replace("3375684","900001"),result="W",
                 score={"club":4,"opponent":2,"clubPeriods":[1,2,1],"opponentPeriods":[1,1,0],
                        "periodSumMatchesFinal":True})
        f.update(game_id=900002,date=day,home="Other Way",away="Braves HC",
                 home_team_id=13704,away_team_id=13679,scores={"home":2,"away":4},
                 official_game_url=f["official_game_url"].replace("127954","900002"))
        hto["games"].append(h)
        league["fixtures"].append(f)
        entry["sourceHTOGames"]=2
        for key in ("allTime","regularSeason"):
            entry[key]={"gp":2,"w":1,"l":1,"t":0,"gf":9,"ga":8}
        entry["lastFive"].append({"date":day,"result":"W","gf":4,"ga":2})
        self.assertNotIn("Other Way",m.validate(*args,other_way_evidence=(hto,league))["unmatchedOpponents"])
        f["scores"]["home"]=3
        with self.assertRaisesRegex(m.IdentityHold,"OTHER_WAY_SCORE_OR_HOME_AWAY_CONFLICT"):
            m.validate(*args,other_way_evidence=(hto,league))

    def test_other_way_cannot_suppress_or_invent_history(self):
        args,entry,evidence=self.other_way_candidate()
        for changes in ({"verification":"NO_EXACT_HISTORY"},{"allTime":dict.fromkeys(entry["allTime"],0)},
                        {"canonicalName":"Some former team"},{"sourceHTOGames":2},
                        {"playoffs":entry["allTime"]},{"lastFive":[]},
                        {"regularSeason":{**entry["regularSeason"],"ga":5}}):
            clone=deepcopy(args)
            row=next(e for e in clone[1]["teams"] if e["name"]=="Other Way")
            row.update(changes)
            with self.subTest(changes=changes), self.assertRaisesRegex(m.IdentityHold,"OTHER_WAY_"):
                m.validate(*clone,other_way_evidence=evidence)


    def test_duplicate_division_identity_fails(self):
        args=list(data())
        target=next(t for t in args[0]["teams"] if t["name"] not in ("Mohawks HC","Braves HC"))
        target["name"]="Mohawks HC"
        with self.assertRaisesRegex(m.IdentityHold,"DIVISION_TEAM_SOURCE_IDENTITIES_CHANGED"):validate(*args)
    def test_release_source_proof_cannot_approve_full_franchise_merge(self):
        args=list(data());args[2]["franchiseHistoryMerged"]=True
        with self.assertRaisesRegex(m.IdentityHold,"OFFICIAL_GAME_IDENTITY_PROOFS"):validate(*args)
    def test_mutated_htogame_id_fails_even_if_alias_name_matches(self):
        args=list(data());args[2]["sameGamePairs"][0]["htogameId"]=1
        with self.assertRaisesRegex(m.IdentityHold,"HTO_SVHL_ONE_GAME_PROOF"):validate(*args)
    def test_supplemental_proof_preserves_earlier_source_observation(self):
        args=list(data())
        old=next(row for row in args[2]["sameGamePairs"] if row["divisionName"]=="Sugo Sundays")
        old["htoSourceSHA256"]="0"*64
        with self.assertRaisesRegex(m.IdentityHold,"REVIEWED_SUGO_GAME_PROOF_INVALID"):validate(*args)

    def test_reviewed_sugo_source_ids_and_scores_are_integers(self):
        for key in ("htoGameId","svhlGameId","bravesGoals","opponentGoals"):
            with self.subTest(key=key):
                args=list(data())
                row=args[2]["sugoReviewedGames"][0]
                row[key]=float(row[key])
                with self.assertRaisesRegex(m.IdentityHold,"REVIEWED_SUGO_GAME_PROOF_INVALID"):
                    validate(*args)

    def test_sugo_supplement_is_mandatory_for_the_reviewed_label(self):
        args=list(data())
        del args[2]["sugoReviewedGames"]
        sugo=next(e for e in args[1]["teams"] if e["name"]=="Sugo Sundays")
        if sugo["canonicalName"]=="Sugo Sundays":
            with self.assertRaisesRegex(m.IdentityHold,"REVIEWED_SUGO_GAME_PROOF_INVALID"):validate(*args)
        else:
            self.assertEqual(validate(*args)["michelobCurrentGames"],1)

    def test_expired_canonical_feed_is_explicit_hold(self):
        args=list(data())
        args[1]["asOf"]=(datetime.now(timezone.utc)-timedelta(days=13)).isoformat()
        with self.assertRaisesRegex(m.IdentityHold,"PUBLIC_CANONICAL_SOURCE_STALE"):
            validate(*args,check_fresh=True)
    def test_current_source_freshness_is_allowed(self):
        args=list(data());args[1]["asOf"]=datetime.now(timezone.utc).isoformat()
        self.assertEqual(validate(*args,check_fresh=True)["divisionTeams"],len(args[0]["teams"]))
    def test_missing_canonical_js_cache_version_fails(self):
        args=list(data());args[3]=args[3].replace("home-premium.js?v=","home-premium.js?invalid=")
        with self.assertRaisesRegex(m.IdentityHold,"HTML_JS_CSS_RELEASE_VERSION"):validate(*args)
    def test_decimal_win_percentage_format_cannot_revert(self):
        args=list(data());args[4]=args[4].replace(".toFixed(3)",".toFixed(0)")
        with self.assertRaisesRegex(m.IdentityHold,"CANONICAL_UI_OR_DECIMAL_WIN_PCT"):validate(*args)
    def test_missing_canonical_opponent_row_blocks(self):
        args=list(data());args[1]["teams"]=args[1]["teams"][:-1]
        with self.assertRaisesRegex(m.IdentityHold,"OPPONENT_VS_DIVISION_MEMBERSHIP"):validate(*args)
    def test_current_maplewolves_source_history_is_preserved(self):
        a,b,c,d,e=data()
        self.assertIn("Maplewolves",{x["name"] for x in a["teams"]})
        opponents={x["name"]:x for x in b["teams"]}
        maple_games=admitted_league_games(b,"Maplewolves")
        self.assertEqual(opponents["Maplewolves"]["sourceHTOGames"],len(maple_games))
        self.assertEqual(opponents["Maplewolves"]["allTime"],
                         with_games({"gp":10,"w":3,"l":6,"t":1,"gf":39,"ga":56},maple_games))
        self.assertEqual(opponents["Maplewolves"]["playoffs"],{"gp":2,"w":1,"l":1,"t":0,"gf":11,"ga":12})
        self.assertEqual(opponents["Maplewolves"]["membershipStatus"],"CURRENT_DIVISION")
        self.assertIn("Sugo Sundays",{x["name"] for x in a["teams"]})
    def test_returning_opponent_remains_limited_to_its_reviewed_games(self):
        a,b,c,d,e=data()
        sugo=next(x for x in b["teams"] if x["name"]=="Sugo Sundays")
        self.assertEqual(sugo["membershipStatus"],"CURRENT_DIVISION")
        games=admitted_league_games(b,"Sugo Sundays")
        self.assertEqual(sugo["canonicalName"],"Michelob Morts" if len(games)==1 else "Sugo Sundays")
        self.assertEqual(sugo["identityScope"],"HTO_CURRENT_GAME_ONLY")
        self.assertEqual(sugo["allTime"],with_games(dict.fromkeys(("gp","w","l","t","gf","ga"),0),games))
        self.assertEqual(sugo["lastFive"],[{k:g[k] for k in ("date","result","gf","ga")} for g in games])
    def test_current_opponent_cannot_be_presented_as_archived(self):
        args=list(data());x=next(e for e in args[1]["teams"] if e["name"]=="Sugo Sundays")
        x["membershipStatus"]="SEASON_OPPONENT_ARCHIVE"
        with self.assertRaisesRegex(m.IdentityHold,"OPPONENT_VS_DIVISION_MEMBERSHIP"):
            validate(*args)
    def test_qualifying_maplewolves_not_removed_from_current_opponents(self):
        args=list(data());args[1]["teams"]=[e for e in args[1]["teams"] if e["name"]!="Maplewolves"]
        with self.assertRaisesRegex(m.IdentityHold,"OPPONENT_VS_DIVISION_MEMBERSHIP"):
            validate(*args)
    def test_canonical_franchise_archive_cannot_be_deleted_silently(self):
        args=list(data());args[1]["teams"]=[e for e in args[1]["teams"] if e["name"]!="Sugo Sundays"]
        with self.assertRaisesRegex(m.IdentityHold,"OPPONENT_VS_DIVISION_MEMBERSHIP"):
            validate(*args)
    def test_maplewolves_histories_cannot_be_fabricated(self):
        args=list(data());x=next(e for e in args[1]["teams"] if e["name"]=="Maplewolves")
        x["allTime"]["gp"]+=1;x["allTime"]["w"]+=1
        with self.assertRaisesRegex(m.IdentityHold,"MAPLEWOLVES_TEN_GAME_MASTER_HISTORY"):
            validate(*args)
    def test_multiple_verified_HTO_opponents_can_be_archived_in_future_division(self):
        args=list(data())
        original=__import__("copy").deepcopy(args[1])
        for outgoing,incoming in (("Big Bastones","New Current A"),("Dateline Predators","New Current B")):
            for club in args[0]["teams"]:
                if club["name"]==outgoing:club["name"]=incoming
            rec=next(x for x in args[1]["teams"] if x["name"]==outgoing)
            rec["membershipStatus"]="SEASON_OPPONENT_ARCHIVE"
            args[1]["teams"].append({"name":incoming,"membershipStatus":"CURRENT_DIVISION",
                "verification":"NO_EXACT_HISTORY","message":"No HTO or original workbook source match"})
            args[1]["coverage"]["seasonOpponentArchives"]+=1
            args[1]["coverage"]["noExactHistory"]+=1
        self.assertEqual(validate(*args)["seasonOpponentArchives"],original["coverage"]["seasonOpponentArchives"]+2)
        import sys
        sys.path.insert(0,str(ROOT/'scripts'))
        from publish_dynamic_exact_opponent_feed import require_retained_hto_opponents,require_public_scope
        self.assertTrue(require_public_scope(args[1],args[0],
                        other_way_evidence=m.load_other_way_evidence(W,args[1])))
        self.assertTrue(require_retained_hto_opponents(original,args[1]))
if __name__=="__main__":unittest.main(verbosity=2)
