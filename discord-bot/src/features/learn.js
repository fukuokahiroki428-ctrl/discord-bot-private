// 가르치기 (크시처럼) + 자동응답 (Mimu 처럼).
//
// 가르치기: "/배워 안녕 반가워요!" 로 가르치고, 채팅에서 "봇이름아 안녕" 하고 부르면 답한다.
//   같은 말에 여러 대답을 가르치면 그중 하나를 고른다. 모르는 말이면 AI 가 대신 답한다(설정).
// 자동응답: 부르지 않아도, 정해 둔 말이 채팅에 나오면 바로 답한다.
const { db } = require('../db');
const kv = require('./guild-kv');
const economy = require('./economy');

db.exec(`
  CREATE TABLE IF NOT EXISTS learned (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id   TEXT NOT NULL,
    keyword    TEXT NOT NULL,
    answer     TEXT NOT NULL,
    author_id  TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS learned_key ON learned (guild_id, keyword);

  CREATE TABLE IF NOT EXISTS autoresponders (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id  TEXT NOT NULL,
    trigger   TEXT NOT NULL,
    answer    TEXT NOT NULL,
    mode      TEXT NOT NULL DEFAULT 'exact',
    author_id TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS autoresponders_guild ON autoresponders (guild_id);
`);

const FEATURE = 'learn';
const DEFAULTS = { callWords: [], aiFallback: true, enabled: true };
const MODES = { exact: '정확히 같을 때', contains: '들어 있을 때', start: '그 말로 시작할 때' };

/** 비교용으로 다듬는다: 앞뒤 공백·끝의 물음표·느낌표·물결 제거, 소문자 */
function norm(text) {
  return String(text).trim().replace(/[?!.~…♡♥]+$/u, '').replace(/\s+/g, ' ').toLowerCase();
}

function settings(guildId) {
  return kv.get(guildId, FEATURE, DEFAULTS);
}
function saveSettings(guildId, patch) {
  return kv.set(guildId, FEATURE, patch, DEFAULTS);
}

function teach(guildId, keyword, answer, authorId) {
  const key = norm(keyword);
  if (!key) throw new Error('가르칠 말이 비었습니다.');
  const count = db.prepare('SELECT COUNT(*) AS n FROM learned WHERE guild_id = ? AND keyword = ?').get(guildId, key).n;
  if (count >= 20) throw new Error('이 말에는 대답을 20개까지만 가르칠 수 있습니다.');
  db.prepare('INSERT INTO learned (guild_id, keyword, answer, author_id, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(guildId, key, answer, authorId, Date.now());
  return count + 1;
}

/** 가르친 것을 지운다. canAll 이면 남이 가르친 것도. */
function forget(guildId, keyword, userId, canAll) {
  const key = norm(keyword);
  const r = canAll
    ? db.prepare('DELETE FROM learned WHERE guild_id = ? AND keyword = ?').run(guildId, key)
    : db.prepare('DELETE FROM learned WHERE guild_id = ? AND keyword = ? AND author_id = ?').run(guildId, key, userId);
  return Number(r.changes);
}

function answersFor(guildId, keyword) {
  return db.prepare('SELECT * FROM learned WHERE guild_id = ? AND keyword = ?').all(guildId, norm(keyword));
}

function list(guildId, search) {
  return search
    ? db.prepare("SELECT keyword, COUNT(*) AS n FROM learned WHERE guild_id = ? AND keyword LIKE ? GROUP BY keyword ORDER BY keyword LIMIT 50").all(guildId, `%${norm(search)}%`)
    : db.prepare('SELECT keyword, COUNT(*) AS n FROM learned WHERE guild_id = ? GROUP BY keyword ORDER BY MAX(created_at) DESC LIMIT 50').all(guildId);
}

function addResponder(guildId, trigger, answer, mode, authorId) {
  const n = db.prepare('SELECT COUNT(*) AS n FROM autoresponders WHERE guild_id = ?').get(guildId).n;
  if (n >= 100) throw new Error('자동응답은 서버마다 100개까지입니다.');
  db.prepare('DELETE FROM autoresponders WHERE guild_id = ? AND trigger = ?').run(guildId, norm(trigger));
  db.prepare('INSERT INTO autoresponders (guild_id, trigger, answer, mode, author_id) VALUES (?, ?, ?, ?, ?)')
    .run(guildId, norm(trigger), answer, MODES[mode] ? mode : 'exact', authorId);
}

function removeResponder(guildId, trigger) {
  return Number(db.prepare('DELETE FROM autoresponders WHERE guild_id = ? AND trigger = ?').run(guildId, norm(trigger)).changes);
}

function responders(guildId) {
  return db.prepare('SELECT * FROM autoresponders WHERE guild_id = ? ORDER BY trigger').all(guildId);
}

function fill(answer, message) {
  return answer
    .replaceAll('{유저}', message.member?.displayName ?? message.author.username)
    .replaceAll('{멘션}', `<@${message.author.id}>`)
    .replaceAll('{서버}', message.guild.name)
    .replaceAll('{채널}', `<#${message.channel.id}>`)
    .replaceAll('\\n', '\n');
}

/** 이 서버에서 봇을 부르는 이름들 (봇 이름·서버 별명 + 따로 정한 것) */
function callNames(message) {
  const me = message.guild.members.me;
  const names = new Set([me?.displayName, message.client.user.username, ...settings(message.guild.id).callWords]);
  return [...names].filter((n) => n && n.length >= 1).map((n) => n.toLowerCase());
}

/** "이름아 안녕" / "이름야, 안녕" / "이름! 안녕" 에서 "안녕" 을 뽑는다 */
function calledWith(message) {
  const text = message.content.trim();
  const lower = text.toLowerCase();
  for (const name of callNames(message)) {
    if (!lower.startsWith(name)) continue;
    const rest = text.slice(name.length);
    const m = /^(아|야|님|씨)?[\s,!~.]+(.+)$/su.exec(rest);
    if (m) return m[2].trim();
  }
  return null;
}

const lastReply = new Map(); // channelId -> 시각 (도배 방지)

/** 채팅 한 줄. 답했으면 true. */
async function onMessage(message) {
  if (!message.guild || message.author.bot || !message.content) return false;
  const cfg = settings(message.guild.id);
  if (!cfg.enabled) return false;
  if (Date.now() - (lastReply.get(message.channel.id) ?? 0) < 1500) return false;

  const send = async (text) => {
    lastReply.set(message.channel.id, Date.now());
    await message.reply({ content: fill(text, message).slice(0, 2000), allowedMentions: { users: [message.author.id], repliedUser: false } });
    return true;
  };

  // 1) 자동응답
  const said = norm(message.content);
  for (const r of responders(message.guild.id)) {
    const hit = r.mode === 'contains' ? said.includes(r.trigger) : r.mode === 'start' ? said.startsWith(r.trigger) : said === r.trigger;
    if (hit) return send(r.answer);
  }

  // 2) 불렀을 때만: 가르친 말
  const asked = calledWith(message);
  if (asked === null) return false;
  const answers = answersFor(message.guild.id, asked);
  if (answers.length) {
    const pick = answers[economy.pick(answers.length)];
    const who = message.client.users.cache.get(pick.author_id);
    return send(`${pick.answer}\n-# ${who ? `${who.username} 님이 가르쳐 줬어요` : '누군가 가르쳐 줬어요'}`);
  }
  if (cfg.aiFallback) {
    try {
      const ai = require('./ai');
      await message.channel.sendTyping().catch(() => {});
      const { answer } = await ai.chat(message.guild.id, message.author.id, asked);
      return send(ai.splitMessage(answer)[0]);
    } catch {
      // AI 가 없거나 막혔으면 아래 안내로
    }
  }
  return send(`"${asked.slice(0, 50)}" 은(는) 아직 몰라요. \`/배워\` 로 가르쳐 주세요!`);
}

module.exports = { MODES, norm, settings, saveSettings, teach, forget, answersFor, list, addResponder, removeResponder, responders, calledWith, onMessage };
