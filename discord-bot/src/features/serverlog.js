// 서버 로그 (Dyno / Carl-bot 방식).
// 메시지 삭제·수정, 입퇴장, 별명·역할 변경, 음성 이동을 한 채널에 모아 기록한다.
//
// 항목을 켜고 끄는 건 비트 플래그 하나로 관리한다. 항목이 늘어도 칼럼이 안 늘고,
// "무엇이 켜져 있나"를 한 번의 정수 비교로 판단할 수 있다.
const { EmbedBuilder, AuditLogEvent } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS log_config (
    guild_id   TEXT PRIMARY KEY,
    channel_id TEXT,
    flags      INTEGER NOT NULL DEFAULT 0,
    ignored    TEXT NOT NULL DEFAULT ''
  );
`);

/** 기록할 수 있는 항목. 값은 겹치지 않는 2의 거듭제곱이어야 한다. */
const KINDS = {
  메시지삭제: { bit: 1 << 0, color: 0xed4245 },
  메시지수정: { bit: 1 << 1, color: 0xfee75c },
  입장: { bit: 1 << 2, color: 0x57f287 },
  퇴장: { bit: 1 << 3, color: 0x99aab5 },
  별명변경: { bit: 1 << 4, color: 0x5865f2 },
  역할변경: { bit: 1 << 5, color: 0x5865f2 },
  음성이동: { bit: 1 << 6, color: 0x9b59b6 },
};

const ALL_BITS = Object.values(KINDS).reduce((a, k) => a | k.bit, 0);

// 이 설정은 메시지가 지워질 때마다, 사람이 드나들 때마다 읽힌다.
// 서버가 많아지면 그때마다 DB 를 두드리는 게 부담이라 메모리에 들고 있는다.
// 고치는 곳이 아래 세 함수뿐이라 어긋나지 않는다.
const cache = new Map();

function getConfig(guildId) {
  const cached = cache.get(guildId);
  if (cached) return cached;

  let row = db.prepare('SELECT * FROM log_config WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT INTO log_config (guild_id, flags) VALUES (?, ?)').run(guildId, ALL_BITS);
    row = db.prepare('SELECT * FROM log_config WHERE guild_id = ?').get(guildId);
  }
  cache.set(guildId, row);
  return row;
}

function setChannel(guildId, channelId) {
  getConfig(guildId);
  db.prepare('UPDATE log_config SET channel_id = ? WHERE guild_id = ?').run(channelId, guildId);
  cache.delete(guildId);
}

function setKind(guildId, kind, on) {
  const info = KINDS[kind];
  if (!info) return false;
  const cfg = getConfig(guildId);
  const flags = on ? cfg.flags | info.bit : cfg.flags & ~info.bit;
  db.prepare('UPDATE log_config SET flags = ? WHERE guild_id = ?').run(flags, guildId);
  cache.delete(guildId);
  return true;
}

function isOn(cfg, kind) {
  return Boolean(cfg.flags & KINDS[kind].bit);
}

/** 기록하지 않을 채널 목록 (비밀 채널 등) */
function ignoredChannels(cfg) {
  return cfg.ignored ? cfg.ignored.split(',').filter(Boolean) : [];
}

function toggleIgnore(guildId, channelId) {
  const cfg = getConfig(guildId);
  const list = ignoredChannels(cfg);
  const idx = list.indexOf(channelId);
  if (idx >= 0) list.splice(idx, 1);
  else list.push(channelId);
  db.prepare('UPDATE log_config SET ignored = ? WHERE guild_id = ?').run(list.join(','), guildId);
  cache.delete(guildId);
  return idx < 0; // true = 이제 무시함
}

/**
 * 이 서버에서 이 항목을 지금 기록해야 하는가?
 *
 * 감사 로그 조회(findActor)는 디스코드 REST 호출이라, 기록도 안 할 일에
 * 부르면 메시지가 지워질 때마다 API를 두드리게 된다. 그래서 무거운 일을
 * 하기 전에 이걸로 먼저 걸러낸다. write() 도 같은 함수를 쓰므로
 * 판단 기준이 갈릴 일이 없다.
 */
function enabled(guild, kind, channelId) {
  if (!guild) return false;
  const cfg = getConfig(guild.id);
  if (!cfg.channel_id || !isOn(cfg, kind)) return false;
  if (channelId && channelId === cfg.channel_id) return false; // 로그 채널 자신 (무한 반복 방지)
  if (channelId && ignoredChannels(cfg).includes(channelId)) return false;
  return true;
}

const { nameOf } = require('../names');

/**
 * 로그를 보낸다. 꺼져 있거나 채널이 없으면 조용히 넘어간다.
 * 로그 때문에 본래 기능이 멈추면 안 되므로 오류는 삼킨다.
 */
async function write(guild, kind, { title, lines, user, channelId }) {
  try {
    if (!enabled(guild, kind, channelId)) return;

    const cfg = getConfig(guild.id);
    const channel = guild.channels.cache.get(cfg.channel_id);
    if (!channel?.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setColor(KINDS[kind].color)
      .setAuthor(
        user
          ? { name: `${nameOf(user)} (${user.id})`, iconURL: user.displayAvatarURL({ size: 64 }) }
          : { name: guild.name },
      )
      .setTitle(title)
      .setDescription(lines.filter(Boolean).join('\n').slice(0, 4000))
      .setTimestamp();

    await channel.send({ embeds: [embed] });
  } catch (err) {
    // 로그가 안 된다고 본래 기능이 멈추면 안 되므로 오류는 삼킨다.
    // 다만 통째로 삼키면 "설정은 했는데 아무것도 안 남는" 이유를 알 수 없으니,
    // 같은 사유는 한 번만 콘솔(bot.log)에 남긴다.
    warnOnce(guild?.id, err?.message ?? String(err));
  }
}

const warned = new Set();
function warnOnce(guildId, reason) {
  const key = `${guildId}:${reason}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.error(`[서버로그] 기록을 남기지 못했습니다 — ${reason}`);
  console.error('   /로그설정 확인 으로 채널과 권한을 점검하세요.');
}

/**
 * 방금 일어난 일에 해당하는 감사 로그 항목을 찾는다.
 * 권한(감사 로그 보기)이 없거나 못 찾으면 null.
 * 감사 로그는 몇 초 늦게 올라오므로 최근 것만 본다.
 */
async function findEntry(guild, type, targetId) {
  try {
    const logs = await guild.fetchAuditLogs({ type, limit: 5 });
    return (
      logs.entries.find(
        (e) => e.target?.id === targetId && Date.now() - e.createdTimestamp < 10_000,
      ) ?? null
    );
  } catch {
    return null;
  }
}

/** 누가 했는지만 필요할 때. */
async function findActor(guild, type, targetId) {
  const entry = await findEntry(guild, type, targetId);
  return entry?.executor ?? null;
}

module.exports = {
  KINDS,
  ALL_BITS,
  getConfig,
  setChannel,
  setKind,
  isOn,
  enabled,
  nameOf,
  ignoredChannels,
  toggleIgnore,
  write,
  findEntry,
  findActor,
  AuditLogEvent,
};
