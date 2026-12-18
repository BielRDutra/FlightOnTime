/**
 * CRUD de um documento JSON guardado no localStorage.
 *
 * O documento é salvo num envelope ``{ version, updatedAt, data }`` para permitir
 * migrações futuras. Toda leitura e gravação passa por ``sanitize``, então um
 * valor corrompido ou de outra versão nunca chega ao app.
 *
 * Se o armazenamento estiver bloqueado (modo privado, cota cheia), as gravações
 * falham em silêncio e o repositório continua funcionando só em memória.
 */

export class LocalDocumentRepository {
  /**
   * @param {object} options
   * @param {string} options.key Chave no localStorage.
   * @param {number} options.version Versão do formato salvo.
   * @param {(raw: unknown) => object} options.sanitize Devolve um documento completo e válido.
   * @param {(patch: unknown) => object} [options.sanitizePatch] Valida uma alteração parcial.
   * @param {() => object|null} [options.migrateLegacy] Documento de um formato antigo, se houver.
   * @param {Storage|null} [options.storage]
   */
  constructor({ key, version, sanitize, sanitizePatch = (patch) => patch, migrateLegacy = () => null, storage }) {
    this.key = key;
    this.version = version;
    this.sanitize = sanitize;
    this.sanitizePatch = sanitizePatch;
    this.migrateLegacy = migrateLegacy;
    this.storage = storage === undefined ? defaultStorage() : storage;
    this.cache = null;
  }

  /** O documento já foi salvo alguma vez? */
  exists() {
    return this._readEnvelope() !== null;
  }

  /** Grava o documento inteiro (substitui o que houver). */
  create(document) {
    return this._write(this.sanitize(document));
  }

  /** Documento atual; se não houver nenhum salvo, os valores padrão. */
  read() {
    if (this.cache) return { ...this.cache };

    const envelope = this._readEnvelope();
    let document;
    if (envelope) {
      document = this.sanitize(envelope.data);
    } else {
      const legacy = this.migrateLegacy();
      document = this.sanitize(legacy);
      if (legacy) this._write(document);
    }
    this.cache = document;
    return { ...document };
  }

  /** Aplica uma alteração parcial e devolve o documento resultante. */
  update(patch) {
    const changes = this.sanitizePatch(patch);
    return this._write(this.sanitize({ ...this.read(), ...changes }));
  }

  /** Apaga o documento salvo e devolve os valores padrão. */
  delete() {
    this.cache = null;
    try {
      this.storage?.removeItem(this.key);
    } catch (_err) {
      // Armazenamento indisponível
    }
    return this.read();
  }

  _readEnvelope() {
    let raw = null;
    try {
      raw = this.storage?.getItem(this.key) ?? null;
    } catch (_err) {
      return null;
    }
    if (!raw) return null;
    try {
      const envelope = JSON.parse(raw);
      return envelope && typeof envelope === "object" && envelope.version === this.version ? envelope : null;
    } catch (_err) {
      return null;
    }
  }

  _write(document) {
    this.cache = document;
    const envelope = { version: this.version, updatedAt: new Date().toISOString(), data: document };
    try {
      this.storage?.setItem(this.key, JSON.stringify(envelope));
    } catch (_err) {
      // Armazenamento indisponível: o valor fica só em memória
    }
    return { ...document };
  }
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch (_err) {
    return null; // acesso ao localStorage bloqueado pelo navegador
  }
}
