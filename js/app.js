/**
 * Controlador principal: liga dados, motor de detecção, mapa, rádio e painéis.
 */

import { ALL_AIRLINE_CATEGORIES, ALL_FILTER, COMMERCIAL_AIRLINE_CATEGORIES, getAirlineCategory } from "./config/airlines.js";
import { SBBR } from "./config/airports.js";
import { fetchAircraft } from "./data/adsb-repository.js";
import { fetchMetars } from "./data/metar-repository.js";
import { fetchMissingRoutes } from "./data/route-repository.js";
import { settingsRepository } from "./data/settings-repository.js";
import { watchlistRepository } from "./data/watchlist-repository.js";
import { FlightTrackerEngine } from "./domain/flight-tracker.js";
import { SimulationEngine } from "./domain/simulation.js";
import { WatchlistDetector } from "./domain/watchlist.js";
import { AlertDispatcher } from "./services/alert-dispatcher.js";
import { ScreenWakeLock } from "./services/screen-wake-lock.js";
import { AtcRadioController } from "./ui/atc/atc-radio-controller.js";
import {
  hideCriticalBanner,
  renderAlertAirlineCounts,
  renderAlertAirlineFilter,
  renderAlertsList,
  showCriticalBanner
} from "./ui/alerts-panel.js";
import { ApkModal } from "./ui/apk-modal.js";
import {
  bindFlightsTable,
  filterByAirline,
  renderAirlineCounters,
  renderAirlineFilterSelection,
  renderFlightsTable
} from "./ui/flights-panel.js";
import { InitialLoader } from "./ui/initial-loader.js";
import { bindMapControls, renderMapControls } from "./ui/map-panel.js";
import { RadarMapController } from "./ui/map/radar-map.js";
import { renderActiveRunway, renderMetarOffline, renderMetarStrip } from "./ui/metar-panel.js";
import { bindRulesPanel, renderRulesPanel } from "./ui/rules-panel.js";
import { hideSelectedFlight, renderSelectedFlight } from "./ui/selected-flight-card.js";
import { WatchlistPanel } from "./ui/watchlist-panel.js";
import { byId, onClick, queryAll, setText } from "./utils/dom.js";
import { formatTime } from "./utils/format.js";

const SIM_TICK_MS = 1500;
const METAR_REFRESH_MS = 120000;
const DUCK_ON_ALERT_MS = 5000;
/** Espera o usuário parar de digitar antes de filtrar a tabela. */
const SEARCH_DEBOUNCE_MS = 120;
/** Espera antes de gravar, para não salvar a cada passo de um slider. */
const SETTINGS_SAVE_DELAY_MS = 400;

const SourceMode = Object.freeze({ LIVE: "dot-live", SIM: "dot-sim", ERROR: "dot-err" });

export class FlightOnTimeApp {
  constructor() {
    /** Configurações em uso; gravadas no aparelho por ``settingsRepository``. */
    this.settings = settingsRepository.read();
    this.settingsSaveTimer = null;

    /** Voos monitorados (cadastro do usuário) e voo visível de cada item. */
    this.watchlist = watchlistRepository.list();
    this.watchDetector = new WatchlistDetector();
    this.watchedFlightsByEntry = new Map();

    this.flights = [];
    this.statusFilter = ALL_FILTER;
    this.airlineFilter = ALL_FILTER;
    this.searchTerm = "";
    this.selectedHex = null;
    this.bannerCallsign = null;
    this.latestSbbrMetar = null;
    this.lastMetarFetch = 0;
    this.pollTimer = null;
    this.simTimer = null;
    this.initialBootDone = false;
    this.activeTab = "alerts";
    /** A tabela de voos só é redesenhada quando a aba Voos está aberta. */
    this.flightsTableDirty = false;
    /** Leitura recebida com a página em segundo plano: redesenha ao voltar. */
    this.pendingVisualRefresh = false;
    this.searchTimer = null;

    this.dispatcher = new AlertDispatcher(() => this.settings);
    this.tracker = new FlightTrackerEngine(() => this.settings);
    this.sim = new SimulationEngine();
    this.radar = new RadarMapController({
      onSelectFlight: (flight) => this.selectFlight(flight),
      onLayerChange: (key) => {
        this.updateSettings({ mapLayer: key });
        this._renderMapControls();
      },
      initialLayer: this.settings.mapLayer
    });
    this.atcRadio = new AtcRadioController({ onRequestTab: (tab) => this.switchTab(tab) });
    this.loader = new InitialLoader(() => this.radar.refreshSize());
    this.apkModal = new ApkModal();
    this.wakeLock = new ScreenWakeLock(() => this.settings.keepScreenOn);

    this._bindUI();
    registerServiceWorker();
    this.startLiveMode();
  }

  // ---------------------------------------------------------------------------
  // Ligação da interface
  // ---------------------------------------------------------------------------
  _bindUI() {
    this._bindHeaderButtons();
    this._bindMapControls();
    this._bindPanels();
    this._bindAlertAirlineFilter();
    this._bindKeepScreenOn();
    this._bindWatchlist();
    renderRulesPanel(this.settings);
    bindRulesPanel({
      onChange: (patch) => this.updateSettings(patch),
      onKeepScreenOnChange: (enabled) => this.setKeepScreenOn(enabled),
      onReset: () => this.resetSettings()
    });
    // Grava alterações pendentes antes de a página sair ou ir para segundo plano
    window.addEventListener("pagehide", () => this._flushSettings());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") this._flushSettings();
    });
  }

  _bindHeaderButtons() {
    const btnAudio = onClick("btnAudio", () => {
      this.dispatcher.testAlert();
      btnAudio.classList.add("active");
      setText("btnAudioLabel", "Som & Voz Ativos");
    });

    const btnPush = byId("btnPush");
    if (this.dispatcher.pushGranted) markPushActive(btnPush);
    btnPush.addEventListener("click", async () => {
      const result = await this.dispatcher.requestPushPermission();
      if (result === "granted") {
        markPushActive(btnPush);
        this.dispatcher.sendNotification(
          "Notificações Ativadas",
          "Você será avisado imediatamente quando aviões alternarem em SBBR.",
          "bsb-push-ok"
        );
      } else {
        setText("btnPushLabel", result === "unsupported" ? "Push Indisponível" : "Push Bloqueado");
      }
    });

    onClick("btnSim", () => (this.sim.active ? this.stopSimulation() : this.startSimulation()));
    onClick("btnSettings", () => this.switchTab("rules"));
  }

  _bindMapControls() {
    bindMapControls({
      onCycleLayer: () => this.radar.cycleBaseLayer(),
      onSelectLayer: (key) => this.radar.selectBaseLayer(key),
      onToggleRings: () => {
        this.radar.toggleRings();
        this._renderMapControls();
      },
      onToggleLabels: () => {
        this.radar.toggleLabels();
        this._renderMapControls();
      },
      onCenter: () => this.radar.centerOn(SBBR.lat, SBBR.lon, 8),
      getState: () => this.radar
    });
    this._renderMapControls();
    onClick("btnToggleMode", () => (this.sim.active ? this._runSimTick() : this.pollLiveOnce()));

    // Layout mobile muda com rotação, teclado e banner: o mapa precisa ser medido de novo
    window.addEventListener("resize", () => this.radar.scheduleRefreshSize());
    window.addEventListener("orientationchange", () => this.radar.scheduleRefreshSize());
  }

  _renderMapControls() {
    const { layerKey, layerLabel, layerShortName, ringsVisible, labelsVisible } = this.radar;
    renderMapControls({ layerKey, layerLabel, layerShortName, ringsVisible, labelsVisible });
  }

  _showBanner(alert) {
    showCriticalBanner(alert);
    this.radar.scheduleRefreshSize();
  }

  _hideBanner() {
    hideCriticalBanner();
    this.radar.scheduleRefreshSize();
  }

  _bindPanels() {
    onClick("btnBannerClose", () => this._hideBanner());
    onClick("btnBannerFocus", () => {
      const latest = this.tracker.activeAlerts[0];
      if (latest) this._selectByHex(latest.hex);
    });
    onClick("btnCloseSelected", () => {
      this.selectedHex = null;
      this.radar.clearSelection();
      this.radar.updateFlights(this._flightsForSelectedAirline());
      hideSelectedFlight();
    });

    queryAll(".tab-btn").forEach((btn) => btn.addEventListener("click", () => this.switchTab(btn.dataset.tab)));

    onClick("btnClearAlerts", () => {
      this.tracker.clearAlerts();
      this.renderAlerts();
      this._hideBanner();
    });

    byId("flightSearchInput").addEventListener("input", (e) => {
      this.searchTerm = e.target.value.trim().toUpperCase();
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.renderFlightsTable(), SEARCH_DEBOUNCE_MS);
    });
    bindFlightsTable((hex) => this._selectByHex(hex));
    queryAll(".pill-filter").forEach((pill) => {
      pill.addEventListener("click", () => {
        queryAll(".pill-filter").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        this.statusFilter = pill.dataset.filter;
        this.renderFlightsTable();
      });
    });

    byId("mapAirlineSelect")?.addEventListener("change", (e) => this.setAirlineFilter(e.target.value));
    queryAll(".airline-pill").forEach((pill) => {
      pill.addEventListener("click", () => this.setAirlineFilter(pill.dataset.airline));
    });
  }

  _bindAlertAirlineFilter() {
    queryAll(".alert-airline-pill").forEach((pill) => {
      pill.addEventListener("click", () => this.toggleAlertAirline(pill.dataset.alertAirline));
    });

    const checkboxes = queryAll(".rule-alert-airline-check");
    checkboxes.forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        const checked = Array.from(checkboxes)
          .filter((el) => el.checked && el.dataset.alertAirline)
          .map((el) => el.dataset.alertAirline);
        if (checked.length === 0) {
          checkbox.checked = true; // pelo menos uma companhia precisa ficar marcada
          return;
        }
        this.setAlertAirlines(checked);
      });
    });

    onClick("btnAlertAirlinesAll", () => this.setAlertAirlines(ALL_AIRLINE_CATEGORIES));
    onClick("btnAlertAirlinesCommercial", () => this.setAlertAirlines(COMMERCIAL_AIRLINE_CATEGORIES));
    renderAlertAirlineFilter(this.settings.alertAirlines, this.tracker.activeAlerts);
  }

  _bindKeepScreenOn() {
    // O navegador libera o Wake Lock ao trocar de aba ou bloquear a tela
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      if (this.settings.keepScreenOn) this.setKeepScreenOn(true);
      if (this.pendingVisualRefresh) this._refreshViews();
    });
    const reacquireOnGesture = () => {
      if (this.settings.keepScreenOn && this.wakeLock.needsReacquire) this.setKeepScreenOn(true);
    };
    document.addEventListener("click", reacquireOnGesture, { passive: true });
    document.addEventListener("touchstart", reacquireOnGesture, { passive: true });
    if (this.settings.keepScreenOn) this.setKeepScreenOn(true);
  }

  // ---------------------------------------------------------------------------
  // Voos monitorados
  // ---------------------------------------------------------------------------
  _bindWatchlist() {
    this.watchPanel = new WatchlistPanel({
      onCreate: (input) => this._changeWatchlist(() => watchlistRepository.create(input)),
      onUpdate: (id, input) => this._changeWatchlist(() => watchlistRepository.update(id, input)),
      onDelete: (id) => this._changeWatchlist(() => watchlistRepository.delete(id)),
      onClear: () => this._changeWatchlist(() => watchlistRepository.clear()),
      onLocate: (hex) => this._selectByHex(hex)
    });
    this.watchPanel.render(this.watchlist, this.watchedFlightsByEntry);
  }

  /** Executa uma operação do repositório e atualiza mapa, tabela e aba (erros sobem para o painel). */
  _changeWatchlist(operation) {
    operation();
    this.watchlist = watchlistRepository.list();
    // Um voo cadastrado que já está no radar não dispara aviso: o usuário acabou de vê-lo
    this._applyWatchlist({ announceArrivals: false });
    this.radar.updateFlights(this._flightsForSelectedAirline());
    this.renderFlightsTable();
    this.watchPanel.render(this.watchlist, this.watchedFlightsByEntry);
  }

  /** Marca os voos monitorados da leitura atual e avisa os que acabaram de aparecer. */
  _applyWatchlist({ announceArrivals }) {
    const { watched, arrivals } = this.watchDetector.process(this.flights, this.watchlist);
    this.watchedFlightsByEntry = new Map();
    for (const flight of this.flights) {
      const entries = watched.get(flight.hex);
      flight.watched = Boolean(entries);
      entries?.forEach((entry) => {
        if (!this.watchedFlightsByEntry.has(entry.id)) this.watchedFlightsByEntry.set(entry.id, flight);
      });
    }
    if (!announceArrivals) return;

    const announced = new Set();
    for (const { flight, entry } of arrivals) {
      if (!entry.notify || announced.has(flight.hex)) continue;
      announced.add(flight.hex);
      this.dispatcher.announceWatchedFlight(flight, entry);
    }
  }

  switchTab(tabName) {
    this.activeTab = tabName;
    queryAll(".tab-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    queryAll(".tab-content").forEach((tab) => tab.classList.toggle("active", tab.id === `tab-${tabName}`));

    if (tabName === "flights" && this.flightsTableDirty) this.renderFlightsTable();
    else if (tabName === "alerts") this.renderAlerts();
    else if (tabName === "map") this._renderMapControls();
  }

  // ---------------------------------------------------------------------------
  // Preferências
  // ---------------------------------------------------------------------------
  /**
   * Altera configurações (validadas pelo esquema) e agenda a gravação.
   * @returns {object} campos que de fato mudaram
   */
  updateSettings(patch) {
    const previous = this.settings;
    const next = { ...previous, ...settingsRepository.sanitizePatch(patch) };
    const changed = Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== previous[key]));
    if (Object.keys(changed).length === 0) return changed;

    this.settings = next;
    this._scheduleSettingsSave();
    if ("pollIntervalSec" in changed && !this.sim.active) this._scheduleLivePolling();
    return changed;
  }

  /** Apaga as configurações salvas e volta tudo ao padrão. */
  resetSettings() {
    clearTimeout(this.settingsSaveTimer);
    this.settingsSaveTimer = null;
    const previous = this.settings;
    this.settings = settingsRepository.delete();

    renderRulesPanel(this.settings);
    this._applyAlertAirlines();
    if (previous.pollIntervalSec !== this.settings.pollIntervalSec && !this.sim.active) this._scheduleLivePolling();
    if (previous.keepScreenOn !== this.settings.keepScreenOn) this.setKeepScreenOn(this.settings.keepScreenOn);
    if (previous.mapLayer !== this.settings.mapLayer) this.radar.selectBaseLayer(this.settings.mapLayer);
  }

  _scheduleSettingsSave() {
    clearTimeout(this.settingsSaveTimer);
    this.settingsSaveTimer = setTimeout(() => this._flushSettings(), SETTINGS_SAVE_DELAY_MS);
  }

  _flushSettings() {
    if (this.settingsSaveTimer === null) return;
    clearTimeout(this.settingsSaveTimer);
    this.settingsSaveTimer = null;
    this.settings = settingsRepository.create(this.settings);
  }

  async setKeepScreenOn(enabled) {
    const active = Boolean(enabled);
    this.updateSettings({ keepScreenOn: active });
    const checkbox = byId("ruleKeepScreenOn");
    if (checkbox) checkbox.checked = active;

    const status = await this.wakeLock.apply(active);
    if (status) setText("keepScreenOnHint", status);
  }

  isAirlineAllowedForAlert(callsign) {
    const selected = this.settings.alertAirlines;
    if (!Array.isArray(selected) || selected.length === 0) return true;
    return selected.includes(getAirlineCategory(callsign));
  }

  getVisibleAlerts() {
    return this.tracker.activeAlerts.filter((alert) => this.isAirlineAllowedForAlert(alert.callsign));
  }

  setAlertAirlines(categories) {
    this.updateSettings({ alertAirlines: Array.isArray(categories) ? categories : [] });
    this._applyAlertAirlines();
  }

  _applyAlertAirlines() {
    renderAlertAirlineFilter(this.settings.alertAirlines, this.tracker.activeAlerts);
    if (this.bannerCallsign && !this.isAirlineAllowedForAlert(this.bannerCallsign)) this._hideBanner();
    this.renderAlerts();
  }

  /** "Todas" seleciona tudo; com tudo selecionado, a primeira escolha isola uma companhia. */
  toggleAlertAirline(key) {
    if (key === ALL_FILTER) {
      this.setAlertAirlines(ALL_AIRLINE_CATEGORIES);
      return;
    }
    if (!ALL_AIRLINE_CATEGORIES.includes(key)) return;

    const current = this.settings.alertAirlines;
    if (current.length === ALL_AIRLINE_CATEGORIES.length) {
      this.setAlertAirlines([key]);
      return;
    }
    const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
    this.setAlertAirlines(next);
  }

  setAirlineFilter(category) {
    this.airlineFilter = category || ALL_FILTER;
    renderAirlineFilterSelection(this.airlineFilter);
    const flights = this._flightsForSelectedAirline();
    renderAirlineCounters(this.flights, flights.length, this.airlineFilter);
    this.radar.updateFlights(flights);
    this.renderFlightsTable();
  }

  _flightsForSelectedAirline() {
    return filterByAirline(this.flights, this.airlineFilter);
  }

  // ---------------------------------------------------------------------------
  // Modo ao vivo
  // ---------------------------------------------------------------------------
  startLiveMode() {
    this.sim.stop();
    this._stopSimTimer();
    byId("btnSim").classList.remove("sim-active");
    setText("btnSimLabel", "Simular Alertas");
    setSourceIndicator("Conectando ADS-B...", SourceMode.LIVE);

    if (this.initialBootDone) {
      this.pollLiveOnce();
      this.fetchMetarLive();
    } else {
      this.initialBootDone = true;
      const adsb = this.pollLiveOnce().finally(() => this.loader.markAdsbDone());
      const metar = this.fetchMetarLive().finally(() => this.loader.markMetarDone());
      Promise.allSettled([adsb, metar]).then(() => this.loader.finish());
    }
    this._scheduleLivePolling();
  }

  _scheduleLivePolling() {
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (this.sim.active) return;
      this.pollLiveOnce();
      if (Date.now() - this.lastMetarFetch > METAR_REFRESH_MS) this.fetchMetarLive();
    }, this.settings.pollIntervalSec * 1000);
  }

  async pollLiveOnce() {
    try {
      const { aircraft, sourceLabel } = await fetchAircraft();
      setSourceIndicator(sourceLabel, SourceMode.LIVE);
      const routes = await fetchMissingRoutes(aircraft, (callsign) => this.tracker.hasRoute(callsign));
      routes.forEach(({ callsign, origin, destination, stops }) => this.tracker.setRoute(callsign, origin, destination, { stops }));
      this._processSnapshot(aircraft);
    } catch (_err) {
      setSourceIndicator("Sem sinal ADS-B (use Simular)", SourceMode.ERROR);
      setText("lastUpdateLabel", `Falha às ${formatTime(Date.now())}`);
    }
  }

  async fetchMetarLive() {
    this.lastMetarFetch = Date.now();
    const metars = await fetchMetars();
    if (metars) this.renderMetars(metars);
    else renderMetarOffline();
  }

  renderMetars(metars) {
    const sbbr = renderMetarStrip(metars);
    if (sbbr) {
      this.latestSbbrMetar = sbbr;
      renderActiveRunway(this.flights, sbbr);
    }
  }

  // ---------------------------------------------------------------------------
  // Simulação
  // ---------------------------------------------------------------------------
  startSimulation() {
    this.dispatcher.unlockAudio(); // aproveita o clique para liberar o áudio
    clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.tracker.reset();
    this.sim.start();

    byId("btnSim").classList.add("sim-active");
    setText("btnSimLabel", "Parar Simulação (Voltar ao Vivo)");
    setSourceIndicator("Simulação Ativa (CB SBBR)", SourceMode.SIM);
    this.renderMetars(this.sim.getSimulatedMetars());

    this.watchDetector.reset();
    this.sim.generateInitialFrames().forEach((frame) => {
      this.flights = this.tracker.processSnapshot(frame, (alert) => this._handleNewAlert(alert));
    });
    this._applyWatchlist({ announceArrivals: true });
    this._refreshViews();
    this.switchTab("alerts");
    this.simTimer = setInterval(() => this._runSimTick(), SIM_TICK_MS);
  }

  stopSimulation() {
    this.sim.stop();
    this._stopSimTimer();
    this.tracker.reset();
    this.watchDetector.reset();
    this._hideBanner();
    this.startLiveMode();
  }

  _stopSimTimer() {
    clearInterval(this.simTimer);
    this.simTimer = null;
  }

  _runSimTick() {
    this._processSnapshot(this.sim.step(false));
  }

  // ---------------------------------------------------------------------------
  // Processamento e atualização das telas
  // ---------------------------------------------------------------------------
  _processSnapshot(aircraft) {
    this.flights = this.tracker.processSnapshot(aircraft, (alert) => this._handleNewAlert(alert));
    this._applyWatchlist({ announceArrivals: true });
    this._refreshViews();
  }

  _handleNewAlert(alert) {
    if (!this.isAirlineAllowedForAlert(alert.callsign)) return;
    this.atcRadio.duck(DUCK_ON_ALERT_MS);
    this.dispatcher.dispatch(alert);
    this.bannerCallsign = alert.callsign;
    this._showBanner(alert);
  }

  _refreshViews() {
    // Em segundo plano ninguém vê a tela: os alertas já saíram, o desenho fica para a volta
    if (document.hidden) {
      this.pendingVisualRefresh = true;
      return;
    }
    this.pendingVisualRefresh = false;

    const flights = this._flightsForSelectedAirline();
    renderAirlineCounters(this.flights, flights.length, this.airlineFilter);
    renderAlertAirlineCounts(this.tracker.activeAlerts);
    renderActiveRunway(this.flights, this.latestSbbrMetar);
    setText("lastUpdateLabel", `Atualizado ${formatTime(Date.now())}`);

    this.radar.updateFlights(flights);
    this.renderAlerts();
    if (this.activeTab === "flights") this.renderFlightsTable();
    else this.flightsTableDirty = true;
    this.watchPanel.render(this.watchlist, this.watchedFlightsByEntry);

    const selected = this.selectedHex && this.flights.find((fl) => fl.hex === this.selectedHex);
    if (selected) renderSelectedFlight(selected);
  }

  renderAlerts() {
    renderAlertsList({
      allAlerts: this.tracker.activeAlerts,
      visibleAlerts: this.getVisibleAlerts(),
      onSelect: (alert) => this._selectByHex(alert.hex),
      onShowAllAirlines: () => this.setAlertAirlines(ALL_AIRLINE_CATEGORIES)
    });
  }

  renderFlightsTable() {
    clearTimeout(this.searchTimer);
    this.flightsTableDirty = false;
    renderFlightsTable({
      flights: this._flightsForSelectedAirline(),
      statusFilter: this.statusFilter,
      searchTerm: this.searchTerm
    });
  }

  _selectByHex(hex) {
    const flight = this.flights.find((fl) => fl.hex === hex);
    if (flight) this.selectFlight(flight, true);
  }

  selectFlight(flight, center = false) {
    this.selectedHex = flight.hex;
    renderSelectedFlight(flight);
    if (center) this.radar.focusFlight(flight);
  }
}

function markPushActive(button) {
  button.classList.add("active");
  setText("btnPushLabel", "Push Ativo");
}

function setSourceIndicator(text, mode) {
  setText("sourceStatus", text);
  byId("sourceDot").className = `dot ${mode}`;
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
}
