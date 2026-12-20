/**
 * Painel de administração: CRUD de estações VHF e avisos, e leitura da auditoria.
 *
 * Segurança na tela: todo dado do servidor entra como texto (textContent),
 * nunca como HTML; as chamadas vão só para a mesma origem, com JSON.
 */

const $ = (selector, root = document) => root.querySelector(selector);

const LEVEL_LABELS = { info: "Informação", warning: "Atenção", critical: "Crítico" };
const ACTION_LABELS = { create: "Criou", update: "Editou", delete: "Excluiu" };
const ENTITY_LABELS = { station: "Estação", notice: "Aviso" };

const state = { stations: [], notices: [], editingStation: null, editingNotice: null };

// --- Comunicação com a API ---------------------------------------------------

class ApiError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

async function api(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: "same-origin",
      redirect: "error", // sessão expirada: o Access tenta redirecionar para o login
      headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new ApiError(0, "Sem conexão ou sessão expirada. Recarregue a página para entrar de novo.");
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    /* resposta sem JSON */
  }
  if (!response.ok || data.ok === false) {
    throw new ApiError(response.status, data.error || `Erro ${response.status}`, data.fields);
  }
  return data;
}

// --- Utilidades de tela -------------------------------------------------------

function el(tag, { text, className, attrs } = {}, children = []) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (className) node.className = className;
  for (const [name, value] of Object.entries(attrs || {})) node.setAttribute(name, value);
  for (const child of children) node.append(child);
  return node;
}

let flashTimer;
function flash(message, kind = "ok") {
  const box = $("#flash");
  box.textContent = message;
  box.className = `flash ${kind}`;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => box.classList.add("hidden"), 5000);
}

function showError(error) {
  flash(error.message || "Erro inesperado", "error");
}

const formatDate = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

/** "2026-12-18T13:00:00.000Z" -> valor de <input type="datetime-local"> no fuso local. */
function toLocalInput(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

function setFormError(form, error) {
  const box = $("[data-form-error]", form);
  for (const input of form.querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
  if (!error) {
    box.classList.add("hidden");
    return;
  }
  const fields = error.fields || {};
  for (const name of Object.keys(fields)) form.elements[name]?.setAttribute("aria-invalid", "true");
  const detail = Object.entries(fields)
    .filter(([name]) => name !== "_")
    .map(([name, why]) => `${name}: ${why}`)
    .join(" · ");
  box.textContent = detail ? `${error.message} — ${detail}` : error.message;
  box.classList.remove("hidden");
}

function actionButton(label, onClick, className = "btn btn-sm btn-ghost") {
  const button = el("button", { text: label, className, attrs: { type: "button" } });
  button.addEventListener("click", onClick);
  return button;
}

// --- Estações -----------------------------------------------------------------

async function loadStations() {
  const { stations } = await api("GET", "/api/admin/stations");
  state.stations = stations;
  const rows = $("#stationRows");
  rows.replaceChildren(
    ...stations.map((s) =>
      el("tr", {}, [
        el("td", { text: s.sort_order }),
        el("td", { text: s.id, className: "mono" }),
        el("td", { text: s.region }),
        el("td", {}, [el("strong", { text: s.name }), el("br"), el("small", { text: s.description, className: "muted" })]),
        el("td", { text: `${s.freq} MHz`, className: "mono" }),
        el("td", { text: s.enabled ? "Sim" : "Não", className: s.enabled ? "yes" : "no" }),
        el("td", { className: "row-actions" }, [
          actionButton("Editar", () => openStationForm(s)),
          actionButton("Excluir", () => deleteStation(s), "btn btn-sm btn-danger")
        ])
      ])
    )
  );
  if (!stations.length) rows.append(el("tr", {}, [el("td", { text: "Nenhuma estação. O site usa a lista embutida.", attrs: { colspan: "7" }, className: "muted" })]));
}

function openStationForm(station = null) {
  const form = $("#stationForm");
  state.editingStation = station;
  form.reset();
  setFormError(form, null);
  $("#stationFormTitle").textContent = station ? `Editar ${station.id}` : "Nova estação";
  form.elements.id.disabled = Boolean(station);
  if (station) {
    for (const name of ["id", "region", "name", "description", "freq", "stream_url", "sort_order"]) form.elements[name].value = station[name];
    form.elements.enabled.checked = station.enabled;
  }
  form.classList.remove("hidden");
  form.elements[station ? "name" : "id"].focus();
}

async function saveStation(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const f = form.elements;
  const data = {
    region: f.region.value.trim().toUpperCase(),
    name: f.name.value,
    description: f.description.value,
    freq: f.freq.value.trim(),
    stream_url: f.stream_url.value.trim(),
    sort_order: Number(f.sort_order.value),
    enabled: f.enabled.checked
  };
  try {
    if (state.editingStation) {
      await api("PUT", `/api/admin/stations/${encodeURIComponent(state.editingStation.id)}`, { ...data, updated_at: state.editingStation.updated_at });
      flash(`Estação ${state.editingStation.id} atualizada.`);
    } else {
      await api("POST", "/api/admin/stations", { id: f.id.value.trim().toUpperCase(), ...data });
      flash("Estação criada.");
    }
    form.classList.add("hidden");
    await loadStations();
  } catch (error) {
    setFormError(form, error);
  }
}

async function deleteStation(station) {
  if (!window.confirm(`Excluir a estação ${station.id} (${station.name})? Ela some do rádio do site.`)) return;
  try {
    await api("DELETE", `/api/admin/stations/${encodeURIComponent(station.id)}`);
    flash(`Estação ${station.id} excluída.`);
    await loadStations();
  } catch (error) {
    showError(error);
  }
}

// --- Avisos -------------------------------------------------------------------

async function loadNotices() {
  const { notices } = await api("GET", "/api/admin/notices");
  state.notices = notices;
  const rows = $("#noticeRows");
  rows.replaceChildren(
    ...notices.map((n) =>
      el("tr", {}, [
        el("td", {}, [el("strong", { text: n.title }), el("br"), el("small", { text: n.message, className: "muted clamp" })]),
        el("td", {}, [el("span", { text: LEVEL_LABELS[n.level] || n.level, className: `pill ${n.level}` })]),
        el("td", { text: n.active ? "Sim" : "Não", className: n.active ? "yes" : "no" }),
        el("td", { text: `${formatDate(n.starts_at)} → ${formatDate(n.ends_at)}` }),
        el("td", { className: "row-actions" }, [
          actionButton("Editar", () => openNoticeForm(n)),
          actionButton("Excluir", () => deleteNotice(n), "btn btn-sm btn-danger")
        ])
      ])
    )
  );
  if (!notices.length) rows.append(el("tr", {}, [el("td", { text: "Nenhum aviso.", attrs: { colspan: "5" }, className: "muted" })]));
}

function openNoticeForm(notice = null) {
  const form = $("#noticeForm");
  state.editingNotice = notice;
  form.reset();
  setFormError(form, null);
  $("#noticeFormTitle").textContent = notice ? "Editar aviso" : "Novo aviso";
  if (notice) {
    form.elements.title.value = notice.title;
    form.elements.message.value = notice.message;
    form.elements.level.value = notice.level;
    form.elements.active.checked = notice.active;
    form.elements.starts_at.value = toLocalInput(notice.starts_at);
    form.elements.ends_at.value = toLocalInput(notice.ends_at);
  }
  form.classList.remove("hidden");
  form.elements.title.focus();
}

async function saveNotice(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const f = form.elements;
  const data = {
    title: f.title.value,
    message: f.message.value,
    level: f.level.value,
    active: f.active.checked,
    starts_at: fromLocalInput(f.starts_at.value),
    ends_at: fromLocalInput(f.ends_at.value)
  };
  try {
    if (state.editingNotice) {
      await api("PUT", `/api/admin/notices/${state.editingNotice.id}`, { ...data, updated_at: state.editingNotice.updated_at });
      flash("Aviso atualizado.");
    } else {
      await api("POST", "/api/admin/notices", data);
      flash("Aviso criado.");
    }
    form.classList.add("hidden");
    await loadNotices();
  } catch (error) {
    setFormError(form, error);
  }
}

async function deleteNotice(notice) {
  if (!window.confirm(`Excluir o aviso "${notice.title}"?`)) return;
  try {
    await api("DELETE", `/api/admin/notices/${notice.id}`);
    flash("Aviso excluído.");
    await loadNotices();
  } catch (error) {
    showError(error);
  }
}

// --- Auditoria ------------------------------------------------------------------

function describeDetails(entry) {
  const details = entry.details || {};
  if (entry.action !== "update") return Object.keys(details).length ? `${Object.keys(details).length} campos` : "";
  return Object.entries(details)
    .map(([field, change]) => (change && typeof change === "object" && "para" in change ? `${field}: ${change.de ?? "—"} → ${change.para ?? "—"}` : field))
    .join(" · ");
}

async function loadAudit() {
  const { entries } = await api("GET", "/api/admin/audit?limit=200");
  const rows = $("#auditRows");
  rows.replaceChildren(
    ...entries.map((e) =>
      el("tr", {}, [
        el("td", { text: formatDate(e.at) }),
        el("td", { text: e.actor }),
        el("td", { text: ACTION_LABELS[e.action] || e.action }),
        el("td", { text: `${ENTITY_LABELS[e.entity] || e.entity} ${e.entity_id}` }),
        el("td", { text: describeDetails(e), className: "small" })
      ])
    )
  );
  if (!entries.length) rows.append(el("tr", {}, [el("td", { text: "Nada registrado ainda.", attrs: { colspan: "5" }, className: "muted" })]));
}

// --- Abas e início ----------------------------------------------------------------

const LOADERS = { stations: loadStations, notices: loadNotices, audit: loadAudit };

function selectTab(name) {
  for (const tab of document.querySelectorAll(".tab")) {
    const active = tab.dataset.tab === name;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  }
  for (const panel of document.querySelectorAll(".panel")) panel.classList.toggle("hidden", panel.id !== `panel-${name}`);
  LOADERS[name]().catch(showError);
}

function bind() {
  for (const tab of document.querySelectorAll(".tab")) tab.addEventListener("click", () => selectTab(tab.dataset.tab));
  $("#btnNewStation").addEventListener("click", () => openStationForm());
  $("#btnNewNotice").addEventListener("click", () => openNoticeForm());
  $("#btnReloadAudit").addEventListener("click", () => loadAudit().catch(showError));
  $("#stationForm").addEventListener("submit", saveStation);
  $("#noticeForm").addEventListener("submit", saveNotice);
  for (const cancel of document.querySelectorAll("[data-cancel]")) {
    cancel.addEventListener("click", () => cancel.closest("form").classList.add("hidden"));
  }
}

async function start() {
  bind();
  try {
    const session = await api("GET", "/api/admin/session");
    $("#sessionEmail").textContent = session.via === "dev" ? `${session.email} (modo local)` : session.email;
    await loadStations();
  } catch (error) {
    $("#sessionEmail").textContent = "Sem acesso";
    showError(error);
  }
}

start();
