-- Painel de administração: estações VHF, avisos e registro de auditoria.
-- Aplicar: npx wrangler d1 migrations apply flight-on-time --remote

CREATE TABLE IF NOT EXISTS atc_stations (
  id          TEXT PRIMARY KEY CHECK (length(id) BETWEEN 3 AND 24),
  region      TEXT NOT NULL CHECK (length(region) BETWEEN 2 AND 4),
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 80),
  freq        TEXT NOT NULL CHECK (length(freq) = 7),
  stream_url  TEXT NOT NULL CHECK (length(stream_url) BETWEEN 12 AND 300),
  enabled     INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  sort_order  INTEGER NOT NULL DEFAULT 100 CHECK (sort_order BETWEEN 0 AND 999),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notices (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 80),
  message    TEXT NOT NULL CHECK (length(message) BETWEEN 3 AND 500),
  level      TEXT NOT NULL CHECK (level IN ('info', 'warning', 'critical')),
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  starts_at  TEXT,
  ends_at    TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  actor     TEXT NOT NULL,
  action    TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  entity    TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details   TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log (at DESC);

-- Estações que o app já usava (o site cai nelas se o banco estiver vazio).
INSERT OR IGNORE INTO atc_stations (id, region, name, description, freq, stream_url, enabled, sort_order, created_at, updated_at) VALUES
  ('BSB_1285', 'BSB', 'Centro Brasília', 'Área Brasília (ACC-BS)', '128.500', 'https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB', 1, 10, '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z'),
  ('BSB_1340', 'BSB', 'Brasília Setor', 'Setor Brasília', '134.000', 'https://ssl1.transmissaodigital.com:20107/134.0RCB', 1, 20, '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z'),
  ('SP_1349', 'SP', 'Aproximação SP Setor 1', 'APP São Paulo', '134.900', 'https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB', 1, 30, '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z'),
  ('SP_13385', 'SP', 'Aproximação SP Setor 2', 'APP São Paulo', '133.850', 'https://ssl1.transmissaodigital.com:20106/APP133.85RCB', 1, 40, '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z'),
  ('SP_12905', 'SP', 'Controle SP', 'Controle São Paulo', '129.050', 'https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB', 1, 50, '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z'),
  ('SP_12045', 'SP', 'Controle SP 2', 'Controle São Paulo', '120.450', 'https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB', 1, 60, '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z'),
  ('CWB_1351', 'CWB', 'Centro Curitiba', 'ACC Curitiba', '135.100', 'https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta', 1, 70, '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z'),
  ('VCP_13625', 'VCP', 'Campinas Viracopos', 'Pátio Azul / SBKP', '136.250', 'https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB', 1, 80, '2026-12-18T00:00:00Z', '2026-12-18T00:00:00Z');
