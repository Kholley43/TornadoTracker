# Tornado Hunter Dashboard

Local dashboard focused on tornado operations:
- Active tornado watches and warnings from NWS.
- Tornado reports from SPC daily report feed.
- Live map with markers for alerts and reports.
- Radar timeline loop (RainViewer tiles) with playback controls.
- Filter by state and alert type.
- Auto-refresh every 60 seconds.

## Run

1. Create and activate a virtual environment (recommended).
2. Install dependencies:

```bash
pip install -r requirements.txt
```

3. Copy environment config (optional — defaults work for Menomonie, WI):

```bash
cp .env.example .env
```

4. Start the app:

```bash
python app.py
```

5. Open:

`http://127.0.0.1:5050`

## Data Sources

- [NWS API](https://api.weather.gov/)
- [SPC Storm Reports](https://www.spc.noaa.gov/climo/reports/today.csv)
- [RainViewer Radar Tiles](https://www.rainviewer.com/api/weather-maps-api.html)

## Notes

- NWS API can rate-limit if refreshed too often.
- SPC feed format may change; parsing is defensive but simple.

## Site Scraper CLI

Scrape an owned page and pull HTML + linked scripts/assets:

```bash
python site_scraper.py "https://your-site-url.example/page" --out scraped_output
```

If your machine has SSL trust-chain issues, add `--insecure`.

Outputs:
- `index.html` (source HTML)
- `assets/` (downloaded linked scripts/styles/images)
- `inline_scripts.js` (all inline script blocks)
- `scrape_manifest.json` (download manifest + failures)
