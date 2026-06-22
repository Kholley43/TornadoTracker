const HOME_BASE = window.APP_CONFIG?.home ?? { name: "Menomonie, WI", lat: 44.8755, lon: -91.9193 };
const RADIUS_MILES = 100;
const ANIMATION_STEP_MS = 1000;
/** Observed / confirmed tornado warning or SPC tornado report within this distance of live GPS → full-screen + siren. */
const CRITICAL_RADIUS_MILES = 15;
const CRITICAL_SNOOZE_MS = 15 * 60 * 1000;
const CRITICAL_SIREN_REPEAT_MS = 55 * 1000;
const CRITICAL_SNOOZE_KEY = "tornado_critical_snooze_until";
const MUTE_SIREN_KEY = "tornado_mute_siren";
const CHASE_MODE_KEY = "tornado_chase_mode";
const EVENT_LOG_MAX = 120;
const BASEMAP_KEY = "tornado_basemap_mode";
const VOICE_ALERTS_KEY = "tornado_voice_alerts";
const VOICE_SPOKEN_IDS_KEY = "tornado_voice_spoken_ids";
const FX_SCANLINE_KEY = "tornado_fx_scanline";
const FX_NEON_KEY = "tornado_fx_neon";

const map = L.map("map", {
  zoomControl: true,
  maxZoom: 18,
  preferCanvas: false,
}).setView([HOME_BASE.lat, HOME_BASE.lon], 8);
map.createPane("radarPane");
map.getPane("radarPane").style.zIndex = "320";
map.getPane("radarPane").style.pointerEvents = "none";
map.createPane("labelsPane");
map.getPane("labelsPane").style.zIndex = "350";
map.getPane("labelsPane").style.pointerEvents = "none";

const cartoAttribution = "&copy; OpenStreetMap &copy; CARTO";
const tacticalDark = L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}{r}.png", {
  maxZoom: 20,
  maxNativeZoom: 20,
  attribution: cartoAttribution,
}).addTo(map);
const tacticalLabels = L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}{r}.png", {
  maxZoom: 20,
  maxNativeZoom: 20,
  pane: "labelsPane",
  attribution: "",
}).addTo(map);

const ESRI_IMAGERY =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_REF_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";

let satelliteImageryLayer = null;
let satelliteRefLabelsLayer = null;

function ensureSatelliteBasemapLayers() {
  if (satelliteImageryLayer) return;
  satelliteImageryLayer = L.tileLayer(ESRI_IMAGERY, {
    maxZoom: 19,
    maxNativeZoom: 19,
    attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, USGS, others",
  });
  satelliteRefLabelsLayer = L.tileLayer(ESRI_REF_LABELS, {
    maxZoom: 19,
    maxNativeZoom: 19,
    pane: "labelsPane",
    attribution: "Labels &copy; Esri",
  });
}

function applyBasemap(mode) {
  ensureSatelliteBasemapLayers();
  if (mode === "satellite") {
    map.removeLayer(tacticalDark);
    map.removeLayer(tacticalLabels);
    if (!map.hasLayer(satelliteImageryLayer)) satelliteImageryLayer.addTo(map);
    if (!map.hasLayer(satelliteRefLabelsLayer)) satelliteRefLabelsLayer.addTo(map);
  } else {
    if (satelliteImageryLayer && map.hasLayer(satelliteImageryLayer)) map.removeLayer(satelliteImageryLayer);
    if (satelliteRefLabelsLayer && map.hasLayer(satelliteRefLabelsLayer)) {
      map.removeLayer(satelliteRefLabelsLayer);
    }
    if (!map.hasLayer(tacticalDark)) tacticalDark.addTo(map);
    if (!map.hasLayer(tacticalLabels)) tacticalLabels.addTo(map);
  }
  try {
    localStorage.setItem(BASEMAP_KEY, mode);
  } catch {
    /* ignore */
  }
}

const alertTypeFilter = document.getElementById("alertTypeFilter");
const sortFilter = document.getElementById("sortFilter");
const autoRefreshInput = document.getElementById("autoRefresh");
const refreshBtn = document.getElementById("refreshBtn");
const refreshSeconds = document.getElementById("refreshSeconds");
const liveLocationBtn = document.getElementById("liveLocationBtn");
const locationStatus = document.getElementById("locationStatus");
const radarEnabled = document.getElementById("radarEnabled");
const radarOpacity = document.getElementById("radarOpacity");
const radarFrameLabel = document.getElementById("radarFrameLabel");
const scrapeWeatherComLink = document.getElementById("scrapeWeatherComLink");

const alertCount = document.getElementById("alertCount");
const reportCount = document.getElementById("reportCount");
const severeCount = document.getElementById("severeCount");
const nearestThreat = document.getElementById("nearestThreat");
const alertsList = document.getElementById("alertsList");
const reportsList = document.getElementById("reportsList");
const lastUpdated = document.getElementById("lastUpdated");
const criticalOverlay = document.getElementById("criticalTornadoOverlay");
const criticalDetail = document.getElementById("criticalDetail");
const criticalAckBtn = document.getElementById("criticalAckBtn");
const soundStatus = document.getElementById("soundStatus");
const outlookLabel = document.getElementById("outlookLabel");
const outlookHint = document.getElementById("outlookHint");
const outlookTile = document.getElementById("outlookTile");
const watchCountEl = document.getElementById("watchCount");
const pdsCountEl = document.getElementById("pdsCount");
const nextRefreshEl = document.getElementById("nextRefresh");
const dataHealth = document.getElementById("dataHealth");
const muteSiren = document.getElementById("muteSiren");
const chaseMode = document.getElementById("chaseMode");
const mapFocusBtn = document.getElementById("mapFocusBtn");
const eventLogToggle = document.getElementById("eventLogToggle");
const eventLogPanel = document.getElementById("eventLogPanel");
const eventLogBody = document.getElementById("eventLogBody");
const radarSiteSelect = document.getElementById("radarSiteSelect");
const basemapSelect = document.getElementById("basemapSelect");
const voiceNewWarnings = document.getElementById("voiceNewWarnings");
const mainGrid = document.getElementById("mainGrid");
const appRoot = document.getElementById("appRoot");
const clockLocal = document.getElementById("clockLocal");
const clockUtc = document.getElementById("clockUtc");
const netLampEl = document.getElementById("netLamp");
const batteryPill = document.getElementById("batteryPill");
const compassNeedle = document.getElementById("compassNeedle");
const compassHint = document.getElementById("compassHint");
const riskLedCaption = document.getElementById("riskLedCaption");
const fixCoords = document.getElementById("fixCoords");
const fixLabel = document.getElementById("fixLabel");
const fxScanline = document.getElementById("fxScanline");
const fxNeon = document.getElementById("fxNeon");
const gadgetRecenterBtn = document.getElementById("gadgetRecenterBtn");
const tickerA = document.getElementById("tickerA");
const tickerB = document.getElementById("tickerB");

let markerLayer = L.layerGroup().addTo(map);
let autoRefreshTimer = null;
let latestData = { alerts: [], reports: [] };
let displayedAlerts = [];
let displayedReports = [];
let animationTimer = null;
let animationSeconds = 0;
let radarLayer = null;
/** IEM: CONUS mosaic or single-site ridge N0Q (900913 Web Mercator tiles). */
const IEM_MOSAIC_N0Q =
  "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png";

function iemSingleSiteN0qUrl(site) {
  return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::${site}-N0Q-900913/{z}/{x}/{y}.png`;
}

function currentRadarTileUrl() {
  const v = (radarSiteSelect && radarSiteSelect.value) || "CONUS";
  if (v === "CONUS") return IEM_MOSAIC_N0Q;
  return iemSingleSiteN0qUrl(v);
}

let userPosition = null;
let liveLocationWatchId = null;
let liveLocationMarker = null;
let liveLocationAccuracy = null;
let audioCtx = null;
let lastCriticalSirenAt = 0;
let lastHealth = null;
let lastOutlook = null;
let nextRefreshDeadline = 0;
const eventLogLines = [];
let wasCriticalVisible = false;

const homeMarker = L.circleMarker([HOME_BASE.lat, HOME_BASE.lon], {
  radius: 8,
  color: "#7ecbff",
  fillColor: "#1e88e5",
  fillOpacity: 1,
  weight: 2,
}).addTo(map);
homeMarker.bindPopup(`<strong>Home base</strong><br>${HOME_BASE.name}`);
L.circle([HOME_BASE.lat, HOME_BASE.lon], {
  radius: RADIUS_MILES * 1609.34,
  color: "rgba(0, 212, 255, 0.55)",
  fillColor: "#00d4ff",
  fillOpacity: 0.06,
  weight: 1.5,
  dashArray: "10 12",
}).addTo(map);

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function toDegrees(value) {
  return (value * 180) / Math.PI;
}

function normalizeBearing(bearing) {
  return ((bearing % 360) + 360) % 360;
}

/** Initial great-circle bearing from (lat1,lon1) toward (lat2,lon2), degrees clockwise from north. */
function initialBearingDeg(lat1, lon1, lat2, lon2) {
  const lat1r = toRadians(lat1);
  const lat2r = toRadians(lat2);
  const dLon = toRadians(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(lat2r);
  const x = Math.cos(lat1r) * Math.sin(lat2r) - Math.sin(lat1r) * Math.cos(lat2r) * Math.cos(dLon);
  return normalizeBearing(toDegrees(Math.atan2(y, x)));
}

function distanceMiles(lat1, lon1, lat2, lon2) {
  const r = 3958.8;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

function destinationPoint(lat, lon, bearingDeg, distanceMilesOut) {
  const r = 3958.8;
  const bearing = toRadians(bearingDeg);
  const angDist = distanceMilesOut / r;
  const lat1 = toRadians(lat);
  const lon1 = toRadians(lon);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angDist) +
      Math.cos(lat1) * Math.sin(angDist) * Math.cos(bearing)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angDist) * Math.cos(lat1),
      Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2)
    );

  return [toDegrees(lat2), normalizeBearing(toDegrees(lon2) + 540) - 180];
}

function cardinalToBearing(direction) {
  const mapDirection = {
    N: 0,
    NNE: 22.5,
    NE: 45,
    ENE: 67.5,
    E: 90,
    ESE: 112.5,
    SE: 135,
    SSE: 157.5,
    S: 180,
    SSW: 202.5,
    SW: 225,
    WSW: 247.5,
    W: 270,
    WNW: 292.5,
    NW: 315,
    NNW: 337.5,
  };
  return mapDirection[direction?.toUpperCase()] ?? null;
}

function parseMotionFromText(text) {
  if (!text) return { speedMph: null, direction: null, bearing: null };
  const normalized = text.replace(/\n/g, " ").toUpperCase();
  const pattern = /MOV(?:ING|ES)?\s+([A-Z]{1,3})\s+AT\s+(\d{1,3})\s+MPH/;
  const match = normalized.match(pattern);
  if (!match) return { speedMph: null, direction: null, bearing: null };
  const direction = match[1];
  const speedMph = Number(match[2]);
  const bearing = cardinalToBearing(direction);
  return { speedMph, direction, bearing };
}

function bearingToCardinal(bearing) {
  if (bearing == null || Number.isNaN(Number(bearing))) return null;
  const b = normalizeBearing(Number(bearing));
  const points = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const idx = Math.floor((b + 11.25) / 22.5) % 16;
  return points[idx];
}

/**
 * Fused/API `storm_motion_deg` is often the reciprocal of true storm-track bearing
 * (same numeric field as “direction of motion” in some CAP/XML encodings but flipped in others).
 * NWS text “moving NE at 40 mph” is authoritative — we only adjust when using numeric deg alone.
 */
function trackBearingFromApiMotionDeg(deg) {
  if (deg == null || !Number.isFinite(Number(deg))) return null;
  return normalizeBearing(Number(deg) + 180);
}

function ktsToMph(kts) {
  if (kts == null || Number.isNaN(Number(kts))) return null;
  return Math.round(Number(kts) * 1.15078 * 10) / 10;
}

function formatMotion(a) {
  const dir =
    a.motion_direction || (a.motion_bearing != null ? bearingToCardinal(a.motion_bearing) : null);
  const spd = a.motion_speed_mph;
  if (dir && spd != null) return `${dir} · ${spd} mph`;
  if (dir) return `${dir} · storm track`;
  if (spd != null) return `${spd} mph`;
  return "Motion N/A";
}

function getTrackingPoint() {
  if (userPosition) {
    return { lat: userPosition.lat, lon: userPosition.lon, label: "Live GPS" };
  }
  return { lat: HOME_BASE.lat, lon: HOME_BASE.lon, label: "Home Base" };
}

function isObservedTornado(alert) {
  if ((alert.event || "").toLowerCase() !== "tornado warning") return false;
  const certainty = (alert.certainty || "").toLowerCase();
  if (certainty.includes("observed")) return true;
  const detection = (alert.tornado_detection_text || "").toLowerCase();
  if (detection.includes("observed") || detection.includes("confirmed")) return true;
  const text = `${alert.headline || ""} ${alert.description || ""} ${detection}`.toLowerCase();
  return /observed|confirmed|spotter|law enforcement|debris|tornado emergency/.test(text);
}

function isPdsOrTornadoEmergency(alert) {
  let pstr = "";
  const params = alert.parameters;
  if (params && typeof params === "object") {
    try {
      pstr = JSON.stringify(params).toUpperCase();
    } catch {
      pstr = "";
    }
  }
  const text = `${alert.headline || ""} ${alert.description || ""} ${pstr}`.toUpperCase();
  return /PARTICULARLY DANGEROUS|TORNADO EMERGENCY|\bP\.D\.S\.|\bPDS\b/.test(text);
}

function isSirenMuted() {
  return Boolean(muteSiren && muteSiren.checked);
}

function logEvent(message) {
  const stamp = new Date().toISOString().slice(11, 19);
  eventLogLines.unshift(`${stamp}Z ${message}`);
  if (eventLogLines.length > EVENT_LOG_MAX) eventLogLines.length = EVENT_LOG_MAX;
  if (eventLogPanel && !eventLogPanel.hidden && eventLogBody) {
    const row = document.createElement("div");
    row.className = "event-log__line";
    row.textContent = eventLogLines[0];
    eventLogBody.insertBefore(row, eventLogBody.firstChild);
    while (eventLogBody.children.length > EVENT_LOG_MAX) {
      eventLogBody.removeChild(eventLogBody.lastChild);
    }
  }
}

function getSpokenWarningIdsSet() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(VOICE_SPOKEN_IDS_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function maybeAnnounceTornadoWarnings() {
  if (!voiceNewWarnings || !voiceNewWarnings.checked) return;
  if (typeof window.speechSynthesis === "undefined" || !window.speechSynthesis.speak) return;
  const synth = window.speechSynthesis;
  const spoken = getSpokenWarningIdsSet();
  for (const a of displayedAlerts) {
    if ((a.event || "").toLowerCase() !== "tornado warning") continue;
    const id = String(a.id || "").trim();
    if (!id || spoken.has(id)) continue;
    spoken.add(id);
    sessionStorage.setItem(VOICE_SPOKEN_IDS_KEY, JSON.stringify([...spoken].slice(-400)));
    const msg = `Tornado Warning. ${a.headline || a.area_desc || "Take shelter."}`.slice(0, 500);
    const u = new SpeechSynthesisUtterance(msg);
    u.lang = "en-US";
    u.rate = 0.92;
    synth.speak(u);
    logEvent(`voice: new TOR ${id.slice(0, 48)}`);
    break;
  }
}

function fmtUtcShort(iso) {
  if (!iso) return "—";
  try {
    return `${new Date(iso).toISOString().slice(11, 16)}Z`;
  } catch {
    return "—";
  }
}

function updateOutlookHud(outlook) {
  if (!outlookLabel || !outlookHint) return;
  if (!outlook || !outlook.ok) {
    outlookLabel.textContent = "—";
    outlookHint.textContent = (outlook && outlook.error) || "Outlook unavailable";
    if (outlookTile) outlookTile.style.removeProperty("--outlook-ring");
    return;
  }
  if (outlook.miss) {
    outlookLabel.textContent = "—";
    outlookHint.textContent = outlook.label2 || "Outside categorical polygons";
  } else {
    outlookLabel.textContent = outlook.label || "—";
    outlookHint.textContent = outlook.label2 || "SPC Day 1 categorical";
  }
  if (outlookTile && outlook.stroke) {
    outlookTile.style.setProperty("--outlook-ring", outlook.stroke);
  } else if (outlookTile) {
    outlookTile.style.removeProperty("--outlook-ring");
  }
}

function renderDataHealth(health) {
  if (!dataHealth) return;
  if (!health) {
    dataHealth.textContent = "";
    return;
  }
  const outlookPart = health.outlook_ok
    ? `outlook ${health.outlook_ms != null ? `${health.outlook_ms}ms` : "?"}`
    : "outlook fail";
  dataHealth.textContent = [
    `alerts ${health.alerts_ms}ms · ${health.alerts_source || "?"}`,
    `reports ${health.reports_ms}ms`,
    outlookPart,
  ].join(" · ");
}

function updateSoundStatusPill() {
  if (!soundStatus) return;
  if (!window.AudioContext && !window.webkitAudioContext) {
    soundStatus.textContent = "Sound: unsupported";
    return;
  }
  if (!audioCtx) {
    soundStatus.textContent = "Sound: click to arm";
    return;
  }
  soundStatus.textContent =
    audioCtx.state === "running" ? "Sound: armed" : "Sound: click page to resume";
}

function scheduleNextRefreshDeadline() {
  if (!autoRefreshInput.checked) {
    nextRefreshDeadline = 0;
    return;
  }
  const ms = Number(refreshSeconds.value || 60) * 1000;
  nextRefreshDeadline = Date.now() + ms;
}

function tickRefreshCountdown() {
  if (!nextRefreshEl) return;
  if (!autoRefreshInput.checked) {
    nextRefreshEl.textContent = "off";
    return;
  }
  const s = Math.max(0, Math.ceil((nextRefreshDeadline - Date.now()) / 1000));
  nextRefreshEl.textContent = `${s}s`;
}

function updateHudExtended(radiusAlerts) {
  if (watchCountEl) {
    const n = radiusAlerts.filter((a) => (a.event || "").toLowerCase() === "tornado watch").length;
    watchCountEl.textContent = String(n);
  }
  if (pdsCountEl) {
    const n = radiusAlerts.filter((a) => isPdsOrTornadoEmergency(a)).length;
    pdsCountEl.textContent = String(n);
  }
}

function applyChaseMapView() {
  if (!chaseMode || !chaseMode.checked || !userPosition) return;
  const z = Math.max(map.getZoom(), 10);
  map.setView([userPosition.lat, userPosition.lon], z, { animate: false });
}

function toggleMapFocus() {
  if (!mainGrid) return;
  mainGrid.classList.toggle("main-grid--map-focus");
  requestAnimationFrame(() => map.invalidateSize());
}

function isTypingTarget(el) {
  const tag = el && el.tagName;
  return (
    tag === "INPUT" ||
    tag === "SELECT" ||
    tag === "TEXTAREA" ||
    (el && el.isContentEditable)
  );
}

function renderEventLogDom() {
  if (!eventLogBody) return;
  eventLogBody.replaceChildren();
  eventLogLines.forEach((line) => {
    const row = document.createElement("div");
    row.className = "event-log__line";
    row.textContent = line;
    eventLogBody.appendChild(row);
  });
}

const RADAR_SITE_KEY = "tornado_radar_site";

function tickClockGadgets() {
  const now = new Date();
  if (clockLocal) {
    clockLocal.textContent = now.toLocaleTimeString(undefined, { hour12: false });
  }
  if (clockUtc) {
    clockUtc.textContent = `${now.toISOString().slice(11, 19)}Z`;
  }
}

function refreshNetLamp() {
  if (!netLampEl) return;
  const on = navigator.onLine;
  netLampEl.classList.toggle("net-lamp--off", !on);
  netLampEl.title = on ? "Browser online" : "Offline — data may be stale";
}

function refreshBatteryGadget() {
  if (!batteryPill) return;
  if (!navigator.getBattery) {
    batteryPill.textContent = "n/a";
    return;
  }
  navigator.getBattery().then(
    (b) => {
      const pct = Math.round(b.level * 100);
      batteryPill.textContent = b.charging ? `⚡ ${pct}%` : `${pct}%`;
    },
    () => {
      batteryPill.textContent = "—";
    }
  );
}

function applyFxClasses() {
  if (!appRoot) return;
  const scan = Boolean(fxScanline && fxScanline.checked);
  const neon = Boolean(fxNeon && fxNeon.checked);
  appRoot.classList.toggle("app--fx-scanline", scan);
  appRoot.classList.toggle("app--fx-neon", neon);
}

function updateRiskLedGadget() {
  const strip = document.getElementById("riskLeds");
  if (!strip) return;
  const leds = strip.querySelectorAll(".risk-led");
  const o = lastOutlook;
  let caption = "Outlook —";
  if (o && o.ok && !o.miss && o.dn != null) {
    caption = `${o.label || "CAT"} · DN ${o.dn}`;
    leds.forEach((el) => {
      const th = Number(el.getAttribute("data-th"));
      const on = Number.isFinite(th) && o.dn >= th;
      el.classList.toggle("risk-led--on", on);
    });
  } else if (o && o.ok && o.miss) {
    caption = "Outside cat polygons";
    leds.forEach((el) => el.classList.remove("risk-led--on"));
  } else {
    caption = o && o.error ? "Outlook err" : "Outlook —";
    leds.forEach((el) => el.classList.remove("risk-led--on"));
  }
  if (riskLedCaption) riskLedCaption.textContent = caption;
}

function updateCompassGadget(radiusAlerts) {
  if (!compassNeedle || !compassHint) return;
  const tp = getTrackingPoint();
  const tws = (radiusAlerts || []).filter((a) => (a.event || "").toLowerCase() === "tornado warning");
  const tw = tws.sort((a, b) => a.distance_miles - b.distance_miles)[0];
  if (!tw || tw.current_lat == null || tw.current_lon == null) {
    compassNeedle.setAttribute("transform", "rotate(0 50 50)");
    compassHint.textContent = "No TOR warn in radius";
    return;
  }
  const brg = initialBearingDeg(tp.lat, tp.lon, tw.current_lat, tw.current_lon);
  compassNeedle.setAttribute("transform", `rotate(${brg} 50 50)`);
  compassHint.textContent = `${brg.toFixed(0)}° · ${tw.distance_miles.toFixed(1)} mi`;
}

function updateFixGadget() {
  if (!fixCoords || !fixLabel) return;
  const tp = getTrackingPoint();
  fixCoords.textContent = `${tp.lat.toFixed(4)}, ${tp.lon.toFixed(4)}`;
  fixLabel.textContent = tp.label;
}

function updateTickerGadget() {
  if (!tickerA || !tickerB) return;
  const parts = displayedAlerts
    .filter((a) => a.headline || a.event)
    .slice(0, 12)
    .map((a) => `◆ ${a.event || "Alert"}: ${(a.headline || "").slice(0, 120)}`);
  const reportsBits = displayedReports.slice(0, 4).map((r) => `◇ Report: ${r.location || "?"}, ${r.state || ""}`);
  const text =
    parts.length || reportsBits.length
      ? [...parts, ...reportsBits].join("   ")
      : "No headlines in current filter — widen alert type or wait for sync…";
  const loop = `${text}   ·   `.slice(0, 2400);
  tickerA.textContent = loop;
  tickerB.textContent = loop;
}

function updateCockpitGadgets(radiusAlerts) {
  updateCompassGadget(radiusAlerts);
  updateFixGadget();
  updateRiskLedGadget();
  updateTickerGadget();
}

async function loadScrapeRadarUrls() {
  try {
    const response = await fetch("/api/scraped-radar-config");
    if (!response.ok) return;
    const data = await response.json();
    if (scrapeWeatherComLink && data.weather_com_menomonie) {
      scrapeWeatherComLink.href = data.weather_com_menomonie;
    }
  } catch {
    /* keep default href from template */
  }
}

function setRadarFrameLabelFromUi() {
  if (!radarFrameLabel) return;
  const site = (radarSiteSelect && radarSiteSelect.value) || "CONUS";
  radarFrameLabel.textContent =
    site === "CONUS" ? "CONUS N0Q mosaic · IEM" : `Site ${site} N0Q ridge · IEM`;
}

function createRadarLayer() {
  radarLayer = L.tileLayer(currentRadarTileUrl(), {
    opacity: Number(radarOpacity.value) / 100,
    zIndex: 300,
    pane: "radarPane",
    tileSize: 256,
    maxZoom: 18,
    maxNativeZoom: 10,
    attribution: "NEXRAD · Iowa Environmental Mesonet",
  });
  setRadarFrameLabelFromUi();
  setRadarVisibility();
}

function rebuildRadarLayer() {
  try {
    if (radarLayer) {
      map.removeLayer(radarLayer);
      radarLayer = null;
    }
    createRadarLayer();
  } catch (error) {
    if (radarFrameLabel) radarFrameLabel.textContent = `Radar: ${error.message}`;
  }
}

function initRadar() {
  try {
    if (!radarLayer) {
      createRadarLayer();
    } else {
      setRadarFrameLabelFromUi();
      setRadarVisibility();
    }
  } catch (error) {
    if (radarFrameLabel) radarFrameLabel.textContent = `Radar: ${error.message}`;
  }
}

function clearMap() {
  markerLayer.clearLayers();
}

function getAnimatedPosition(alert) {
  if (alert.current_lat == null || alert.current_lon == null) return null;
  const hasMotion = alert.motion_bearing != null && alert.motion_speed_mph != null;
  if (!hasMotion) return [alert.current_lat, alert.current_lon];
  const hours = animationSeconds / 3600;
  const travelMiles = alert.motion_speed_mph * hours;
  return destinationPoint(alert.current_lat, alert.current_lon, alert.motion_bearing, travelMiles);
}

function ensureAudioContext() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    updateSoundStatusPill();
    return audioCtx;
  } catch {
    return null;
  }
}

function playCriticalSiren() {
  if (isSirenMuted()) return;
  const ctx = ensureAudioContext();
  if (!ctx || ctx.state !== "running") return;
  const now = ctx.currentTime;
  const freqs = [880, 620, 880, 620, 880, 620, 880];
  freqs.forEach((freq, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.type = "sawtooth";
    o.frequency.value = freq;
    const t = now + i * 0.32;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.01, t + 0.26);
    o.start(t);
    o.stop(t + 0.28);
  });
}

function isCriticalSnoozed() {
  const until = Number(sessionStorage.getItem(CRITICAL_SNOOZE_KEY) || "0");
  return Date.now() < until;
}

function threatLatLonForAlert(alert) {
  const anim = getAnimatedPosition(alert);
  if (anim) return { lat: anim[0], lon: anim[1] };
  if (alert.current_lat != null && alert.current_lon != null) {
    return { lat: alert.current_lat, lon: alert.current_lon };
  }
  return null;
}

function findClosestCriticalThreatToUser() {
  if (!userPosition) return null;
  let best = null;
  for (const a of displayedAlerts) {
    if ((a.event || "").toLowerCase() !== "tornado warning") continue;
    const p = threatLatLonForAlert(a);
    if (!p) continue;
    const d = distanceMiles(userPosition.lat, userPosition.lon, p.lat, p.lon);
    if (d > CRITICAL_RADIUS_MILES) continue;
    if (!best || d < best.miles) {
      best = { type: "warning", miles: d, alert: a };
    }
  }
  for (const r of displayedReports) {
    if (r.current_lat == null || r.current_lon == null) continue;
    const d = distanceMiles(userPosition.lat, userPosition.lon, r.current_lat, r.current_lon);
    if (d > CRITICAL_RADIUS_MILES) continue;
    if (!best || d < best.miles) {
      best = { type: "report", miles: d, report: r };
    }
  }
  return best;
}

function evaluateCriticalProximity() {
  if (!criticalOverlay) return;

  if (!userPosition) {
    criticalOverlay.hidden = true;
    wasCriticalVisible = false;
    return;
  }

  const threat = findClosestCriticalThreatToUser();
  const snoozed = isCriticalSnoozed();

  if (!threat || snoozed) {
    criticalOverlay.hidden = true;
    if (!threat) lastCriticalSirenAt = 0;
    if (wasCriticalVisible) {
      logEvent(snoozed ? "critical hidden (snoozed)" : "critical threat no longer in range");
    }
    wasCriticalVisible = false;
    return;
  }

  criticalOverlay.hidden = false;
  if (threat.type === "warning") {
    const a = threat.alert;
    const det = (a.tornado_detection_text || "").trim();
    const detPart = det ? ` — ${det.slice(0, 120)}${det.length > 120 ? "…" : ""}` : "";
    criticalDetail.textContent = `${threat.miles.toFixed(1)} miles — ${
      a.headline || a.event || "Tornado Warning"
    }${detPart}`;
  } else {
    criticalDetail.textContent = `${threat.miles.toFixed(1)} miles — Ground report: ${
      threat.report.location || "Unknown"
    }, ${threat.report.state || ""}`;
  }

  const now = Date.now();
  if (now - lastCriticalSirenAt >= CRITICAL_SIREN_REPEAT_MS) {
    lastCriticalSirenAt = now;
    playCriticalSiren();
  }

  if (!wasCriticalVisible) {
    logEvent(`CRITICAL · ${criticalDetail?.textContent || "tornado proximity"}`);
    if (!isSirenMuted() && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate([280, 120, 280]);
      } catch {
        /* ignore */
      }
    }
  }
  wasCriticalVisible = true;
}

function centroidFromGeoJson(geom) {
  if (!geom || !geom.type || !geom.coordinates) return null;
  const avgRing = (ring) => {
    let slat = 0;
    let slon = 0;
    let n = 0;
    for (const pt of ring) {
      const lon = Number(pt[0]);
      const lat = Number(pt[1]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        slat += lat;
        slon += lon;
        n += 1;
      }
    }
    return n ? { lat: slat / n, lon: slon / n } : null;
  };
  try {
    if (geom.type === "Point") {
      const lon = Number(geom.coordinates[0]);
      const lat = Number(geom.coordinates[1]);
      return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
    }
    if (geom.type === "Polygon") {
      const ring = geom.coordinates[0];
      return ring ? avgRing(ring) : null;
    }
    if (geom.type === "MultiPolygon") {
      const ring = geom.coordinates[0] && geom.coordinates[0][0];
      return ring ? avgRing(ring) : null;
    }
  } catch {
    return null;
  }
  return null;
}

function alertPolygonStyle(alert) {
  const ev = (alert.event || "").toLowerCase();
  if (ev === "tornado warning") {
    return {
      className: "alert-poly alert-poly--tw",
      color: "#ff1744",
      weight: 2,
      fillColor: "#ff3333",
      fillOpacity: 0.14,
    };
  }
  if (ev === "tornado watch") {
    return {
      className: "alert-poly alert-poly--twa",
      color: "#ffc400",
      weight: 2,
      fillColor: "#ffc400",
      fillOpacity: 0.08,
      dashArray: "10 8",
    };
  }
  return {
    className: "alert-poly",
    color: "#64b5f6",
    weight: 1.5,
    fillColor: "#42a5f5",
    fillOpacity: 0.06,
  };
}

function drawAlertPolygons(alerts) {
  alerts.forEach((a) => {
    if (!a.geometry || !a.geometry.type) return;
    try {
      L.geoJSON(
        { type: "Feature", properties: { id: a.id }, geometry: a.geometry },
        {
          style: () => alertPolygonStyle(a),
          onEachFeature(_feature, layer) {
            layer.bindPopup(
              `<strong>${a.event || "Alert"}</strong><br>${(a.headline || a.area_desc || "").slice(0, 300)}`
            );
          },
        }
      ).addTo(markerLayer);
    } catch (err) {
      console.warn("GeoJSON alert polygon", err);
    }
  });
}

function renderProjectionCone(alert, startLat, startLon) {
  if (!isObservedTornado(alert)) return;
  if (alert.motion_bearing == null || alert.motion_speed_mph == null) return;
  const coneMinutes = 45;
  const baseDistance = (alert.motion_speed_mph * coneMinutes) / 60;
  const widthAngle = 22;
  const tip = destinationPoint(startLat, startLon, alert.motion_bearing, baseDistance);
  const left = destinationPoint(startLat, startLon, alert.motion_bearing - widthAngle, baseDistance * 0.85);
  const right = destinationPoint(
    startLat,
    startLon,
    alert.motion_bearing + widthAngle,
    baseDistance * 0.85
  );
  L.polygon([[startLat, startLon], left, tip, right], {
    className: "threat-cone",
    color: "#ff9a5c",
    fillColor: "#ff5722",
    fillOpacity: 0.16,
    weight: 2,
    lineJoin: "round",
    lineCap: "round",
    dashArray: "10 8",
    smoothFactor: 1.25,
  }).addTo(markerLayer);
}

function renderMap(alerts, reports) {
  clearMap();

  drawAlertPolygons(alerts);

  if (userPosition) {
    if (!liveLocationMarker) {
      liveLocationMarker = L.circleMarker([userPosition.lat, userPosition.lon], {
        radius: 8,
        color: "#4be9ff",
        fillColor: "#2196f3",
        fillOpacity: 0.95,
        weight: 2,
      }).addTo(map);
      liveLocationMarker.bindPopup("<strong>Live Location</strong>");
    } else {
      liveLocationMarker.setLatLng([userPosition.lat, userPosition.lon]);
    }

    if (!liveLocationAccuracy) {
      liveLocationAccuracy = L.circle([userPosition.lat, userPosition.lon], {
        radius: userPosition.accuracy || 100,
        color: "#4be9ff",
        fillColor: "#4be9ff",
        fillOpacity: 0.08,
        weight: 1,
      }).addTo(map);
    } else {
      liveLocationAccuracy.setLatLng([userPosition.lat, userPosition.lon]);
      liveLocationAccuracy.setRadius(userPosition.accuracy || 100);
    }
  }
  alerts.forEach((a) => {
    if (a.is_home_point_match && a.current_lat == null) {
      const localMarker = L.circleMarker([HOME_BASE.lat, HOME_BASE.lon], {
        radius: 10,
        color: "#ffd166",
        fillColor: "#ffd166",
        fillOpacity: 0.9,
        weight: 2,
      });
      localMarker.bindPopup(
        `<strong>Local alert</strong><br>${a.event || "Alert"}<br>${formatMotion(a)}`
      );
      markerLayer.addLayer(localMarker);
      return;
    }
    const animated = getAnimatedPosition(a);
    if (!animated) return;
    const [lat, lon] = animated;
    const marker = L.circleMarker([lat, lon], {
      radius: 9,
      color: "#ff8a95",
      fillColor: "#e53935",
      fillOpacity: 0.92,
      weight: 2,
    });
    marker.bindPopup(
      `<strong>${a.event || "Alert"}</strong><br>${a.distance_miles?.toFixed(1) || "?"} mi<br>${formatMotion(a)}`
    );
    markerLayer.addLayer(marker);
    renderProjectionCone(a, lat, lon);
  });

  reports.forEach((r) => {
    if (r.current_lat == null || r.current_lon == null) return;
    const marker = L.circleMarker([r.current_lat, r.current_lon], {
      radius: 6,
      color: "#38c9ff",
      fillColor: "#38c9ff",
      fillOpacity: 0.9,
    });
    marker.bindPopup(
      `<strong>Tornado Report</strong><br>${r.distance_miles?.toFixed(1) || "?"} mi from base<br>${
        r.location || "Unknown location"
      }, ${r.state || "?"}`
    );
    markerLayer.addLayer(marker);
  });
}

function renderAlerts(alerts) {
  alertsList.innerHTML = "";
  if (!alerts.length) {
    alertsList.innerHTML = '<div class="feed-empty">No alerts in radius for current filters.</div>';
    return;
  }
  alerts.forEach((a) => {
    const card = document.createElement("article");
    const sev = (a.severity || "").toLowerCase();
    const isHot = sev.includes("extreme") || sev.includes("severe");
    card.className = `feed-item${isHot ? " feed-item--severe" : ""}`;
    const typeTag = `<span class="tag tag-info">${a.event || "Alert"}</span>`;
    const severityTag = `<span class="tag ${isHot ? "tag-ev" : "tag-muted"}">${a.severity || "—"}</span>`;
    const motionTag = `<span class="tag tag-warn">${formatMotion(a)}</span>`;
    const det = a.tornado_detection_text ? ` · ${a.tornado_detection_text}` : "";
    const wfo = a.sender_name ? ` · ${a.sender_name}` : "";
    const src = a.source ? ` · ${a.source}` : "";
    const pdsTag = isPdsOrTornadoEmergency(a)
      ? `<span class="tag tag-ev">PDS / TOR-E</span>`
      : "";
    const polyTag =
      a.geometry && a.geometry.type
        ? `<span class="tag tag-muted" title="NWS polygon on map">POLY</span>`
        : "";
    card.innerHTML = `
      <h3>${a.headline || a.event || "Alert"}</h3>
      <div class="feed-meta">${typeTag}${severityTag}${motionTag}${pdsTag}${polyTag}</div>
      <p class="feed-detail"><strong>${a.distance_miles?.toFixed(1) ?? "?"} mi</strong> · ${a.area_desc || "Area N/A"}</p>
      <p class="feed-detail mono">Sent ${fmtUtcShort(a.sent)} · Exp ${fmtUtcShort(a.expires)}${wfo}${src}</p>
      <p class="feed-detail">Cone ${a.projection_minutes} min${det}</p>
    `;
    alertsList.appendChild(card);
  });
}

function renderReports(reports) {
  reportsList.innerHTML = "";
  if (!reports.length) {
    reportsList.innerHTML = '<div class="feed-empty">No SPC tornado reports in radius today.</div>';
    return;
  }
  reports.forEach((r) => {
    const card = document.createElement("article");
    card.className = "feed-item";
    card.innerHTML = `
      <h3>${r.location || "Unknown"}, ${r.state || ""}</h3>
      <div class="feed-meta">
        <span class="tag tag-warn">Report</span>
        <span class="tag tag-info">${r.distance_miles?.toFixed(1) || "?"} mi</span>
      </div>
      <p class="feed-detail">${r.comments || "—"}</p>
    `;
    reportsList.appendChild(card);
  });
}

function enrichAndRadiusFilter(items, itemType) {
  const trackingPoint = getTrackingPoint();
  return items
    .map((i) => {
      const motionFromText = parseMotionFromText(i.description || i.headline || "");
      const apiMotionDeg =
        i.storm_motion_deg != null && Number.isFinite(Number(i.storm_motion_deg))
          ? Number(i.storm_motion_deg)
          : null;
      let explicitSpeed =
        i.storm_motion_mph != null && Number.isFinite(Number(i.storm_motion_mph))
          ? Number(i.storm_motion_mph)
          : null;
      if (explicitSpeed == null && i.storm_motion_kts != null) {
        explicitSpeed = ktsToMph(i.storm_motion_kts);
      }
      let lat = i.lat;
      let lon = i.lon;
      if (itemType === "alert" && i.is_home_point_match && (lat == null || lon == null)) {
        lat = HOME_BASE.lat;
        lon = HOME_BASE.lon;
      }
      if ((lat == null || lon == null) && itemType === "alert" && i.geometry) {
        const c = centroidFromGeoJson(i.geometry);
        if (c) {
          lat = c.lat;
          lon = c.lon;
        }
      }
      if (lat == null || lon == null) return null;
      const dist = distanceMiles(trackingPoint.lat, trackingPoint.lon, Number(lat), Number(lon));

      let motionBearing = motionFromText.bearing;
      let motionDirection = motionFromText.direction;
      if (motionBearing == null && apiMotionDeg != null) {
        motionBearing = trackBearingFromApiMotionDeg(apiMotionDeg);
        motionDirection = bearingToCardinal(motionBearing);
      }

      return {
        ...i,
        item_type: itemType,
        current_lat: Number(lat),
        current_lon: Number(lon),
        distance_miles: dist,
        motion_speed_mph: explicitSpeed ?? motionFromText.speedMph,
        motion_direction: motionDirection,
        motion_bearing: motionBearing,
        projection_minutes: 45,
      };
    })
    .filter(Boolean)
    .filter((i) => i.distance_miles <= RADIUS_MILES);
}

function applyFilters(alerts, reports) {
  const alertType = alertTypeFilter.value;
  const sortMode = sortFilter.value;
  const filteredAlerts = alerts.filter((a) => alertType === "ALL" || a.event === alertType);
  const sortByDistance = (a, b) => a.distance_miles - b.distance_miles;
  const sortBySeverity = (a, b) => {
    const rank = (severity) => {
      const s = (severity || "").toLowerCase();
      if (s.includes("extreme")) return 4;
      if (s.includes("severe")) return 3;
      if (s.includes("moderate")) return 2;
      if (s.includes("minor")) return 1;
      return 0;
    };
    return rank(b.severity) - rank(a.severity) || sortByDistance(a, b);
  };
  if (sortMode === "severity") filteredAlerts.sort(sortBySeverity);
  else filteredAlerts.sort(sortByDistance);
  reports.sort(sortByDistance);
  return { filteredAlerts, filteredReports: reports };
}

function updateStats(alerts, reports) {
  alertCount.textContent = String(alerts.length);
  reportCount.textContent = String(reports.length);
  severeCount.textContent = String(
    alerts.filter((a) => {
      const s = (a.severity || "").toLowerCase();
      return s.includes("severe") || s.includes("extreme");
    }).length
  );
  const candidates = alerts
    .filter((a) => isObservedTornado(a))
    .sort((a, b) => a.distance_miles - b.distance_miles);
  if (!candidates.length) {
    nearestThreat.textContent = "—";
    return;
  }
  const threat = candidates[0];
  if (threat.motion_speed_mph && threat.motion_speed_mph > 0) {
    const etaMinutes = (threat.distance_miles / threat.motion_speed_mph) * 60;
    nearestThreat.textContent = `${threat.distance_miles.toFixed(1)} mi | ${etaMinutes.toFixed(0)} min`;
    return;
  }
  nearestThreat.textContent = `${threat.distance_miles.toFixed(1)} mi`;
}

async function fetchCombined() {
  const response = await fetch("/api/combined");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function renderDashboard() {
  const radiusAlerts = enrichAndRadiusFilter(latestData.alerts, "alert");
  const radiusReports = enrichAndRadiusFilter(latestData.reports, "report");
  const { filteredAlerts, filteredReports } = applyFilters(radiusAlerts, radiusReports);
  displayedAlerts = filteredAlerts;
  displayedReports = filteredReports;
  updateStats(displayedAlerts, displayedReports);
  updateHudExtended(radiusAlerts);
  renderAlerts(displayedAlerts);
  renderReports(displayedReports);
  renderMap(displayedAlerts, displayedReports);
  evaluateCriticalProximity();
  applyChaseMapView();
  updateCockpitGadgets(radiusAlerts);
}

function startMotionAnimation() {
  if (animationTimer) clearInterval(animationTimer);
  animationTimer = setInterval(() => {
    animationSeconds += ANIMATION_STEP_MS / 1000;
    renderMap(displayedAlerts, displayedReports);
    evaluateCriticalProximity();
  }, ANIMATION_STEP_MS);
}

async function loadData() {
  try {
    const payload = await fetchCombined();
    lastHealth = payload.health || null;
    lastOutlook = payload.context?.outlook || null;
    latestData = {
      alerts: payload.alerts?.items || [],
      reports: payload.reports?.items || [],
    };
    animationSeconds = 0;
    renderDashboard();
    initRadar();
    updateOutlookHud(lastOutlook);
    renderDataHealth(lastHealth);
    scheduleNextRefreshDeadline();
    lastUpdated.textContent = `UTC ${new Date().toISOString().slice(11, 19)} · sync OK`;
    logEvent(
      `sync OK · ${latestData.alerts.length} raw alerts · ${latestData.reports.length} reports · ${
        payload.alerts?.source || "?"
      }`
    );
    maybeAnnounceTornadoWarnings();
  } catch (err) {
    lastUpdated.textContent = `Data update failed: ${err.message}`;
    logEvent(`sync FAIL · ${err.message}`);
  }
}

function startAutoRefresh() {
  if (autoRefreshTimer) clearInterval(autoRefreshTimer);
  if (!autoRefreshInput.checked) return;
  const ms = Number(refreshSeconds.value || 60) * 1000;
  autoRefreshTimer = setInterval(loadData, ms);
}

function setRadarVisibility() {
  if (!radarLayer) return;
  if (radarEnabled.checked) {
    radarLayer.addTo(map);
  } else {
    map.removeLayer(radarLayer);
  }
}

function startLiveLocationTracking() {
  if (!navigator.geolocation) {
    locationStatus.textContent = "Tracking unavailable: browser has no geolocation.";
    return;
  }

  locationStatus.textContent = "Requesting live location permission...";
  if (liveLocationWatchId != null) {
    navigator.geolocation.clearWatch(liveLocationWatchId);
  }

  liveLocationWatchId = navigator.geolocation.watchPosition(
    (position) => {
      userPosition = {
        lat: position.coords.latitude,
        lon: position.coords.longitude,
        accuracy: position.coords.accuracy,
      };
      locationStatus.textContent = `Tracking: Live GPS (${userPosition.lat.toFixed(
        4
      )}, ${userPosition.lon.toFixed(4)})`;
      renderDashboard();
    },
    (error) => {
      locationStatus.textContent = `Tracking permission error: ${error.message}`;
    },
    {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 15000,
    }
  );
}

alertTypeFilter.addEventListener("change", renderDashboard);
sortFilter.addEventListener("change", renderDashboard);
autoRefreshInput.addEventListener("change", () => {
  startAutoRefresh();
  scheduleNextRefreshDeadline();
  tickRefreshCountdown();
});
refreshSeconds.addEventListener("change", () => {
  startAutoRefresh();
  scheduleNextRefreshDeadline();
});
refreshBtn.addEventListener("click", loadData);
liveLocationBtn.addEventListener("click", startLiveLocationTracking);
radarEnabled.addEventListener("change", setRadarVisibility);
radarOpacity.addEventListener("input", () => {
  if (!radarLayer) return;
  radarLayer.setOpacity(Number(radarOpacity.value) / 100);
});

if (radarSiteSelect) {
  const saved = localStorage.getItem(RADAR_SITE_KEY);
  if (saved && [...radarSiteSelect.options].some((o) => o.value === saved)) {
    radarSiteSelect.value = saved;
  }
  radarSiteSelect.addEventListener("change", () => {
    localStorage.setItem(RADAR_SITE_KEY, radarSiteSelect.value);
    rebuildRadarLayer();
  });
}

if (muteSiren) {
  muteSiren.checked = localStorage.getItem(MUTE_SIREN_KEY) === "1";
  muteSiren.addEventListener("change", () => {
    localStorage.setItem(MUTE_SIREN_KEY, muteSiren.checked ? "1" : "0");
  });
}

if (chaseMode) {
  chaseMode.checked = localStorage.getItem(CHASE_MODE_KEY) === "1";
  chaseMode.addEventListener("change", () => {
    localStorage.setItem(CHASE_MODE_KEY, chaseMode.checked ? "1" : "0");
    applyChaseMapView();
  });
}

if (basemapSelect) {
  try {
    if (localStorage.getItem(BASEMAP_KEY) === "satellite") basemapSelect.value = "satellite";
  } catch {
    /* ignore */
  }
  basemapSelect.addEventListener("change", () => {
    applyBasemap(basemapSelect.value);
    logEvent(`basemap → ${basemapSelect.value}`);
  });
  if (basemapSelect.value === "satellite") applyBasemap("satellite");
}

if (voiceNewWarnings) {
  try {
    voiceNewWarnings.checked = localStorage.getItem(VOICE_ALERTS_KEY) === "1";
  } catch {
    /* ignore */
  }
  voiceNewWarnings.addEventListener("change", () => {
    try {
      localStorage.setItem(VOICE_ALERTS_KEY, voiceNewWarnings.checked ? "1" : "0");
    } catch {
      /* ignore */
    }
  });
}

if (mapFocusBtn) {
  mapFocusBtn.addEventListener("click", () => {
    toggleMapFocus();
    logEvent("map focus toggled");
  });
}

if (eventLogToggle && eventLogPanel) {
  eventLogToggle.addEventListener("click", () => {
    eventLogPanel.hidden = !eventLogPanel.hidden;
    if (!eventLogPanel.hidden) renderEventLogDom();
  });
}

document.body.addEventListener("click", () => ensureAudioContext(), { passive: true });

document.addEventListener("keydown", (e) => {
  if (isTypingTarget(e.target)) return;
  const key = e.key.toLowerCase();
  if (key === "r") {
    e.preventDefault();
    loadData();
  } else if (key === "g") {
    e.preventDefault();
    startLiveLocationTracking();
  } else if (key === "m") {
    e.preventDefault();
    if (muteSiren) {
      muteSiren.checked = !muteSiren.checked;
      muteSiren.dispatchEvent(new Event("change"));
    }
  } else if (key === "f") {
    e.preventDefault();
    toggleMapFocus();
  } else if (key === "l") {
    e.preventDefault();
    if (eventLogPanel) {
      eventLogPanel.hidden = !eventLogPanel.hidden;
      if (!eventLogPanel.hidden) renderEventLogDom();
    }
  } else if (e.key === "Escape" && criticalOverlay && !criticalOverlay.hidden) {
    criticalAckBtn?.click();
  }
});

if (criticalAckBtn) {
  criticalAckBtn.addEventListener("click", () => {
    sessionStorage.setItem(CRITICAL_SNOOZE_KEY, String(Date.now() + CRITICAL_SNOOZE_MS));
    if (criticalOverlay) criticalOverlay.hidden = true;
    lastCriticalSirenAt = 0;
    logEvent("critical alert acknowledged (15 min snooze)");
  });
}

setInterval(tickRefreshCountdown, 400);
setInterval(updateSoundStatusPill, 2500);
setInterval(tickClockGadgets, 1000);
tickClockGadgets();
refreshNetLamp();
refreshBatteryGadget();
setInterval(refreshBatteryGadget, 90000);

window.addEventListener("online", () => {
  refreshNetLamp();
  logEvent("browser online");
});
window.addEventListener("offline", () => {
  refreshNetLamp();
  logEvent("browser offline");
});

if (fxScanline) {
  try {
    fxScanline.checked = localStorage.getItem(FX_SCANLINE_KEY) === "1";
  } catch {
    /* ignore */
  }
  fxScanline.addEventListener("change", () => {
    try {
      localStorage.setItem(FX_SCANLINE_KEY, fxScanline.checked ? "1" : "0");
    } catch {
      /* ignore */
    }
    applyFxClasses();
  });
}
if (fxNeon) {
  try {
    fxNeon.checked = localStorage.getItem(FX_NEON_KEY) === "1";
  } catch {
    /* ignore */
  }
  fxNeon.addEventListener("change", () => {
    try {
      localStorage.setItem(FX_NEON_KEY, fxNeon.checked ? "1" : "0");
    } catch {
      /* ignore */
    }
    applyFxClasses();
  });
}
applyFxClasses();

if (gadgetRecenterBtn) {
  gadgetRecenterBtn.addEventListener("click", () => {
    map.flyTo([HOME_BASE.lat, HOME_BASE.lon], 8, { duration: 0.85 });
    logEvent("cockpit: ops view (Menomonie)");
  });
}

loadScrapeRadarUrls();
logEvent("Storm Command session start");
updateSoundStatusPill();
loadData();
startAutoRefresh();
startMotionAnimation();
