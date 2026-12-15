PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY, config TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mappings (
  id TEXT PRIMARY KEY, agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK(target_type IN ('screen','chat','feature')),
  target_id TEXT NOT NULL, priority INTEGER NOT NULL, enabled INTEGER NOT NULL,
  context TEXT NOT NULL DEFAULT '',
  UNIQUE(agent_id,target_type,target_id)
);
CREATE INDEX IF NOT EXISTS mappings_target ON mappings(target_type,target_id,enabled,priority);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL,
  action TEXT NOT NULL, object_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  user_id TEXT NOT NULL, agent_id TEXT NOT NULL, session_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id,agent_id,session_id)
);
