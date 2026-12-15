/**
 * Funções geodésicas (distâncias em milhas náuticas, rumos em graus).
 */

import { SBBR, SBBR_RUNWAY_HEADING_11, SBBR_RUNWAY_HEADING_29 } from "../config/airports.js";

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const EARTH_RADIUS_NM = 3440.065;
export const METERS_PER_NM = 1852;
export const NM_PER_DEGREE_LAT = 60;

/** Diferença máxima de proa para considerar a aeronave alinhada às pistas. */
const RUNWAY_TRACK_TOLERANCE_DEG = 32;
/** Diferença máxima de marcação para considerar a aeronave no eixo da pista. */
const RUNWAY_AXIS_TOLERANCE_DEG = 25;
/** Abaixo desta distância, qualquer posição conta como "sobre a pista". */
const RUNWAY_PROXIMITY_NM = 2.5;

export function haversineNM(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_NM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(lat1, lon1, lat2, lon2) {
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dLam = (lon2 - lon1) * DEG2RAD;
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  return ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
}

/** Diferença absoluta entre dois ângulos (0..180). Valores ausentes contam como 180. */
export function angleDiff(a, b) {
  if (a == null || b == null) return 180;
  return Math.abs((a - b + 540) % 360 - 180);
}

/** Diferença com sinal de ``fromDeg`` para ``toDeg`` (-180..180). */
export function signedAngleDiff(fromDeg, toDeg) {
  return ((toDeg - fromDeg + 540) % 360) - 180;
}

/** Ponto a ``distNM`` milhas no rumo ``brgDeg``. Retorna ``[lat, lon]``. */
export function projectPoint(lat, lon, brgDeg, distNM) {
  const angDist = distNM / EARTH_RADIUS_NM;
  const brg = brgDeg * DEG2RAD;
  const lat1 = lat * DEG2RAD;
  const lon1 = lon * DEG2RAD;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angDist) +
    Math.cos(lat1) * Math.sin(angDist) * Math.cos(brg)
  );
  const lon2 = lon1 + Math.atan2(
    Math.sin(brg) * Math.sin(angDist) * Math.cos(lat1),
    Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2)
  );
  return [lat2 * RAD2DEG, lon2 * RAD2DEG];
}

function isNearAnyRunwayHeading(angle, toleranceDeg) {
  return angleDiff(angle, SBBR_RUNWAY_HEADING_11) <= toleranceDeg ||
    angleDiff(angle, SBBR_RUNWAY_HEADING_29) <= toleranceDeg;
}

export function isAlignedWithSBBRRunways(track) {
  if (track == null) return false;
  return isNearAnyRunwayHeading(track, RUNWAY_TRACK_TOLERANCE_DEG);
}

export function isOnSBBRRunwayAxis(lat, lon, distNM) {
  if (distNM <= RUNWAY_PROXIMITY_NM) return true;
  const bearingToAirport = bearingDeg(lat, lon, SBBR.lat, SBBR.lon);
  const bearingFromAirport = bearingDeg(SBBR.lat, SBBR.lon, lat, lon);
  return isNearAnyRunwayHeading(bearingToAirport, RUNWAY_AXIS_TOLERANCE_DEG) ||
    isNearAnyRunwayHeading(bearingFromAirport, RUNWAY_AXIS_TOLERANCE_DEG);
}
