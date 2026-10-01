// 음악 쪽 저장 — 시루봇(SiruBOT)의 기능을 따라 만든 것들.
//   서버 설정: DJ 역할 · 음악 명령 채널 · 컨트롤러 켜기/끄기 · 추천곡 자동재생
//   재생 기록 (/음악 기록), 즐겨찾기 (/즐겨찾기), 내 플레이리스트 (/플레이리스트)
// 시루봇은 PostgreSQL 을 쓰지만 이 봇은 SQLite 하나에 둔다 (봇데이터\기록\bot.db).
const { PermissionFlagsBits } = require('discord.js');
const { db } = require('../db');
const kv = require('./guild-kv');

db.exec(`
  CREATE TABLE IF NOT EXISTS music_history (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id   TEXT NOT NULL,
    title      TEXT NOT NULL,
    url        TEXT NOT NULL,
    author     TEXT,
    seconds    INTEGER NOT NULL DEFAULT 0,
    user_id    TEXT,
    related    INTEGER NOT NULL DEFAULT 0,
    played_at  INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS music_history_guild ON music_history (guild_id, played_at);

  CREATE TABLE IF NOT EXISTS music_favorites (
    user_id    TEXT NOT NULL,
    url        TEXT NOT NULL,
    title      TEXT NOT NULL,
    author     TEXT,
    seconds    INTEGER NOT NULL DEFAULT 0,
    thumbnail  TEXT,
    added_at   INTEGER NOT NULL,
    PRIMARY KEY (user_id, url)
  );

  CREATE TABLE IF NOT EXISTS music_playlists (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     TEXT NOT NULL,
    name        TEXT NOT NULL,
    description TEXT,
    created_at  INTEGER NOT NULL,
    UNIQUE (user_id, name)
  );

  CREATE TABLE IF NOT EXISTS music_playlist_tracks (
    playlist_id INTEGER NOT NULL,
    position    INTEGER NOT NULL,
    url         TEXT NOT NULL,
    title       TEXT NOT NULL,
    author      TEXT,
    seconds     INTEGER NOT NULL DEFAULT 0,
    thumbnail   TEXT
  );
  CREATE INDEX IF NOT EXISTS music_playlist_tracks_list ON music_playlist_tracks (playlist_id, position);
`);

// ── 서버 설정 ─────────────────────────────────────────────
const DEFAULTS = { djRoleId: null, textChannelId: null, controller: true, related: false };

function settings(guildId) {
  return kv.get(guildId, 'music', DEFAULTS);
}
function saveSettings(guildId, patch) {
  return kv.set(guildId, 'music', patch, DEFAULTS);
}

/** DJ 역할이 있거나, 관리자이거나, 음성 채널에 혼자 있으면 true. DJ 역할을 안 정했으면 모두 true. (시루봇 checkDJOrAlone) */
function isDJOrAlone(member) {
  const { djRoleId } = settings(member.guild.id);
  if (!djRoleId) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator) || member.roles.cache.has(djRoleId)) return true;
  const vc = member.voice?.channel;
  return Boolean(vc && vc.members.filter((m) => !m.user.bot).size === 1);
}

// ── 곡을 저장하기 좋은 모양으로 ──────────────────────────────
function plain(track) {
  return {
    url: track.raw?.source ?? track.url,
    title: track.title,
    author: track.author ?? '',
    seconds: Math.round((track.durationMS || 0) / 1000),
    thumbnail: track.thumbnail ?? null,
  };
}

/** 저장해 둔 곡들을 extractor 가 받는 재생목록 모양으로 (ytdlp-extractor 의 list) */
function asList(title, rows) {
  return {
    title,
    url: rows[0]?.url ?? '',
    uploader: '',
    entries: rows.map((r) => ({
      title: r.title,
      seconds: r.seconds || 0,
      uploader: r.author || '알 수 없음',
      site: 'Youtube',
      thumbnail: r.thumbnail,
      url: r.url,
      live: false,
    })),
  };
}

// ── 기록 ──────────────────────────────────────────────────
function addHistory(guildId, track) {
  const t = plain(track);
  db.prepare(
    'INSERT INTO music_history (guild_id, title, url, author, seconds, user_id, related, played_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(guildId, t.title, t.url, t.author, t.seconds, track.requestedBy?.id ?? null, track.raw?.related ? 1 : 0, Date.now());
  // 서버마다 200곡까지만
  db.prepare(
    'DELETE FROM music_history WHERE guild_id = ? AND id NOT IN (SELECT id FROM music_history WHERE guild_id = ? ORDER BY played_at DESC LIMIT 200)',
  ).run(guildId, guildId);
}

function history(guildId, limit = 20) {
  return db.prepare('SELECT * FROM music_history WHERE guild_id = ? ORDER BY played_at DESC LIMIT ?').all(guildId, limit);
}

// ── 즐겨찾기 ───────────────────────────────────────────────
/** t: plain() 모양 { url, title, author, seconds, thumbnail } */
function addFavorite(userId, t) {
  const r = db
    .prepare('INSERT OR IGNORE INTO music_favorites (user_id, url, title, author, seconds, thumbnail, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(userId, t.url, t.title, t.author ?? '', Math.round(Number(t.seconds) || 0), t.thumbnail ?? null, Date.now());
  return Number(r.changes) > 0;
}
function removeFavorite(userId, url) {
  return Number(db.prepare('DELETE FROM music_favorites WHERE user_id = ? AND url = ?').run(userId, url).changes) > 0;
}
function favorites(userId) {
  return db.prepare('SELECT * FROM music_favorites WHERE user_id = ? ORDER BY added_at DESC').all(userId);
}

// ── 플레이리스트 ───────────────────────────────────────────
function playlists(userId) {
  return db
    .prepare(
      'SELECT p.*, (SELECT COUNT(*) FROM music_playlist_tracks t WHERE t.playlist_id = p.id) AS n FROM music_playlists p WHERE user_id = ? ORDER BY created_at',
    )
    .all(userId);
}
function playlist(userId, name) {
  return db.prepare('SELECT * FROM music_playlists WHERE user_id = ? AND name = ?').get(userId, name) ?? null;
}
function createPlaylist(userId, name, description) {
  if (playlists(userId).length >= 25) throw new Error('플레이리스트는 25개까지 만들 수 있어요.');
  if (playlist(userId, name)) throw new Error('같은 이름의 플레이리스트가 이미 있어요.');
  db.prepare('INSERT INTO music_playlists (user_id, name, description, created_at) VALUES (?, ?, ?, ?)').run(userId, name, description ?? null, Date.now());
}
function deletePlaylist(userId, name) {
  const p = playlist(userId, name);
  if (!p) return false;
  db.prepare('DELETE FROM music_playlist_tracks WHERE playlist_id = ?').run(p.id);
  db.prepare('DELETE FROM music_playlists WHERE id = ?').run(p.id);
  return true;
}
function playlistTracks(playlistId) {
  return db.prepare('SELECT * FROM music_playlist_tracks WHERE playlist_id = ? ORDER BY position').all(playlistId);
}
function addToPlaylist(playlistId, t) {
  const n = db.prepare('SELECT COUNT(*) AS n FROM music_playlist_tracks WHERE playlist_id = ?').get(playlistId).n;
  if (n >= 500) throw new Error('플레이리스트에는 500곡까지 담을 수 있어요.');
  db.prepare('INSERT INTO music_playlist_tracks (playlist_id, position, url, title, author, seconds, thumbnail) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    playlistId,
    n + 1,
    t.url,
    t.title,
    t.author ?? '',
    Math.round(Number(t.seconds) || 0),
    t.thumbnail ?? null,
  );
  return n + 1;
}
function removeFromPlaylist(playlistId, position) {
  const r = db.prepare('DELETE FROM music_playlist_tracks WHERE playlist_id = ? AND position = ?').run(playlistId, position);
  if (!Number(r.changes)) return false;
  db.prepare('UPDATE music_playlist_tracks SET position = position - 1 WHERE playlist_id = ? AND position > ?').run(playlistId, position);
  return true;
}

module.exports = {
  settings,
  saveSettings,
  isDJOrAlone,
  plain,
  asList,
  addHistory,
  history,
  addFavorite,
  removeFavorite,
  favorites,
  playlists,
  playlist,
  createPlaylist,
  deletePlaylist,
  playlistTracks,
  addToPlaylist,
  removeFromPlaylist,
};
