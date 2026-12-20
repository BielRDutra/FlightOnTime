/**
 * D1 de mentira para os testes, em cima do SQLite do Node (node:sqlite).
 * Implementa o pedaço da API do D1 que o projeto usa: prepare/bind/all/first/run e batch.
 */

import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

class FakeStatement {
  constructor(db, sql, args = []) {
    this.db = db;
    this.sql = sql;
    this.args = args;
  }

  bind(...args) {
    return new FakeStatement(this.db, this.sql, args);
  }

  async all() {
    return { results: this.db.prepare(this.sql).all(...this.args), success: true };
  }

  async first() {
    return this.db.prepare(this.sql).get(...this.args) ?? null;
  }

  async run() {
    return this._runSync();
  }

  _runSync() {
    const info = this.db.prepare(this.sql).run(...this.args);
    return { results: [], success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
  }
}

export class FakeD1 {
  constructor() {
    this.db = new DatabaseSync(":memory:");
  }

  static withMigrations() {
    const d1 = new FakeD1();
    d1.db.exec(readFileSync(new URL("../migrations/0001_admin.sql", import.meta.url), "utf8"));
    return d1;
  }

  prepare(sql) {
    return new FakeStatement(this.db, sql);
  }

  /** Como no D1: tudo numa transação; se um comando falha, nada fica gravado. */
  async batch(statements) {
    this.db.exec("BEGIN");
    try {
      const results = statements.map((statement) => statement._runSync());
      this.db.exec("COMMIT");
      return results;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}
