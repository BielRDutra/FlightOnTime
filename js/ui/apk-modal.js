/**
 * Modal de download do APK Android (status, links e cópia do link da rede local).
 */

import { fetchApkStatus } from "../data/server-status-repository.js";
import { byId, onClick } from "../utils/dom.js";
import { isAndroidApp } from "../utils/native-bridge.js";

const RETRY_WHILE_BUILDING_MS = 12000;
const COPIED_FEEDBACK_MS = 1800;
const DEFAULT_DOWNLOAD_URL = "/Flight-on-time.apk";

export class ApkModal {
  constructor() {
    this.modal = byId("apkModal");
    this.pollTimer = null;
    this._bind();
  }

  get isOpen() {
    return Boolean(this.modal) && !this.modal.classList.contains("hidden");
  }

  _bind() {
    const openButton = byId("btnDownloadApk");
    if (openButton) {
      // Dentro do app Android não faz sentido baixar o próprio APK
      if (isAndroidApp()) openButton.classList.add("hidden");
      else openButton.addEventListener("click", () => this.open());
    }
    onClick("btnCloseApkModal", () => this.close());
    this.modal?.addEventListener("click", (ev) => {
      if (ev.target === this.modal) this.close();
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && this.isOpen) this.close();
    });
    onClick("btnSyncApkNow", () => this.refresh(true));

    const downloadLink = onClick("btnApkDownloadDirect", (ev) => {
      if (downloadLink.classList.contains("is-disabled")) {
        ev.preventDefault();
        this.refresh(true);
      }
    });
    const copyButton = onClick("btnCopyApkLan", () => copyLanLink(copyButton));
  }

  open() {
    if (!this.modal) return;
    this.modal.classList.remove("hidden");
    this.refresh(false);
  }

  close() {
    this.modal?.classList.add("hidden");
    this._cancelPoll();
  }

  _cancelPoll() {
    clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  async refresh(forceSync = false) {
    this._cancelPoll();
    const syncButton = byId("btnSyncApkNow");
    if (syncButton) {
      syncButton.disabled = true;
      syncButton.textContent = "⏳ Verificando...";
    }

    try {
      const status = await fetchApkStatus(forceSync);
      renderLinks(status);
      if (status.ready) {
        renderReady(status);
      } else {
        renderBuilding(status);
        if (this.isOpen) this.pollTimer = setTimeout(() => this.refresh(true), RETRY_WHILE_BUILDING_MS);
      }
    } catch (_err) {
      renderStatusBadge("OFFLINE", "pending", "Não foi possível consultar o servidor local (/api/apk-status).");
    } finally {
      if (syncButton) {
        syncButton.disabled = false;
        syncButton.textContent = "🔄 Atualizar Status";
      }
    }
  }
}

function renderLinks(status) {
  const lanInput = byId("apkLanUrl");
  if (lanInput && status.lan_url) lanInput.value = status.lan_url;
  setHref("apkGithubReleasesLink", status.github_releases_url);
  setHref("apkGithubRawLink", status.github_raw_url);
  setHref("apkGithubActionsLink", status.github_actions_url);
}

function setHref(id, url) {
  const link = byId(id);
  if (link && url) link.href = url;
}

function renderReady(status) {
  renderStatusBadge("PRONTO", "ready", status.sync_note || "APK compilado e disponível para instalação imediata.");
  const link = byId("btnApkDownloadDirect");
  if (link) {
    link.href = status.download_url || DEFAULT_DOWNLOAD_URL;
    setDownloadEnabled(link, true);
  }
  setSizeBadge(status.size_mb ? `${status.size_mb} MB` : "APK");
}

function renderBuilding(status) {
  renderStatusBadge("COMPILANDO", "pending",
    status.sync_note || "GitHub Actions ainda compilando o APK (~2 min após o push). Aguarde...");
  const link = byId("btnApkDownloadDirect");
  if (link) setDownloadEnabled(link, false);
  setSizeBadge("aguardando");
}

function renderStatusBadge(label, state, message) {
  const badge = byId("apkStatusBadge");
  if (badge) {
    badge.textContent = label;
    badge.className = `apk-status-pill ${state}`;
  }
  const text = byId("apkStatusText");
  if (text) text.textContent = message;
}

function setDownloadEnabled(link, enabled) {
  link.classList.toggle("is-disabled", !enabled);
  link.setAttribute("aria-disabled", enabled ? "false" : "true");
}

function setSizeBadge(text) {
  const badge = byId("apkSizeBadge");
  if (badge) badge.textContent = text;
}

async function copyLanLink(button) {
  const input = byId("apkLanUrl");
  if (!input) return;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(input.value);
    } else {
      input.select();
      document.execCommand("copy");
    }
    const previous = button.textContent;
    button.textContent = "Copiado!";
    setTimeout(() => {
      button.textContent = previous || "Copiar Link";
    }, COPIED_FEEDBACK_MS);
  } catch (_err) {
    input.select(); // o usuário pode copiar manualmente
  }
}
