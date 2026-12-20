/**
 * Catálogo publicado pelo painel de administração (somente leitura):
 * estações VHF e avisos do site.
 */

import { getJsonIfOk } from "./http.js";

export async function fetchAtcStations() {
  const data = await getJsonIfOk("/api/atc-stations", { cache: "no-store" });
  return Array.isArray(data?.stations) ? data.stations : [];
}

export async function fetchNotices() {
  const data = await getJsonIfOk("/api/notices", { cache: "no-store" });
  return Array.isArray(data?.notices) ? data.notices : [];
}
