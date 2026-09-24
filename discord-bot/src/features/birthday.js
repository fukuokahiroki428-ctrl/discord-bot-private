// 생일 축하. 날짜만 저장하고 나이는 묻지 않는다 (연도를 넣을지는 본인이 고른다).
// 매일 한 번 오늘이 생일인 사람이 있는지 보고 정해둔 채널에 알린다.
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS birthdays (
    guild_id TEXT NOT NULL,
    user_id  TEXT NOT NULL,
    month    INTEGER NOT NULL,
    day      INTEGER NOT NULL,
    year     INTEGER,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS birthday_config (
    guild_id     TEXT PRIMARY KEY,
    channel_id   TEXT,
    role_id      TEXT,
    last_run     TEXT
  );
`);

/** 한국 시간 기준 오늘. 서버 시계가 어디에 있든 같은 날을 가리키게 한다. */
function todayKST() {
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  return {
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
    key: now.toISOString().slice(0, 10),
  };
}

/** 그 달에 그 날이 있는가 (2월 30일 같은 것을 막는다). 연도는 윤년을 허용하도록 2000년으로 본다. */
function isRealDate(month, day) {
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(2000, month, 0)).getUTCDate();
}

function getConfig(guildId) {
  let row = db.prepare('SELECT * FROM birthday_config WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT INTO birthday_config (guild_id) VALUES (?)').run(guildId);
    row = db.prepare('SELECT * FROM birthday_config WHERE guild_id = ?').get(guildId);
  }
  return row;
}

function setChannel(guildId, channelId, roleId) {
  getConfig(guildId);
  db.prepare('UPDATE birthday_config SET channel_id = ?, role_id = ? WHERE guild_id = ?').run(
    channelId,
    roleId ?? null,
    guildId,
  );
}

function set(guildId, userId, month, day, year) {
  db.prepare(
    'INSERT INTO birthdays (guild_id, user_id, month, day, year) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(guild_id, user_id) DO UPDATE SET ' +
      'month = excluded.month, day = excluded.day, year = excluded.year',
  ).run(guildId, userId, month, day, year ?? null);
}

function get(guildId, userId) {
  return db.prepare('SELECT * FROM birthdays WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? null;
}

function remove(guildId, userId) {
  return db.prepare('DELETE FROM birthdays WHERE guild_id = ? AND user_id = ?').run(guildId, userId).changes > 0;
}

function onDay(guildId, month, day) {
  return db
    .prepare('SELECT * FROM birthdays WHERE guild_id = ? AND month = ? AND day = ?')
    .all(guildId, month, day);
}

function inMonth(guildId, month) {
  return db
    .prepare('SELECT * FROM birthdays WHERE guild_id = ? AND month = ? ORDER BY day')
    .all(guildId, month);
}

/** 오늘부터 가장 가까운 생일 순으로. */
function upcoming(guildId, limit = 10) {
  const { month, day } = todayKST();
  const all = db.prepare('SELECT * FROM birthdays WHERE guild_id = ?').all(guildId);
  const distance = (r) => {
    const d = (r.month - month) * 31 + (r.day - day);
    return d < 0 ? d + 372 : d; // 해를 넘긴 것은 뒤로 보낸다
  };
  return all.sort((a, b) => distance(a) - distance(b)).slice(0, limit);
}

/**
 * 오늘 생일인 사람을 축하한다. 하루에 한 번만 돈다.
 * 봇이 꺼져 있다 켜져도 그날 안 돌았으면 그때 돈다.
 */
/**
 * 서버가 많으면 한 번에 다 돌 때 봇이 그동안 아무 일도 못 한다 (node:sqlite 는 동기다).
 * 몇 곳씩 처리하고 잠깐 숨을 돌려서, 100곳이 넘어도 봇이 멈춘 것처럼 보이지 않게 한다.
 */
function breathe() {
  return new Promise((resolve) => setImmediate(resolve));
}

async function runToday(client) {
  const { month, day, key } = todayKST();
  let done = 0;

  for (const guild of client.guilds.cache.values()) {
    if (++done % 10 === 0) await breathe();
    const config = getConfig(guild.id);
    if (!config.channel_id || config.last_run === key) continue;

    // 채널이 없어졌으면 오늘은 건너뛰되, 다시 시도하도록 표시는 남기지 않는다
    const channel = guild.channels.cache.get(config.channel_id);
    if (!channel?.isTextBased()) continue;

    db.prepare('UPDATE birthday_config SET last_run = ? WHERE guild_id = ?').run(key, guild.id);

    const rows = onDay(guild.id, month, day);
    if (!rows.length) continue;

    const lines = rows.map((r) => {
      const age = r.year ? ` (${new Date().getFullYear() - r.year}살)` : '';
      return `<@${r.user_id}>${age}`;
    });

    await channel
      .send(`오늘은 ${lines.join(', ')} 님의 생일입니다. 축하해주세요!`)
      .catch(() => {});

    // 하루짜리 역할을 주기로 했다면 붙여준다 (다음 날 이 함수가 다시 걷어낸다)
    if (config.role_id) {
      const role = guild.roles.cache.get(config.role_id);
      if (role) {
        for (const r of rows) {
          const member = await guild.members.fetch(r.user_id).catch(() => null);
          await member?.roles.add(role, '생일').catch(() => {});
        }
      }
    }
  }
}

/** 어제 붙인 생일 역할을 걷어낸다. */
async function sweepRole(client) {
  const { month, day } = todayKST();
  let done = 0;
  for (const guild of client.guilds.cache.values()) {
    if (++done % 10 === 0) await breathe();

    const config = getConfig(guild.id);
    if (!config.role_id) continue;
    const role = guild.roles.cache.get(config.role_id);
    if (!role) continue;

    const todays = new Set(onDay(guild.id, month, day).map((r) => r.user_id));
    for (const member of role.members.values()) {
      if (!todays.has(member.id)) await member.roles.remove(role, '생일 지남').catch(() => {});
    }
  }
}

/** 한 시간마다 확인한다. 정확히 자정이 아니어도 그날 안에 한 번은 돈다. */
function start(client) {
  const tick = async () => {
    await sweepRole(client).catch((err) => console.error(`[생일] 역할 정리: ${err.message}`));
    await runToday(client).catch((err) => console.error(`[생일] ${err.message}`));
  };
  tick();
  setInterval(tick, 60 * 60 * 1000).unref();
}

module.exports = {
  todayKST,
  isRealDate,
  getConfig,
  setChannel,
  set,
  get,
  remove,
  onDay,
  inMonth,
  upcoming,
  runToday,
  start,
};
