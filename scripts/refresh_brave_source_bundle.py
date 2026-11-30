"""Refresh the coupled public HTO source bundle in a disposable/CI checkout.

No git push, HTO edits, award decisions, workbook edits, or private data access.
A nonzero exit means the caller must not publish any part of this batch.
"""
from __future__ import annotations
import argparse
import datetime as dt
import json
import subprocess
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
W=ROOT/"widgets"
BUILD=ROOT/"build/record-refresh"
ACTUAL=W/"player-actuals-hourly.json"
APPEAR=W/"player-form-appearances-v364.json"
CROSS=W/"player-form-cross-season-v367.json"
DISP=W/"hockeyos-team-dispersion-v365.json"
LIVE=ROOT/"docs/hto-highlights-rollout/game-audit-evidence/live_boxscores.json"
INDEX=ROOT/"docs/hto-highlights-rollout/261020_Historical_Boxscore_Index.json"
MAX_RECHECK_AGE=dt.timedelta(days=6)  # refresh actual source evidence before 7-day trend gate

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

def save(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")

def require(ok,reason):
    if not ok:raise ValueError(reason)

def stamp(value):
    t=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
    require(t.tzinfo is not None,"SOURCE_TIMESTAMP_MISSING_ZONE")
    return t

def recertified_actuals(actual,receipt,boxscore_time,now):
    """Only advance unchanged source freshness after a successful native parity read."""
    checked=stamp(receipt["checkedAtUTC"])
    prior=stamp(actual["asOf"])
    box=stamp(boxscore_time)
    require(receipt["status"] in ("NEW_VERIFIED","UPDATED_VERIFIED","UNCHANGED_VERIFIED"),
            "ACTUALS_RECEIPT_NOT_VERIFIED")
    require(receipt.get("checkOnly") is False and receipt.get("source")=="HTO_PUBLIC_STATS_AND_FINAL_SCORES",
            "ACTUALS_RECEIPT_NOT_AUTHORITATIVE")
    require(all(receipt[k]==actual[k] for k in ("teamGP","teamGF","teamGA"))
            and receipt["players"]==actual["playerCount"],"ACTUALS_RECEIPT_PARITY")
    require(checked>=prior and checked>=box and checked<=now+dt.timedelta(minutes=5),
            "ACTUALS_READBACK_CHRONOLOGY")
    if receipt["status"]!="UNCHANGED_VERIFIED":
        require(checked==prior and receipt["outputChanged"] is True,"CHANGED_ACTUALS_RECEIPT_PARITY")
        return actual
    require(receipt["outputChanged"] is False,"UNCHANGED_ACTUALS_RECEIPT_PARITY")
    if box>prior or now-prior>=MAX_RECHECK_AGE:
        return {**actual,"asOf":receipt["checkedAtUTC"]}
    return actual

def run_command(*args):
    subprocess.run(args,cwd=ROOT,check=True)

def verify():
    """Run existing builders in read-only mode against the same source checkout."""
    run_command(sys.executable,"scripts/build_hto_verified_player_appearances_v366.py","--check")
    run_command(sys.executable,"scripts/build_hto_cross_season_appearances_v367.py","--check")
    run_command("node","scripts/hockeyos-dispersion-v365.cjs","--check")

def summary():
    a,forms,cross,disp=map(load,(ACTUAL,APPEAR,CROSS,DISP))
    coverage=forms["coverage"]
    require(a["status"]=="VERIFIED_HTO_CURRENT" and forms["status"]=="VERIFIED_COMPLETE_PLAYER_APPEARANCES"
            and cross["status"]=="VERIFIED_SEASON_SCOPED_CROSS_SEASON_APPEARANCES","BUNDLE_SOURCE_STATUS")
    require(a["season"]==forms["season"]==cross["season"],"BUNDLE_SEASON_MISMATCH")
    require(a["asOf"]==forms["asOf"]==cross["asOf"]==cross["currentSource"]["asOf"],"BUNDLE_SOURCE_TIME_MISMATCH")
    require(a["teamGP"]==coverage["officialTeamGames"]==len(coverage["verifiedGameIds"])
            and len(set(coverage["verifiedGameIds"]))==a["teamGP"],"BUNDLE_GAME_COUNT_MISMATCH")
    require(a["playerCount"]==coverage["reconciledSkaters"]==len(forms["players"])
            and sum(p["gp"] for p in a["players"])==coverage["verifiedSkaterAppearances"],"BUNDLE_PLAYER_GP_MISMATCH")
    require(coverage["seasonTotals"]=={k:sum(p[k] for p in a["players"]) for k in ("gp","g","a","pts")},
            "BUNDLE_SCORING_TOTAL_MISMATCH")
    independent={}
    try:
        awards=load(W/"awards-participants.json")
        if awards.get("season")!=a["season"] or awards.get("officialTeamGames")!=a["teamGP"]:
            independent["awardsParticipants"]={"status":"HOLD_SOURCE_GAMES_DIFFER",
                "awardGames":awards.get("officialTeamGames"),"officialGames":a["teamGP"]}
        else:
            independent["awardsParticipants"]={"status":"GAME_COUNT_MATCH_ONLY_NOT_AWARD_CERTIFICATION"}
    except (OSError,ValueError,TypeError,AttributeError):
        independent["awardsParticipants"]={"status":"HOLD_SOURCE_UNAVAILABLE"}
    independent["projection"]={"status":disp["current"]["status"],"reason":disp["current"].get("reason")}
    return {"status":"VERIFIED_HTO_BUNDLE","season":a["season"],"sourceAsOf":a["asOf"],
        "games":a["teamGP"],"skaters":a["playerCount"],"appearances":coverage["verifiedSkaterAppearances"],
        "goals":a["teamGF"],"goalsAgainst":a["teamGA"],"points":a["teamPlayerPoints"],
        "historicalRecords":load(W/"history-records.json")["entryCount"],
        "independentGates":independent,"nativeHTOWrites":0,"workbookWrites":0,"awardDecisions":0}

def refresh():
    run_command(sys.executable,"scripts/refresh_record_sources.py")
    receipt=BUILD/"actuals-receipt.json"
    run_command(sys.executable,"scripts/refresh_verified_hto_player_actuals_hourly.py",
                "--output",str(ACTUAL),"--receipt",str(receipt))
    old=load(ACTUAL)
    a=recertified_actuals(old,load(receipt),load(LIVE)["capturedAt"],dt.datetime.now(dt.timezone.utc))
    if a!=old:save(ACTUAL,a)
    run_command(sys.executable,"scripts/build_hto_verified_player_appearances_v366.py","--write")
    run_command(sys.executable,"scripts/build_hto_cross_season_appearances_v367.py","--write")
    run_command("node","scripts/hockeyos-dispersion-v365.cjs","--write")
    verify()
    result=summary()
    record_receipt=load(BUILD/"receipt.json")
    require(record_receipt["completedGamesChecked"]==result["games"] and
            record_receipt["publishedRecords"]==result["historicalRecords"],
            "RECORD_RECEIPT_BUNDLE_PARITY")
    return result

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--check",action="store_true",help="offline read-only bundle verification")
    p.add_argument("--receipt",type=Path,default=BUILD/"bundle-receipt.json")
    args=p.parse_args()
    try:
        if args.check:
            verify()
            result=summary()
        else:
            result=refresh()
        result["checkedAt"]=dt.datetime.now(dt.timezone.utc).isoformat()
        save(args.receipt,result)
        print(json.dumps(result,indent=2))
        return 0
    except (ValueError,KeyError,TypeError,OSError,subprocess.CalledProcessError) as e:
        result={"status":"HOLD_DO_NOT_PUBLISH","reason":str(e),"nativeHTOWrites":0,"workbookWrites":0}
        save(args.receipt,result)
        print(json.dumps(result),file=sys.stderr)
        return 2

if __name__=="__main__":sys.exit(main())
