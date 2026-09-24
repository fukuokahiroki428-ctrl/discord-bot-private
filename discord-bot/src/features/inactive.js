// 오래 조용한 사람 찾기.
//
// 일부러 "찾아서 보여주기" 까지만 한다. 자동으로 내보내지 않는다.
// 사람을 서버에서 빼는 건 되돌릴 수 없고, 판단 근거도 완전하지 않기 때문이다 —
// 봇이 꺼져 있던 동안의 말은 세지 못했고, 음성 채널에서만 노는 사람도 있다.
// 목록을 보고 사람이 정하는 편이 맞다.
const { db } = require('../db');
// 통계 표를 읽어 쓰므로, 그 표가 만들어지도록 여기서도 불러둔다.
// (부르지 않으면 stats 를 아직 안 쓴 상태에서 표가 없어 터진다)
require('./stats');

/**
 * 조용한 사람을 찾는다.
 *
 * @param days 이 기간 동안 한 마디도 없으면 대상
 * @returns [{ member, lastSeen, joinedDays }]
 */
function find(guild, { days = 30, ignoreRoles = [], limit = 50 } = {}) {
  const since = new Date(Date.now() + 9 * 3600 * 1000 - days * 86400000)
    .toISOString()
    .slice(0, 10);

  // 그 기간에 한 마디라도 한 사람
  const spoke = new Set(
    db
      .prepare('SELECT DISTINCT user_id FROM stat_messages WHERE guild_id = ? AND day >= ?')
      .all(guild.id, since)
      .map((r) => r.user_id),
  );

  // 음성 채널에만 있던 사람도 활동으로 친다
  for (const r of db
    .prepare('SELECT DISTINCT user_id FROM stat_voice WHERE guild_id = ? AND day >= ?')
    .all(guild.id, since)) {
    spoke.add(r.user_id);
  }

  const ignore = new Set(ignoreRoles);
  const out = [];

  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (spoke.has(member.id)) continue;
    // 지켜줄 역할을 가진 사람은 뺀다
    if (ignore.size && member.roles.cache.some((r) => ignore.has(r.id))) continue;

    const joinedDays = member.joinedTimestamp
      ? Math.floor((Date.now() - member.joinedTimestamp) / 86400000)
      : null;

    // 갓 들어온 사람은 조용한 게 당연하다
    if (joinedDays !== null && joinedDays < days) continue;

    out.push({ member, joinedDays });
  }

  out.sort((a, b) => (b.joinedDays ?? 0) - (a.joinedDays ?? 0));
  return { total: out.length, rows: out.slice(0, limit) };
}

/** 이 기간에 이 사람이 마지막으로 말한 날 */
function lastSeen(guildId, userId) {
  const row = db
    .prepare('SELECT MAX(day) AS d FROM stat_messages WHERE guild_id = ? AND user_id = ?')
    .get(guildId, userId);
  return row?.d ?? null;
}

module.exports = { find, lastSeen };
