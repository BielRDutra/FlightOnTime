/**
 * Atalhos de DOM. Todos toleram elementos ausentes (a página pode variar entre web e Android).
 */

export const byId = (id) => document.getElementById(id);
export const queryAll = (selector) => document.querySelectorAll(selector);

export function setText(id, text) {
  const el = byId(id);
  if (el) el.textContent = text;
}

export function setHidden(id, hidden) {
  const el = byId(id);
  if (el) el.classList.toggle("hidden", hidden);
}

export function onClick(id, handler) {
  const el = byId(id);
  if (el) el.addEventListener("click", handler);
  return el;
}

export function on(id, eventName, handler) {
  const el = byId(id);
  if (el) el.addEventListener(eventName, handler);
  return el;
}

/** Marca como "active" o elemento do grupo cujo ``data-*`` bate com o valor. */
export function setActiveByData(selector, dataKey, value) {
  queryAll(selector).forEach((el) => el.classList.toggle("active", el.dataset[dataKey] === value));
}

export function isHttpOrigin() {
  return typeof window !== "undefined" &&
    Boolean(window.location) &&
    (window.location.protocol === "http:" || window.location.protocol === "https:");
}
