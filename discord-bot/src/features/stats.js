// 서버 통계.
//
// 지금까지는 "지금 몇 명" 만 보여줬다 (/서버정보, /통계채널).
// 여기서는 흐름을 쌓는다 — 날짜별 메시지 수, 시간대, 채널·사람 순위, 멤버 증감.
//
// 메시지 한 건마다 DB 를 두드리면 안 된다. node:sqlite 는 동기라
// 그동안 봇이 다른 일을 못 하고, 서버가 100곳이면 그게 그대로 부담이 된다.
// 그래서 메모리에 세어두고 가끔 한 번에 저장한다.
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS stat_messages (
    guild_id   TEXT NOT NULL,
    day        TEXT NOT NULL,
    hour       INTEGER NOT NULL,
    channel_id TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    count      INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, day, hour, channel_id, user_id)
  );

  CREATE INDEX IF NOT EXISTS idx_stat_messages_day ON stat_messages (guild_id, day);

  CREATE TABLE IF NOT EXISTS stat_members (
    guild_id TEXT NOT NULL,
    day      TEXT NOT NULL,
    joins    INTEGER NOT NULL DEFAULT 0,
    leaves   INTEGER NOT NULL DEFAULT 0,
    total    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, day)
  );

  CREATE TABLE IF NOT EXISTS stat_voice (
    guild_id TEXT NOT NULL,
    day      TEXT NOT NULL,
    user_id  TEXT NOT NULL,
    seconds  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, day, user_id)
  );
`);

/** 한국 시간 기준 날짜와 시각 */
function nowKST() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
}

// 아직 저장하지 않은 것들. 열쇠는 "길드|날짜|시각|채널|사람"
const pending = new Map();
let timer = null;

/** 메시지 한 건을 센다. DB 는 건드리지 않는다. */
function countMessage(message) {
  if (!message.guild || message.author.bot) return;
  const { day, hour } = nowKST();
  const key = `${message.guild.id}|${day}|${hour}|${message.channel.id}|${message.author.id}`;
  pending.set(key, (pending.get(key) ?? 0) + 1);
}

/** 모아둔 것을 한 번에 저장한다. */
function flush() {
  if (pending.size === 0) return 0;

  const rows = [...pending.entries()];
  pending.clear();

  const stmt = db.prepare(
    'INSERT INTO stat_messages (guild_id, day, hour, channel_id, user_id, count) ' +
      'VALUES (?, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT(guild_id, day, hour, channel_id, user_id) DO UPDATE SET count = count + excluded.count',
  );

  // 한 덩어리로 묶어야 디스크를 한 번만 건드린다
  db.exec('BEGIN');
  try {
    for (const [key, n] of rows) {
      const [guildId, day, hour, channelId, userId] = key.split('|');
      stmt.run(guildId, day, Number(hour), channelId, userId, n);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    // 저장에 실패한 것은 버린다. 통계 때문에 봇이 멈추면 안 된다.
    console.error(`[통계] 저장 실패 — ${err.message}`);
    return 0;
  }
  return rows.length;
}

const FLUSH_MS = 30_000;

function start() {
  if (timer) return;
  timer = setInterval(flush, FLUSH_MS);
  timer.unref();
  // 봇이 꺼질 때 모아둔 것을 잃지 않게
  for (const sig of ['SIGINT', 'SIGTERM', 'exit']) process.once(sig, () => flush());
}

/** 멤버가 들어오고 나간 것을 센다. 이건 드물어서 바로 저장한다. */
function countMember(guild, kind) {
  const { day } = nowKST();
  const column = kind === 'join' ? 'joins' : 'leaves';
  db.prepare(
    `INSERT INTO stat_members (guild_id, day, ${column}, total) VALUES (?, ?, 1, ?) ` +
      `ON CONFLICT(guild_id, day) DO UPDATE SET ${column} = ${column} + 1, total = excluded.total`,
  ).run(guild.id, day, guild.memberCount);
}

/** 음성 채널에 머문 시간을 더한다. */
function addVoiceSeconds(guildId, userId, seconds) {
  if (seconds <= 0) return;
  const { day } = nowKST();
  db.prepare(
    'INSERT INTO stat_voice (guild_id, day, user_id, seconds) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(guild_id, day, user_id) DO UPDATE SET seconds = seconds + excluded.seconds',
  ).run(guildId, day, userId, Math.round(seconds));
}

// ── 읽기 ────────────────────────────────────────────────────

/** 오늘부터 거슬러 days 일치의 날짜 목록 (오래된 것부터) */
function recentDays(days) {
  const out = [];
  const base = Date.now() + 9 * 3600 * 1000;
  for (let i = days - 1; i >= 0; i--) {
    out.push(new Date(base - i * 86400000).toISOString().slice(0, 10));
  }
  return out;
}

function since(days) {
  return recentDays(days)[0];
}

/** 날짜별 메시지 수 */
function daily(guildId, days = 14) {
  flush();
  const rows = db
    .prepare(
      'SELECT day, SUM(count) AS n FROM stat_messages WHERE guild_id = ? AND day >= ? GROUP BY day',
    )
    .all(guildId, since(days));

  const found = new Map(rows.map((r) => [r.day, r.n]));
  // 아무 말도 없던 날은 빠지므로, 0 으로 채워야 그래프가 어긋나지 않는다
  return recentDays(days).map((day) => ({ day, count: found.get(day) ?? 0 }));
}

/** 시간대별 (0~23시) */
function byHour(guildId, days = 7) {
  flush();
  const rows = db
    .prepare(
      'SELECT hour, SUM(count) AS n FROM stat_messages WHERE guild_id = ? AND day >= ? GROUP BY hour',
    )
    .all(guildId, since(days));

  const found = new Map(rows.map((r) => [r.hour, r.n]));
  return Array.from({ length: 24 }, (_, hour) => ({ hour, count: found.get(hour) ?? 0 }));
}

function topChannels(guildId, days = 7, limit = 10) {
  flush();
  return db
    .prepare(
      'SELECT channel_id, SUM(count) AS n FROM stat_messages WHERE guild_id = ? AND day >= ? ' +
        'GROUP BY channel_id ORDER BY n DESC LIMIT ?',
    )
    .all(guildId, since(days), limit);
}

function topUsers(guildId, days = 7, limit = 10) {
  flush();
  return db
    .prepare(
      'SELECT user_id, SUM(count) AS n FROM stat_messages WHERE guild_id = ? AND day >= ? ' +
        'GROUP BY user_id ORDER BY n DESC LIMIT ?',
    )
    .all(guildId, since(days), limit);
}

function topVoice(guildId, days = 7, limit = 10) {
  return db
    .prepare(
      'SELECT user_id, SUM(seconds) AS s FROM stat_voice WHERE guild_id = ? AND day >= ? ' +
        'GROUP BY user_id ORDER BY s DESC LIMIT ?',
    )
    .all(guildId, since(days), limit);
}

/** 멤버 증감 */
function members(guildId, days = 14) {
  const rows = db
    .prepare('SELECT * FROM stat_members WHERE guild_id = ? AND day >= ? ORDER BY day')
    .all(guildId, since(days));
  const found = new Map(rows.map((r) => [r.day, r]));
  return recentDays(days).map((day) => ({
    day,
    joins: found.get(day)?.joins ?? 0,
    leaves: found.get(day)?.leaves ?? 0,
    total: found.get(day)?.total ?? null,
  }));
}

/** 한눈에 보는 요약 */
function summary(guildId, days = 7) {
  flush();
  const total = db
    .prepare('SELECT SUM(count) AS n FROM stat_messages WHERE guild_id = ? AND day >= ?')
    .get(guildId, since(days)).n ?? 0;

  const people = db
    .prepare(
      'SELECT COUNT(DISTINCT user_id) AS n FROM stat_messages WHERE guild_id = ? AND day >= ?',
    )
    .get(guildId, since(days)).n ?? 0;

  const m = members(guildId, days);
  const hours = byHour(guildId, days);
  const busiest = hours.reduce((a, b) => (b.count > a.count ? b : a), hours[0]);

  return {
    days,
    messages: total,
    people,
    perDay: Math.round(total / days),
    joins: m.reduce((a, r) => a + r.joins, 0),
    leaves: m.reduce((a, r) => a + r.leaves, 0),
    busiestHour: busiest.count > 0 ? busiest.hour : null,
    // 기록이 언제부터 있는지 (갓 켰으면 통계가 비어 있는 게 정상이라는 걸 알리려고)
    firstDay:
      db.prepare('SELECT MIN(day) AS d FROM stat_messages WHERE guild_id = ?').get(guildId).d ??
      null,
  };
}

/** 오래된 기록을 치운다. 안 그러면 계속 쌓인다. */
function sweep(keepDays = 180) {
  const limit = new Date(Date.now() + 9 * 3600 * 1000 - keepDays * 86400000)
    .toISOString()
    .slice(0, 10);
  let removed = 0;
  for (const table of ['stat_messages', 'stat_members', 'stat_voice']) {
    removed += db.prepare(`DELETE FROM ${table} WHERE day < ?`).run(limit).changes;
  }
  return removed;
}

module.exports = {
  nowKST,
  countMessage,
  countMember,
  addVoiceSeconds,
  flush,
  start,
  daily,
  byHour,
  topChannels,
  topUsers,
  topVoice,
  members,
  summary,
  sweep,
  recentDays,
};
