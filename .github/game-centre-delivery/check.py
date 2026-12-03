"""Verify the two Game Centre feeds at their public URLs against the current main branch."""
import argparse
import base64
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

REPO = "adambrutto-maker/brave-hc"
SITE = "https://adambrutto-maker.github.io/brave-hc/"
FEEDS = ("widgets/svhl-upcoming.json", "widgets/goalie-assignments.json")
PUBLISHERS = {
    ".github/workflows/pages.yml",
    ".github/workflows/brave-record-source-refresh.yml",
    "dynamic/pages/pages-build-deployment",
}


def api(endpoint):
    command = ["gh", "api", "/repos/" + REPO + "/" + endpoint]
    result = subprocess.run(command, capture_output=True, timeout=15, check=True)
    return json.loads(result.stdout)


def main_sha():
    sha = api("git/ref/heads/main")["object"]["sha"]
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("Invalid main revision")
    return sha


@lru_cache(maxsize=8)
def expected_at(sha):
    digests = []
    for path in FEEDS:
        item = api("contents/" + path + "?ref=" + sha)
        if item["path"] != path or item["type"] != "file" or item["encoding"] != "base64":
            raise ValueError("Unavailable repository bytes for " + path)
        raw = base64.b64decode("".join(item["content"].split()), validate=True)
        if len(raw) != item["size"]:
            raise ValueError("Incomplete repository file: " + path)
        json.loads(raw)
        digests.append(hashlib.sha256(raw).hexdigest())
    return tuple(digests)


def hosted_digest(path):
    url = SITE + path
    request = Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "BraveHC-GameCentre-Readback"})
    try:
        with urlopen(request, timeout=10) as response:
            if response.geturl() != url or response.status != 200:
                raise ValueError("Unexpected Pages response for " + path)
            return hashlib.sha256(response.read()).hexdigest()
    except HTTPError as error:
        if error.code == 404 and error.geturl() == url:
            return "missing"
        raise


@dataclass(frozen=True)
class Observation:
    revision: str
    expected: tuple
    mismatches: tuple

    @property
    def matches(self):
        return not self.mismatches


def observe():
    revision = main_sha()
    expected = expected_at(revision)
    mismatches = tuple(path for path, digest in zip(FEEDS, expected) if hosted_digest(path) != digest)
    latest = main_sha()
    if revision != latest and expected_at(latest) != expected:
        print("A feed changed on main during readback. Checking again.", flush=True)
        return None
    result = Observation(latest, expected, mismatches)
    print(json.dumps({"main": latest, "checked": FEEDS, "mismatches": mismatches}), flush=True)
    return result


def expired_queue_entry(run):
    # GitHub limits a workflow run to 35 days including waits (docs.github.com/en/actions/reference/limits).
    # An orphaned first-attempt queue row can outlive this limit. Never discard an actual job.
    if run["status"] != "queued" or run["run_attempt"] != 1:
        return False
    cutoff = datetime.now(timezone.utc) - timedelta(days=35)
    stamps = [datetime.fromisoformat(run[k].replace("Z", "+00:00")) for k in ("created_at", "updated_at")]
    if max(stamps) >= cutoff:
        return False
    jobs = api(f"actions/runs/{run['id']}/jobs?per_page=1")
    return jobs["total_count"] == 0 and jobs["jobs"] == []


def active_publishers():
    active = set()
    for status in ("queued", "in_progress", "waiting", "pending", "requested"):
        result = api("actions/runs?branch=main&per_page=100&status=" + status)
        runs = result["workflow_runs"]
        if result["total_count"] != len(runs):
            raise ValueError("Cannot rule out another publisher; Actions list was incomplete")
        for run in runs:
            if run["path"] in PUBLISHERS or run["name"] == "pages build and deployment":
                if not expired_queue_entry(run):
                    active.add(run["id"])
    return sorted(active)


def try_read(reader):
    try:
        return reader()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        print("Read unavailable:", error, flush=True)
        return None


def wait_for_result(seconds, *, decision=False):
    """Accept a fresh matching read only after pending publishers finish."""
    deadline = time.monotonic() + seconds
    previous_drift = None
    while time.monotonic() < deadline:
        current = try_read(observe)
        drift = (current.expected, current.mismatches) if current and not current.matches else None
        if current and (current.matches or (decision and previous_drift == drift)):
            active = try_read(active_publishers)
            if active == []:
                # An old in-flight release may have just overwritten a correct first read.
                confirmation = try_read(observe)
                if confirmation and confirmation.matches:
                    return confirmation
                if decision and drift and confirmation and (confirmation.expected, confirmation.mismatches) == drift:
                    return confirmation
            elif active:
                print("Awaiting existing publication run(s):", active, flush=True)
        previous_drift = drift
        remaining = deadline - time.monotonic()
        if remaining > 0:
            time.sleep(min(20, remaining))
    raise RuntimeError("Game Centre feed delivery was not confirmed before timeout")


def recover():
    current = wait_for_result(210, decision=True)
    if current.matches:
        return
    print("Confirmed public drift without an active publisher. Requesting pages.yml on main.", flush=True)
    # A failed/uncertain dispatch is never retried in this run.
    subprocess.run(["gh", "workflow", "run", "pages.yml", "--repo", REPO, "--ref", "main"],
                   timeout=20, check=True)
    wait_for_result(300)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("inspect", "recover", "verify"))
    mode = parser.parse_args().mode
    if mode == "recover":
        recover()
    elif mode == "verify":
        wait_for_result(180)
    else:
        result = wait_for_result(240, decision=True)
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            print("repair=" + str(not result.matches).lower(), file=output)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, KeyError, subprocess.SubprocessError) as error:
        print("Game Centre delivery check failed:", error, file=sys.stderr)
        sys.exit(1)
