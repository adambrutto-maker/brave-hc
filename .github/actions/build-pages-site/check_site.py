"""Check the staged release boundary and its rendered Pages output."""
from argparse import ArgumentParser
from filecmp import cmp
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit


def check_links(root):
    for path in root.rglob("*"):
        if path.is_symlink() and not path.resolve(strict=True).is_relative_to(root):
            raise ValueError(f"Link leaves staged site: {path.relative_to(root)}")


class PageMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = set()

    def handle_starttag(self, tag, attrs):
        if tag == "link":
            values = dict(attrs)
            self.links.add((values.get("rel"), values.get("href")))


def check_rendered(source, site, revision, base_url):
    check_links(site)
    editorial = "docs/editorial/native_hto/2026-27/next_five_styled/"
    required = (
        "index.html",
        "widgets/leagueos-team-os-demo.html",
        "assets/css/style.css",
        editorial + "index.html",
    )
    for route in required:
        path = site / route
        if not path.is_file() or path.stat().st_size == 0:
            raise ValueError(f"Missing or empty public route: {route}")

    metadata = PageMetadata()
    metadata.feed((site / editorial / "index.html").read_text(encoding="utf-8"))
    base = base_url.rstrip("/")
    expected_links = {
        ("canonical", f"{base}/{editorial}"),
        ("stylesheet", f"{urlsplit(base).path}/assets/css/style.css?v={revision}"),
    }
    if not expected_links.issubset(metadata.links):
        raise ValueError("Rendered site address, stylesheet path or release revision differs")

    feeds = sorted((source / "widgets").rglob("*.json"))
    if not feeds:
        raise ValueError("Staged release has no public widget JSON files")
    for path in feeds:
        relative = path.relative_to(source)
        if not (site / relative).is_file() or not cmp(path, site / relative, shallow=False):
            raise ValueError(f"Rendered widget data differs from release: {relative}")
    print(f"Verified {len(required)} routes and {len(feeds)} public widget JSON files.")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("site", type=Path, nargs="?")
    parser.add_argument("--revision")
    parser.add_argument("--base-url")
    args = parser.parse_args()
    source = args.source.resolve(strict=True)
    if args.site:
        if not args.revision or not args.base_url:
            parser.error("Rendered site checks require --revision and --base-url")
        check_rendered(source, args.site.resolve(strict=True), args.revision, args.base_url)
    else:
        check_links(source)
