// 초대 추적 — 누가 누구를 데려왔는지.
//
// 디스코드는 "이 사람이 어느 초대로 들어왔다" 를 알려주지 않는다.
// 그래서 초대마다 쓰인 횟수를 미리 외워뒀다가, 사람이 들어온 순간 다시 세어
// 숫자가 늘어난 초대를 찾는 식으로 알아낸다.
//
// 완벽하지는 않다. 두 사람이 거의 동시에 서로 다른 초대로 들어오면 헷갈릴 수 있고,
// 봇이 꺼져 있는 동안 들어온 사람은 알 수 없다. 그런 경우는 "알 수 없음" 으로 둔다.
const { PermissionFlagsBits } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS invite_joins (
    guild_id   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    inviter_id TEXT,
    code       TEXT,
    joined_at  INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id, joined_at)
  );

  CREATE INDEX IF NOT EXISTS idx_invite_inviter ON invite_joins (guild_id, inviter_id);
`);

// 길드마다 "초대 코드 -> 쓰인 횟수". 메모리에만 둔다.
const counts = new Map();

function key(guildId, code) {
  return `${guildId}:${code}`;
}

/** 한 서버의 초대 현황을 외운다. */
async function remember(guild) {
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageGuild)) return false;

  try {
    const invites = await guild.invites.fetch();
    for (const inv of invites.values()) counts.set(key(guild.id, inv.code), inv.uses ?? 0);
    return true;
  } catch {
    // 권한이 있어도 실패할 수 있다 (일시적인 문제). 다음 기회에 다시 외운다.
    return false;
  }
}

/** 봇이 켜질 때 전부 외워둔다. */
async function rememberAll(client) {
  let ok = 0;
  for (const guild of client.guilds.cache.values()) {
    if (await remember(guild)) ok += 1;
  }
  return ok;
}

/**
 * 방금 들어온 사람이 어느 초대로 왔는지 찾는다.
 * @returns { code, inviter } 또는 null
 */
async function whoInvited(member) {
  const guild = member.guild;
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageGuild)) return null;

  let invites;
  try {
    invites = await guild.invites.fetch();
  } catch {
    return null;
  }

  let found = null;
  for (const inv of invites.values()) {
    const before = counts.get(key(guild.id, inv.code));
    const now = inv.uses ?? 0;
    // 처음 보는 초대는 판단 근거가 없다. 외워만 두고 넘어간다.
    if (before !== undefined && now > before) found = inv;
    counts.set(key(guild.id, inv.code), now);
  }

  return found ? { code: found.code, inviter: found.inviter ?? null } : null;
}

function record(guildId, userId, inviterId, code) {
  db.prepare(
    'INSERT OR REPLACE INTO invite_joins (guild_id, user_id, inviter_id, code, joined_at) VALUES (?, ?, ?, ?, ?)',
  ).run(guildId, userId, inviterId ?? null, code ?? null, Date.now());
}

/** 이 사람을 누가 데려왔나 */
function inviterOf(guildId, userId) {
  return (
    db
      .prepare(
        'SELECT * FROM invite_joins WHERE guild_id = ? AND user_id = ? ORDER BY joined_at DESC LIMIT 1',
      )
      .get(guildId, userId) ?? null
  );
}

/** 많이 데려온 사람 순위 */
function top(guildId, limit = 10) {
  return db
    .prepare(
      'SELECT inviter_id, COUNT(*) AS n FROM invite_joins ' +
        'WHERE guild_id = ? AND inviter_id IS NOT NULL GROUP BY inviter_id ORDER BY n DESC LIMIT ?',
    )
    .all(guildId, limit);
}

/** 이 사람이 데려온 사람들 */
function broughtBy(guildId, inviterId, limit = 25) {
  return db
    .prepare(
      'SELECT * FROM invite_joins WHERE guild_id = ? AND inviter_id = ? ORDER BY joined_at DESC LIMIT ?',
    )
    .all(guildId, inviterId, limit);
}

function count(guildId) {
  return db.prepare('SELECT COUNT(*) AS n FROM invite_joins WHERE guild_id = ?').get(guildId).n;
}

module.exports = { remember, rememberAll, whoInvited, record, inviterOf, top, broughtBy, count };
