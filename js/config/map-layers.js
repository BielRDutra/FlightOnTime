/**
 * Camadas de mapa base (Leaflet), na ordem do botão "trocar mapa" e da aba Mapa.
 */

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";

export const MAP_LAYERS = Object.freeze({
  satellite: {
    label: "Mapa: Satélite Aviônico",
    shortName: "Satélite Aviônico",
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    overlayUrl: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
    overlayOptions: { maxNativeZoom: 16, maxZoom: 19, opacity: 0.85 },
    options: { maxNativeZoom: 18, maxZoom: 19 },
    themeClass: "map-theme-satellite"
  },
  relief: {
    label: "Mapa: Relevo 3D",
    shortName: "Relevo 3D",
    url: `${ESRI}/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}`,
    overlayUrl: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`,
    overlayOptions: { maxNativeZoom: 16, maxZoom: 19, opacity: 0.92 },
    options: { maxNativeZoom: 13, maxZoom: 19 }
  },
  topo: {
    label: "Mapa: Relevo Curvas",
    shortName: "Relevo Curvas",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    options: { maxNativeZoom: 17, maxZoom: 19, subdomains: "abc" }
  },
  esriTopo: {
    label: "Mapa: Topográfico",
    shortName: "Topográfico",
    url: `${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`,
    options: { maxNativeZoom: 18, maxZoom: 19 }
  },
  dark: {
    label: "Mapa: ATC Escuro",
    shortName: "ATC Escuro",
    url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
    options: { maxNativeZoom: 18, maxZoom: 19 },
    themeClass: "map-theme-dark"
  },
  voyager: {
    label: "Mapa: Ruas Claro",
    shortName: "Ruas Claro",
    url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
    options: { maxNativeZoom: 18, maxZoom: 19 }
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
