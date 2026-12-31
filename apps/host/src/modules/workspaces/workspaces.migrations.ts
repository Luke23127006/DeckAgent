import type { DatabaseSync } from 'node:sqlite'
import { defaultWorkspaceId } from './workspace.types.ts'
import { WorkspaceError } from './workspaces.errors.ts'

const applicationId = 0x44415753 // DAWS; distinguishes this file from another application's SQLite database.
const schemaVersion = 4

const changeVersionsTable = `
  CREATE TABLE change_versions (
    topic TEXT NOT NULL,
    key TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 0),
    PRIMARY KEY (topic, key)
  ) STRICT;
  INSERT INTO change_versions (topic, key, version) VALUES ('workspaces', 'host', 0);
`

const recentFoldersTable = `
  CREATE TABLE recent_folders (
    folder_key TEXT PRIMARY KEY,
    folder TEXT NOT NULL,
    name TEXT NOT NULL,
    last_used_at TEXT NOT NULL
  ) STRICT;
`

const linkedFolderAndGrantsTables = `
  CREATE TABLE workspace_linked_folders (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id),
    folder TEXT NOT NULL, folder_key TEXT NOT NULL, dev TEXT NOT NULL, ino TEXT NOT NULL,
    added_at TEXT NOT NULL,
    UNIQUE (workspace_id, folder_key)
  ) STRICT;
  CREATE TABLE workspace_grants (
    id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id),
    operation TEXT NOT NULL CHECK (operation IN ('read-file','mcp-tool-call','web-fetch')),
    scope_key TEXT NOT NULL, created_at TEXT NOT NULL,
    UNIQUE (workspace_id, operation, scope_key)
  ) STRICT;
`

export function migrateWorkspacesDatabase(db: DatabaseSync, defaultName: string): void {
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE;')
  try {
    const version = Number(db.prepare('PRAGMA user_version').get()!.user_version)
    const owner = Number(db.prepare('PRAGMA application_id').get()!.application_id)
    if (
      version === 0 &&
      owner === 0 &&
      !db.prepare("SELECT name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' LIMIT 1").get()
    ) {
      db.exec(`
        CREATE TABLE workspaces (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT, folder_key TEXT, dev TEXT, ino TEXT,
          is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
          created_at TEXT NOT NULL, removed_at TEXT,
          CHECK ((folder IS NULL) = (folder_key IS NULL) AND (folder IS NULL) = (dev IS NULL) AND (folder IS NULL) = (ino IS NULL)),
          CHECK (is_default = 0 OR (folder IS NULL AND removed_at IS NULL))
        ) STRICT;
        CREATE INDEX workspace_identity ON workspaces(dev, ino) WHERE removed_at IS NULL;
        CREATE TABLE registry_state (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
        ${changeVersionsTable}
        ${recentFoldersTable}
        ${linkedFolderAndGrantsTables}
        PRAGMA application_id = ${applicationId};
        PRAGMA user_version = ${schemaVersion};
      `)
      db.prepare('INSERT INTO workspaces (id, name, is_default, created_at) VALUES (?, ?, 1, ?)').run(
        defaultWorkspaceId,
        defaultName,
        new Date().toISOString(),
      )
      db.prepare("INSERT INTO registry_state (key, value) VALUES ('selected', ?)").run(defaultWorkspaceId)
    } else if (version === 1 && owner === applicationId) {
      db.exec(`
        ${changeVersionsTable}
        ${recentFoldersTable}
        ${linkedFolderAndGrantsTables}
        PRAGMA user_version = ${schemaVersion};
      `)
    } else if (version === 2 && owner === applicationId) {
      db.exec(`
        ${recentFoldersTable}
        ${linkedFolderAndGrantsTables}
        PRAGMA user_version = ${schemaVersion};
      `)
    } else if (version === 3 && owner === applicationId) {
      db.exec(`
        ${linkedFolderAndGrantsTables}
        PRAGMA user_version = ${schemaVersion};
      `)
    } else if (version !== schemaVersion || owner !== applicationId) {
      throw new WorkspaceError(
        'WORKSPACE_SCHEMA',
        'Unsupported Workspace database format. Keep the file and use a compatible version or another data directory',
      )
    }
    if (db.prepare('PRAGMA quick_check').get()!.quick_check !== 'ok')
      throw new WorkspaceError('WORKSPACE_STORAGE', 'Workspace database failed its integrity check')
    if (db.prepare('PRAGMA foreign_key_check').get())
      throw new WorkspaceError('WORKSPACE_STORAGE', 'Workspace database failed its foreign key check')
    db.prepare(
      'SELECT id, name, folder, folder_key, dev, ino, is_default, created_at, removed_at FROM workspaces LIMIT 0',
    ).all()
    db.prepare('SELECT key, value FROM registry_state LIMIT 0').all()
    db.prepare('SELECT topic, key, version FROM change_versions LIMIT 0').all()
    db.prepare('SELECT folder_key, folder, name, last_used_at FROM recent_folders LIMIT 0').all()
    db.prepare(
      'SELECT id, workspace_id, folder, folder_key, dev, ino, added_at FROM workspace_linked_folders LIMIT 0',
    ).all()
    db.prepare('SELECT id, workspace_id, operation, scope_key, created_at FROM workspace_grants LIMIT 0').all()
    if (
      !db
        .prepare('SELECT id FROM workspaces WHERE id = ? AND is_default = 1 AND removed_at IS NULL')
        .get(defaultWorkspaceId)
    )
      throw new WorkspaceError('WORKSPACE_STORAGE', 'Workspace database has no default workspace')
    if (!db.prepare("SELECT version FROM change_versions WHERE topic = 'workspaces' AND key = 'host'").get())
      throw new WorkspaceError('WORKSPACE_STORAGE', 'Workspace database has no version row')
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;')
}
