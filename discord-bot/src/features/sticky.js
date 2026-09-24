// 고정 메시지. 채널에 새 글이 올라오면 지웠다가 맨 아래에 다시 붙여서,
// 규칙 같은 안내가 항상 마지막에 보이게 한다.
//
// 말이 오갈 때마다 지웠다 붙이면 도배가 되므로 채널마다 잠깐 쉬었다 움직인다.
const { EmbedBuilder } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS sticky (
    channel_id  TEXT PRIMARY KEY,
    guild_id    TEXT NOT NULL,
    content     TEXT NOT NULL,
    message_id  TEXT,
    author_id   TEXT NOT NULL,
    created_at  INTEGER NOT NULL
  );
`);

const DELAY = 4000; // 마지막 글로부터 이만큼 조용해지면 다시 붙인다
const pending = new Map(); // channelId -> Timeout

function get(channelId) {
  return db.prepare('SELECT * FROM sticky WHERE channel_id = ?').get(channelId) ?? null;
}

function list(guildId) {
  return db.prepare('SELECT * FROM sticky WHERE guild_id = ?').all(guildId);
}

function set(channelId, guildId, content, authorId) {
  db.prepare(
    'INSERT INTO sticky (channel_id, guild_id, content, message_id, author_id, created_at) ' +
      'VALUES (?, ?, ?, NULL, ?, ?) ON CONFLICT(channel_id) DO UPDATE SET ' +
      'content = excluded.content, author_id = excluded.author_id',
  ).run(channelId, guildId, content, authorId, Date.now());
}

function remember(channelId, messageId) {
  db.prepare('UPDATE sticky SET message_id = ? WHERE channel_id = ?').run(messageId, channelId);
}

function clear(channelId) {
  const row = get(channelId);
  if (row) db.prepare('DELETE FROM sticky WHERE channel_id = ?').run(channelId);
  const timer = pending.get(channelId);
  if (timer) {
    clearTimeout(timer);
    pending.delete(channelId);
  }
  return row;
}

function build(content) {
  return new EmbedBuilder().setColor(0x5865f2).setDescription(content);
}

/** 지금 바로 다시 붙인다. */
async function repost(channel) {
  const row = get(channel.id);
  if (!row) return null;

  if (row.message_id) {
    await channel.messages
      .delete(row.message_id)
      .catch(() => {}); // 이미 지워졌으면 그만이다
  }

  const sent = await channel.send({ embeds: [build(row.content)] }).catch(() => null);
  if (sent) remember(channel.id, sent.id);
  return sent;
}

/**
 * 채널에 새 글이 올라왔을 때 부른다.
 * 곧바로 움직이지 않고 잠깐 기다렸다가 붙여서, 대화가 이어지는 동안 깜빡이지 않게 한다.
 */
function touch(channel) {
  if (!get(channel.id)) return;

  const before = pending.get(channel.id);
  if (before) clearTimeout(before);

  const timer = setTimeout(() => {
    pending.delete(channel.id);
    repost(channel).catch(() => {});
  }, DELAY);
  timer.unref?.();
  pending.set(channel.id, timer);
}

module.exports = { get, list, set, clear, repost, touch, build };
