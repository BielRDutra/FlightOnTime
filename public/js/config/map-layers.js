/**
 * Camadas de mapa base (Leaflet), na ordem do botão "trocar mapa" e da aba Mapa.
 */

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";

// Créditos exigidos pelos provedores de mapa (aparecem no canto do mapa)
const ESRI_CREDIT = "Tiles &copy; Esri &mdash; Esri, Maxar, Earthstar Geographics, USGS e comunidade GIS";
const OPENTOPOMAP_CREDIT =
  'Dados &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, SRTM' +
  ' | Estilo &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA)';

/** Créditos das fontes de dados ao vivo (adsb.fi exige citação com link). */
export const DATA_CREDITS =
  'ADS-B: <a href="https://www.flightradar24.com" target="_blank" rel="noopener">Flightradar24</a> &middot; <a href="https://adsb.fi" target="_blank" rel="noopener">adsb.fi</a>' +
  ' &middot; <a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a> (ODbL)' +
  ' &middot; METAR: <a href="https://aviationweather.gov" target="_blank" rel="noopener">NOAA AWC</a>';

export const MAP_LAYERS = Object.freeze({
  satellite: {
    label: "Mapa: Satélite Aviônico",
    shortName: "Satélite Aviônico",
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    overlayUrl: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
    overlayOptions: { maxNativeZoom: 16, maxZoom: 19, opacity: 0.85 },
    options: { maxNativeZoom: 18, maxZoom: 19, attribution: ESRI_CREDIT },
    themeClass: "map-theme-satellite"
  },
  relief: {
    label: "Mapa: Relevo 3D",
    shortName: "Relevo 3D",
    url: `${ESRI}/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}`,
    overlayUrl: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`,
    overlayOptions: { maxNativeZoom: 16, maxZoom: 19, opacity: 0.92 },
    options: { maxNativeZoom: 13, maxZoom: 19, attribution: ESRI_CREDIT }
  },
  topo: {
    label: "Mapa: Relevo Curvas",
    shortName: "Relevo Curvas",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    options: { maxNativeZoom: 17, maxZoom: 19, subdomains: "abc", attribution: OPENTOPOMAP_CREDIT }
  },
  esriTopo: {
    label: "Mapa: Topográfico",
    shortName: "Topográfico",
    url: `${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`,
    options: { maxNativeZoom: 18, maxZoom: 19, attribution: ESRI_CREDIT }
  },
  dark: {
    label: "Mapa: ATC Escuro",
    shortName: "ATC Escuro",
    url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
    options: { maxNativeZoom: 18, maxZoom: 19, attribution: ESRI_CREDIT },
    themeClass: "map-theme-dark"
  },
  voyager: {
    label: "Mapa: Ruas Claro",
    shortName: "Ruas Claro",
    url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
    options: { maxNativeZoom: 18, maxZoom: 19, attribution: ESRI_CREDIT }
  }
});

export const MAP_LAYER_ORDER = Object.freeze(["satellite", "relief", "topo", "esriTopo", "dark", "voyager"]);
export const DEFAULT_MAP_LAYER = "satellite";
export const DEFAULT_OVERLAY_OPTIONS = Object.freeze({ maxNativeZoom: 16, maxZoom: 19, opacity: 0.85 });
export const MAP_THEME_CLASSES = Object.freeze(["map-theme-dark", "map-theme-satellite"]);

/** Camada válida: a informada, se existir, ou a padrão. */
export function resolveMapLayer(key) {
  return MAP_LAYERS[key] ? key : DEFAULT_MAP_LAYER;
}

/** Anéis de alcance ao redor da base (NM): TMA, limite da faixa de órbitas e alcance externo. */
export const RANGE_RINGS_NM = Object.freeze({ TMA: 30, HOLDING: 87, OUTER: 180 });
export const APPROACH_CONE_LENGTH_NM = 10;
export const APPROACH_CONE_HALF_ANGLE_DEG = 7;
/** Eixo estendido das pistas desenhado no mapa (NM). */
export const RUNWAY_EXTENSION_NM = 12;
