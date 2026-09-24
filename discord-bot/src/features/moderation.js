const { PermissionsBitField } = require('discord.js');
const { db, getConfig } = require('../db');

// 기본 금지어. /욕설필터 추가·삭제 로 서버마다 편집할 수 있다.
const DEFAULT_WORDS = [
  '시발', '씨발', '씹', '병신', '지랄', '좆', '개새끼', '새끼', '미친놈', '미친년',
  '꺼져', '엿먹', '닥쳐', 'ㅅㅂ', 'ㅄ', 'ㅂㅅ', 'ㅈㄹ', 'fuck', 'shit', 'bitch', 'asshole',
];

/** 우회 표기를 어느 정도 잡기 위해 공백·특수문자·반복을 걷어낸다. */
function normalize(text) {
  return text
    .toLowerCase()
    .replace(/[\s_\-.,*~^`'"!?|/\\()[\]{}<>+=@#$%&:;]/g, '')
    .replace(/(.)\1{2,}/g, '$1$1');
}

function getWords(guildId) {
  const rows = db.prepare('SELECT word FROM banned_words WHERE guild_id = ?').all(guildId);
  if (rows.length === 0) return DEFAULT_WORDS;
  return rows.map((r) => r.word);
}

function addWord(guildId, word) {
  // 처음 추가할 때는 기본 목록을 먼저 심어 둔다 (그래야 기본값이 사라지지 않는다)
  const count = db
    .prepare('SELECT COUNT(*) AS c FROM banned_words WHERE guild_id = ?')
    .get(guildId).c;
  if (count === 0) {
    const stmt = db.prepare('INSERT OR IGNORE INTO banned_words (guild_id, word) VALUES (?, ?)');
    for (const w of DEFAULT_WORDS) stmt.run(guildId, w);
  }
  const info = db
    .prepare('INSERT OR IGNORE INTO banned_words (guild_id, word) VALUES (?, ?)')
    .run(guildId, word.toLowerCase());
  return info.changes > 0;
}

function removeWord(guildId, word) {
  const count = db
    .prepare('SELECT COUNT(*) AS c FROM banned_words WHERE guild_id = ?')
    .get(guildId).c;
  if (count === 0) {
    const stmt = db.prepare('INSERT OR IGNORE INTO banned_words (guild_id, word) VALUES (?, ?)');
    for (const w of DEFAULT_WORDS) stmt.run(guildId, w);
  }
  const info = db
    .prepare('DELETE FROM banned_words WHERE guild_id = ? AND word = ?')
    .run(guildId, word.toLowerCase());
  return info.changes > 0;
}

/** 메시지에 금지어가 있으면 그 단어를 반환, 없으면 null. */
function findBannedWord(guildId, content) {
  const normalized = normalize(content);
  for (const word of getWords(guildId)) {
    if (normalized.includes(normalize(word))) return word;
  }
  return null;
}

// ── 도배 감지 ────────────────────────────────────────────────
// userId -> { times: number[], lastContent: string, repeat: number }
const recent = new Map();

function checkSpam(message, config) {
  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const windowMs = config.spam_seconds * 1000;

  let entry = recent.get(key);
  if (!entry) {
    entry = { times: [], lastContent: '', repeat: 0 };
    recent.set(key, entry);
  }

  entry.times = entry.times.filter((t) => now - t < windowMs);
  entry.times.push(now);

  const normalized = normalize(message.content);
  if (normalized && normalized === entry.lastContent) {
    entry.repeat += 1;
  } else {
    entry.repeat = 0;
    entry.lastContent = normalized;
  }

  if (entry.times.length >= config.spam_count) {
    entry.times = [];
    return { spam: true, reason: `${config.spam_seconds}초 안에 ${config.spam_count}개 이상 전송` };
  }
  if (entry.repeat >= 3) {
    entry.repeat = 0;
    return { spam: true, reason: '같은 내용 반복 전송' };
  }
  return { spam: false };
}

// 메모리 누수 방지 — 10분마다 오래된 기록 정리
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of recent) {
    if (entry.times.length === 0 || now - entry.times[entry.times.length - 1] > 600_000) {
      recent.delete(key);
    }
  }
}, 600_000).unref();

/** 봇이 이 멤버를 제재할 수 있는지 (역할 순위·권한 확인) */
function canModerate(message) {
  const me = message.guild.members.me;
  if (!me?.permissions.has(PermissionsBitField.Flags.ModerateMembers)) return false;
  const target = message.member;
  if (!target || target.id === message.guild.ownerId) return false;
  return me.roles.highest.comparePositionTo(target.roles.highest) > 0;
}

/** messageCreate 에서 호출. 처리했으면 true. */
async function handleMessage(message) {
  if (!message.guild || message.author.bot) return false;

  const config = getConfig(message.guild.id);

  // 관리 권한이 있는 사람은 통과
  if (message.member?.permissions.has(PermissionsBitField.Flags.ManageMessages)) return false;

  if (config.filter_enabled) {
    const word = findBannedWord(message.guild.id, message.content);
    if (word) {
      await message.delete().catch(() => {});
      const warn = await message.channel
        .send(`${message.author}, 사용할 수 없는 표현이 포함되어 메시지를 삭제했습니다.`)
        .catch(() => null);
      setTimeout(() => warn?.delete().catch(() => {}), 6000);
      await log(message.guild, config, `**욕설 필터** — ${message.author.tag} / 감지어: \`${word}\``);
      return true;
    }
  }

  if (config.spam_enabled) {
    const { spam, reason } = checkSpam(message, config);
    if (spam) {
      const minutes = config.spam_timeout_min;
      if (canModerate(message)) {
        await message.member
          .timeout(minutes * 60_000, `도배 감지: ${reason}`)
          .catch(() => {});
        await message.channel
          .send(`${message.author} 도배로 ${minutes}분간 타임아웃되었습니다. (${reason})`)
          .catch(() => {});
      } else {
        await message.channel
          .send(`${message.author} 도배가 감지되었습니다. (${reason})`)
          .catch(() => {});
      }
      await log(message.guild, config, `**도배 감지** — ${message.author.tag} / ${reason}`);
      return true;
    }
  }

  return false;
}

async function log(guild, config, text) {
  if (!config.log_channel) return;
  const channel = guild.channels.cache.get(config.log_channel);
  if (channel?.isTextBased()) await channel.send(text).catch(() => {});
}

module.exports = {
  handleMessage,
  addWord,
  removeWord,
  getWords,
  findBannedWord,
  DEFAULT_WORDS,
};
