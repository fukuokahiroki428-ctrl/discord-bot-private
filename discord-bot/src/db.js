const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// 평소에는 봇데이터\기록\bot.db 를 쓴다 (src/paths.js).
// BOT_DB_PATH 를 넣으면 그쪽을 쓰는데, 점검 스크립트가 진짜 데이터를
// 건드리지 않고 돌아보기 위한 것이다. 평소 실행에는 이 값을 넣지 않는다.
const dbPath = require('./paths').DB_FILE;
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);

// busy_timeout 이 없으면 다른 프로세스(백업, 두 번 켜진 봇 등)가 잠깐만 파일을 쥐고 있어도
// 기다리지 않고 곧바로 'database is locked' 로 죽는다. 조금 기다렸다 쓰게 한다.
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS guild_config (
    guild_id          TEXT PRIMARY KEY,
    welcome_channel   TEXT,
    welcome_message   TEXT,
    welcome_role      TEXT,
    filter_enabled    INTEGER NOT NULL DEFAULT 0,
    spam_enabled      INTEGER NOT NULL DEFAULT 0,
    spam_count        INTEGER NOT NULL DEFAULT 5,
    spam_seconds      INTEGER NOT NULL DEFAULT 5,
    spam_timeout_min  INTEGER NOT NULL DEFAULT 5,
    log_channel       TEXT
  );

  CREATE TABLE IF NOT EXISTS banned_words (
    guild_id TEXT NOT NULL,
    word     TEXT NOT NULL,
    PRIMARY KEY (guild_id, word)
  );

  CREATE TABLE IF NOT EXISTS attendance (
    guild_id   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    last_date  TEXT,
    streak     INTEGER NOT NULL DEFAULT 0,
    best_streak INTEGER NOT NULL DEFAULT 0,
    total      INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS polls (
    id         TEXT PRIMARY KEY,
    guild_id   TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    author_id  TEXT NOT NULL,
    question   TEXT NOT NULL,
    options    TEXT NOT NULL,
    multi      INTEGER NOT NULL DEFAULT 0,
    closed     INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id  TEXT NOT NULL,
    user_id  TEXT NOT NULL,
    choice   INTEGER NOT NULL,
    PRIMARY KEY (poll_id, user_id, choice)
  );

  CREATE TABLE IF NOT EXISTS giveaways (
    id          TEXT PRIMARY KEY,
    guild_id    TEXT NOT NULL,
    channel_id  TEXT NOT NULL,
    message_id  TEXT,
    host_id     TEXT NOT NULL,
    prize       TEXT NOT NULL,
    winner_count INTEGER NOT NULL DEFAULT 1,
    end_at      INTEGER NOT NULL,
    ended       INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS giveaway_entries (
    giveaway_id TEXT NOT NULL,
    user_id     TEXT NOT NULL,
    PRIMARY KEY (giveaway_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS ai_history (
    guild_id   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    role       TEXT NOT NULL,
    content    TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_ai_history ON ai_history (guild_id, user_id, created_at);
`);

// 이미 만들어진 DB 에 칼럼을 덧붙인다.
// CREATE TABLE IF NOT EXISTS 는 이미 있는 표를 건드리지 않으므로,
// 나중에 늘어난 칼럼은 여기서 따로 붙여야 한다.
for (const [table, column, definition] of [
  ['guild_config', 'music_quality', "TEXT NOT NULL DEFAULT 'normal'"],
  ['guild_config', 'music_volume', 'INTEGER NOT NULL DEFAULT 100'],
]) {
  const has = db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .some((c) => c.name === column);
  if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

// 길드 설정은 메시지가 올 때마다 읽힌다 (자동관리·레벨·잠수 등).
// 서버가 100곳을 넘어가면 이 읽기만으로도 부담이 되고, node:sqlite 는 동기라
// 읽는 동안 봇이 다른 일을 못 한다. 그래서 메모리에 들고 있는다.
//
// 이 표를 고치는 곳은 setConfig 하나뿐이라 어긋날 일이 없다.
// (직접 UPDATE 하는 코드를 새로 만들면 반드시 forgetConfig 를 불러야 한다)
const configCache = new Map();

/** 길드 설정을 가져온다. 없으면 기본값 행을 만들어서 반환. */
function getConfig(guildId) {
  const cached = configCache.get(guildId);
  if (cached) return cached;

  let row = db.prepare('SELECT * FROM guild_config WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT INTO guild_config (guild_id) VALUES (?)').run(guildId);
    row = db.prepare('SELECT * FROM guild_config WHERE guild_id = ?').get(guildId);
  }
  configCache.set(guildId, row);
  return row;
}

/** 길드 설정의 일부 칼럼만 갱신한다. */
function setConfig(guildId, patch) {
  getConfig(guildId);
  const keys = Object.keys(patch);
  if (keys.length === 0) return;
  const assignments = keys.map((k) => `${k} = ?`).join(', ');
  db.prepare(`UPDATE guild_config SET ${assignments} WHERE guild_id = ?`).run(
    ...keys.map((k) => patch[k]),
    guildId,
  );
  configCache.delete(guildId);
}

/** 밖에서 이 표를 직접 고쳤을 때 알려주는 용도. */
function forgetConfig(guildId) {
  if (guildId) configCache.delete(guildId);
  else configCache.clear();
}

/** 짧은 랜덤 ID — 버튼 customId 에 넣어 쓴다. */
function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** 한국 시간 기준 오늘 날짜 (YYYY-MM-DD). */
function todayKST() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

module.exports = { db, getConfig, setConfig, forgetConfig, newId, todayKST };
