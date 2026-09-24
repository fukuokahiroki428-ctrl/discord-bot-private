// 익명으로 글 올리기.
//
// 웹훅으로 이름과 프로필을 바꿔 대신 올린다. 서버 사람들에게는 누가 썼는지 안 보인다.
//
// 다만 "아무도 모른다" 로 두지는 않았다. 익명이면 시비가 붙었을 때 손쓸 방법이 없고,
// 그 피해는 서버 사람들이 본다. 그래서 관리자만 볼 수 있는 대조 기록을 남긴다 —
// 평소에는 익명이고, 사고가 났을 때만 누구였는지 찾을 수 있다.
//
// 이 방침은 /익명 을 켤 때 사람들에게도 그대로 알린다. 숨기지 않는다.
const crypto = require('node:crypto');
const { PermissionFlagsBits } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS anon_config (
    guild_id    TEXT NOT NULL,
    channel_id  TEXT NOT NULL,
    enabled     INTEGER NOT NULL DEFAULT 1,
    cooldown    INTEGER NOT NULL DEFAULT 30,
    PRIMARY KEY (guild_id, channel_id)
  );

  -- 관리자만 볼 수 있는 대조 기록
  CREATE TABLE IF NOT EXISTS anon_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id   TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    user_id    TEXT NOT NULL,
    nickname   TEXT NOT NULL,
    content    TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_anon_log ON anon_log (guild_id, created_at);

  -- 익명 사용을 막은 사람
  CREATE TABLE IF NOT EXISTS anon_banned (
    guild_id TEXT NOT NULL,
    user_id  TEXT NOT NULL,
    reason   TEXT,
    PRIMARY KEY (guild_id, user_id)
  );
`);

const WEBHOOK_NAME = '익명';

function getConfig(guildId, channelId) {
  return (
    db
      .prepare('SELECT * FROM anon_config WHERE guild_id = ? AND channel_id = ?')
      .get(guildId, channelId) ?? null
  );
}

function channels(guildId) {
  return db.prepare('SELECT * FROM anon_config WHERE guild_id = ?').all(guildId);
}

function enable(guildId, channelId, cooldown = 30) {
  db.prepare(
    'INSERT INTO anon_config (guild_id, channel_id, cooldown) VALUES (?, ?, ?) ' +
      'ON CONFLICT(guild_id, channel_id) DO UPDATE SET enabled = 1, cooldown = excluded.cooldown',
  ).run(guildId, channelId, cooldown);
}

function disable(guildId, channelId) {
  return (
    db.prepare('DELETE FROM anon_config WHERE guild_id = ? AND channel_id = ?').run(guildId, channelId)
      .changes > 0
  );
}

function isBanned(guildId, userId) {
  return (
    db.prepare('SELECT * FROM anon_banned WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ??
    null
  );
}

function ban(guildId, userId, reason) {
  db.prepare(
    'INSERT INTO anon_banned (guild_id, user_id, reason) VALUES (?, ?, ?) ' +
      'ON CONFLICT(guild_id, user_id) DO UPDATE SET reason = excluded.reason',
  ).run(guildId, userId, reason ?? null);
}

function unban(guildId, userId) {
  return (
    db.prepare('DELETE FROM anon_banned WHERE guild_id = ? AND user_id = ?').run(guildId, userId)
      .changes > 0
  );
}

/**
 * 같은 사람에게 늘 같은 별명을 준다.
 *
 * 매번 다른 별명이면 대화가 이어지지 않고, 실명을 쓰면 익명이 아니다.
 * 서버마다 다른 별명이 나오도록 서버 id 를 섞는다 — 다른 서버에서 같은 별명을
 * 보고 같은 사람이라고 알아채지 못하게.
 */
function nickname(guildId, userId) {
  const hash = crypto.createHash('sha256').update(`${guildId}:${userId}`).digest();
  const ADJ = [
    '조용한', '성실한', '느긋한', '엉뚱한', '수상한', '점잖은', '부지런한', '무심한',
    '따뜻한', '까칠한', '신중한', '들뜬', '차분한', '어설픈', '재빠른', '눅눅한',
  ];
  const NOUN = [
    '두더지', '고양이', '너구리', '수달', '올빼미', '펭귄', '다람쥐', '오리',
    '여우', '곰', '족제비', '고슴도치', '두루미', '멧돼지', '살쾡이', '토끼',
  ];
  const a = ADJ[hash[0] % ADJ.length];
  const n = NOUN[hash[1] % NOUN.length];
  const num = ((hash[2] << 8) | hash[3]) % 100;
  return `${a} ${n} ${num}`;
}

// 사람마다 마지막으로 올린 때. 도배를 막는다.
const lastPost = new Map();

function cooldownLeft(guildId, userId, seconds) {
  const key = `${guildId}:${userId}`;
  const last = lastPost.get(key) ?? 0;
  const left = last + seconds * 1000 - Date.now();
  return left > 0 ? left : 0;
}

function markPosted(guildId, userId) {
  lastPost.set(`${guildId}:${userId}`, Date.now());
}

/** 이 채널에 쓸 웹훅을 찾거나 만든다. */
async function getWebhook(channel) {
  const me = channel.guild.members.me;
  if (!channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageWebhooks)) {
    throw new Error('봇에게 **웹후크 관리** 권한이 없습니다.');
  }

  const hooks = await channel.fetchWebhooks();
  const mine = hooks.find((h) => h.owner?.id === channel.client.user.id && h.name === WEBHOOK_NAME);
  if (mine) return mine;

  return channel.createWebhook({
    name: WEBHOOK_NAME,
    reason: '익명 글 올리기',
  });
}

/** 익명으로 올린다. */
async function post(channel, user, text) {
  const guildId = channel.guild.id;

  const config = getConfig(guildId, channel.id);
  if (!config?.enabled) throw new Error('이 채널에서는 익명으로 올릴 수 없습니다.');

  const banned = isBanned(guildId, user.id);
  if (banned) {
    throw new Error(
      `익명 사용이 막혀 있습니다.${banned.reason ? ` (${banned.reason})` : ''}`,
    );
  }

  const left = cooldownLeft(guildId, user.id, config.cooldown);
  if (left > 0) throw new Error(`${Math.ceil(left / 1000)}초 뒤에 다시 올릴 수 있습니다.`);

  const body = String(text ?? '').trim().slice(0, 1800);
  if (!body) throw new Error('올릴 내용이 없습니다.');

  const hook = await getWebhook(channel);
  const nick = nickname(guildId, user.id);

  const sent = await hook.send({
    content: body,
    username: nick,
    // 익명 글이 사람들을 함부로 부르지 못하게 한다.
    // 누가 썼는지 모르는 채로 멘션까지 날아가면 막을 방법이 없다.
    allowedMentions: { parse: [] },
  });

  markPosted(guildId, user.id);

  db.prepare(
    'INSERT INTO anon_log (guild_id, channel_id, message_id, user_id, nickname, content, created_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(guildId, channel.id, sent.id, user.id, nick, body, Date.now());

  return { nickname: nick, messageId: sent.id };
}

/** 대조 기록에서 찾는다. 관리자만 부를 것. */
function lookup(guildId, { messageId = null, nickname: nick = null, limit = 10 } = {}) {
  if (messageId) {
    return db
      .prepare('SELECT * FROM anon_log WHERE guild_id = ? AND message_id = ?')
      .all(guildId, messageId);
  }
  if (nick) {
    return db
      .prepare(
        'SELECT * FROM anon_log WHERE guild_id = ? AND nickname = ? ORDER BY created_at DESC LIMIT ?',
      )
      .all(guildId, nick, limit);
  }
  return db
    .prepare('SELECT * FROM anon_log WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(guildId, limit);
}

/** 오래된 대조 기록을 치운다. */
function sweep(days = 90) {
  const limit = Date.now() - days * 86400000;
  return db.prepare('DELETE FROM anon_log WHERE created_at < ?').run(limit).changes;
}

module.exports = {
  WEBHOOK_NAME,
  getConfig,
  channels,
  enable,
  disable,
  isBanned,
  ban,
  unban,
  nickname,
  cooldownLeft,
  getWebhook,
  post,
  lookup,
  sweep,
};
