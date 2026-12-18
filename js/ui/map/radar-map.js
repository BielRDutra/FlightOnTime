/**
 * Fachada do mapa radar: usa Leaflet quando disponível e Canvas como contingência.
 */

/* global L */
import { BASE } from "../../config/base-airport.js";
import { MAP_LAYER_ORDER, MAP_LAYERS, resolveMapLayer } from "../../config/map-layers.js";
import { byId } from "../../utils/dom.js";
import { CanvasRadar } from "./canvas-radar.js";
import { LeafletRadar } from "./leaflet-radar.js";

const DEFAULT_ZOOM = 8;
/** Espera o layout assentar antes de medir o mapa de novo (banner, rotação, teclado). */
const RESIZE_DEBOUNCE_MS = 120;

export class RadarMapController {
  /**
   * @param {object} options
   * @param {(flight: object) => void} options.onSelectFlight
   * @param {(key: string) => void} [options.onLayerChange] camada trocada (pelo usuário ou por falha de tiles)
   * @param {string} [options.initialLayer]
   */
  constructor({ onSelectFlight, onLayerChange = () => {}, initialLayer }) {
    this.onSelectFlight = onSelectFlight;
    this.onLayerChange = onLayerChange;
    this.layerKey = resolveMapLayer(initialLayer);
    this.tileFallbacks = 0;
    this.ringsVisible = true;
    this.labelsVisible = true;
    this.latestFlights = [];
    this.selectedHex = null;
    this.resizeTimer = null;
    this.leaflet = this._createLeaflet();
    this.canvas = this.leaflet ? null : this._createCanvasFallback();
  }

  /** Mapa Leaflet (null quando o Leaflet não carregou). */
  get map() {
    return this.leaflet ? this.leaflet.map : null;
  }

  get useCanvas() {
    return !this.leaflet;
  }

  get layerLabel() {
    return MAP_LAYERS[this.layerKey].label;
  }

  get layerShortName() {
    return MAP_LAYERS[this.layerKey].shortName;
  }

  _createLeaflet() {
    if (typeof L === "undefined" || !byId("map")) return null;
    try {
      const radar = new LeafletRadar("map", {
        onMarkerClick: (flight) => this._select(flight),
        onZoomEnd: () => {
          if (this.latestFlights.length) this._render();
        },
        onTilesFailed: () => this._fallBackToNextLayer(),
        initialLayer: this.layerKey
      });
      radar.drawStaticOverlays(this.ringsVisible);
      return radar;
    } catch (_err) {
      return null;
    }
  }

  _createCanvasFallback() {
    byId("map")?.classList.add("hidden");
    const canvasEl = byId("fallbackRadarCanvas");
    if (!canvasEl) return null;
    canvasEl.classList.remove("hidden");
    const radar = new CanvasRadar(canvasEl, (flight) => this._select(flight));
    radar.render();
    return radar;
  }

  /** Clique em uma aeronave no mapa. */
  _select(flight) {
    this.selectedHex = flight.hex;
    this.onSelectFlight(flight);
    this._render();
  }

  _render() {
    if (this.leaflet) this.leaflet.renderFlights(this.latestFlights, this.selectedHex, this.labelsVisible);
    else this.canvas?.update({ flights: this.latestFlights, selectedHex: this.selectedHex, ringsVisible: this.ringsVisible });
  }

  /** Aplica a camada ``key`` e avisa a mudança. @returns {string} rótulo da camada */
  selectBaseLayer(key) {
    this.layerKey = resolveMapLayer(key);
    this.leaflet?.setBaseLayer(this.layerKey);
    this.onLayerChange(this.layerKey);
    return this.layerLabel;
  }

  /** Próxima camada da lista. @returns {string} rótulo da nova camada */
  cycleBaseLayer() {
    const next = (MAP_LAYER_ORDER.indexOf(this.layerKey) + 1) % MAP_LAYER_ORDER.length;
    this.tileFallbacks = 0;
    return this.selectBaseLayer(MAP_LAYER_ORDER[next]);
  }

  /** Servidor de tiles fora do ar: tenta a próxima camada, no máximo uma volta completa. */
  _fallBackToNextLayer() {
    if (this.tileFallbacks >= MAP_LAYER_ORDER.length - 1) return;
    const fallbacks = this.tileFallbacks + 1;
    this.cycleBaseLayer();
    this.tileFallbacks = fallbacks;
  }

  /** @returns {boolean} se os anéis ficaram visíveis */
  toggleRings() {
    this.ringsVisible = !this.ringsVisible;
    if (this.leaflet) this.leaflet.drawStaticOverlays(this.ringsVisible);
    else this._render();
    return this.ringsVisible;
  }

  /** @returns {boolean} se os rótulos dos voos ficaram visíveis */
  toggleLabels() {
    this.labelsVisible = !this.labelsVisible;
    this._render();
    return this.labelsVisible;
  }

  centerOn(lat = BASE.lat, lon = BASE.lon, zoom = DEFAULT_ZOOM) {
    if (this.leaflet) this.leaflet.centerOn(lat, lon, zoom);
    else this._render();
  }

  focusFlight(flight) {
    if (!flight) return;
    this.selectedHex = flight.hex;
    this.leaflet?.focus(flight);
    this._render();
  }

  clearSelection() {
    this.selectedHex = null;
  }

  updateFlights(flights) {
    this.latestFlights = flights;
    this._render();
  }

  /** Recalcula o tamanho depois de o layout mudar (ex.: tela de carregamento sumir). */
  refreshSize() {
    if (this.leaflet) this.leaflet.invalidateSize();
    else this._render();
  }

  /** Como ``refreshSize``, mas agrupa várias mudanças de layout seguidas. */
  scheduleRefreshSize() {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      this.resizeTimer = null;
      this.refreshSize();
    }, RESIZE_DEBOUNCE_MS);
  }
}
