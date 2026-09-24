// 레벨링 (MEE6 / Arcane 방식).
// 메시지를 보낼 때마다 XP 를 주되, 도배로 레벨을 올리지 못하게 쿨다운을 둔다.
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS levels (
    guild_id   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    xp         INTEGER NOT NULL DEFAULT 0,
    level      INTEGER NOT NULL DEFAULT 0,
    messages   INTEGER NOT NULL DEFAULT 0,
    last_gain  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS level_config (
    guild_id       TEXT PRIMARY KEY,
    enabled        INTEGER NOT NULL DEFAULT 0,
    announce_channel TEXT,
    xp_min         INTEGER NOT NULL DEFAULT 15,
    xp_max         INTEGER NOT NULL DEFAULT 25,
    cooldown_sec   INTEGER NOT NULL DEFAULT 60
  );

  CREATE TABLE IF NOT EXISTS level_roles (
    guild_id TEXT NOT NULL,
    level    INTEGER NOT NULL,
    role_id  TEXT NOT NULL,
    PRIMARY KEY (guild_id, level)
  );

  CREATE TABLE IF NOT EXISTS level_ignored (
    guild_id   TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    PRIMARY KEY (guild_id, channel_id)
  );
`);

/** 레벨 n 에 도달하는 데 필요한 누적 XP. MEE6 와 같은 곡선을 쓴다. */
function xpForLevel(level) {
  let total = 0;
  for (let i = 0; i < level; i += 1) {
    total += 5 * i * i + 50 * i + 100;
  }
  return total;
}

/** 누적 XP 로 레벨을 역산한다. */
function levelFromXp(xp) {
  let level = 0;
  while (xp >= xpForLevel(level + 1)) level += 1;
  return level;
}

function getConfig(guildId) {
  let row = db.prepare('SELECT * FROM level_config WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT INTO level_config (guild_id) VALUES (?)').run(guildId);
    row = db.prepare('SELECT * FROM level_config WHERE guild_id = ?').get(guildId);
  }
  return row;
}

function setConfig(guildId, patch) {
  getConfig(guildId);
  const keys = Object.keys(patch);
  if (!keys.length) return;
  db.prepare(`UPDATE level_config SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE guild_id = ?`).run(
    ...keys.map((k) => patch[k]),
    guildId,
  );
}

function getStats(guildId, userId) {
  return (
    db.prepare('SELECT * FROM levels WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? {
      xp: 0,
      level: 0,
      messages: 0,
    }
  );
}

/** 서버 내 순위 (1등이 1). */
function getRank(guildId, userId) {
  const me = db.prepare('SELECT xp FROM levels WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  if (!me) return null;
  return (
    db.prepare('SELECT COUNT(*) AS c FROM levels WHERE guild_id = ? AND xp > ?').get(guildId, me.xp).c + 1
  );
}

function topUsers(guildId, limit = 10) {
  return db
    .prepare('SELECT user_id, xp, level, messages FROM levels WHERE guild_id = ? ORDER BY xp DESC LIMIT ?')
    .all(guildId, limit);
}

function isIgnored(guildId, channelId) {
  return Boolean(
    db.prepare('SELECT 1 FROM level_ignored WHERE guild_id = ? AND channel_id = ?').get(guildId, channelId),
  );
}

/**
 * 메시지 하나에 대해 XP 를 준다.
 * 레벨이 올랐으면 { leveledUp: true, level } 을 돌려준다.
 */
function grantXp(guildId, userId, channelId) {
  const config = getConfig(guildId);
  if (!config.enabled) return null;
  if (isIgnored(guildId, channelId)) return null;

  const now = Date.now();
  const row = db.prepare('SELECT * FROM levels WHERE guild_id = ? AND user_id = ?').get(guildId, userId);

  if (row && now - row.last_gain < config.cooldown_sec * 1000) {
    // 쿨다운 중에도 메시지 수는 센다
    db.prepare('UPDATE levels SET messages = messages + 1 WHERE guild_id = ? AND user_id = ?').run(
      guildId,
      userId,
    );
    return null;
  }

  const gain =
    config.xp_min + Math.floor(Math.random() * Math.max(1, config.xp_max - config.xp_min + 1));

  if (!row) {
    db.prepare(
      'INSERT INTO levels (guild_id, user_id, xp, level, messages, last_gain) VALUES (?, ?, ?, ?, 1, ?)',
    ).run(guildId, userId, gain, levelFromXp(gain), now);
    const level = levelFromXp(gain);
    return level > 0 ? { leveledUp: true, level, xp: gain } : null;
  }

  const xp = row.xp + gain;
  const level = levelFromXp(xp);
  db.prepare(
    'UPDATE levels SET xp = ?, level = ?, messages = messages + 1, last_gain = ? WHERE guild_id = ? AND user_id = ?',
  ).run(xp, level, now, guildId, userId);

  return level > row.level ? { leveledUp: true, level, xp } : null;
}

/** 이 레벨에서 받아야 할 역할들 (누적 지급). */
function rolesForLevel(guildId, level) {
  return db
    .prepare('SELECT level, role_id FROM level_roles WHERE guild_id = ? AND level <= ? ORDER BY level')
    .all(guildId, level);
}

function allLevelRoles(guildId) {
  return db.prepare('SELECT level, role_id FROM level_roles WHERE guild_id = ? ORDER BY level').all(guildId);
}

module.exports = {
  xpForLevel,
  levelFromXp,
  getConfig,
  setConfig,
  getStats,
  getRank,
  topUsers,
  grantXp,
  rolesForLevel,
  allLevelRoles,
  isIgnored,
};
