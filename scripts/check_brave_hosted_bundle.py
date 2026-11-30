"""Read-only published Pages parity check; only compare admitted public feeds."""
import argparse
import json
import sys
import time
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError,URLError
from urllib.parse import urlparse
ROOT=Path(__file__).resolve().parents[1]
BASE="https://adambrutto-maker.github.io/brave-hc/"
FILES=("widgets/player-actuals-hourly.json","widgets/player-form-appearances-v364.json",
       "widgets/player-form-cross-season-v367.json","widgets/hockeyos-team-dispersion-v365.json",
       "widgets/history-records.json","widgets/player-record-book.json")
def check():
    mismatches=[]
    unavailable=[]
    for path in FILES:
        try:
            expected=json.loads((ROOT/path).read_text(encoding="utf-8"))
            url=BASE+path+"?readback="+str(time.time_ns())
            with urlopen(Request(url,headers={"Cache-Control":"no-cache","User-Agent":"BraveHC-Pages-Integrity/1.0"}),timeout=15) as response:
                if urlparse(response.geturl()).hostname!="adambrutto-maker.github.io":
                    raise ValueError("unexpected Pages host")
                actual=json.load(response)
            if actual!=expected:mismatches.append({"path":path,"reason":"PUBLISHED_CONTENT_MISMATCH"})
        except HTTPError as e:
            if e.code==404:
                mismatches.append({"path":path,"reason":"PUBLISHED_FILE_MISSING"})
            else:
                unavailable.append({"path":path,"reason":"HTTP_"+str(e.code)})
        except (OSError,URLError,ValueError) as e:
            unavailable.append({"path":path,"reason":str(e)})
    return mismatches,unavailable

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--attempts",type=int,default=1,choices=range(1,6))
    a=p.parse_args()
    for i in range(a.attempts):
        mismatches,unavailable=check()
        if not mismatches and not unavailable:break
        if i+1<a.attempts:time.sleep(10)
    status="PAGES_READBACK_UNAVAILABLE" if unavailable else "PAGES_CONTENT_MISMATCH" if mismatches else "VERIFIED_HOSTED_BUNDLE"
    print(json.dumps({"status":status,"checkedFiles":len(FILES),
                      "mismatches":mismatches,"unavailable":unavailable},indent=2))
    sys.exit(3 if unavailable else 2 if mismatches else 0)
