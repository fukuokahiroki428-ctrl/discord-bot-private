// 티켓 접수 (Ticket Tool 방식).
// 버튼을 누르면 문의자와 담당 역할만 볼 수 있는 채널이 생긴다.
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS ticket_config (
    guild_id     TEXT PRIMARY KEY,
    category_id  TEXT,
    support_role TEXT,
    log_channel  TEXT,
    counter      INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS tickets (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id   TEXT NOT NULL,
    number     INTEGER NOT NULL,
    channel_id TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    topic      TEXT,
    opened_at  INTEGER NOT NULL,
    closed_at  INTEGER,
    closed_by  TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_tickets ON tickets (guild_id, channel_id);
`);

function getConfig(guildId) {
  let row = db.prepare('SELECT * FROM ticket_config WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT INTO ticket_config (guild_id) VALUES (?)').run(guildId);
    row = db.prepare('SELECT * FROM ticket_config WHERE guild_id = ?').get(guildId);
  }
  return row;
}

function setConfig(guildId, patch) {
  getConfig(guildId);
  const keys = Object.keys(patch);
  if (!keys.length) return;
  db.prepare(
    `UPDATE ticket_config SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE guild_id = ?`,
  ).run(...keys.map((k) => patch[k]), guildId);
}

/** 다음 티켓 번호를 뽑는다. */
function nextNumber(guildId) {
  getConfig(guildId);
  db.prepare('UPDATE ticket_config SET counter = counter + 1 WHERE guild_id = ?').run(guildId);
  return db.prepare('SELECT counter FROM ticket_config WHERE guild_id = ?').get(guildId).counter;
}

function create(guildId, number, channelId, userId, topic) {
  db.prepare(
    'INSERT INTO tickets (guild_id, number, channel_id, user_id, topic, opened_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(guildId, number, channelId, userId, topic || null, Date.now());
}

function byChannel(channelId) {
  return db.prepare('SELECT * FROM tickets WHERE channel_id = ?').get(channelId) ?? null;
}

/** 이 사람이 아직 안 닫은 티켓 */
function openTicketOf(guildId, userId) {
  return (
    db
      .prepare('SELECT * FROM tickets WHERE guild_id = ? AND user_id = ? AND closed_at IS NULL')
      .get(guildId, userId) ?? null
  );
}

function close(channelId, closedBy) {
  db.prepare('UPDATE tickets SET closed_at = ?, closed_by = ? WHERE channel_id = ?').run(
    Date.now(),
    closedBy,
    channelId,
  );
}

function stats(guildId) {
  const total = db.prepare('SELECT COUNT(*) AS c FROM tickets WHERE guild_id = ?').get(guildId).c;
  const open = db
    .prepare('SELECT COUNT(*) AS c FROM tickets WHERE guild_id = ? AND closed_at IS NULL')
    .get(guildId).c;
  return { total, open };
}

module.exports = {
  getConfig,
  setConfig,
  nextNumber,
  create,
  byChannel,
  openTicketOf,
  close,
  stats,
};
