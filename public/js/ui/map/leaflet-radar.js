/**
 * Mapa radar com Leaflet: camadas base, anéis, pistas e marcadores de aeronaves.
 *
 * Os marcadores são reaproveitados entre leituras: quando só a proa ou o rótulo
 * mudam, o elemento existente é ajustado em vez de recriado.
 */

/* global L */
import { AIRPORTS_LOOKUP, IATA_BY_ICAO } from "../../config/airports.js";
import { BASE, MONITORED_AIRPORTS } from "../../config/base-airport.js";
import { getAlertMeta, isAlertStatus } from "../../config/alerts.js";
import {
  APPROACH_CONE_HALF_ANGLE_DEG,
  APPROACH_CONE_LENGTH_NM,
  DATA_CREDITS,
  DEFAULT_MAP_LAYER,
  DEFAULT_OVERLAY_OPTIONS,
  MAP_LAYERS,
  MAP_THEME_CLASSES,
  RANGE_RINGS_NM,
  RUNWAY_EXTENSION_NM
} from "../../config/map-layers.js";
import { escapeHtml, formatFlightLevel } from "../../utils/format.js";
import { bearingDeg, haversineNM, METERS_PER_NM, projectPoint } from "../../utils/geo.js";
import { getAircraftCategory, getAircraftSvg, getAltitudeColor } from "./aircraft-icon.js";

const SELECTED_COLOR = "#ff7a00";
const RUNWAY_COLOR = "#fbbf24";
const CONE_COLOR = "#38bdf8";
const Z_OFFSET = Object.freeze({ selected: 800, alert: 500, normal: 0 });
const DEFAULT_ZOOM = 8;

/** Rótulos aparecem perto da base ou com zoom suficiente (sempre para selecionado, alerta e monitorado). */
const LABEL_RADIUS_NM = 45;
const LABEL_MIN_ZOOM = 8;
/** Pontos da trilha curta dos voos comuns. */
const SHORT_TRAIL_POINTS = 10;
/** Vetor de proa: posição estimada em ~2 min, entre 1,5 e 18 NM. */
const HEADING_VECTOR = Object.freeze({ minutes: 2, minNM: 1.5, maxNM: 18, minSpeedKt: 20 });
/** Camada sem nenhum tile carregado depois de tantos erros é considerada fora do ar. */
const TILE_ERRORS_BEFORE_FALLBACK = 6;
/** O Leaflet precisa medir o contêiner de novo depois que o layout assenta. */
const RESIZE_DELAYS_MS = [150, 600];

const RINGS = [
  { nm: RANGE_RINGS_NM.TMA, label: "30 NM • TMA", color: "#38bdf8", weight: 1.5, dash: "5 5", opacity: 0.72, cls: "" },
  { nm: RANGE_RINGS_NM.HOLDING, label: "87 NM • ÓRBITA", color: "#f59e0b", weight: 1.4, dash: "8 6", opacity: 0.55, cls: "amber" },
  { nm: RANGE_RINGS_NM.OUTER, label: "180 NM", color: "#94a3b8", weight: 1.0, dash: "4 10", opacity: 0.28, cls: "" }
];
const RING_LABEL_BEARING_DEG = 45;

/** Radiais cardeais entre os anéis de 30 e 87 NM. */
const RADIALS = [
  { deg: 0, text: "360°" },
  { deg: 90, text: "090°" },
  { deg: 180, text: "180°" },
  { deg: 270, text: "270°" }
];
const RADIAL_LABEL_NM = 58;

/** Só pistas com as duas cabeceiras medidas são desenhadas (sem chute de posição). */
const hasThresholds = (rwy) => rwy.lat1 != null && rwy.lat2 != null;

export class LeafletRadar {
  /**
   * @param {string} containerId
   * @param {object} options
   * @param {(flight: object) => void} options.onMarkerClick
   * @param {() => void} options.onZoomEnd chamado depois de cada zoom (rótulos dependem do zoom)
   * @param {() => void} options.onTilesFailed camada atual sem nenhum tile carregado
   * @param {string} [options.initialLayer]
   */
  constructor(containerId, { onMarkerClick, onZoomEnd, onTilesFailed, initialLayer = DEFAULT_MAP_LAYER }) {
    this.onMarkerClick = onMarkerClick;
    this.onTilesFailed = onTilesFailed;
    this.container = document.getElementById(containerId);
    this.map = L.map(containerId, {
      center: [BASE.lat, BASE.lon],
      zoom: DEFAULT_ZOOM,
      zoomControl: true,
      attributionControl: true,
      preferCanvas: true
    });
    this.map.attributionControl.setPrefix(DATA_CREDITS);
    this.baseLayer = null;
    this.overlayLayer = null;
    this.setBaseLayer(initialLayer);

    this.staticLayer = L.layerGroup().addTo(this.map);
    this.trailsLayer = L.layerGroup().addTo(this.map);
    this.aircraftLayer = L.layerGroup().addTo(this.map);
    this.markersByHex = new Map();
    this.flightByHex = new Map();

    RESIZE_DELAYS_MS.forEach((delay) => setTimeout(() => this.invalidateSize(), delay));
    this.map.on("zoomend", onZoomEnd);
    this._bindCursorHud();
  }

  /** Mostra radial e distância da base sob o cursor. */
  _bindCursorHud() {
    const hud = document.getElementById("mapCursorHud");
    if (!hud) return;
    this.map.on("mousemove", (event) => {
      if (!event?.latlng) return;
      const { lat, lng } = event.latlng;
      const dist = haversineNM(BASE.lat, BASE.lon, lat, lng);
      const radial = String(Math.round(bearingDeg(BASE.lat, BASE.lon, lat, lng)) % 360).padStart(3, "0");
      hud.textContent = `RDL ${radial}° • ${dist.toFixed(1)} NM ${BASE.icao}`;
      hud.classList.remove("hidden");
    });
    this.map.on("mouseout", () => hud.classList.add("hidden"));
  }

  /** @returns {string} rótulo da camada aplicada */
  setBaseLayer(key) {
    const cfg = MAP_LAYERS[key] || MAP_LAYERS[DEFAULT_MAP_LAYER];
    MAP_THEME_CLASSES.forEach((cls) => this.container?.classList.toggle(cls, cfg.themeClass === cls));

    if (this.overlayLayer) {
      this.map.removeLayer(this.overlayLayer);
      this.overlayLayer = null;
    }
    if (this.baseLayer) this.map.removeLayer(this.baseLayer);

    const layer = L.tileLayer(cfg.url, cfg.options);
    this._watchTileFailures(layer);
    this.baseLayer = layer.addTo(this.map);
    if (cfg.overlayUrl) {
      this.overlayLayer = L.tileLayer(cfg.overlayUrl, cfg.overlayOptions || DEFAULT_OVERLAY_OPTIONS).addTo(this.map);
      this.overlayLayer.bringToBack?.();
    }
    this.baseLayer.bringToBack?.();
    return cfg.label;
  }

  /** Avisa quando a camada não carrega nenhum tile (servidor fora do ar ou bloqueado). */
  _watchTileFailures(layer) {
    let loaded = 0;
    let errors = 0;
    layer.on("tileload", () => {
      loaded += 1;
    });
    layer.on("tileerror", () => {
      errors += 1;
      if (this.baseLayer === layer && loaded === 0 && errors === TILE_ERRORS_BEFORE_FALLBACK) this.onTilesFailed();
    });
  }

  drawStaticOverlays(ringsVisible) {
    this.staticLayer.clearLayers();
    if (ringsVisible) {
      RINGS.forEach((ring) => this._drawRing(ring));
      RADIALS.forEach((radial) => this._drawRadial(radial));
    }
    BASE.runways.filter(hasThresholds).forEach((rwy) => this._drawRunway(rwy));
    MONITORED_AIRPORTS.forEach((apt) => this._drawAirportPin(apt));
  }

  _drawRing(ring) {
    L.circle([BASE.lat, BASE.lon], {
      radius: ring.nm * METERS_PER_NM,
      color: ring.color,
      weight: ring.weight,
      opacity: ring.opacity,
      dashArray: ring.dash,
      fill: false,
      interactive: false
    }).addTo(this.staticLayer);

    this._addLabel(projectPoint(BASE.lat, BASE.lon, RING_LABEL_BEARING_DEG, ring.nm), `<div class="ring-label-pill ${ring.cls}">${ring.label}</div>`);
  }

  _drawRadial({ deg, text }) {
    L.polyline([projectPoint(BASE.lat, BASE.lon, deg, RANGE_RINGS_NM.TMA), projectPoint(BASE.lat, BASE.lon, deg, RANGE_RINGS_NM.HOLDING)], {
      color: CONE_COLOR,
      weight: 0.9,
      opacity: 0.22,
      dashArray: "3 7",
      interactive: false
    }).addTo(this.staticLayer);
    this._addLabel(projectPoint(BASE.lat, BASE.lon, deg, RADIAL_LABEL_NM), `<div class="radial-deg-tag">${text}</div>`);
  }

  _addLabel(latLon, html) {
    L.marker(latLon, { interactive: false, icon: L.divIcon({ className: "ring-label-icon", html }) }).addTo(this.staticLayer);
  }

  /**
   * Pista, eixos estendidos e cones de aproximação nas duas cabeceiras.
   * O rumo vem das próprias cabeceiras, para o eixo continuar exatamente a pista.
   */
  _drawRunway(rwy) {
    L.polyline([[rwy.lat1, rwy.lon1], [rwy.lat2, rwy.lon2]], { color: RUNWAY_COLOR, weight: 3.5, opacity: 0.95 })
      .addTo(this.staticLayer);
    this._drawApproach(rwy.lat1, rwy.lon1, bearingDeg(rwy.lat2, rwy.lon2, rwy.lat1, rwy.lon1));
    this._drawApproach(rwy.lat2, rwy.lon2, bearingDeg(rwy.lat1, rwy.lon1, rwy.lat2, rwy.lon2));
  }

  _drawApproach(lat, lon, outboundHeading) {
    L.polyline([[lat, lon], projectPoint(lat, lon, outboundHeading, RUNWAY_EXTENSION_NM)], {
      color: CONE_COLOR,
      weight: 1.1,
      opacity: 0.55,
      dashArray: "4 6",
      interactive: false
    }).addTo(this.staticLayer);

    const left = projectPoint(lat, lon, outboundHeading - APPROACH_CONE_HALF_ANGLE_DEG, APPROACH_CONE_LENGTH_NM);
    const right = projectPoint(lat, lon, outboundHeading + APPROACH_CONE_HALF_ANGLE_DEG, APPROACH_CONE_LENGTH_NM);
    L.polygon([[lat, lon], left, right], {
      color: CONE_COLOR,
      weight: 0.9,
      opacity: 0.35,
      fillColor: CONE_COLOR,
      fillOpacity: 0.07,
      interactive: false
    }).addTo(this.staticLayer);
  }

  _drawAirportPin(apt) {
    const isMain = apt.icao === BASE.icao;
    const iata = IATA_BY_ICAO[apt.icao] || apt.icao;
    const city = apt.city ? ` (${apt.city})` : "";
    L.marker([apt.lat, apt.lon], {
      icon: L.divIcon({
        className: "airport-marker-wrap",
        html: `<div class="fr24-airport-pin ${isMain ? "main" : ""}">${isMain ? `${iata} • ${apt.icao}` : iata}</div>`,
        iconAnchor: [24, 9]
      })
    })
      .bindTooltip(escapeHtml(`${apt.icao} — ${apt.name}${city}`))
      .addTo(this.staticLayer);
  }

  centerOn(lat, lon, zoom) {
    this.map.setView([lat, lon], zoom, { animate: true });
  }

  focus(flight) {
    this.map.setView([flight.lat, flight.lon], Math.max(this.map.getZoom(), 9), { animate: true });
  }

  invalidateSize() {
    this.map.invalidateSize();
  }

  renderFlights(flights, selectedHex, labelsVisible = true) {
    this.trailsLayer.clearLayers();
    this.flightByHex = new Map(flights.map((flight) => [flight.hex, flight]));
    const zoom = this.map.getZoom();
    const seen = new Set();

    for (const flight of flights) {
      seen.add(flight.hex);
      const isSelected = flight.hex === selectedHex;
      const isAlert = isAlertStatus(flight.statusType);
      const color = markerColor(flight, isSelected, isAlert);
      const highlighted = isSelected || isAlert;
      const showLabel = labelsVisible && (highlighted || flight.distBase <= LABEL_RADIUS_NM || zoom >= LABEL_MIN_ZOOM);

      this._drawTrail(flight, isSelected, highlighted);
      if (isSelected || isAlert) this._drawHeadingVector(flight, color);
      if (isSelected) this._drawDestinationVector(flight);
      this._upsertMarker(flight, { color, isSelected, isAlert, showLabel });
    }
    this._removeMarkersNotIn(seen);
  }

  /** Trilha colorida por altitude para os destacados; curta e discreta para os demais. */
  _drawTrail(flight, isSelected, highlighted) {
    const history = flight.history;
    if (!history || history.length < 2) return;
    if (!highlighted) {
      const tail = history.slice(-SHORT_TRAIL_POINTS);
      L.polyline(tail.map((h) => [h.lat, h.lon]), { color: RUNWAY_COLOR, weight: 1.2, opacity: 0.4, interactive: false })
        .addTo(this.trailsLayer);
      return;
    }
    for (let i = 1; i < history.length; i++) {
      const prev = history[i - 1];
      const curr = history[i];
      L.polyline([[prev.lat, prev.lon], [curr.lat, curr.lon]], {
        color: getAltitudeColor(curr.alt),
        weight: isSelected ? 3.2 : 2.6,
        opacity: 0.92,
        interactive: false
      }).addTo(this.trailsLayer);
    }
  }

  /** Linha tracejada até onde a aeronave estará em ~2 minutos. */
  _drawHeadingVector(flight, color) {
    if (flight.track == null || flight.gs <= HEADING_VECTOR.minSpeedKt) return;
    const distNM = Math.max(HEADING_VECTOR.minNM, Math.min(HEADING_VECTOR.maxNM, (flight.gs / 60) * HEADING_VECTOR.minutes));
    L.polyline([[flight.lat, flight.lon], projectPoint(flight.lat, flight.lon, flight.track, distNM)], {
      color,
      weight: 1.8,
      opacity: 0.85,
      dashArray: "4 4",
      interactive: false
    }).addTo(this.trailsLayer);
  }

  _drawDestinationVector(flight) {
    const destination = AIRPORTS_LOOKUP[flight.destination];
    if (!flight.destination || !destination) return;
    L.polyline([[flight.lat, flight.lon], [destination.lat, destination.lon]], {
      color: RUNWAY_COLOR,
      weight: 1.6,
      opacity: 0.85,
      dashArray: "6 8",
      interactive: false
    }).addTo(this.trailsLayer);
  }

  _upsertMarker(flight, { color, isSelected, isAlert, showLabel }) {
    const view = markerView(flight, { color, isSelected, isAlert, showLabel });
    let marker = this.markersByHex.get(flight.hex);

    if (!marker) {
      marker = L.marker([flight.lat, flight.lon], { icon: markerIcon(view), zIndexOffset: view.zIndexOffset });
      // O clique usa sempre a leitura mais recente do voo
      marker.on("click", () => this.onMarkerClick(this.flightByHex.get(flight.hex) || flight));
      marker.addTo(this.aircraftLayer);
      marker.view = view;
      this.markersByHex.set(flight.hex, marker);
      return;
    }

    marker.setLatLng([flight.lat, flight.lon]);
    if (marker.view.zIndexOffset !== view.zIndexOffset) marker.setZIndexOffset(view.zIndexOffset);
    if (!patchMarkerElement(marker, view)) marker.setIcon(markerIcon(view));
    marker.view = view;
  }

  _removeMarkersNotIn(seenHexes) {
    for (const [hex, marker] of this.markersByHex.entries()) {
      if (!seenHexes.has(hex)) {
        this.aircraftLayer.removeLayer(marker);
        this.markersByHex.delete(hex);
      }
    }
  }
}

/** Alerta tem prioridade; depois selecionado. */
function markerColor(flight, isSelected, isAlert) {
  if (isAlert) return getAlertMeta(flight.statusType).color;
  if (isSelected) return SELECTED_COLOR;
  return getAlertMeta(flight.statusType).color;
}

/** Tudo o que define a aparência do marcador. ``styleKey`` muda quando o ícone precisa ser recriado. */
function markerView(flight, { color, isSelected, isAlert, showLabel }) {
  const labelText = isSelected
    ? `${flight.callsign} • ${formatFlightLevel(flight.alt, flight.isGround)} • ${Math.round(flight.gs)}kt`
    : flight.callsign;
  const labelClass = isSelected ? "selected" : "";
  return {
    aircraftType: flight.aircraftType,
    color,
    isSelected,
    isAlert,
    rotation: Math.round(flight.track != null ? flight.track : 0),
    labelText,
    labelClass,
    showLabel,
    styleKey: `${getAircraftCategory(flight.aircraftType)}|${color}|${isAlert ? 1 : 0}|${isSelected ? 1 : 0}|${labelClass}`,
    zIndexOffset: isSelected ? Z_OFFSET.selected : isAlert ? Z_OFFSET.alert : Z_OFFSET.normal
  };
}

/**
 * Ajusta proa e rótulo no elemento já desenhado.
 * @returns {boolean} ``false`` se o estilo mudou e o ícone precisa ser recriado
 */
function patchMarkerElement(marker, view) {
  const el = marker.getElement();
  const previous = marker.view;
  if (!el || previous.styleKey !== view.styleKey) return false;

  if (previous.rotation !== view.rotation) {
    const svg = el.querySelector("svg");
    if (svg) svg.style.transform = `rotate(${view.rotation}deg)`;
  }
  if (previous.labelText !== view.labelText || previous.showLabel !== view.showLabel) {
    const label = el.querySelector(".aircraft-label");
    if (label) {
      label.textContent = view.labelText;
      label.classList.toggle("hidden-label", !view.showLabel);
    }
  }
  return true;
}

function markerIcon(view) {
  const svg = getAircraftSvg(view.aircraftType, view.color, view.rotation, view.isSelected, view.isAlert);
  const labelClass = ["aircraft-label", view.labelClass, view.showLabel ? "" : "hidden-label"].filter(Boolean).join(" ");
  const borderStyle = view.isAlert && !view.isSelected ? `border-color:${view.color}` : "";
  return L.divIcon({
    className: "aircraft-marker-wrap",
    html: `
          <div class="fr24-plane-marker" style="color:${view.color}">
            ${view.isAlert ? '<span class="aircraft-pulse-ring"></span>' : ""}
            ${svg}
            <span class="${labelClass}" style="${borderStyle}">${escapeHtml(view.labelText)}</span>
          </div>
        `,
    iconSize: [0, 0]
  });
}
