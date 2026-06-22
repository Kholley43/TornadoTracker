from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests
from dotenv import load_dotenv
from flask import Flask, jsonify, render_template

load_dotenv()

app = Flask(__name__)
ROOT_DIR = Path(__file__).resolve().parent

HOME_LAT = float(os.getenv("HOME_LAT", "44.8755"))
HOME_LON = float(os.getenv("HOME_LON", "-91.9193"))
HOME_NAME = os.getenv("HOME_NAME", "Menomonie, WI")

NWS_TORNADO_ALERTS_URL = (
    "https://api.weather.gov/alerts/active?"
    "event=Tornado+Warning&event=Tornado+Watch"
)
HOME_POINT_ALERTS_URL = f"https://api.weather.gov/alerts/active?point={HOME_LAT},{HOME_LON}"
TORNADOPATH_ACTIVE_WARNINGS_URL = "https://www.tornadopath.com/api/active-warnings"
SPC_REPORTS_URL = "https://www.spc.noaa.gov/climo/reports/today.csv"
SPC_DAY1_CAT_GEOJSON = "https://www.spc.noaa.gov/products/outlook/day1otlk_cat.lyr.geojson"
USER_AGENT = os.getenv("USER_AGENT", "TornadoTracker/1.0 (local dashboard)")


def _request_json(url: str) -> dict[str, Any]:
    response = requests.get(
        url,
        timeout=20,
        headers={"User-Agent": USER_AGENT, "Accept": "application/geo+json"},
    )
    response.raise_for_status()
    return response.json()


def _kts_to_mph(kts: float | int | None) -> float | None:
    if kts is None:
        return None
    try:
        return round(float(kts) * 1.15078, 1)
    except (TypeError, ValueError):
        return None


def _request_text(url: str) -> str:
    response = requests.get(url, timeout=20, headers={"User-Agent": USER_AGENT})
    response.raise_for_status()
    return response.text


def _safe_coords(geometry: dict[str, Any] | None) -> tuple[float | None, float | None]:
    if not geometry:
        return None, None

    gtype = geometry.get("type")
    coords = geometry.get("coordinates")

    if not coords:
        return None, None

    try:
        if gtype == "Point":
            lon, lat = coords
            return float(lat), float(lon)

        if gtype == "Polygon":
            ring = coords[0]
            if not ring:
                return None, None
            lon_avg = sum(float(pair[0]) for pair in ring) / len(ring)
            lat_avg = sum(float(pair[1]) for pair in ring) / len(ring)
            return lat_avg, lon_avg

        if gtype == "MultiPolygon":
            ring = coords[0][0]
            if not ring:
                return None, None
            lon_avg = sum(float(pair[0]) for pair in ring) / len(ring)
            lat_avg = sum(float(pair[1]) for pair in ring) / len(ring)
            return lat_avg, lon_avg
    except (TypeError, ValueError, IndexError):
        return None, None

    return None, None


def _export_geometry(geometry: Any) -> dict[str, Any] | None:
    """Pass through GeoJSON geometry for map polygons (warnings / watches)."""
    if not geometry or not isinstance(geometry, dict):
        return None
    if not geometry.get("type") or "coordinates" not in geometry:
        return None
    return geometry


def _ring_contains_point(lon: float, lat: float, ring: list[Any]) -> bool:
    if len(ring) < 3:
        return False
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = float(ring[i][0]), float(ring[i][1])
        xj, yj = float(ring[j][0]), float(ring[j][1])
        if ((yi > lat) != (yj > lat)) and (lon < (xj - xi) * (lat - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def _polygon_rings_contain_point(lon: float, lat: float, rings: list[Any]) -> bool:
    if not rings:
        return False
    exterior = rings[0]
    if not _ring_contains_point(lon, lat, exterior):
        return False
    for hole in rings[1:]:
        if _ring_contains_point(lon, lat, hole):
            return False
    return True


def _geometry_contains_point(lon: float, lat: float, geometry: dict[str, Any] | None) -> bool:
    if not geometry:
        return False
    gtype = geometry.get("type")
    coords = geometry.get("coordinates")
    if not coords:
        return False
    try:
        if gtype == "Polygon":
            return _polygon_rings_contain_point(lon, lat, coords)
        if gtype == "MultiPolygon":
            for poly_rings in coords:
                if _polygon_rings_contain_point(lon, lat, poly_rings):
                    return True
            return False
    except (TypeError, ValueError, IndexError):
        return False
    return False


def fetch_day1_outlook_context(lat: float, lon: float) -> dict[str, Any]:
    """SPC Day 1 convective outlook categorical polygon covering home (highest DN if overlap)."""
    t0 = time.perf_counter()
    try:
        data = _request_json(SPC_DAY1_CAT_GEOJSON)
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        best_dn = -1
        best_props: dict[str, Any] = {}
        for feature in data.get("features", []):
            geom = feature.get("geometry")
            if not _geometry_contains_point(lon, lat, geom):
                continue
            props = feature.get("properties", {}) or {}
            try:
                dn = int(props.get("DN", -1))
            except (TypeError, ValueError):
                dn = -1
            if dn > best_dn:
                best_dn = dn
                best_props = props
        if best_dn < 0:
            return {
                "ok": True,
                "miss": True,
                "ms": elapsed_ms,
                "label": "—",
                "label2": "Outside categorical polygons (often TSTM ring edge case)",
            }
        return {
            "ok": True,
            "miss": False,
            "ms": elapsed_ms,
            "dn": best_dn,
            "label": best_props.get("LABEL"),
            "label2": best_props.get("LABEL2"),
            "stroke": best_props.get("stroke"),
            "fill": best_props.get("fill"),
            "valid_iso": best_props.get("VALID_ISO"),
            "expire_iso": best_props.get("EXPIRE_ISO"),
            "issue_iso": best_props.get("ISSUE_ISO"),
        }
    except requests.RequestException as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        return {"ok": False, "ms": elapsed_ms, "error": str(exc)}


@app.route("/")
def index() -> str:
    return render_template(
        "index.html",
        home_name=HOME_NAME,
        home_lat=HOME_LAT,
        home_lon=HOME_LON,
    )


@app.route("/api/scraped-radar-config")
def scraped_radar_config() -> Any:
    """URLs from scraped_site scrape_manifest (Weather.com Menomonie radar)."""
    path = ROOT_DIR / "scraped_radar.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return jsonify(data), 200
    except (OSError, json.JSONDecodeError) as exc:
        return jsonify({"error": str(exc)}), 500


@app.route("/api/alerts")
def alerts() -> Any:
    payload, status = fetch_alerts_data()
    return jsonify(payload), status


def fetch_alerts_data() -> tuple[dict[str, Any], int]:
    try:
        # Prefer rich warning payload from tornadopath when available.
        tp_payload = _request_json(TORNADOPATH_ACTIVE_WARNINGS_URL)
        us_warnings = tp_payload.get("usWarnings", [])
        items: list[dict[str, Any]] = []

        for warning in us_warnings:
            props = warning.get("properties", {}) or {}
            geometry = warning.get("geometry")
            lat, lon = _safe_coords(geometry)

            items.append(
                {
                    "id": warning.get("nws_id") or warning.get("warning_id"),
                    "event": props.get("event"),
                    "headline": warning.get("headline") or props.get("headline"),
                    "severity": warning.get("severity") or props.get("severity"),
                    "urgency": props.get("urgency"),
                    "certainty": props.get("certainty"),
                    "status": warning.get("status") or props.get("status"),
                    "area_desc": warning.get("area_desc") or props.get("areaDesc"),
                    "sent": warning.get("sent") or props.get("sent"),
                    "onset": props.get("onset"),
                    "effective": props.get("effective"),
                    "ends": props.get("ends"),
                    "expires": warning.get("expires") or props.get("expires"),
                    "description": warning.get("description") or props.get("description"),
                    "instruction": props.get("instruction"),
                    "parameters": props.get("parameters"),
                    "lat": lat,
                    "lon": lon,
                    "storm_motion_deg": warning.get("storm_motion_deg"),
                    "storm_motion_kts": warning.get("storm_motion_kts"),
                    "storm_motion_mph": _kts_to_mph(warning.get("storm_motion_kts")),
                    "tornado_detection_text": warning.get("tornado_detection_text"),
                    "sender_name": props.get("senderName"),
                    "geometry": _export_geometry(geometry),
                    "source": "TORNADOPATH",
                    "is_home_point_match": False,
                }
            )

        if items:
            return (
                {
                    "ok": True,
                    "source": "TORNADOPATH",
                    "count": len(items),
                    "updated_at_utc": datetime.now(timezone.utc).isoformat(),
                    "items": items,
                },
                200,
            )
    except requests.RequestException:
        # Continue to NWS fallback if third-party API fails.
        pass

    try:
        payload = _request_json(NWS_TORNADO_ALERTS_URL)
        point_payload = _request_json(HOME_POINT_ALERTS_URL)
        features = payload.get("features", [])
        point_features = point_payload.get("features", [])
        point_alert_ids = {
            (feature.get("properties", {}) or {}).get("id")
            for feature in point_features
            if (feature.get("properties", {}) or {}).get("id")
        }
        items: list[dict[str, Any]] = []

        for feature in features:
            props = feature.get("properties", {})
            lat, lon = _safe_coords(feature.get("geometry"))

            items.append(
                {
                    "id": props.get("id"),
                    "event": props.get("event"),
                    "headline": props.get("headline"),
                    "severity": props.get("severity"),
                    "urgency": props.get("urgency"),
                    "certainty": props.get("certainty"),
                    "status": props.get("status"),
                    "area_desc": props.get("areaDesc"),
                    "sent": props.get("sent"),
                    "onset": props.get("onset"),
                    "effective": props.get("effective"),
                    "ends": props.get("ends"),
                    "expires": props.get("expires"),
                    "description": props.get("description"),
                    "instruction": props.get("instruction"),
                    "parameters": props.get("parameters"),
                    "lat": lat,
                    "lon": lon,
                    "sender_name": props.get("senderName"),
                    "geometry": _export_geometry(feature.get("geometry")),
                    "source": "NWS",
                    "is_home_point_match": props.get("id") in point_alert_ids,
                }
            )

        return (
            {
                "ok": True,
                "source": "NWS",
                "count": len(items),
                "updated_at_utc": datetime.now(timezone.utc).isoformat(),
                "items": items,
            },
            200,
        )
    except requests.RequestException as exc:
        return (
            {
                "ok": False,
                "source": "NWS",
                "error": f"Could not fetch alerts: {exc}",
            },
            502,
        )


@app.route("/api/reports")
def reports() -> Any:
    payload, status = fetch_reports_data()
    return jsonify(payload), status


def fetch_reports_data() -> tuple[dict[str, Any], int]:
    try:
        csv_text = _request_text(SPC_REPORTS_URL)
        lines = [line.strip() for line in csv_text.splitlines() if line.strip()]
        if not lines:
            raise ValueError("SPC report file was empty.")

        headers = [h.strip() for h in lines[0].split(",")]
        records: list[dict[str, Any]] = []

        for line in lines[1:]:
            values = [v.strip() for v in line.split(",")]
            if len(values) != len(headers):
                continue
            row = dict(zip(headers, values))

            # SPC event_type for tornado rows is typically "Torn".
            if row.get("event_type", "").lower() != "torn":
                continue

            try:
                lat = float(row.get("slat", "") or 0)
                lon = float(row.get("slon", "") or 0)
            except ValueError:
                lat, lon = 0.0, 0.0

            records.append(
                {
                    "time": row.get("time"),
                    "state": row.get("state"),
                    "location": row.get("location"),
                    "magnitude": row.get("magnitude"),
                    "comments": row.get("comments"),
                    "lat": lat if lat else None,
                    "lon": lon if lon else None,
                }
            )

        return (
            {
                "ok": True,
                "source": "SPC",
                "count": len(records),
                "updated_at_utc": datetime.now(timezone.utc).isoformat(),
                "items": records,
            },
            200,
        )
    except (requests.RequestException, ValueError) as exc:
        return (
            {
                "ok": False,
                "source": "SPC",
                "error": f"Could not fetch reports: {exc}",
            },
            502,
        )


@app.route("/api/combined")
def combined() -> Any:
    t0 = time.perf_counter()
    alerts_response, alerts_status = fetch_alerts_data()
    alerts_ms = round((time.perf_counter() - t0) * 1000)

    t0 = time.perf_counter()
    reports_response, reports_status = fetch_reports_data()
    reports_ms = round((time.perf_counter() - t0) * 1000)

    outlook = fetch_day1_outlook_context(HOME_LAT, HOME_LON)

    health = {
        "alerts_ms": alerts_ms,
        "reports_ms": reports_ms,
        "outlook_ms": outlook.get("ms"),
        "alerts_http": alerts_status,
        "reports_http": reports_status,
        "alerts_source": alerts_response.get("source") if isinstance(alerts_response, dict) else None,
        "outlook_ok": bool(outlook.get("ok")),
    }

    return jsonify(
        {
            "ok": alerts_status == 200 and reports_status == 200,
            "updated_at_utc": datetime.now(timezone.utc).isoformat(),
            "alerts": alerts_response,
            "reports": reports_response,
            "context": {
                "home": {"name": HOME_NAME, "lat": HOME_LAT, "lon": HOME_LON},
                "outlook": outlook,
            },
            "health": health,
        }
    ), 200


if __name__ == "__main__":
    debug = os.getenv("FLASK_DEBUG", "true").lower() in ("1", "true", "yes")
    port = int(os.getenv("FLASK_PORT", "5050"))
    app.run(debug=debug, port=port)
