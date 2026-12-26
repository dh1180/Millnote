-- No bearer tokens, hardware IDs, quotations or drawings are stored here.
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_hash TEXT UNIQUE NOT NULL CHECK(length(device_hash) = 64),
  code TEXT UNIQUE NOT NULL CHECK(length(code) = 12),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 32),
  platform TEXT NOT NULL CHECK(platform IN ('android','windows')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked')),
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  updated INTEGER NOT NULL DEFAULT (unixepoch()),
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS device_status ON devices(status);

-- At most one fixed diagnostic per installation. No image or provider text.
CREATE TABLE IF NOT EXISTS drawing_failures (
  device_id INTEGER PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  occurred INTEGER NOT NULL,
  http_status INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 40)
);
