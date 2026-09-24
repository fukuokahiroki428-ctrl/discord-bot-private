// 경고 누적 관리 (Dyno / YAGPDB 방식).
// 경고가 일정 개수 쌓이면 자동으로 뮤트·추방·차단까지 이어지게 할 수 있다.
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS warnings (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    mod_id     TEXT NOT NULL,
    reason     TEXT,
    created_at INTEGER NOT NULL,
    active     INTEGER NOT NULL DEFAULT 1
  );

  CREATE INDEX IF NOT EXISTS idx_warnings ON warnings (guild_id, user_id, active);

  CREATE TABLE IF NOT EXISTS warn_rules (
    guild_id TEXT NOT NULL,
    count    INTEGER NOT NULL,
    action   TEXT NOT NULL,
    minutes  INTEGER,
    PRIMARY KEY (guild_id, count)
  );
`);

const ACTION_LABEL = {
  none: '아무것도 안 함',
  timeout: '뮤트',
  kick: '추방',
  ban: '차단',
};

function add(guildId, userId, modId, reason) {
  const info = db
    .prepare(
      'INSERT INTO warnings (guild_id, user_id, mod_id, reason, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(guildId, userId, modId, reason || null, Date.now());
  return Number(info.lastInsertRowid);
}

function list(guildId, userId, includeInactive = false) {
  return db
    .prepare(
      `SELECT * FROM warnings WHERE guild_id = ? AND user_id = ?${includeInactive ? '' : 'AND active = 1'}
       ORDER BY created_at DESC`,
    )
    .all(guildId, userId);
}

function count(guildId, userId) {
  return db
    .prepare('SELECT COUNT(*) AS c FROM warnings WHERE guild_id = ? AND user_id = ? AND active = 1')
    .get(guildId, userId).c;
}

/** 경고 하나를 무효화한다. 기록은 남긴다. */
function revoke(guildId, warningId) {
  const info = db
    .prepare('UPDATE warnings SET active = 0 WHERE guild_id = ? AND id = ? AND active = 1')
    .run(guildId, warningId);
  return info.changes > 0;
}

function revokeAll(guildId, userId) {
  return db
    .prepare('UPDATE warnings SET active = 0 WHERE guild_id = ? AND user_id = ? AND active = 1')
    .run(guildId, userId).changes;
}

/** 경고를 많이 받은 순 */
function topOffenders(guildId, limit = 10) {
  return db
    .prepare(
      `SELECT user_id, COUNT(*) AS n FROM warnings
       WHERE guild_id = ? AND active = 1
       GROUP BY user_id ORDER BY n DESC LIMIT ?`,
    )
    .all(guildId, limit);
}

function getRules(guildId) {
  return db.prepare('SELECT * FROM warn_rules WHERE guild_id = ? ORDER BY count').all(guildId);
}

function setRule(guildId, count, action, minutes) {
  db.prepare(
    'INSERT INTO warn_rules (guild_id, count, action, minutes) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(guild_id, count) DO UPDATE SET action = excluded.action, minutes = excluded.minutes',
  ).run(guildId, count, action, minutes ?? null);
}

function removeRule(guildId, count) {
  return db.prepare('DELETE FROM warn_rules WHERE guild_id = ? AND count = ?').run(guildId, count).changes;
}

/** 지금 경고 수에 딱 걸리는 규칙 (없으면 null) */
function ruleFor(guildId, warnCount) {
  return (
    db.prepare('SELECT * FROM warn_rules WHERE guild_id = ? AND count = ?').get(guildId, warnCount) ?? null
  );
}

module.exports = {
  add,
  list,
  count,
  revoke,
  revokeAll,
  topOffenders,
  getRules,
  setRule,
  removeRule,
  ruleFor,
  ACTION_LABEL,
};
