"""Publisher release-scope integrity after SVHL division membership changes."""
from contextlib import redirect_stdout
from copy import deepcopy
from datetime import datetime,timedelta
from io import StringIO
from tempfile import TemporaryDirectory
from unittest.mock import patch
import shutil
from pathlib import Path
import importlib.util,json,unittest
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("publisher",ROOT/"scripts"/"publish_dynamic_exact_opponent_feed.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
from check_public_canonical_identities import load_other_way_evidence

def check_scope(feed,standings):
 return m.require_public_scope(feed,standings,
     other_way_evidence=load_other_way_evidence(ROOT/"widgets",feed))

def payload():
 return [json.loads((ROOT/"widgets"/name).read_text(encoding="utf8")) for name in ("opponent-intelligence.json","standings.json")]
class PublisherReleaseContract(unittest.TestCase):
 def test_repeated_source_is_idle_and_new_source_time_is_published(self):
  prior,_=payload()
  stamp=datetime.fromisoformat(prior["asOf"].replace("Z","+00:00"))+timedelta(hours=1)
  unchanged={**prior,"generatedAt":stamp.isoformat()}
  advanced={**unchanged,"asOf":stamp.isoformat()}
  with TemporaryDirectory() as temp:
   base=Path(temp)
   repo=base/"work"
   widgets=repo/"widgets"
   widgets.mkdir(parents=True)
   target=repo/m.PUBLISH_REL
   for name in ("opponent-intelligence.json","standings.json","current-opponent-identity-bridges.json",
                "hockeyos-hto-games-v21.json","leagueos-source-qualified-current-fixtures-v4.json"):
    shutil.copyfile(ROOT/"widgets"/name,widgets/name)
   for name in ("261026_Master_Complete_Game_History_PRIVATE_STAGE.json","HTO_Completed_Scores_PRIVATE_LATEST.json",
                "261016_HTO_SVHL_Latest_Readback.json","261017_HTO_Verified_GameLevel_Skater_Attendance.json"):
    (base/name).write_text("{}",encoding="utf8")
   original=target.read_bytes()
   remote=base/"origin.git"
   m.git(base,"init","--bare",str(remote))
   m.git(repo,"init","-b","main")
   m.git(repo,"config","core.autocrlf","false")
   m.git(repo,"add","widgets")
   m.git(repo,"-c","user.name=Test","-c","user.email=test@example.invalid","commit","-m","Test baseline")
   m.git(repo,"remote","add","origin",str(remote))
   m.git(repo,"push","-u","origin","main")
   first=m.git(remote,"rev-parse","refs/heads/main")
   receipt=base/"receipt.json"
   with patch.object(m,"build",side_effect=[unchanged,advanced]),redirect_stdout(StringIO()):
    self.assertEqual(m.publish(repo,base,base,receipt),0)
    self.assertEqual(json.loads(receipt.read_text(encoding="utf8"))["state"],"NO_CHANGE")
    self.assertEqual(target.read_bytes(),original)
    self.assertEqual(m.git(remote,"rev-parse","refs/heads/main"),first)
    self.assertEqual(m.publish(repo,base,base,receipt),0)
   report=json.loads(receipt.read_text(encoding="utf8"))
   self.assertEqual(report["state"],"SOURCE_VERIFIED_PUBLICATION_PASS")
   self.assertEqual(report["commit"],m.git(remote,"rev-parse","refs/heads/main"))
   self.assertEqual(m.git(repo,"rev-parse","HEAD^"),first)
   self.assertEqual(m.git(repo,"diff","--name-only",first,"HEAD"),m.PUBLISH_REL)
   self.assertEqual(json.loads(target.read_bytes()),advanced)
   self.assertNotIn(b"\r\n",target.read_bytes())
 def test_current_source_archive_contract(self):
  p,s=payload()
  self.assertTrue(check_scope(p,s))
  self.assertEqual(p["coverage"]["currentDivisionOpponents"],len(s["teams"])-1)
  current={t["name"] for t in s["teams"]}
  archived={t["name"] for t in p["teams"] if t["name"] not in current}
  self.assertEqual(p["coverage"]["seasonOpponentArchives"],len(archived))
 def test_do_not_reject_new_release_scope_wording(self):
  p,s=payload()
  self.assertNotIn("EXACT",p["releaseScope"])
  self.assertTrue(check_scope(p,s))
 def test_wrong_canonical_brand_is_held(self):
  p,s=payload();p["sourceTeamCanonical"]="Braves HC"
  with self.assertRaisesRegex(m.ReleaseHold,"RELEASE_PROVENANCE"):check_scope(p,s)
 def test_current_michelob_cannot_be_omitted(self):
  p,s=payload();p["teams"]=[e for e in p["teams"] if e["name"]!="Sugo Sundays"]
  p["coverage"]["seasonOpponentArchives"]=0
  with self.assertRaisesRegex(m.ReleaseHold,"SOURCE_QUALIFIED_DIVISION"):check_scope(p,s)
 def test_current_michelob_cannot_be_falsely_archived(self):
  p,s=payload();next(e for e in p["teams"] if e["name"]=="Sugo Sundays")["membershipStatus"]="SEASON_OPPONENT_ARCHIVE"
  with self.assertRaisesRegex(m.ReleaseHold,"SOURCE_QUALIFIED_DIVISION"):check_scope(p,s)
 def test_new_current_maplewolves_cannot_be_omitted(self):
  p,s=payload();p["teams"]=[e for e in p["teams"] if e["name"]!="Maplewolves"]
  with self.assertRaisesRegex(m.ReleaseHold,"SOURCE_QUALIFIED_DIVISION"):check_scope(p,s)
 def test_tampered_standings_membership_is_held(self):
  p,s=payload();next(e for e in s["teams"] if e["name"]=="Maplewolves")["name"]="New Unknown Team"
  with self.assertRaisesRegex(m.ReleaseHold,"SOURCE_QUALIFIED_DIVISION"):check_scope(p,s)
 def test_archive_no_record_is_not_publishable_as_historical_result(self):
  p,s=payload();e=next(x for x in p["teams"] if x["name"]=="Sugo Sundays")
  e["sourceHTOGames"]=0
  e["membershipStatus"]="SEASON_OPPONENT_ARCHIVE"
  with self.assertRaisesRegex(m.ReleaseHold,"SOURCE_QUALIFIED_DIVISION"):check_scope(p,s)
 def test_original_mohawks_history_cannot_be_dropped(self):
  p,s=payload();p["teams"]=[x for x in p["teams"] if x["name"]!="Mohawks HC"]
  with self.assertRaisesRegex(m.ReleaseHold,"SOURCE_QUALIFIED_DIVISION"):check_scope(p,s)
 def test_verified_current_hto_opponent_retained_after_division_exit(self):
  prior,standings=payload()
  later=deepcopy(prior)
  for t in standings["teams"]:
   if t["name"]=="Big Bastones":t["name"]="New League Member"
  target=next(e for e in later["teams"] if e["name"]=="Big Bastones")
  target["membershipStatus"]="SEASON_OPPONENT_ARCHIVE"
  later["teams"].append({"name":"New League Member","verification":"NO_EXACT_HISTORY",
     "membershipStatus":"CURRENT_DIVISION","message":"No verified original matchup"})
  later["coverage"]["seasonOpponentArchives"]+=1
  later["coverage"]["noExactHistory"]+=1
  self.assertTrue(check_scope(later,standings))
  self.assertTrue(m.require_retained_hto_opponents(prior,later))
 def test_previously_admitted_source_HTO_opponent_cannot_disappear(self):
  prior,standings=payload()
  later=deepcopy(prior)
  later["teams"]=[x for x in later["teams"] if x["name"]!="Big Bastones"]
  with self.assertRaisesRegex(m.ReleaseHold,"PREVIOUSLY_VERIFIED_HTO_OPPONENT_DISAPPEARED"):
   m.require_retained_hto_opponents(prior,later)
 def test_accepted_opponent_cannot_lose_recorded_HTO_game(self):
  prior,standings=payload()
  later=deepcopy(prior)
  next(x for x in later["teams"] if x["name"]=="Mohawks HC")["sourceHTOGames"]=0
  with self.assertRaisesRegex(m.ReleaseHold,"HTO_OPPONENT_GAME_COVERAGE_REGRESSED"):
   m.require_retained_hto_opponents(prior,later)
 def test_only_exact_approved_sugo_transition_can_pass_retention(self):
  feed,_=payload()
  template=next(e for e in feed["teams"] if e["name"]=="Sugo Sundays")
  october={"date":"2026-10-04","result":"L","gf":2,"ga":3}
  november={"date":"2026-11-15","result":"L","gf":4,"ga":6}
  older=deepcopy(template)
  older.pop("reviewedGameIds",None)
  older.pop("earlierHtoLabel",None)
  older.update(canonicalName="Michelob Morts",sourceNames={"workbook":None,"hto":"Michelob Morts"},
               regularSeason={"gp":1,"w":0,"l":1,"t":0,"gf":2,"ga":3},
               lastFive=[october],sourceHTOGames=1)
  older["allTime"]=dict(older["regularSeason"])
  newer=deepcopy(older)
  newer.update(canonicalName="Sugo Sundays",sourceNames={"workbook":None,"hto":"Sugo Sundays"},
               regularSeason={"gp":2,"w":0,"l":2,"t":0,"gf":6,"ga":9},sourceHTOGames=2,
               lastFive=[october,november],reviewedGameIds=[3369564,3375685],
               earlierHtoLabel={"htoGameId":3369564,"label":"Michelob Morts",
                                "observedAt":"2026-10-26T16:11:06.543974+00:00"})
  newer["allTime"]=dict(newer["regularSeason"])
  before={"teams":[older]}
  after={"teams":[newer]}
  self.assertTrue(m.require_retained_hto_opponents(before,after))
  with self.assertRaises(m.ReleaseHold):m.require_retained_hto_opponents(after,before)
  for key,value in (("reviewedGameIds",[3369564,9999999]),
                    ("earlierHtoLabel",None),("sourceHTOGames",3)):
   forged=deepcopy(after)
   forged["teams"][0][key]=value
   with self.subTest(key=key),self.assertRaises(m.ReleaseHold):
    m.require_retained_hto_opponents(before,forged)

 def test_archived_canonical_source_identity_cannot_be_reassigned(self):
  prior,standings=payload()
  later=deepcopy(prior)
  next(x for x in later["teams"] if x["name"]=="Sugo Sundays")["canonicalName"]="Maplewolves"
  with self.assertRaisesRegex(m.ReleaseHold,"VERIFIED_OPPONENT_IDENTITY_SCOPE_REGRESSED"):
   m.require_retained_hto_opponents(prior,later)
if __name__=="__main__":unittest.main(verbosity=2)
