/**
 * Acesso ao banco D1 do painel de administração.
 *
 * Toda consulta usa parâmetros (``?``), nunca texto montado com dados do
 * usuário. Cada alteração grava a linha de auditoria no mesmo lote (batch),
 * então ou as duas coisas acontecem ou nenhuma.
 */

import { HttpError } from "../infra/http.js";

const MAX_AUDIT_ROWS = 5000;
const MAX_AUDIT_DETAIL_CHARS = 2000;

const STATION_COLUMNS = ["region", "name", "description", "freq", "stream_url", "enabled", "sort_order"];
const NOTICE_COLUMNS = ["title", "message", "level", "active", "starts_at", "ends_at"];

const nowIso = (now) => new Date(now()).toISOString();

function stationFromRow(row) {
  return row && { ...row, enabled: row.enabled === 1 };
}

function noticeFromRow(row) {
  return row && { ...row, active: row.active === 1 };
}

function auditText(details) {
  const text = JSON.stringify(details ?? {});
  return text.length > MAX_AUDIT_DETAIL_CHARS ? JSON.stringify({ resumo: "alteração grande demais para registrar" }) : text;
}

const toDb = (value) => (typeof value === "boolean" ? (value ? 1 : 0) : value);

/** Só os campos que mudaram, para a auditoria. */
function changedFields(before, after) {
  const changes = {};
  for (const [field, value] of Object.entries(after)) {
    if (before[field] !== value) changes[field] = { de: before[field] ?? null, para: value };
  }
  return changes;
}

/** Conflito de edição: o registro mudou desde que o painel o leu. */
function assertFresh(existing, expectedUpdatedAt) {
  if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== existing.updated_at) {
    throw new HttpError(409, "Este registro foi alterado por outra pessoa. Recarregue antes de salvar.");
  }
}

export class AdminRepository {
  /**
   * @param {D1Database} db
   * @param {{now?: () => number}} [options]
   */
  constructor(db, { now = Date.now } = {}) {
    this.db = db;
    this.now = now;
  }

  _audit(actor, action, entity, entityId, details) {
    return this.db
      .prepare("INSERT INTO audit_log (at, actor, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(nowIso(this.now), actor, action, entity, String(entityId), auditText(details));
  }

  /** Auditoria de uma edição: só grava se o UPDATE anterior do lote valeu (updated_at novo). */
  _auditIfUpdated(table, actor, entity, id, updatedAt, details) {
    return this.db
      .prepare(
        `INSERT INTO audit_log (at, actor, action, entity, entity_id, details)
         SELECT ?, ?, 'update', ?, ?, ? WHERE EXISTS (SELECT 1 FROM ${table} WHERE id = ? AND updated_at = ?)`
      )
      .bind(updatedAt, actor, entity, String(id), auditText(details), id, updatedAt);
  }

  _pruneAudit() {
    return this.db.prepare("DELETE FROM audit_log WHERE id <= (SELECT MAX(id) FROM audit_log) - ?").bind(MAX_AUDIT_ROWS);
  }

  // --- Estações VHF -------------------------------------------------------

  async listStations({ onlyEnabled = false } = {}) {
    const sql = `SELECT * FROM atc_stations ${onlyEnabled ? "WHERE enabled = 1" : ""} ORDER BY sort_order, id`;
    const { results } = await this.db.prepare(sql).all();
    return results.map(stationFromRow);
  }

  async getStation(id) {
    return stationFromRow(await this.db.prepare("SELECT * FROM atc_stations WHERE id = ?").bind(id).first());
  }

  async createStation(station, actor) {
    if (await this.getStation(station.id)) throw new HttpError(409, "Já existe uma estação com este ID.");
    const at = nowIso(this.now);
    await this.db.batch([
      this.db
        .prepare(`INSERT INTO atc_stations (id, ${STATION_COLUMNS.join(", ")}, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(station.id, ...STATION_COLUMNS.map((c) => toDb(station[c])), at, at),
      this._audit(actor, "create", "station", station.id, station),
      this._pruneAudit()
    ]);
    return this.getStation(station.id);
  }

  async updateStation(id, patch, actor, expectedUpdatedAt) {
    const existing = await this.getStation(id);
    if (!existing) throw new HttpError(404, "Estação não encontrada.");
    assertFresh(existing, expectedUpdatedAt);
    const fields = STATION_COLUMNS.filter((c) => Object.hasOwn(patch, c));
    const at = nowIso(this.now);
    await this.db.batch([
      this.db
        .prepare(`UPDATE atc_stations SET ${fields.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ? AND updated_at = ?`)
        .bind(...fields.map((c) => toDb(patch[c])), at, id, existing.updated_at),
      this._auditIfUpdated("atc_stations", actor, "station", id, at, changedFields(existing, patch))
    ]);
    const updated = await this.getStation(id);
    if (updated.updated_at !== at) throw new HttpError(409, "Este registro foi alterado ao mesmo tempo. Recarregue e tente de novo.");
    return updated;
  }

  async deleteStation(id, actor) {
    const existing = await this.getStation(id);
    if (!existing) throw new HttpError(404, "Estação não encontrada.");
    await this.db.batch([
      this.db.prepare("DELETE FROM atc_stations WHERE id = ?").bind(id),
      this._audit(actor, "delete", "station", id, existing)
    ]);
  }

  // --- Avisos -------------------------------------------------------------

  async listNotices() {
    const { results } = await this.db.prepare("SELECT * FROM notices ORDER BY created_at DESC, id DESC LIMIT 200").all();
    return results.map(noticeFromRow);
  }

  /** Avisos ativos agora, para o site público. */
  async listLiveNotices() {
    const at = nowIso(this.now);
    const { results } = await this.db
      .prepare(
        `SELECT id, title, message, level, starts_at, ends_at, updated_at FROM notices
         WHERE active = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at > ?)
         ORDER BY CASE level WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, created_at DESC LIMIT 5`
      )
      .bind(at, at)
      .all();
    return results;
  }

  async getNotice(id) {
    return noticeFromRow(await this.db.prepare("SELECT * FROM notices WHERE id = ?").bind(id).first());
  }

  async createNotice(notice, actor) {
    const at = nowIso(this.now);
    const [inserted] = await this.db.batch([
      this.db
        .prepare(`INSERT INTO notices (${NOTICE_COLUMNS.join(", ")}, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(...NOTICE_COLUMNS.map((c) => toDb(notice[c])), at, at),
      // last_insert_rowid() é o id do aviso recém-criado (mesma transação)
      this.db
        .prepare("INSERT INTO audit_log (at, actor, action, entity, entity_id, details) VALUES (?, ?, 'create', 'notice', CAST(last_insert_rowid() AS TEXT), ?)")
        .bind(at, actor, auditText(notice)),
      this._pruneAudit()
    ]);
    return this.getNotice(inserted.meta.last_row_id);
  }

  /** ``merge`` confere a combinação final (ex.: início antes do fim) antes de gravar. */
  async updateNotice(id, patch, actor, expectedUpdatedAt, merge = (_before, p) => p) {
    const existing = await this.getNotice(id);
    if (!existing) throw new HttpError(404, "Aviso não encontrado.");
    assertFresh(existing, expectedUpdatedAt);
    const finalPatch = merge(existing, patch);
    const fields = NOTICE_COLUMNS.filter((c) => Object.hasOwn(finalPatch, c));
    const at = nowIso(this.now);
    await this.db.batch([
      this.db
        .prepare(`UPDATE notices SET ${fields.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ? AND updated_at = ?`)
        .bind(...fields.map((c) => toDb(finalPatch[c])), at, id, existing.updated_at),
      this._auditIfUpdated("notices", actor, "notice", id, at, changedFields(existing, finalPatch))
    ]);
    const updated = await this.getNotice(id);
    if (updated.updated_at !== at) throw new HttpError(409, "Este registro foi alterado ao mesmo tempo. Recarregue e tente de novo.");
    return updated;
  }

  async deleteNotice(id, actor) {
    const existing = await this.getNotice(id);
    if (!existing) throw new HttpError(404, "Aviso não encontrado.");
    await this.db.batch([
      this.db.prepare("DELETE FROM notices WHERE id = ?").bind(id),
      this._audit(actor, "delete", "notice", id, existing)
    ]);
  }

  // --- Auditoria ----------------------------------------------------------

  async listAudit(limit = 100) {
    const { results } = await this.db.prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?").bind(limit).all();
    return results.map((row) => {
      let details;
      try {
        details = JSON.parse(row.details);
      } catch {
        details = {};
      }
      return { ...row, details };
    });
  }
}
