"""Read-only wait for the just-uploaded artifact of this Actions run."""
import json,os,time
from urllib.request import Request,urlopen
from urllib.parse import quote
from urllib.error import HTTPError
def visible(artifacts):
    matched=[a for a in artifacts if a.get("name")=="github-pages"]
    if len(matched)>1:raise ValueError("Ambiguous Pages artifacts in this run")
    if not matched:return False
    if matched[0].get("expired") is not False:raise ValueError("Pages artifact expired or expiry unknown")
    return isinstance(matched[0].get("id"),int) and matched[0]["id"]>0
def wait(fetch,sleep=time.sleep,attempts=6):
    for i in range(attempts):
        result=fetch()
        if visible(result["artifacts"]):
            return i+1
        if i+1<attempts:sleep(3)
    raise RuntimeError("Pages artifact not visible within bounded wait")
def main():
    repo=os.environ["GITHUB_REPOSITORY"];run=os.environ["GITHUB_RUN_ID"]
    token=os.environ["GH_TOKEN"]
    if not run.isdigit() or len(repo.split("/"))!=2 or not token:raise ValueError("Missing run identity")
    url="https://api.github.com/repos/"+quote(repo,safe="/")+"/actions/runs/"+run+"/artifacts?name=github-pages&per_page=100"
    def fetch():
        request=Request(url,headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","User-Agent":"BraveHC-Pages-visibility"})
        with urlopen(request,timeout=10) as response:
            return json.load(response)
    print("Pages artifact visible after",wait(fetch),"check(s)")
if __name__=="__main__":main()
