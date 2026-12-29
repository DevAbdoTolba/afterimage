// Everything Afterimage remembers: one SQLite file, the saved media and profile pictures, all on this computer.
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const LOG_LIMIT = 2000

/** Short, stable, filename-safe id. It stands in for WhatsApp's own ids in file names, addresses and the log. */
export const uidOf = value => createHash('sha256').update(value).digest('hex').slice(0, 12)

export function openStore(dir) {
  const mediaDir = join(dir, 'media')
  const faceDir = join(dir, 'faces')
  for (const path of [mediaDir, faceDir]) mkdirSync(path, { recursive: true, mode: 0o700 })
  const faces = new Map(readdirSync(faceDir).map(id => [id, Math.round(statSync(join(faceDir, id)).mtimeMs)]))

  const db = new DatabaseSync(join(dir, 'afterimage.db'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS messages (
      uid TEXT PRIMARY KEY,
      chat TEXT NOT NULL,
      sender TEXT NOT NULL,
      at INTEGER NOT NULL,
      status TEXT NOT NULL,
      kind TEXT, mime TEXT, size INTEGER, seconds INTEGER, width INTEGER, height INTEGER,
      caption TEXT, reason TEXT, payload BLOB,
      seen INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS names (jid TEXT PRIMARY KEY, name TEXT NOT NULL, rank INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY, at INTEGER NOT NULL, level TEXT NOT NULL, event TEXT NOT NULL, detail TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  `)

  const cache = {}
  const query = sql => (cache[sql] ??= db.prepare(sql))
  const mediaPath = uid => join(mediaDir, uid)

  return {
    dir,
    mediaDir,
    mediaPath,
    get: uid => query('SELECT * FROM messages WHERE uid = ?').get(uid),
    // A deleted message leaves an empty marker with its id and time, so a later history sync does not bring it back.
    all: () => query("SELECT * FROM messages WHERE status <> 'deleted' ORDER BY at DESC").all(),
    /** Announced by WhatsApp, but without media so far. Older ones have expired and are dropped. */
    withheld(since) {
      query("DELETE FROM messages WHERE status = 'withheld' AND at < ?").run(since)
      return query("SELECT * FROM messages WHERE status = 'withheld'").all()
    },
    forget: uid => query('DELETE FROM messages WHERE uid = ?').run(uid),
    waiting: () => query("SELECT * FROM messages WHERE payload IS NOT NULL AND status <> 'saved'").all(),
    /** The oldest message that is saved here and still has to go to your own chat. */
    uncopied: () => query("SELECT * FROM messages WHERE payload IS NOT NULL AND status = 'saved' ORDER BY at LIMIT 1").get(),
    dropCopies: () => query("UPDATE messages SET payload = NULL WHERE status = 'saved'").run(),

    save(uid, fields) {
      const row = { chat: '', sender: '', at: Date.now(), status: 'withheld', ...this.get(uid), ...fields, uid }
      const columns = Object.keys(row).filter(column => row[column] !== undefined)
      query(`INSERT OR REPLACE INTO messages (${columns}) VALUES (${columns.map(() => '?')})`).run(...columns.map(c => row[c]))
      return this.get(uid)
    },

    remove(uid) {
      rmSync(mediaPath(uid), { force: true })
      query(`UPDATE messages SET status = 'deleted', chat = '', sender = '', kind = NULL, mime = NULL, size = NULL, seconds = NULL,
        width = NULL, height = NULL, caption = NULL, reason = NULL, payload = NULL WHERE uid = ?`).run(uid)
    },

    chats: () => query("SELECT DISTINCT chat FROM messages WHERE status <> 'deleted'").all().map(({ chat }) => chat),
    /** When the profile picture was saved, by the id of the person or group. */
    face: id => faces.get(id),
    facePath: id => (faces.has(id) ? join(faceDir, id) : undefined),
    setFace(jid, picture) {
      const id = uidOf(jid)
      if (picture) {
        writeFileSync(join(faceDir, id), picture, { mode: 0o600 })
        faces.set(id, Date.now())
      } else {
        rmSync(join(faceDir, id), { force: true })
        faces.delete(id)
      }
    },

    name: jid => query('SELECT name FROM names WHERE jid = ?').get(jid)?.name,
    /** Keeps the best name known: 3 = your address book or a group title, 2 = business, 1 = their own profile name. */
    setName(jid, name, rank) {
      if (!jid || !name) return false
      return query(`INSERT INTO names VALUES (?, ?, ?) ON CONFLICT (jid) DO UPDATE SET name = excluded.name, rank = excluded.rank
        WHERE excluded.rank >= rank AND excluded.name <> name`).run(jid, name, rank).changes > 0
    },

    setting: name => query('SELECT value FROM settings WHERE name = ?').get(name)?.value,
    set: (name, value) => query('INSERT OR REPLACE INTO settings VALUES (?, ?)').run(name, value),

    logs: () => query(`SELECT * FROM logs ORDER BY id DESC LIMIT ${LOG_LIMIT}`).all().reverse(),
    addLog(level, event, detail) {
      const entry = { at: Date.now(), level, event, detail: detail ? JSON.stringify(detail) : null }
      const id = Number(query('INSERT INTO logs (at, level, event, detail) VALUES (?, ?, ?, ?)').run(...Object.values(entry)).lastInsertRowid)
      if (id % 200 === 0) query('DELETE FROM logs WHERE id <= ?').run(id - LOG_LIMIT)
      return { id, ...entry }
    },
    clearLogs: () => query('DELETE FROM logs').run(),
    close: () => db.close()
  }
}
