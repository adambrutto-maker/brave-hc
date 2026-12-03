"""LeagueOS V23: post-settlement source guard tests (never network)."""
from __future__ import annotations
import importlib.util,sys,unittest,io,json
from contextlib import redirect_stdout
from pathlib import Path
from hashlib import sha256
from tempfile import TemporaryDirectory
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from collect_leagueos_settled_delta_v23 import day_check,main,SCHEMA,REG
from collect_leagueos_settled_delta_v23 import need
EXAMPLE={"league_id":568,"game_id":128222,"date":"2026-11-17","time":"20:00",
  "home_team_id":13667,"away_team_id":13623,"home":"Shockers","away":"Rebels"}
def leaf_good(f,side):
 if side=="home":return {"side":"home","status":"SOURCE_RESULT_PRESENT","teamId":f["home_team_id"],
  "goals":4,"against":3,"source":"https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=568&teamid=13667&page_type=Adult",
  "sha256":"a"*64}
 return {"side":"away","status":"SOURCE_RESULT_PRESENT","teamId":f["away_team_id"],
  "goals":3,"against":4,"source":"https://leagues.sportsvillage.ca/TeamInfo.aspx?leagueid=568&teamid=13623&page_type=Adult",
  "sha256":"b"*64}
class TestDailySettlement(unittest.TestCase):
 def test_two_confirmations_required(self):
  with patch("collect_leagueos_settled_delta_v23.leaf",side_effect=leaf_good):
   c=day_check(EXAMPLE)
  self.assertEqual(c["state"],"VERIFIED")
  self.assertEqual(c["evidence"]["recipientCoverage"],"RECIPROCAL_TEAM_SCHEDULES_VERIFIED")
  self.assertEqual(c["evidence"]["homeGoals"],4)
  self.assertEqual(c["evidence"]["awayGoals"],3)
  self.assertEqual(c["evidence"]["sourceURLs"][0].startswith("https://"),True)
 def test_one_sided_source_is_held(self):
  def missing(f,side):
   if side=="away":return {"side":"away","status":"MISSING_OR_AMBIGUOUS_SCHEDULE"}
   return leaf_good(f,side)
  with patch("collect_leagueos_settled_delta_v23.leaf",side_effect=missing):
   c=day_check(EXAMPLE)
  self.assertEqual(c["state"],"HOLD")
  self.assertIn("MISSING_OR_AMBIGUOUS_SCHEDULE",c["reasons"])
 def test_zero_zero_is_not_a_final_score(self):
  def zero(f,side):
   d=leaf_good(f,side)
   d.update({"goals":0,"against":0,"status":"UNSETTLED_ZERO_ZERO"})
   return d
  with patch("collect_leagueos_settled_delta_v23.leaf",side_effect=zero):
   c=day_check(EXAMPLE)
  self.assertEqual(c["state"],"HOLD")
 def test_conflicting_reciprocal_goal_totals_are_held(self):
  def wrong(f,side):
   d=leaf_good(f,side)
   if side=="away":d["against"]=5
   return d
  with patch("collect_leagueos_settled_delta_v23.leaf",side_effect=wrong):
   c=day_check(EXAMPLE)
  self.assertEqual(c["state"],"HOLD")
  self.assertIn("RECIPROCAL_GOAL_CONFLICT",c["reasons"])
 def test_remote_errors_cannot_publish(self):
  with patch("collect_leagueos_settled_delta_v23.leaf",side_effect=ConnectionError("HTTP 503")):
   c=day_check(EXAMPLE)
  self.assertEqual(c["state"],"HOLD")
 def test_changed_accepted_score_is_detected_even_when_another_game_is_held(self):
  # The immutable registry starts with eight fixtures on Nov 17 and another
  # full date on Nov 18. A Nov 17 hold must not hide a disputed accepted score.
  observed_away_goals=3
  accepted={"leagueId":568,"gameId":127990,"date":"2026-11-17",
    "homeTeamId":13687,"awayTeamId":13723,"homeGoals":4,"awayGoals":2}
  def observe(f):
   if f["game_id"]==127991:
    return {"fixture":f,"state":"HOLD","reasons":["UNSETTLED_ZERO_ZERO"]}
   return {"fixture":f,"state":"VERIFIED","evidence":{
    "leagueId":f["league_id"],"gameId":f["game_id"],"date":f["date"],
    "homeTeamId":f["home_team_id"],"awayTeamId":f["away_team_id"],
    "homeGoals":4,"awayGoals":observed_away_goals}}
  with TemporaryDirectory() as temp:
   output=Path(temp)/"settled.json"
   prior=json.dumps({"schema":SCHEMA,"status":"RECIPROCAL_SETTLED_GAMES_ONLY",
    "officialRecordsEdited":False,"baseFixtureSha256":sha256(REG.read_bytes()).hexdigest(),
    "games":[accepted]}).encode("utf8")
   output.write_bytes(prior)
   discovery={"teamDirectory":[],"candidates":[],"lastMaterialChangeToronto":"2026-11-19"}
   with patch("collect_leagueos_settled_delta_v23.OUT",output), \
     patch("collect_leagueos_settled_delta_v23.load_discovery",return_value=discovery), \
     patch("collect_leagueos_settled_delta_v23.day_check",side_effect=observe), \
     patch.object(sys,"argv",["collect","--asof","2026-11-19"]),redirect_stdout(io.StringIO()):
    with self.assertRaisesRegex(ValueError,r"Previously verified score changed: \(568, 127990\)"):
     main()
    self.assertEqual(output.read_bytes(),prior)
    # Once both sources agree with the accepted score, only the complete date advances.
    observed_away_goals=2
    main()
   games=json.loads(output.read_bytes())["games"]
   self.assertEqual([g for g in games if g["date"]=="2026-11-17"],[accepted])
   next_day={g["game_id"] for g in json.loads(REG.read_bytes())["fixtures"]
    if g["date"]=="2026-11-18" and g["status"]=="FUTURE_RECIPROCAL_FIXTURE"}
   self.assertTrue(next_day)
   self.assertEqual({g["gameId"] for g in games if g["date"]=="2026-11-18"},next_day)
 def test_hold_receipt_identifies_unresolved_games_while_another_date_advances(self):
  def observe(fixture,side):
   game=fixture["game_id"]
   if game==127991:
    return {"status":"UNSETTLED_ZERO_ZERO"}  # Both sources report the same hold.
   if game==128001 and side=="away":
    return {"status":"GAME_ID_MISSING_OR_AMBIGUOUS"}
   if game==128002:
    raise ConnectionError("internal-test-endpoint")
   return leaf_good(fixture,side)

  # The frozen registry has eight Tuesday games and ten Wednesday games.
  details=[{"date":"2026-11-17","dueFixtures":8,"individuallyVerifiedFixtures":5,
   "unresolvedFixtures":[
    {"leagueId":568,"gameId":127991,"reasons":["UNSETTLED_ZERO_ZERO"]},
    {"leagueId":568,"gameId":128001,"reasons":["GAME_ID_MISSING_OR_AMBIGUOUS"]},
    {"leagueId":568,"gameId":128002,"reasons":["SOURCE_READ_OR_PARSE_ERROR"]}]}]
  wednesday_ids=list(range(128039,128049))
  discovery={"teamDirectory":[],"candidates":[],"lastMaterialChangeToronto":"2026-11-19"}
  with TemporaryDirectory() as temp:
   output=Path(temp)/"settled.json"
   with patch("collect_leagueos_settled_delta_v23.OUT",output), \
     patch("collect_leagueos_settled_delta_v23.load_discovery",return_value=discovery), \
     patch("collect_leagueos_settled_delta_v23.leaf",side_effect=observe) as sources, \
     patch.object(sys,"argv",["collect","--asof","2026-11-19"]):
    with redirect_stdout(io.StringIO()) as changed:
     main()
    receipt=json.loads(changed.getvalue())
    self.assertEqual(receipt["heldDateDetails"],details)
    self.assertEqual(receipt["newGameIds"],wednesday_ids)
    self.assertNotIn("internal-test-endpoint",changed.getvalue())
    saved=output.read_bytes()
    ledger=json.loads(saved)
    self.assertEqual([g["gameId"] for g in ledger["games"]],wednesday_ids)
    self.assertNotIn("heldDateDetails",ledger)

    with redirect_stdout(io.StringIO()) as waiting:
     main()
    retried=json.loads(waiting.getvalue())
    self.assertEqual(retried["state"],"WAITING_FOR_NEW_SETTLED_SOURCE")
    self.assertEqual(retried["heldDateDetails"],details)
    self.assertEqual(retried["verifiedNewGameCount"],0)
    self.assertNotIn("internal-test-endpoint",waiting.getvalue())
    self.assertEqual(output.read_bytes(),saved)

    sources.side_effect=leaf_good
    with redirect_stdout(io.StringIO()) as recovered:
     main()
    complete=json.loads(recovered.getvalue())
    self.assertEqual(complete["heldDateDetails"],[])
    self.assertEqual(complete["verifiedNewGameCount"],8)
    self.assertEqual(len(json.loads(output.read_bytes())["games"]),18)

 def test_before_season_future_games_daily_gate_is_a_noop(self):
  self.assertTrue(REG.exists())
  with patch.object(sys,"argv",["collect","--asof","2026-09-01","--max-workers","4"]):
   with redirect_stdout(io.StringIO()) as out:
    main()
  result=json.loads(out.getvalue())
  self.assertEqual(result["state"],"NO_DUE_FIXTURES")
  self.assertEqual(result["heldDateDetails"],[])
  self.assertEqual(result["verifiedNewGameCount"],0)
  self.assertFalse(result["publishedFileChanged"])
if __name__=="__main__":unittest.main()
