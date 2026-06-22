from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup

USER_AGENT = "TornadoTrackerScraper/1.0 (authorized site sync)"


def sanitize_name(url: str) -> str:
    parsed = urlparse(url)
    path = parsed.path.strip("/") or "index"
    safe = path.replace("/", "_").replace("\\", "_")
    if "." not in safe:
        safe += ".bin"
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:10]
    return f"{safe}.{digest}"


def fetch_text(session: requests.Session, url: str, verify: bool) -> str:
    response = session.get(url, timeout=30, verify=verify)
    response.raise_for_status()
    return response.text


def fetch_binary(session: requests.Session, url: str, verify: bool) -> bytes:
    response = session.get(url, timeout=30, verify=verify)
    response.raise_for_status()
    return response.content


def collect_assets(base_url: str, soup: BeautifulSoup) -> list[str]:
    assets: set[str] = set()
    for script in soup.find_all("script"):
        src = script.get("src")
        if src:
            assets.add(urljoin(base_url, src))
    for link in soup.find_all("link"):
        href = link.get("href")
        if href:
            assets.add(urljoin(base_url, href))
    for img in soup.find_all("img"):
        src = img.get("src")
        if src:
            assets.add(urljoin(base_url, src))
    return sorted(assets)


def scrape(url: str, output_dir: Path, verify_tls: bool) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    assets_dir = output_dir / "assets"
    assets_dir.mkdir(exist_ok=True)

    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    html = fetch_text(session, url, verify_tls)
    (output_dir / "index.html").write_text(html, encoding="utf-8")

    soup = BeautifulSoup(html, "html.parser")
    assets = collect_assets(url, soup)

    manifest: dict[str, str] = {}
    failures: dict[str, str] = {}
    for asset_url in assets:
        try:
            content = fetch_binary(session, asset_url, verify_tls)
            name = sanitize_name(asset_url)
            target = assets_dir / name
            target.write_bytes(content)
            manifest[asset_url] = str(target.relative_to(output_dir))
        except requests.RequestException as exc:
            failures[asset_url] = str(exc)

    inline_scripts = [script.get_text() for script in soup.find_all("script") if not script.get("src")]
    inline_path = output_dir / "inline_scripts.js"
    inline_path.write_text("\n\n/* ---- inline split ---- */\n\n".join(inline_scripts), encoding="utf-8")

    result = {
        "source_url": url,
        "tls_verification": verify_tls,
        "assets_downloaded": len(manifest),
        "assets_failed": len(failures),
        "asset_manifest": manifest,
        "asset_failures": failures,
        "inline_scripts_file": "inline_scripts.js",
    }
    (output_dir / "scrape_manifest.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Scrape a page HTML + linked scripts/assets into a local folder."
    )
    parser.add_argument("url", help="Target page URL to scrape")
    parser.add_argument(
        "--out",
        default="scraped_site",
        help="Output directory path (default: scraped_site)",
    )
    parser.add_argument(
        "--insecure",
        action="store_true",
        help="Disable TLS certificate verification if your environment uses custom certs.",
    )
    args = parser.parse_args()
    scrape(args.url, Path(args.out), verify_tls=not args.insecure)


if __name__ == "__main__":
    main()
