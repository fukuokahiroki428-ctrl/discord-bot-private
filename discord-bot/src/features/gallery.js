// 작품 올리기.
//
// 포럼 채널에 스레드 하나를 작품 하나로 연다. 포럼이 없으면 글 채널에 스레드를 판다.
// 올린 것을 DB 에도 적어두는 이유는, 디스코드만으로는 "추천 많은 순" 같은 걸
// 뒤져볼 방법이 없기 때문이다.
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS gallery_config (
    guild_id   TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS artworks (
    thread_id  TEXT PRIMARY KEY,
    guild_id   TEXT NOT NULL,
    author_id  TEXT NOT NULL,
    title      TEXT NOT NULL,
    note       TEXT,
    image      TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_artworks_guild ON artworks (guild_id, created_at);

  -- 추천은 사람당 한 번만. 그래서 누가 눌렀는지까지 적어둔다.
  CREATE TABLE IF NOT EXISTS artwork_likes (
    thread_id TEXT NOT NULL,
    user_id   TEXT NOT NULL,
    PRIMARY KEY (thread_id, user_id)
  );
`);

function getConfig(guildId) {
  return db.prepare('SELECT * FROM gallery_config WHERE guild_id = ?').get(guildId) ?? null;
}

function setChannel(guildId, channelId) {
  if (!channelId) {
    db.prepare('DELETE FROM gallery_config WHERE guild_id = ?').run(guildId);
    return;
  }
  db.prepare(
    'INSERT INTO gallery_config (guild_id, channel_id) VALUES (?, ?) ' +
      'ON CONFLICT(guild_id) DO UPDATE SET channel_id = excluded.channel_id',
  ).run(guildId, channelId);
}

function add(threadId, guildId, authorId, title, note, image) {
  db.prepare(
    'INSERT INTO artworks (thread_id, guild_id, author_id, title, note, image, created_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(threadId, guildId, authorId, title, note ?? null, image ?? null, Date.now());
}

function get(threadId) {
  return db.prepare('SELECT * FROM artworks WHERE thread_id = ?').get(threadId) ?? null;
}

function remove(threadId) {
  db.prepare('DELETE FROM artwork_likes WHERE thread_id = ?').run(threadId);
  return db.prepare('DELETE FROM artworks WHERE thread_id = ?').run(threadId).changes > 0;
}

/** 추천을 켜고 끈다. 이미 눌렀으면 취소. @returns {liked, count} */
function toggleLike(threadId, userId) {
  const had = db
    .prepare('SELECT 1 FROM artwork_likes WHERE thread_id = ? AND user_id = ?')
    .get(threadId, userId);

  if (had) {
    db.prepare('DELETE FROM artwork_likes WHERE thread_id = ? AND user_id = ?').run(threadId, userId);
  } else {
    db.prepare('INSERT INTO artwork_likes (thread_id, user_id) VALUES (?, ?)').run(threadId, userId);
  }
  return { liked: !had, count: likes(threadId) };
}

function likes(threadId) {
  return db.prepare('SELECT COUNT(*) AS n FROM artwork_likes WHERE thread_id = ?').get(threadId).n;
}

/** 목록. sort: 'new' | 'top' */
function list(guildId, { sort = 'new', authorId = null, limit = 10 } = {}) {
  const where = authorId ? 'AND a.author_id = ?' : '';
  const args = authorId ? [guildId, authorId, limit] : [guildId, limit];

  return db
    .prepare(
      `SELECT a.*, (SELECT COUNT(*) FROM artwork_likes l WHERE l.thread_id = a.thread_id) AS likes
       FROM artworks a WHERE a.guild_id = ? ${where}
       ORDER BY ${sort === 'top' ? 'likes DESC, a.created_at DESC' : 'a.created_at DESC'}
       LIMIT ?`,
    )
    .all(...args);
}

function count(guildId) {
  return db.prepare('SELECT COUNT(*) AS n FROM artworks WHERE guild_id = ?').get(guildId).n;
}

/** 올린 사람 순위 */
function topAuthors(guildId, limit = 10) {
  return db
    .prepare(
      `SELECT a.author_id, COUNT(*) AS works,
              (SELECT COUNT(*) FROM artwork_likes l
                 JOIN artworks a2 ON a2.thread_id = l.thread_id
                WHERE a2.author_id = a.author_id AND a2.guild_id = a.guild_id) AS likes
         FROM artworks a WHERE a.guild_id = ?
        GROUP BY a.author_id ORDER BY likes DESC, works DESC LIMIT ?`,
    )
    .all(guildId, limit);
}

/** 봇이 이 채널에 작품을 올릴 수 있는가. 없는 권한을 배열로 돌려준다. */
function missingPerms(channel, me) {
  const need = [
    [PermissionFlagsBits.ViewChannel, '채널 보기'],
    [PermissionFlagsBits.SendMessages, '메시지 보내기'],
    [PermissionFlagsBits.AttachFiles, '파일 첨부'],
    [PermissionFlagsBits.EmbedLinks, '링크 첨부'],
  ];
  // 포럼은 글마다 스레드가 생기므로 스레드 만들기 권한이 따로 필요하다
  if (channel.type === ChannelType.GuildForum) {
    need.push([PermissionFlagsBits.CreatePublicThreads, '공개 스레드 만들기']);
  } else {
    need.push([PermissionFlagsBits.CreatePublicThreads, '공개 스레드 만들기']);
    need.push([PermissionFlagsBits.SendMessagesInThreads, '스레드에서 말하기']);
  }

  const has = channel.permissionsFor(me);
  return need.filter(([bit]) => !has?.has(bit)).map(([, name]) => name);
}

/** 그림 주소가 쓸 만한가 */
function isImageUrl(url) {
  return /^https?:\/\/.+\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(String(url ?? ''));
}

module.exports = {
  getConfig,
  setChannel,
  add,
  get,
  remove,
  toggleLike,
  likes,
  list,
  count,
  topAuthors,
  missingPerms,
  isImageUrl,
};
