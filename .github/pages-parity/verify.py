"""Compare a packaged frozen Jekyll build with the accepted Pages file manifest."""
import argparse
import hashlib
import tarfile
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath

REVISION = "ef82666a9dc6e498c838cfd2ff39f8aba2a35e62"
REFERENCE_SHA256 = "047746991b32fe458d06e1a964a688d89013c1718fb495566767f3221509dc09"
FILE_COUNT = 1391
BASE_URL = "https://adambrutto-maker.github.io/brave-hc/"


class PageLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = set()

    def handle_starttag(self, tag, attrs):
        if tag == "link":
            values = dict(attrs)
            self.links.add((values.get("rel"), values.get("href")))


def manifest_bytes(files):
    return "".join(f"{digest}  {path}\n" for path, digest in sorted(files.items())).encode("utf-8")


def load_reference(reference):
    data = reference.read_bytes()
    if hashlib.sha256(data).hexdigest() != REFERENCE_SHA256:
        raise ValueError("Reference manifest fingerprint differs from the accepted production artifact.")
    expected = {}
    for line in data.decode("utf-8").splitlines():
        digest, path = line.split("  ", 1)
        expected[path] = digest
    if len(expected) != FILE_COUNT or data != manifest_bytes(expected):
        raise ValueError("Reference is incomplete or not in canonical path order.")
    return expected


def inspect_archive(archive):
    files = {}
    links = PageLinks()
    with tarfile.open(archive, "r|*") as source:
        for member in source:
            path = PurePosixPath(member.name)
            if path.is_absolute() or ".." in path.parts:
                raise ValueError(f"Unexpected archive path: {member.name!r}")
            if member.isdir():
                continue
            name = path.as_posix()
            if not member.isfile() or name in files or "\n" in name or "\r" in name:
                raise ValueError(f"Unexpected or duplicate archive member: {name!r}")
            with source.extractfile(member) as stream:
                if name == "AGENTS.html":
                    contents = stream.read()
                    files[name] = hashlib.sha256(contents).hexdigest()
                    links.feed(contents.decode("utf-8"))
                else:
                    files[name] = hashlib.file_digest(stream, "sha256").hexdigest()
    return files, links.links


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("archive", type=Path)
    parser.add_argument("actual_manifest", type=Path)
    args = parser.parse_args()
    expected = load_reference(args.reference)
    actual, links = inspect_archive(args.archive)
    data = manifest_bytes(actual)
    args.actual_manifest.write_bytes(data)
    fingerprint = hashlib.sha256(data).hexdigest()
    print(f"Packaged regular files: {len(actual)}. Manifest SHA-256: {fingerprint}")
    mismatches = {
        "missing": sorted(expected.keys() - actual.keys()),
        "additional": sorted(actual.keys() - expected.keys()),
        "changed": sorted(path for path in expected.keys() & actual.keys() if expected[path] != actual[path]),
    }
    for label, paths in mismatches.items():
        print(f"{label}: {len(paths)}")
        for path in paths[:25]:
            print(f"  {path!r}  expected={expected.get(path, '-')}  actual={actual.get(path, '-')}")
    metadata_ok = {
        ("canonical", BASE_URL + "AGENTS.html"),
        ("stylesheet", "/brave-hc/assets/css/style.css?v=" + REVISION),
    }.issubset(links)
    print(f"Generated canonical URL, stylesheet base path, and build revision match production: {metadata_ok}")
    if any(mismatches.values()) or not metadata_ok or fingerprint != REFERENCE_SHA256:
        raise SystemExit("Frozen rebuild differs from the accepted legacy site.")
    print(f"All {FILE_COUNT} files match the published artifact.")


if __name__ == "__main__":
    main()
