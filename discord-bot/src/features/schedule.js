// 예약 작업.
//
// 정해둔 요일·시각이 되면 알아서 한다 — 공지 올리기, 채널 잠그고 풀기.
//
// cron 같은 라이브러리를 쓰지 않는다. 1분마다 깨어나서 "지금 할 것이 있나" 만 보면
// 충분하고, 그 편이 무슨 일이 언제 일어나는지 눈으로 따라가기 쉽다.
const { PermissionFlagsBits } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS scheduled_tasks (
    id         TEXT PRIMARY KEY,
    guild_id   TEXT NOT NULL,
    kind       TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    content    TEXT,
    days       INTEGER NOT NULL,
    hour       INTEGER NOT NULL,
    minute     INTEGER NOT NULL DEFAULT 0,
    enabled    INTEGER NOT NULL DEFAULT 1,
    last_run   TEXT,
    created_by TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sched_guild ON scheduled_tasks (guild_id);
`);

// 요일은 비트로 담는다. 일=1, 월=2, 화=4 ... 토=64. 매일이면 127.
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const EVERY_DAY = 127;

const KINDS = {
  공지: { key: 'announce', label: '공지 올리기' },
  잠금: { key: 'lock', label: '채널 잠그기' },
  잠금해제: { key: 'unlock', label: '채널 열기' },
};

/** 한국 시간 기준 지금 */
function nowKST() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return {
    weekday: d.getUTCDay(), // 0 = 일요일
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    slot: `${d.toISOString().slice(0, 10)} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`,
  };
}

function daysText(mask) {
  if (mask === EVERY_DAY) return '매일';
  const on = DAY_NAMES.filter((_, i) => mask & (1 << i));
  return on.length ? on.join('·') : '(없음)';
}

function describe(task) {
  const kind = Object.values(KINDS).find((k) => k.key === task.kind);
  const when = `${daysText(task.days)} ${String(task.hour).padStart(2, '0')}:${String(task.minute).padStart(2, '0')}`;
  return `${when} — ${kind?.label ?? task.kind} <#${task.channel_id}>${task.enabled ? '' : ' (꺼짐)'}`;
}

function add({ guildId, kind, channelId, content, days, hour, minute, userId }) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  db.prepare(
    'INSERT INTO scheduled_tasks (id, guild_id, kind, channel_id, content, days, hour, minute, created_by, created_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, guildId, kind, channelId, content ?? null, days, hour, minute, userId ?? null, Date.now());
  return id;
}

function list(guildId) {
  return db
    .prepare('SELECT * FROM scheduled_tasks WHERE guild_id = ? ORDER BY hour, minute')
    .all(guildId);
}

function remove(guildId, id) {
  return db.prepare('DELETE FROM scheduled_tasks WHERE guild_id = ? AND id = ?').run(guildId, id)
    .changes > 0;
}

function toggle(guildId, id) {
  const row = db
    .prepare('SELECT enabled FROM scheduled_tasks WHERE guild_id = ? AND id = ?')
    .get(guildId, id);
  if (!row) return null;
  const next = row.enabled ? 0 : 1;
  db.prepare('UPDATE scheduled_tasks SET enabled = ? WHERE guild_id = ? AND id = ?').run(
    next,
    guildId,
    id,
  );
  return Boolean(next);
}

/** 지금 할 차례인 것들 */
function due() {
  const { weekday, hour, minute, slot } = nowKST();
  return db
    .prepare(
      'SELECT * FROM scheduled_tasks WHERE enabled = 1 AND hour = ? AND minute = ? ' +
        'AND (days & ?) != 0 AND (last_run IS NULL OR last_run != ?)',
    )
    .all(hour, minute, 1 << weekday, slot);
}

function markRun(id) {
  db.prepare('UPDATE scheduled_tasks SET last_run = ? WHERE id = ?').run(nowKST().slot, id);
}

/** @everyone 이 글을 쓸 수 있는지 없는지를 바꾼다. */
async function setLocked(channel, locked, reason) {
  const everyone = channel.guild.roles.everyone;
  await channel.permissionOverwrites.edit(everyone, { SendMessages: locked ? false : null }, {
    reason,
  });
}

/** 예약 하나를 실행한다. */
async function run(client, task) {
  const guild = client.guilds.cache.get(task.guild_id);
  if (!guild) return { ok: false, why: '서버를 찾을 수 없습니다' };

  const channel = guild.channels.cache.get(task.channel_id);
  if (!channel) {
    // 채널이 사라진 예약은 계속 실패하므로 꺼둔다
    db.prepare('UPDATE scheduled_tasks SET enabled = 0 WHERE id = ?').run(task.id);
    return { ok: false, why: '채널이 사라져 예약을 껐습니다' };
  }

  const me = guild.members.me;

  if (task.kind === 'announce') {
    if (!channel.permissionsFor(me)?.has(PermissionFlagsBits.SendMessages)) {
      return { ok: false, why: '메시지 보내기 권한이 없습니다' };
    }
    await channel.send({
      content: String(task.content ?? '').slice(0, 1900),
      // 예약 글이 사람들을 함부로 부르지 않게 한다
      allowedMentions: { parse: [] },
    });
    return { ok: true };
  }

  if (task.kind === 'lock' || task.kind === 'unlock') {
    if (!channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageChannels)) {
      return { ok: false, why: '채널 관리 권한이 없습니다' };
    }
    await setLocked(channel, task.kind === 'lock', '예약된 채널 잠금');
    if (task.content) {
      await channel.send({ content: task.content.slice(0, 1900), allowedMentions: { parse: [] } })
        .catch(() => {});
    }
    return { ok: true };
  }

  return { ok: false, why: `모르는 종류입니다 (${task.kind})` };
}

let timer = null;

/** 1분마다 할 것이 있는지 본다. */
function start(client) {
  if (timer) return;

  const tick = async () => {
    let tasks;
    try {
      tasks = due();
    } catch (err) {
      console.error(`[예약] 목록을 읽지 못했습니다 — ${err.message}`);
      return;
    }

    for (const task of tasks) {
      // 먼저 "했다" 고 적는다. 실패해도 1분 안에 다시 시도하며 도배하지 않게.
      markRun(task.id);
      try {
        const r = await run(client, task);
        if (r.ok) console.log(`예약: ${describe(task)} 실행`);
        else console.warn(`[예약] ${task.id} 건너뜀 — ${r.why}`);
      } catch (err) {
        console.error(`[예약] ${task.id} 실패 — ${err.message}`);
      }
    }
  };

  tick();
  timer = setInterval(tick, 60_000);
  timer.unref();
}

module.exports = {
  DAY_NAMES,
  EVERY_DAY,
  KINDS,
  nowKST,
  daysText,
  describe,
  add,
  list,
  remove,
  toggle,
  due,
  markRun,
  run,
  setLocked,
  start,
};
