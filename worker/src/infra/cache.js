/**
 * Cache em memória com validade (por instância do Worker).
 *
 * Pedidos simultâneos pela mesma chave compartilham a mesma busca, então várias
 * pessoas olhando a mesma base geram uma única consulta às APIs externas.
 */

export const isOkPayload = (payload) => Boolean(payload?.ok);

export class KeyedTtlCache {
  /**
   * @param {number} ttlMs
   * @param {{shouldStore?: (value: any) => boolean, maxKeys?: number, now?: () => number}} [options]
   */
  constructor(ttlMs, { shouldStore = () => true, maxKeys = 32, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs;
    this.shouldStore = shouldStore;
    this.maxKeys = maxKeys;
    this.now = now;
    this.entries = new Map(); // chave -> {value, storedAt}
    this.inFlight = new Map(); // chave -> Promise
  }

  /**
   * @param {string} key
   * @param {() => Promise<any>} producer
   */
  async getOrCompute(key, producer) {
    const entry = this.entries.get(key);
    if (entry && this.now() - entry.storedAt < this.ttlMs) return entry.value;
    if (this.inFlight.has(key)) return this.inFlight.get(key);

    const pending = producer()
      .then((value) => {
        if (this.shouldStore(value)) this._store(key, value);
        return value;
      })
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, pending);
    return pending;
  }

  _store(key, value) {
    this.entries.delete(key);
    this.entries.set(key, { value, storedAt: this.now() });
    while (this.entries.size > this.maxKeys) {
      this.entries.delete(this.entries.keys().next().value); // a mais antiga sai
    }
  }
}
