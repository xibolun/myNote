"""Validate the generated blog with only the Python standard library."""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree as ET

BASE = "https://xibolun.github.io/"
ROOT = Path(sys.argv[1]).resolve()
errors = []


def check(condition, message):
    if not condition:
        errors.append(message)


def local(link):
    path = ROOT / unquote(urlsplit(link).path).lstrip("/")
    return path / "index.html" if path.is_dir() else path


class Page(HTMLParser):
    def __init__(self, file):
        super().__init__()
        self.links = set()
        self.description = ""
        self.file = file
        self.feed(file.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta" and attrs.get("name") == "description":
            self.description = attrs.get("content", "").strip()
        if tag not in ("a", "img", "link", "script"):
            return
        link = attrs.get("href") or attrs.get("src")
        if not link:
            return
        url = urljoin(BASE + self.file.relative_to(ROOT).as_posix(), link)
        if url.startswith(BASE):
            target = local(url)
            self.links.add(target)
            check(target.is_file(), f"Broken link in {self.file.relative_to(ROOT)} to {link}")


def feed_links(file):
    items = ET.parse(file).findall("channel/item")
    links = [item.findtext("link") for item in items]
    check(all(item.findtext("title") and item.findtext("pubDate") for item in items),
          f"Missing RSS title or date in {file}")
    return links


pages = {p: Page(p) for p in ROOT.rglob("*.html")}
for file in ROOT.rglob("index.xml"):
    ET.parse(file)
ET.parse(ROOT / "sitemap.xml")
index = json.loads((ROOT / "index.json").read_text())
urls = [item["url"] for item in index]
posts = [BASE + url.lstrip("/") for url in urls if url.startswith("/post/")]
check(len(urls) == len(set(urls)), "Duplicate search URLs")
check(len(posts) >= 194, "Missing historical posts")
for item in index:
    path = local(item["url"])
    check(item["title"] and not item["date"].startswith("0001"), f"Invalid metadata in {path}")
    check(path in pages and pages[path].description, f"Missing page or description at {path}")
    section = item["url"].split("/")[1]
    check(path in pages[ROOT / section / "index.html"].links, f"Not listed in {section}: {path}")

for feed in ("index.xml", "post/index.xml"):
    check(feed_links(ROOT / feed) == posts, f"Unexpected articles in {feed}")
for old, new in (("tags/go", "tags/golang"), ("tags/prometheues", "tags/prometheus"),
                 ("categories/tools", "categories/tool"), ("posts", "post")):
    check(local("/" + new + "/") in pages[local("/" + old + "/")].links,
          f"Missing redirect for {old}")
    check(feed_links(ROOT / old / "index.xml") == feed_links(ROOT / new / "index.xml"),
          f"Missing archive feed for {old}")
for path in (ROOT / "topics").glob("*/index.html"):
    check('class="rows"' in path.read_text() and 'time datetime=' in path.read_text(),
          f"Empty topic {path}")

# Flag obvious accidental credential exports. Never log the matched text.
sensitive = re.compile(r"-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|"
                       r"gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_[A-Za-z0-9_]{70,}|"
                       r"AKIA[0-9A-Z]{16}|sk-(?:proj-)?[a-zA-Z0-9_-]{40,}")
for path in ROOT.rglob("*"):
    if path.is_file() and path.suffix in {".html", ".xml", ".js", ".json", ".txt", ".opml"}:
        check(not sensitive.search(path.read_text(errors="ignore")), f"Check possible secret in {path}")

if len(sys.argv) > 2:
    previous = Path(sys.argv[2])
    for pattern in ("index.html", "index.xml"):
        for path in previous.rglob(pattern):
            rel = path.relative_to(previous)
            check((ROOT / rel).is_file(), f"Would remove published path {rel}")

if errors:
    sys.exit("\n".join(errors[:25]))
print(f"Verified {len(pages)} HTML files, {len(posts)} posts and {len(urls)} search records.")
