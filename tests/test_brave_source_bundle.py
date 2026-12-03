"""Offline tests of the atomic public-source bundle freshness contract."""
import copy
import datetime as dt
import json
import sys
import unittest
from unittest.mock import patch
from urllib.error import HTTPError,URLError
import io
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import refresh_brave_source_bundle as b

class BundleFreshness(unittest.TestCase):
    def setUp(self):
        self.actual={"teamGP":10,"teamGF":26,"teamGA":48,"playerCount":23,
                     "asOf":"2026-11-30T14:00:00Z"}
        self.receipt={"status":"UNCHANGED_VERIFIED","checkedAtUTC":"2026-11-30T15:00:00Z",
                      "source":"HTO_PUBLIC_STATS_AND_FINAL_SCORES","checkOnly":False,
                      "teamGP":10,"teamGF":26,"teamGA":48,"players":23,"outputChanged":False}
        self.now=b.stamp("2026-11-30T15:01:00Z")

    def test_no_change_preserves_snapshot(self):
        self.assertEqual(b.recertified_actuals(self.actual,self.receipt,
            "2026-11-30T13:59:00Z",self.now),self.actual)

    def test_recapture_recertifies_only_verified_source(self):
        new=b.recertified_actuals(self.actual,self.receipt,"2026-11-30T14:30:00Z",self.now)
        self.assertEqual(new["asOf"],self.receipt["checkedAtUTC"])
        self.assertEqual({k:v for k,v in new.items() if k!="asOf"},
                         {k:v for k,v in self.actual.items() if k!="asOf"})
        self.assertNotEqual(new,self.actual)

    def test_bye_week_recapture(self):
        self.receipt["checkedAtUTC"]="2026-12-06T15:00:00Z"
        new=b.recertified_actuals(self.actual,self.receipt,"2026-11-30T13:59:00Z",
            b.stamp("2026-12-06T15:01:00Z"))
        self.assertEqual(new["asOf"],self.receipt["checkedAtUTC"])

    def test_invalid_receipts_hold(self):
        for field,value in [("teamGP",11),("teamGF",25),("teamGA",49),("players",24),
            ("status","HELD"),("checkOnly",True),("source","UNKNOWN"),("outputChanged",True),
            ("checkedAtUTC","2026-11-30T13:00:00Z"),("checkedAtUTC","2026-12-30T15:00:00Z")]:
            with self.subTest(field=field),self.assertRaises(ValueError):
                b.recertified_actuals(self.actual,{**self.receipt,field:value},
                    "2026-11-30T14:30:00Z",self.now)

    def test_next_game_requires_newly_read_verified_totals(self):
        newer={**self.actual,"teamGP":11,"teamGF":29,"teamGA":50,
               "asOf":self.receipt["checkedAtUTC"]}
        checked={**self.receipt,"status":"UPDATED_VERIFIED","teamGP":11,
                 "teamGF":29,"teamGA":50,"outputChanged":True}
        self.assertEqual(b.recertified_actuals(newer,checked,"2026-11-30T14:30:00Z",self.now),newer)
        with self.assertRaises(ValueError):
            b.recertified_actuals(self.actual,checked,"2026-11-30T14:30:00Z",self.now)

    def test_next_game_full_appearance_and_cross_season_replay(self):
        # Fictional extra game, copied in memory from a complete real boxscore.
        # Never written into source snapshots or published.
        import re
        import hashlib
        import build_hto_verified_player_appearances_v366 as v
        import build_hto_cross_season_appearances_v367 as c
        evidence=copy.deepcopy(b.load(b.LIVE))
        index=copy.deepcopy(b.load(b.INDEX))
        actual=copy.deepcopy(b.load(b.ACTUAL))
        career=b.load(c.CAREER)
        formats=b.load(c.FORMAT)
        previous=b.load(b.APPEAR)
        def scored_template(game):
            return any({"G","A","Pts","POS"}.issubset(set(t["rows"][0]["cells"]))
                       for t in game["tables"] if t.get("rows"))
        game=copy.deepcopy(next(g for g in reversed(evidence["games"]) if scored_template(g)))
        oldid=v.hto_id(game["url"],"boxscore")
        newid="999999991"
        self.assertNotIn(int(newid),previous["coverage"]["verifiedGameIds"])
        game["url"]=game["url"].replace("gameID="+oldid,"gameID="+newid)
        game["schedule"]["href"]=game["url"]
        original=game["schedule"]["text"]
        day=v.game_date(original)
        nextday=max(v.game_date(g["schedule"]["text"]) for g in evidence["games"])+dt.timedelta(days=7)
        text=re.sub(r"\b(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat),\s*\d{1,2}/\d{1,2}/\d{2}\b",
                    nextday.strftime("%a, %m/%d/%y"),original,count=1)
        self.assertNotEqual(text,original)
        game["schedule"]["text"]=text
        evidence["games"].append(game)
        index["seasons"][0]["boxscoreURLs"].append(game["url"])
        evidence["capturedAt"]=nextday.isoformat()+"T23:00:00Z"
        actual["asOf"]=nextday.isoformat()+"T23:05:00Z"
        actual["teamGP"]+=1
        table=next(t for t in game["tables"] if "POS" in t["rows"][0]["cells"])
        hdr=table["rows"][0]["cells"]
        names={x["name"]:x for x in actual["players"]}
        g=a=0; appearances=0
        for row in table["rows"][1:]:
            cells=dict(zip(hdr,row["cells"]))
            if cells["Name"]=="Team Stats":continue
            x=names[cells["Name"]]
            for k,field in (("gp","GP"),("g","G"),("a","A"),("pts","Pts")):
                x[k]+=int(cells[field])
            g+=int(cells["G"]);a+=int(cells["A"]);appearances+=1
        actual["teamGoals"]+=g;actual["teamGF"]+=g;actual["teamAssists"]+=a
        actual["teamPlayerPoints"]+=g+a
        score_rows=[int(line.split("\t")[-1]) for line in game["heading"].splitlines()
                    if re.fullmatch(r"[0-9]+(?:\t[0-9]+){3,5}",line)]
        self.assertEqual(len(score_rows),2)
        actual["teamGA"]+=sum(score_rows)-g
        rebuilt=v.build(evidence,index,actual,career)
        self.assertEqual(rebuilt["coverage"]["officialTeamGames"],previous["coverage"]["officialTeamGames"]+1)
        self.assertEqual(rebuilt["coverage"]["verifiedSkaterAppearances"],
                         previous["coverage"]["verifiedSkaterAppearances"]+appearances)
        self.assertEqual(rebuilt["coverage"]["seasonTotals"]["g"],actual["teamGF"])
        self.assertIn(int(newid),rebuilt["coverage"]["verifiedGameIds"])
        archive,digest=c.archived_games()
        digest[str(b.LIVE.relative_to(b.ROOT)).replace("\\","/")]=hashlib.sha256(
            json.dumps(evidence,sort_keys=True).encode()).hexdigest()
        timeline=c.build(rebuilt,index,career,formats,archive,digest,evidence)
        self.assertEqual(timeline["currentSource"]["verifiedGP"],rebuilt["coverage"]["verifiedSkaterAppearances"])
        self.assertEqual(timeline["currentSource"]["asOf"],actual["asOf"])
        self.assertIn(int(newid),timeline["currentSource"]["gameIds"])
        # A missing/duplicate game must hold the entire candidate instead of
        # silently publishing an incomplete last-N timeline.
        incomplete=copy.deepcopy(evidence);incomplete["games"].pop()
        with self.assertRaises(ValueError):v.build(incomplete,index,actual,career)
        duplicated=copy.deepcopy(evidence);duplicated["games"][-1]=duplicated["games"][-2]
        with self.assertRaises(ValueError):v.build(duplicated,index,actual,career)

    def test_checked_in_bundle_matches_authoritative_inputs(self):
        s=b.summary()
        self.assertEqual(s["status"],"VERIFIED_HTO_BUNDLE")
        self.assertEqual(s["games"],b.load(b.ACTUAL)["teamGP"])
        self.assertEqual(s["appearances"],sum(p["gp"] for p in b.load(b.ACTUAL)["players"]))
        self.assertEqual(s["awardDecisions"],0)

class HostedParity(unittest.TestCase):
    def test_hosted_success_drift_missing_and_unavailable(self):
        import check_brave_hosted_bundle as h
        sample=json.dumps({"test":"fixture"}).encode()
        class Response(io.BytesIO):
            def geturl(self):return h.BASE+"fixture.json"
        with patch.object(h,"FILES",("fixture.json",)),patch("pathlib.Path.read_text",return_value=sample.decode()):
            with patch.object(h,"urlopen",return_value=Response(sample)):
                self.assertEqual(h.check(),([],[]))
            with patch.object(h,"urlopen",return_value=Response(b'{"test":"stale"}')):
                drift,unavailable=h.check()
                self.assertEqual(drift[0]["reason"],"PUBLISHED_CONTENT_MISMATCH")
                self.assertEqual(unavailable,[])
            with patch.object(h,"urlopen",side_effect=HTTPError(h.BASE,404,"missing",None,None)):
                drift,unavailable=h.check()
                self.assertEqual(drift[0]["reason"],"PUBLISHED_FILE_MISSING")
                self.assertEqual(unavailable,[])
            with patch.object(h,"urlopen",side_effect=URLError("unavailable")):
                drift,unavailable=h.check()
                self.assertEqual(drift,[])
                self.assertEqual(len(unavailable),1)

class ReleaseWorkflowContract(unittest.TestCase):
    def test_rebuild_precedes_live_source_parity_tests_and_publication(self):
        workflow=(ROOT/".github/workflows/brave-record-source-refresh.yml").read_text(encoding="utf8")
        start=workflow.index("      - name: Reconcile coupled HTO sources in one staging checkout")
        end=workflow.index("      - name: Recalculate complete-ledger record candidates",start)
        block=workflow[start:end]
        self.assertLess(block.index("test_hourly_hto_player_actuals.py"),
                        block.index("python scripts/refresh_brave_source_bundle.py"))
        self.assertLess(block.index("python scripts/refresh_brave_source_bundle.py"),
                        block.index("test_brave_source_bundle.py"))
        self.assertLess(end,workflow.index("git push origin HEAD:main"))

    def test_deployment_privacy_tracked_bytes_and_live_readback(self):
        workflow=(ROOT/".github/workflows/brave-record-source-refresh.yml").read_text(encoding="utf8")
        deploy=workflow[workflow.index("  deploy:\n"):]
        order=["refresh_brave_source_bundle.py --check",
               "tests/test_lineup_availability_snapshot.cjs",
               "uses: ./.github/actions/build-pages-site",
               "actions/upload-pages-artifact@v4","actions/deploy-pages@v4",
               "check_brave_hosted_bundle.py --attempts 5"]
        positions=[deploy.index(item) for item in order]
        self.assertEqual(positions,sorted(positions))
        self.assertNotIn("path: '.'",deploy)
        self.assertIn("cancel-in-progress: false",deploy)

    def test_both_publishers_build_tracked_release_and_upload_rendered_output(self):
        action=(ROOT/".github/actions/build-pages-site/action.yml").read_text(encoding="utf8")
        self.assertIn('git -c core.autocrlf=false archive "$RELEASE_REVISION" | tar -x',action)
        self.assertIn('build_revision: ${{ inputs.revision }}',action)
        for name in ("pages.yml","brave-record-source-refresh.yml"):
            workflow=(ROOT/".github/workflows"/name).read_text(encoding="utf8")
            deploy=workflow[workflow.index("  deploy:\n"):]
            with self.subTest(workflow=name):
                self.assertIn("revision: ${{ steps.checkout.outputs.commit }}",deploy)
                self.assertIn("path: ${{ steps.site_build.outputs.site_path }}",deploy)
                steps=["tests/test_lineup_availability_snapshot.cjs",
                       "./.github/actions/build-pages-site","actions/upload-pages-artifact",
                       "scripts/wait_pages_artifact.py","./.github/actions/wait-pages-results",
                       "actions/deploy-pages"]
                positions=[deploy.index(step) for step in steps]
                self.assertEqual(positions,sorted(positions))

if __name__=="__main__":unittest.main()
