/**
 * Repositório dos voos monitorados (CRUD no localStorage do aparelho).
 *
 * Cada operação valida a entrada pelas regras de ``domain/watchlist.js`` e lança
 * ``WatchlistValidationError`` com uma mensagem pronta para a interface.
 */

import {
  entryKey,
  sanitizeWatchlist,
  validateWatchInput,
  WATCHLIST_LIMIT,
  WatchlistValidationError
} from "../domain/watchlist.js";
import { LocalDocumentRepository } from "./local-document-repository.js";

const WATCHLIST_KEY = "bsb_watchlist";
const WATCHLIST_VERSION = 1;

export class WatchlistRepository {
  /**
   * @param {object} [options]
   * @param {Storage|null} [options.storage]
   * @param {() => string} [options.newId]
   * @param {() => string} [options.now]
   */
  constructor({ storage, newId = randomId, now = () => new Date().toISOString() } = {}) {
    this.document = new LocalDocumentRepository({
      key: WATCHLIST_KEY,
      version: WATCHLIST_VERSION,
      sanitize: sanitizeWatchlist,
      storage
    });
    this.newId = newId;
    this.now = now;
  }

  /** Todos os itens, na ordem em que foram cadastrados. */
  list() {
    return this.document.read().items.map((entry) => ({ ...entry }));
  }

  /** Um item pelo id, ou ``null``. */
  get(id) {
    return this.list().find((entry) => entry.id === id) || null;
  }

  /** Cadastra um item novo. */
  create(input) {
    const items = this.list();
    if (items.length >= WATCHLIST_LIMIT) {
      throw new WatchlistValidationError(`Limite de ${WATCHLIST_LIMIT} voos monitorados atingido.`);
    }
    const clean = validateWatchInput(input);
    assertNotDuplicate(items, clean);

    const timestamp = this.now();
    const entry = { id: this.newId(), ...clean, createdAt: timestamp, updatedAt: timestamp };
    this._save([...items, entry]);
    return entry;
  }

  /** Altera um item (campos não informados ficam como estavam). */
  update(id, patch) {
    const items = this.list();
    const current = items.find((entry) => entry.id === id);
    if (!current) throw new WatchlistValidationError("Este voo não está mais na lista.");

    const clean = validateWatchInput({ ...current, ...patch });
    assertNotDuplicate(items, clean, id);

    const updated = { ...current, ...clean, updatedAt: this.now() };
    this._save(items.map((entry) => (entry.id === id ? updated : entry)));
    return updated;
  }

  /** Remove um item. Devolve ``true`` se ele existia. */
  delete(id) {
    const items = this.list();
    const remaining = items.filter((entry) => entry.id !== id);
    if (remaining.length === items.length) return false;
    this._save(remaining);
    return true;
  }

  /** Remove todos os itens. */
  clear() {
    this.document.delete();
  }

  _save(items) {
    this.document.create({ items });
  }
}

function assertNotDuplicate(items, clean, ignoreId = null) {
  const key = entryKey(clean);
  if (items.some((entry) => entry.id !== ignoreId && entryKey(entry) === key)) {
    throw new WatchlistValidationError(`${clean.value} já está na lista.`);
  }
}

function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const watchlistRepository = new WatchlistRepository();
