/**
 * Faixa de avisos publicados no painel de administração.
 * O texto entra só como textContent; quem fecha um aviso não o vê de novo
 * nesta sessão (até ele ser editado).
 */

import { byId } from "../utils/dom.js";

const DISMISSED_KEY = "fot_dismissed_notices";
const LEVELS = new Set(["info", "warning", "critical"]);
const LEVEL_ICONS = { info: "ℹ", warning: "⚠", critical: "⛔" };

function readDismissed() {
  try {
    const list = JSON.parse(window.sessionStorage.getItem(DISMISSED_KEY) || "[]");
    return new Set(Array.isArray(list) ? list.filter((v) => typeof v === "string").slice(-50) : []);
  } catch (_err) {
    return new Set();
  }
}

function saveDismissed(set) {
  try {
    window.sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...set].slice(-50)));
  } catch (_err) {
    /* armazenamento indisponível */
  }
}

const noticeKey = (notice) => `${notice.id}@${notice.updated_at || ""}`;

export class NoticeBar {
  constructor(containerId = "noticeBar") {
    this.container = byId(containerId);
    this.dismissed = readDismissed();
    this.notices = [];
  }

  /** @param {Array<{id: number, title: string, message: string, level: string, updated_at?: string}>} notices */
  show(notices) {
    this.notices = (Array.isArray(notices) ? notices : []).filter(
      (n) => n && Number.isInteger(n.id) && typeof n.title === "string" && typeof n.message === "string"
    );
    this.render();
  }

  render() {
    if (!this.container) return;
    const visible = this.notices.filter((n) => !this.dismissed.has(noticeKey(n))).slice(0, 3);
    this.container.replaceChildren(...visible.map((n) => this._item(n)));
    this.container.classList.toggle("hidden", visible.length === 0);
  }

  _item(notice) {
    const level = LEVELS.has(notice.level) ? notice.level : "info";
    const item = document.createElement("div");
    item.className = `notice-item notice-${level}`;
    item.setAttribute("role", level === "critical" ? "alert" : "status");

    const icon = document.createElement("span");
    icon.className = "notice-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = LEVEL_ICONS[level];

    const text = document.createElement("div");
    text.className = "notice-text";
    const title = document.createElement("strong");
    title.textContent = notice.title.slice(0, 80);
    const message = document.createElement("span");
    message.textContent = notice.message.slice(0, 500);
    text.append(title, message);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "notice-close";
    close.setAttribute("aria-label", "Fechar aviso");
    close.textContent = "✕";
    close.addEventListener("click", () => {
      this.dismissed.add(noticeKey(notice));
      saveDismissed(this.dismissed);
      this.render();
    });

    item.append(icon, text, close);
    return item;
  }
}
