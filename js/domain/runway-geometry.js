/**
 * Geometria das pistas da base: proa alinhada às cabeceiras e posição no eixo estendido.
 */

import { BASE } from "../config/base-airport.js";
import { angleDiff, bearingDeg } from "../utils/geo.js";

/** Diferença máxima de proa para considerar a aeronave alinhada às pistas. */
const RUNWAY_TRACK_TOLERANCE_DEG = 32;
/** Diferença máxima de marcação para considerar a aeronave no eixo da pista. */
const RUNWAY_AXIS_TOLERANCE_DEG = 25;
/** Abaixo desta distância, qualquer posição conta como "sobre a pista". */
const RUNWAY_PROXIMITY_NM = 2.5;

function isNearAnyRunwayHeading(angle, toleranceDeg) {
  return BASE.runwayHeadings.some((heading) => angleDiff(angle, heading) <= toleranceDeg);
}

export function isAlignedWithBaseRunways(track) {
  if (track == null) return false;
  return isNearAnyRunwayHeading(track, RUNWAY_TRACK_TOLERANCE_DEG);
}

export function isOnBaseRunwayAxis(lat, lon, distNM) {
  if (distNM <= RUNWAY_PROXIMITY_NM) return true;
  const bearingToAirport = bearingDeg(lat, lon, BASE.lat, BASE.lon);
  const bearingFromAirport = bearingDeg(BASE.lat, BASE.lon, lat, lon);
  return isNearAnyRunwayHeading(bearingToAirport, RUNWAY_AXIS_TOLERANCE_DEG) ||
    isNearAnyRunwayHeading(bearingFromAirport, RUNWAY_AXIS_TOLERANCE_DEG);
}
