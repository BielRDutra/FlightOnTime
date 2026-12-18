/**
 * Radar em Canvas HTML5: substitui o mapa quando o Leaflet não está disponível (offline).
 */

import { MONITORED_AIRPORTS, SBBR } from "../../config/airports.js";
import { getAlertMeta, isAlertStatus } from "../../config/alerts.js";
import { RANGE_RINGS_NM } from "../../config/map-layers.js";
import { bearingDeg, DEG2RAD, NM_PER_DEGREE_LAT, projectPoint } from "../../utils/geo.js";

/** Raio visível (NM) e fator de margem. */
const VIEW_RADIUS_NM = 115;
const VIEW_MARGIN = 2.15;
const CLICK_RADIUS_PX = 22;
const DEFAULT_SIZE = Object.freeze({ width: 800, height: 540 });

const RINGS = [
  { nm: RANGE_RINGS_NM.TMA, label: "30 NM TMA", color: "rgba(6, 182, 212, 0.45)" },
  { nm: RANGE_RINGS_NM.SBGO, label: "87 NM SBGO", color: "rgba(56, 189, 248, 0.28)" },
  { nm: RANGE_RINGS_NM.SBUL, label: "180 NM SBUL", color: "rgba(148, 163, 184, 0.2)" }
];

export class CanvasRadar {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {(flight: object) => void} onFlightClick
   */
  constructor(canvas, onFlightClick) {
    this.canvas = canvas;
    this.onFlightClick = onFlightClick;
    this.flights = [];
    this.selectedHex = null;
    this.ringsVisible = true;

    window.addEventListener("resize", () => this.render());
    canvas.addEventListener("click", (ev) => this._handleClick(ev));
  }

  update({ flights = this.flights, selectedHex = this.selectedHex, ringsVisible = this.ringsVisible } = {}) {
    this.flights = flights;
    this.selectedHex = selectedHex;
    this.ringsVisible = ringsVisible;
    this.render();
  }

  _handleClick(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    let closest = null;
    let closestDist = CLICK_RADIUS_PX;
    for (const flight of this.flights) {
      const pt = this._project(flight.lat, flight.lon, rect.width, rect.height);
      const dist = Math.hypot(pt.x - x, pt.y - y);
      if (dist < closestDist) {
        closestDist = dist;
        closest = flight;
      }
    }
    if (closest) this.onFlightClick(closest);
  }

  /** Projeção plana centrada em SBBR. */
  _project(lat, lon, width, height) {
    const pxPerNM = Math.min(width, height) / (VIEW_RADIUS_NM * VIEW_MARGIN);
    const dLatNM = (lat - SBBR.lat) * NM_PER_DEGREE_LAT;
    const dLonNM = (lon - SBBR.lon) * NM_PER_DEGREE_LAT * Math.cos(SBBR.lat * DEG2RAD);
    return { x: width / 2 + dLonNM * pxPerNM, y: height / 2 - dLatNM * pxPerNM, scale: pxPerNM };
  }

  render() {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : DEFAULT_SIZE.width;
    const height = parent ? parent.clientHeight : DEFAULT_SIZE.height;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = width * dpr;
    this.canvas.height = height * dpr;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    const ctx = this.canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const project = (lat, lon) => this._project(lat, lon, width, height);

    drawBackground(ctx, width, height);
    if (this.ringsVisible) drawRings(ctx, project(SBBR.lat, SBBR.lon));
    drawRunways(ctx, project);
    drawAirports(ctx, project);
    this.flights.forEach((flight) => drawFlight(ctx, flight, project));
  }
}

function drawBackground(ctx, width, height) {
  const grad = ctx.createRadialGradient(width / 2, height / 2, 20, width / 2, height / 2, Math.max(width, height) * 0.7);
  grad.addColorStop(0, "#0b192c");
  grad.addColorStop(1, "#060a12");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawRings(ctx, center) {
  RINGS.forEach((ring) => {
    const radius = ring.nm * center.scale;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = 1.2;
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px monospace";
    ctx.fillText(ring.label, center.x + 6, center.y - radius + 12);
    ctx.restore();
  });
}

/** Pistas e cone de aproximação da cabeceira 11 (10 NM). */
function drawRunways(ctx, project) {
  SBBR.runways.forEach((rwy) => {
    const p1 = project(rwy.lat1, rwy.lon1);
    const p2 = project(rwy.lat2, rwy.lon2);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    const outbound = bearingDeg(rwy.lat2, rwy.lon2, rwy.lat1, rwy.lon1);
    const coneLeft = project(...projectPoint(rwy.lat1, rwy.lon1, outbound - 7, 10));
    const coneRight = project(...projectPoint(rwy.lat1, rwy.lon1, outbound + 7, 10));
    ctx.fillStyle = "rgba(6, 182, 212, 0.12)";
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(coneLeft.x, coneLeft.y);
    ctx.lineTo(coneRight.x, coneRight.y);
    ctx.closePath();
    ctx.fill();
  });
}

function drawAirports(ctx, project) {
  MONITORED_AIRPORTS.forEach((apt) => {
    const pt = project(apt.lat, apt.lon);
    ctx.fillStyle = apt.icao === SBBR.icao ? "#06b6d4" : "#94a3b8";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = "bold 11px monospace";
    ctx.fillText(apt.icao, pt.x + 7, pt.y + 4);
  });
}

const WATCHED_COLOR = "#22d3ee";

function drawFlight(ctx, flight, project) {
  const isAlert = isAlertStatus(flight.statusType);
  const color = flight.watched && !isAlert ? WATCHED_COLOR : getAlertMeta(flight.statusType).color;
  const pt = project(flight.lat, flight.lon);

  if (flight.history && flight.history.length >= 2) {
    ctx.strokeStyle = color;
    ctx.lineWidth = isAlert ? 2 : 1;
    ctx.beginPath();
    flight.history.forEach((h, idx) => {
      const p = project(h.lat, h.lon);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }

  // Seta na direção da proa
  ctx.save();
  ctx.translate(pt.x, pt.y);
  ctx.rotate((flight.track || 0) * DEG2RAD);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (isAlert || flight.watched) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 13, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 10px monospace";
  ctx.fillText(flight.watched ? `★ ${flight.callsign}` : flight.callsign, pt.x + 10, pt.y + 3);
}
