"""Verify the site as GitHub Pages packages it, using regular-file paths and bytes."""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import tarfile


def file_hashes(archive):
    files = {}
    with tarfile.open(archive, "r|*") as package:
        for member in package:
            path = PurePosixPath(member.name)
            if path.is_absolute() or ".." in path.parts:
                raise ValueError(f"Invalid archive path: {path!s}")
            if member.isdir():
                continue
            name = path.as_posix()
            if not member.isfile() or name in files or "\n" in name or "\r" in name:
                raise ValueError(f"Unexpected archive entry: {name!r}")
            with package.extractfile(member) as source:
                files[name] = hashlib.file_digest(source, "sha256").hexdigest()
    if not files:
        raise ValueError("The site contains no files.")
    return files


def manifest_digest(files):
    records = "".join(f"{digest}  {name}\n" for name, digest in sorted(files.items()))
    return hashlib.sha256(records.encode("utf-8")).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    baseline = parser.add_mutually_exclusive_group(required=True)
    baseline.add_argument("--reference", type=Path, help="Archive built by the branch publisher recipe")
    baseline.add_argument("--digest", help="Accepted production file manifest fingerprint")
    args = parser.parse_args()
    actual = file_hashes(args.archive)
    digest = manifest_digest(actual)
    print(f"Built {len(actual)} regular files. Manifest SHA-256 {digest}")
    if args.digest:
        if digest != args.digest:
            raise SystemExit(f"Expected published manifest SHA-256 {args.digest}")
        print("All paths and bytes match the accepted production manifest.")
        return

    expected = file_hashes(args.reference)
    differences = {
        "missing": expected.keys() - actual.keys(),
        "additional": actual.keys() - expected.keys(),
        "changed": {name for name in expected.keys() & actual.keys() if actual[name] != expected[name]},
    }
    for kind, names in differences.items():
        print(f"{kind}: {len(names)}")
        for name in sorted(names)[:25]:
            print(f"  {name!r}")
    if any(differences.values()):
        raise SystemExit("The production build differs from the branch publisher recipe.")
    print("All candidate paths and bytes match the branch publisher recipe.")


if __name__ == "__main__":
    main()
