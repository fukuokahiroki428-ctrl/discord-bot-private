// 봇데이터 관리 (제어판 데이터 탭).
//
//   - 봇데이터 폴더에 무엇이 얼마나 있는지 (설정 파일은 있는지와 크기만 — 내용은 보이지 않는다)
//   - 서버 기록(bot.db)의 표마다 몇 줄인지, 표 안을 들여다보기, CSV 로 내려받기
//   - 지금 백업 · 하루 한 번 자동 백업 (14개까지 남긴다)
//   - 정리(VACUUM) — 지운 만큼 파일을 줄인다
//   - 봇이 나간 서버의 기록 지우기, 서버 하나의 기록 지우기
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { db } = require('../db');
const paths = require('../paths');

const KEEP_BACKUPS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

// 표 이름 → 사람이 읽을 이름
const LABELS = {
  guild_config: '서버 기본 설정 (환영·자동관리)', banned_words: '금지어', attendance: '출석', polls: '투표', poll_votes: '투표 표',
  giveaways: '추첨', giveaway_entries: '추첨 참가', afk: '잠수', ai_history: 'AI 대화 기억', anon_banned: '익명 차단',
  anon_config: '익명 설정', anon_log: '익명 대조 기록', artworks: '작품', artwork_likes: '작품 좋아요', autoresponders: '자동응답',
  birthday_config: '생일 설정', birthdays: '생일', bot_config: '봇 전체 설정', economy_config: '화폐 설정', wallets: '지갑',
  enhance: '강화', fish_bag: '낚시 가방', gallery_config: '작품 설정', guild_kv: '기능 설정 (보안·범프·스레드 등)',
  invite_joins: '초대 기록', learned: '가르친 말', level_config: '레벨 설정', level_ignored: '레벨 제외 채널', level_roles: '레벨 역할',
  levels: '레벨', log_config: '로그 설정', reminders: '알림', scheduled_tasks: '예약', shop_items: '상점', stat_channels: '통계 채널',
  stat_members: '통계 (입퇴장)', stat_messages: '통계 (메시지)', stat_voice: '통계 (음성)', sticky: '고정 메시지', tags: '태그',
  tempvoice_config: '임시음성 설정', tempvoice_rooms: '임시음성 방', ticket_config: '티켓 설정', tickets: '티켓', tts_config: '읽어주기 설정',
  voice_stay: '대기 상주', warn_rules: '경고 규칙', warnings: '경고',
};

const q = (name) => `"${String(name).replace(/"/g, '""')}"`;

function tableNames() {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => r.name);
}

function columns(table) {
  return db.prepare(`PRAGMA table_info(${q(table)})`).all().map((c) => c.name);
}

function checkTable(table) {
  if (!tableNames().includes(table)) throw new Error('그런 표가 없습니다.');
  return table;
}

function size(file) {
  try {
    return fs.statSync(file).size;
  } catch {
    return null;
  }
}

function backups() {
  try {
    return fs
      .readdirSync(paths.BACKUP_DIR)
      .filter((f) => /^bot-.*\.db$/.test(f))
      .map((f) => ({ name: f, size: size(path.join(paths.BACKUP_DIR, f)), at: fs.statSync(path.join(paths.BACKUP_DIR, f)).mtimeMs }))
      .sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

/** 데이터 탭 첫 화면 */
function overview(client) {
  const guildIds = new Set(client.guilds.cache.keys());
  const tables = tableNames().map((name) => {
    const cols = columns(name);
    const rows = db.prepare(`SELECT COUNT(*) AS n FROM ${q(name)}`).get().n;
    let orphan = 0;
    if (cols.includes('guild_id') && client.isReady() && guildIds.size) {
      orphan = db.prepare(`SELECT guild_id FROM ${q(name)}`).all().filter((r) => r.guild_id && !guildIds.has(r.guild_id)).length;
    }
    return { name, label: LABELS[name] ?? '', rows, perGuild: cols.includes('guild_id'), orphan };
  });

  const configFiles = [
    ['.env', '봇 토큰', paths.ENV_FILE],
    ['ai-providers.json', 'AI 키', paths.AI_FILE],
    ['bot-admins.json', '봇 관리자', paths.ADMINS_FILE],
    ['command-access.json', '명령어 공개 범위', paths.ACCESS_FILE],
    ['youtube_cookies.txt', '유튜브 로그인 쿠키 (선택)', path.join(paths.CONFIG_DIR, 'youtube_cookies.txt')],
    ['niconico_cookies.txt', '니코동 로그인 쿠키 (선택)', path.join(paths.CONFIG_DIR, 'niconico_cookies.txt')],
  ].map(([name, what, file]) => ({ name, what, size: size(file) }));

  const dbSize = (size(paths.DB_FILE) ?? 0) + (size(`${paths.DB_FILE}-wal`) ?? 0);
  return {
    folder: paths.DATA_DIR,
    dbFile: paths.DB_FILE,
    dbSize,
    configFiles,
    tables,
    backups: backups().slice(0, 20),
    orphanTotal: tables.reduce((a, t) => a + t.orphan, 0),
    guilds: [...client.guilds.cache.values()].map((g) => ({ id: g.id, name: g.name })),
  };
}

function stamp() {
  const d = new Date(Date.now() + 9 * 3600_000).toISOString(); // 한국 시간
  return `${d.slice(0, 10).replace(/-/g, '')}-${d.slice(11, 19).replace(/:/g, '')}`;
}

/**
 * 봇이 켜진 채로 안전하게 복사한다 (VACUUM INTO — 쓰는 도중이어도 깨지지 않은 사본이 나온다).
 * 오래된 것은 14개만 남기고 지운다.
 */
function backupNow(reason = '수동') {
  fs.mkdirSync(paths.BACKUP_DIR, { recursive: true });
  // 같은 초에 두 번 누르면 이름이 겹친다. 뒤에 번호를 붙인다.
  const base = `bot-${stamp()}`;
  let file = path.join(paths.BACKUP_DIR, `${base}.db`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(paths.BACKUP_DIR, `${base}-${n}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  for (const old of backups().slice(KEEP_BACKUPS)) {
    fs.rmSync(path.join(paths.BACKUP_DIR, old.name), { force: true });
  }
  console.log(`[봇데이터] 기록 백업 (${reason}): ${path.basename(file)}`);
  return { name: path.basename(file), size: size(file) };
}

let timer = null;
/** 하루 한 번 자동 백업. 봇이 켜질 때와 매시간 확인한다. */
function startAutoBackup() {
  const check = () => {
    const last = backups()[0];
    if (!last || Date.now() - last.at > DAY_MS) {
      try {
        backupNow('자동');
      } catch (err) {
        console.warn(`[봇데이터] 자동 백업 실패: ${err.message}`);
      }
    }
  };
  setTimeout(check, 60_000).unref?.();
  timer = setInterval(check, 60 * 60_000);
  timer.unref?.();
}

/** 지운 자리를 비워 파일을 줄인다 */
function optimize() {
  const before = (size(paths.DB_FILE) ?? 0) + (size(`${paths.DB_FILE}-wal`) ?? 0);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA optimize;');
  const after = (size(paths.DB_FILE) ?? 0) + (size(`${paths.DB_FILE}-wal`) ?? 0);
  return { before, after };
}

/** 표 들여다보기 (읽기만) */
function browse(table, page = 0, search = '') {
  checkTable(table);
  const cols = columns(table);
  const limit = 50;
  const offset = Math.max(0, Number(page) || 0) * limit;
  let where = '';
  const args = [];
  if (search) {
    where = `WHERE ${cols.map((c) => `CAST(${q(c)} AS TEXT) LIKE ?`).join(' OR ')}`;
    for (let i = 0; i < cols.length; i++) args.push(`%${search}%`);
  }
  const total = db.prepare(`SELECT COUNT(*) AS n FROM ${q(table)} ${where}`).get(...args).n;
  const rows = db.prepare(`SELECT * FROM ${q(table)} ${where} LIMIT ${limit} OFFSET ${offset}`).all(...args);
  return {
    table,
    label: LABELS[table] ?? '',
    columns: cols,
    rows: rows.map((r) => cols.map((c) => (r[c] === null || r[c] === undefined ? null : String(r[c]).slice(0, 300)))),
    total,
    page: offset / limit,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}

function csv(table) {
  checkTable(table);
  const cols = columns(table);
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map(cell).join(',')];
  for (const r of db.prepare(`SELECT * FROM ${q(table)}`).iterate()) lines.push(cols.map((c) => cell(r[c])).join(','));
  // 엑셀이 한글을 깨뜨리지 않게 BOM 을 붙인다
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** guild_id 로 거른 기록을 지운다. keep: 남길 서버 ID 들 / only: 이 서버만 */
function deleteByGuild({ keep, only }) {
  let removed = 0;
  db.exec('BEGIN');
  try {
    for (const table of tableNames()) {
      if (!columns(table).includes('guild_id')) continue;
      if (only) {
        removed += Number(db.prepare(`DELETE FROM ${q(table)} WHERE guild_id = ?`).run(only).changes);
      } else {
        const ids = [...keep];
        const marks = ids.map(() => '?').join(',');
        removed += Number(db.prepare(`DELETE FROM ${q(table)} WHERE guild_id IS NOT NULL AND guild_id NOT IN (${marks})`).run(...ids).changes);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return removed;
}

/** 봇이 나간 서버의 기록을 지운다. 지우기 전에 백업부터 한다. */
function cleanOrphans(client) {
  // 서버 목록을 다 받기 전이면 "모든 서버에서 나갔다" 로 보여 전부 지워버릴 수 있다
  if (!client.isReady() || client.guilds.cache.size === 0) throw new Error('봇이 아직 서버 목록을 받는 중입니다. 잠시 뒤 다시 하세요.');
  const backup = backupNow('나간 서버 정리 전');
  const removed = deleteByGuild({ keep: new Set(client.guilds.cache.keys()) });
  return { removed, backup: backup.name };
}

function clearGuild(guildId) {
  if (!/^\d{17,20}$/.test(String(guildId))) throw new Error('서버 ID 가 이상합니다.');
  const backup = backupNow(`서버 ${guildId} 기록 지우기 전`);
  return { removed: deleteByGuild({ only: String(guildId) }), backup: backup.name };
}

/** 윈도우 탐색기로 봇데이터 폴더를 연다 (이 PC 화면에) */
function openFolder(which = '') {
  const dir = { 설정: paths.CONFIG_DIR, 기록: paths.DB_DIR, 로그: paths.LOG_DIR, 백업: paths.BACKUP_DIR }[which] ?? paths.DATA_DIR;
  fs.mkdirSync(dir, { recursive: true });
  if (process.platform === 'win32') {
    spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' }).unref();
    return { done: `탐색기로 열었습니다: ${dir}` };
  }
  return { done: `이 PC 에서는 탐색기를 열 수 없습니다. 폴더: ${dir}` };
}

module.exports = { overview, backupNow, startAutoBackup, optimize, browse, csv, cleanOrphans, clearGuild, openFolder, LABELS };
