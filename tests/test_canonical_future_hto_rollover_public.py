"""Public CI: future HTO games can extend proven canonical names, not invent new identities.

Fixtures are entirely synthetic; these tests cannot attest any future actual
Brave H.C. game. Historical source reconciliation happens separately on BRUTTECH 1.
"""
from datetime import date,timedelta
from copy import deepcopy
from pathlib import Path
import importlib.util,json,unittest

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("model",ROOT/"scripts"/"build_canonical_opponent_feed.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def game(name,key,day,kind="Regular Season",result="L",gf=2,ga=3,source="HTO"):
    return {"name":name,"key":key,"date":day,"type":kind,"result":result,
            "bravesGF":gf,"bravesGA":ga,"source":source}
def fixtures(which):
    cfg=m.AUDITED[which]
    h=[]
    if which=="Mohawks HC":
        for n in range(49):
            day=(date(2018,1,1)+timedelta(days=n)).isoformat()
            h.append(game("Mohawks HC","WB:"+str(n+1),day,
                          "Regular Season" if n<42 else "Playoffs",
                          "L",0,1,source="MASTER"))
    old=game(cfg["htoExact"],"HTO:"+str(cfg["proofGameId"]),cfg["date"],
             "Regular Season","L",cfg["gf"],cfg["ga"])
    proof={"svhlSource":"https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=570&teamid=13680",
           "htoSource":"https://www.htosports.com/teams/default.asp?u=BRAVESHOCKEY&gameID="+str(cfg["proofGameId"])}
    return cfg,h,[old],proof
def current_sugo_sources():
    proof = json.loads((ROOT / "widgets/current-opponent-identity-bridges.json").read_text(encoding="utf8"))
    proof["sugoReviewedGames"] = deepcopy(list(m.REVIEWED_GAMES))
    games = [
        {"htoGameId":3356178, "date":"2026-09-27", "opponentExact":"Mohawks H.C.",
         "gf":3, "ga":6, "result":"L", "gameType":"Regular Season"},
        {"htoGameId":3369564, "date":"2026-10-04", "opponentExact":"Sugo Sundays",
         "gf":2, "ga":3, "result":"L", "gameType":"Regular Season"},
        {"htoGameId":3375685, "date":"2026-11-15", "opponentExact":"Sugo Sundays",
         "gf":4, "ga":6, "result":"L", "gameType":"Regular Season"},
    ]
    return proof, {"games": games}

def reviewed_entry(proof, scores):
    pairs = m.certify_proof(proof, scores)
    _, current = m.source_records({"games":[]}, scores)
    historical = [game("Sugo Sundays","WB:100","2024-11-15",result="W",gf=8,ga=2,source="MASTER"),
                  game("Michelob Morts","WB:110","2025-11-16",source="MASTER")]
    return m.merge_opponent(m.AUDITED["Sugo Sundays"],historical,current,pairs["Sugo Sundays"])

class ReviewedSugoQA(unittest.TestCase):
    def test_two_certified_games_exclude_historical_rows_and_preserve_earlier_label(self):
        proof, scores = current_sugo_sources()
        original = deepcopy((proof,scores))
        entry = reviewed_entry(proof,scores)
        self.assertEqual(entry["canonicalName"],"Sugo Sundays")
        self.assertEqual(entry["sourceNames"],{"workbook":None,"hto":"Sugo Sundays"})
        self.assertEqual(entry["reviewedGameIds"],[3369564,3375685])
        self.assertEqual(entry["earlierHtoLabel"],{
            "htoGameId":3369564,"label":"Michelob Morts","observedAt":"2026-10-26T16:11:06.543974+00:00"})
        self.assertEqual(entry["sourceHTOGames"],2)
        self.assertEqual(entry["allTime"],{"gp":2,"w":0,"l":2,"t":0,"gf":6,"ga":9})
        self.assertEqual(entry["regularSeason"],entry["allTime"])
        self.assertEqual(entry["playoffs"]["gp"],0)
        self.assertEqual(entry["lastFive"],[
            {"date":"2026-10-04","result":"L","gf":2,"ga":3},
            {"date":"2026-11-15","result":"L","gf":4,"ga":6}])
        self.assertEqual(entry["verification"],"VERIFIED_CURRENT_NAME_ALIAS_ONLY")
        self.assertEqual(entry["identityScope"],"HTO_CURRENT_GAME_ONLY")
        self.assertTrue(entry["historicalRecordsAreLimited"])
        self.assertEqual(original,(proof,scores))

    def test_review_requires_original_capture_and_both_reciprocal_game_proofs(self):
        for mutation in (
            lambda p:p.pop("sugoReviewedGames"),
            lambda p:p["sugoReviewedGames"].pop(),
            lambda p:p["sugoReviewedGames"][1].update(svhlGameId=127783),
            lambda p:p["sugoReviewedGames"][1].update(htoSource=p["sugoReviewedGames"][0]["htoSource"]),
            lambda p:next(r for r in p["sameGamePairs"] if r["divisionName"]=="Sugo Sundays").update(htoSourceSHA256="0"*64),
        ):
            proof,scores=current_sugo_sources()
            mutation(proof)
            with self.subTest(proof=proof),self.assertRaises(m.Hold):
                reviewed_entry(proof,scores)

    def test_scores_must_match_each_reviewed_id_date_name_type_and_final(self):
        for field,value in (("htoGameId",9999999),("date","2026-11-16"),("opponentExact","Other Way"),
                            ("gf",3),("ga",7),("result","W"),("gameType","Playoffs")):
            proof,scores=current_sugo_sources()
            scores["games"][2][field]=value
            with self.subTest(field=field),self.assertRaises(m.Hold):
                reviewed_entry(proof,scores)
        proof,scores=current_sugo_sources()
        scores["games"].pop()
        with self.assertRaises(m.Hold):
            reviewed_entry(proof,scores)

    def test_neither_current_nor_earlier_spelling_extends_this_approval(self):
        for label in ("Sugo Sundays","Michelob Morts"):
            proof,scores=current_sugo_sources()
            scores["games"].append(dict(scores["games"][2],htoGameId=9999999,opponentExact=label))
            with self.subTest(label=label),self.assertRaises(m.Hold):
                reviewed_entry(proof,scores)

class FutureCanonicalIdentityQA(unittest.TestCase):
    def test_mohawks_base_workbook_and_one_hto(self):
        cfg,h,now,p=fixtures("Mohawks HC")
        out=m.merge_opponent(cfg,h,now,p)
        self.assertEqual(out["allTime"]["gp"],50)
        self.assertEqual(out["playoffs"]["gp"],7)
        self.assertEqual(out["sourceHTOGames"],1)
    def test_add_verified_new_hto_mohawks_name_once(self):
        cfg,h,now,p=fixtures("Mohawks HC")
        now.append(game("Mohawks H.C.","HTO:9900001","2026-11-08",
                        result="W",gf=2,ga=1))
        out=m.merge_opponent(cfg,h,now,p)
        self.assertEqual(out["allTime"]["gp"],51)
        self.assertEqual(out["regularSeason"]["gp"],44)
        self.assertEqual(out["sourceHTOGames"],2)
        self.assertEqual(out["lastFive"][-1]["date"],"2026-11-08")
    def test_add_verified_new_hto_michelob_without_fabricating_past(self):
        cfg,h,now,p=fixtures("Sugo Sundays")
        now.append(game("Michelob Morts","HTO:9900002","2026-11-15",
                        result="W",gf=5,ga=2))
        out=m.merge_opponent(cfg,h,now,p)
        self.assertEqual(out["allTime"],{"gp":2,"w":1,"l":1,"t":0,"gf":7,"ga":5})
        self.assertTrue(out["historicalRecordsAreLimited"])
        self.assertIn("2 source-verified current-season HTO games",out["notice"])
    def test_unapproved_spelling_switch_cannot_join_mohawks(self):
        cfg,h,now,p=fixtures("Mohawks HC")
        now.append(game("Mohawks HC","HTO:9900003","2026-11-08"))
        with self.assertRaisesRegex(m.Hold,"NEW_HTO_OPPONENT_NAME_CHANGE_NEEDS_SOURCE_REVIEW"):
            m.merge_opponent(cfg,h,now,p)
    def test_unapproved_sugo_hto_spelling_switch_must_hold(self):
        cfg,h,now,p=fixtures("Sugo Sundays")
        now.append(game("Sugo Sundays","HTO:9900004","2026-11-15"))
        with self.assertRaisesRegex(m.Hold,"NEW_HTO_OPPONENT_NAME_CHANGE_NEEDS_SOURCE_REVIEW"):
            m.merge_opponent(cfg,h,now,p)
    def test_duplicate_hto_game_id_must_not_double_count(self):
        cfg,h,now,p=fixtures("Mohawks HC")
        now.append(deepcopy(now[0]))
        with self.assertRaisesRegex(m.Hold,"HTO_CANONICAL_NAME_SOURCE_SCOPE_CHANGED"):
            m.merge_opponent(cfg,h,now,p)
    def test_forged_old_game_cannot_enter_current_hto_layer(self):
        cfg,h,now,p=fixtures("Mohawks HC")
        now.append(game("Mohawks H.C.","HTO:9900005","2020-03-01"))
        with self.assertRaisesRegex(m.Hold,"HTO_CANONICAL_NAME_SOURCE_SCOPE_CHANGED"):
            m.merge_opponent(cfg,h,now,p)
    def test_unverified_source_game_not_htodata_layer(self):
        cfg,h,now,p=fixtures("Sugo Sundays")
        now.append(game("Michelob Morts","HTO:9900006","2026-11-15",source="MASTER"))
        with self.assertRaisesRegex(m.Hold,"HTO_CANONICAL_NAME_SOURCE_SCOPE_CHANGED"):
            m.merge_opponent(cfg,h,now,p)
    def test_original_cross_site_proof_game_must_remain(self):
        cfg,h,now,p=fixtures("Sugo Sundays")
        now[0]["key"]="HTO:9900007"
        with self.assertRaisesRegex(m.Hold,"ORIGINAL_CROSS_SYSTEM_GAME_PROOF_MISSING"):
            m.merge_opponent(cfg,h,now,p)
if __name__=="__main__":unittest.main(verbosity=2)
