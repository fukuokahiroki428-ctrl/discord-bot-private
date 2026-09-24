// 잠수(AFK). 자리를 비운다고 적어두면, 누가 나를 멘션했을 때 봇이 대신 알려준다.
// 내가 다시 말하면 저절로 풀린다.
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS afk (
    guild_id TEXT NOT NULL,
    user_id  TEXT NOT NULL,
    reason   TEXT,
    since    INTEGER NOT NULL,
    old_nick TEXT,
    PRIMARY KEY (guild_id, user_id)
  );
`);

function get(guildId, userId) {
  return db.prepare('SELECT * FROM afk WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? null;
}

function set(guildId, userId, reason, oldNick) {
  db.prepare(
    'INSERT INTO afk (guild_id, user_id, reason, since, old_nick) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(guild_id, user_id) DO UPDATE SET ' +
      'reason = excluded.reason, since = excluded.since, old_nick = excluded.old_nick',
  ).run(guildId, userId, reason ?? null, Date.now(), oldNick ?? null);
}

function clear(guildId, userId) {
  const row = get(guildId, userId);
  if (row) db.prepare('DELETE FROM afk WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  return row;
}

function list(guildId) {
  return db.prepare('SELECT * FROM afk WHERE guild_id = ? ORDER BY since').all(guildId);
}

/** 별명 앞에 [잠수] 를 붙인다. 권한이 없거나 서버 주인이면 그냥 넘어간다. */
async function markNickname(member) {
  const before = member.nickname;
  const wanted = `[잠수] ${member.displayName}`.slice(0, 32);
  if (member.displayName.startsWith('[잠수]')) return before;
  const ok = await member.setNickname(wanted, '잠수 표시').then(() => true).catch(() => false);
  return ok ? before : null;
}

/** 별명을 되돌린다. 실패해도 조용히 넘어간다. */
async function restoreNickname(member, oldNick) {
  if (!member.displayName.startsWith('[잠수]')) return;
  await member.setNickname(oldNick ?? null, '잠수 해제').catch(() => {});
}

function since(row) {
  const minutes = Math.floor((Date.now() - row.since) / 60000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분째`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 ${minutes % 60}분째`;
  return `${Math.floor(hours / 24)}일 ${hours % 24}시간째`;
}

module.exports = { get, set, clear, list, markNickname, restoreNickname, since };
