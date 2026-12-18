/**
 * Consultas de status ao servidor: receptores VHF e APK Android.
 */

import { getJson } from "./http.js";

export function fetchAtcStationsStatus(force = false) {
  return getJson(`/api/atc-status${force ? "?force=1" : ""}`, { cache: "no-store" });
}

export function fetchApkStatus(forceSync = false) {
  return getJson(`/api/apk-status${forceSync ? "?sync=1" : ""}`, { cache: "no-store" });
}
