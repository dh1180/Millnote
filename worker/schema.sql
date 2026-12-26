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

-- The trigger runs only for a new device, in the same transaction. Existing
-- requests and repeated registrations are never re-enqueued.
CREATE TABLE IF NOT EXISTS approval_mail (
  device_id INTEGER PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  attempts INTEGER NOT NULL DEFAULT 0,
  due INTEGER DEFAULT (unixepoch()),
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS approval_mail_due ON approval_mail(due);
CREATE TRIGGER IF NOT EXISTS queue_device_request AFTER INSERT ON devices
WHEN NEW.status = 'pending'
BEGIN
  INSERT INTO approval_mail(device_id) VALUES (NEW.id);
END;
