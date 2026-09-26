// 봇이 쓰는 파일이 어디 있는지 한곳에 모아 둔다.
//
// 예전에는 토큰·키·관리자 목록·서버 기록·로그가 discord-bot 폴더 여기저기에 흩어져 있어
// 백업하거나 옮기기가 번거로웠다. 이제 전부 맨 위의 "봇데이터" 폴더 하나에 둔다.
//
//   봇데이터\
//     설정\  .env · ai-providers.json · bot-admins.json · command-access.json
//     기록\  bot.db (서버 기록: 레벨·출석·지갑·경고 …)
//     로그\  bot.log · bot-error.log · panel-url.txt
//     백업\  기록(bot.db) 자동 백업 (하루 한 번, 14개까지)
//
// 이 파일을 처음 불러올 때 옛 자리에 있던 것을 새 자리로 옮긴다 (새 자리에 없을 때만).
// scripts\bot-control.ps1 도 같은 자리를 쓴다. 한쪽을 바꾸면 다른 쪽도 바꿀 것.
const fs = require('node:fs');
const path = require('node:path');

const BOT_DIR = path.join(__dirname, '..');
const ROOT = path.join(BOT_DIR, '..');
const DATA_DIR = process.env.BOT_DATA_DIR || path.join(ROOT, '봇데이터');

const CONFIG_DIR = path.join(DATA_DIR, '설정');
const DB_DIR = path.join(DATA_DIR, '기록');
const LOG_DIR = path.join(DATA_DIR, '로그');
const BACKUP_DIR = path.join(DATA_DIR, '백업');

const P = {
  ROOT,
  BOT_DIR,
  DATA_DIR,
  CONFIG_DIR,
  DB_DIR,
  LOG_DIR,
  BACKUP_DIR,
  ENV_FILE: path.join(CONFIG_DIR, '.env'),
  AI_FILE: path.join(CONFIG_DIR, 'ai-providers.json'),
  ADMINS_FILE: path.join(CONFIG_DIR, 'bot-admins.json'),
  ACCESS_FILE: path.join(CONFIG_DIR, 'command-access.json'),
  DB_FILE: process.env.BOT_DB_PATH || path.join(DB_DIR, 'bot.db'),
  PANEL_URL_FILE: path.join(LOG_DIR, 'panel-url.txt'),
  // 예전 자리 (옮기기 전 봇 관리.bat 이 아직 여기에 로그를 쓸 수 있다)
  OLD_LOG_DIR: path.join(BOT_DIR, 'logs'),
};

/** 옛 자리 → 새 자리. 새 자리에 이미 있으면 건드리지 않는다. */
const MOVES = [
  [path.join(BOT_DIR, '.env'), P.ENV_FILE],
  [path.join(BOT_DIR, 'ai-providers.json'), P.AI_FILE],
  [path.join(BOT_DIR, 'bot-admins.json'), P.ADMINS_FILE],
  [path.join(BOT_DIR, 'data', 'command-access.json'), P.ACCESS_FILE],
  [path.join(BOT_DIR, 'data', 'bot.db'), path.join(DB_DIR, 'bot.db')],
  // SQLite 가 쓰다 만 내용이 여기 있다. bot.db 와 꼭 같이 옮겨야 한다.
  [path.join(BOT_DIR, 'data', 'bot.db-wal'), path.join(DB_DIR, 'bot.db-wal')],
  [path.join(BOT_DIR, 'data', 'bot.db-shm'), path.join(DB_DIR, 'bot.db-shm')],
  [path.join(BOT_DIR, 'logs', 'panel-url.txt'), P.PANEL_URL_FILE],
  // Hanishiki 처럼 프로그램 옆에 둔 쿠키 파일도 가져온다
  [path.join(BOT_DIR, 'youtube_cookies.txt'), path.join(CONFIG_DIR, 'youtube_cookies.txt')],
  [path.join(ROOT, 'youtube_cookies.txt'), path.join(CONFIG_DIR, 'youtube_cookies.txt')],
  [path.join(BOT_DIR, 'niconico_cookies.txt'), path.join(CONFIG_DIR, 'niconico_cookies.txt')],
  [path.join(ROOT, 'niconico_cookies.txt'), path.join(CONFIG_DIR, 'niconico_cookies.txt')],
];

function move(from, to) {
  if (!fs.existsSync(from) || fs.existsSync(to)) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(from, to);
  } catch {
    // 다른 드라이브로 옮기거나 파일이 잠겨 있으면 복사해 두고 원본은 남긴다
    fs.copyFileSync(from, to);
  }
  return true;
}

function removeIfEmpty(dir) {
  try {
    if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  } catch {
    // 없거나 비어 있지 않으면 그대로
  }
}

function migrate() {
  const moved = [];
  // bot.db 를 이미 새 자리에 두고 있으면 옛 -wal/-shm 을 가져오면 안 된다 (다른 기록의 조각)
  const dbAlready = fs.existsSync(path.join(DB_DIR, 'bot.db'));
  for (const [from, to] of MOVES) {
    if (dbAlready && /bot\.db-(wal|shm)$/.test(from)) continue;
    try {
      if (move(from, to)) moved.push(path.relative(ROOT, from));
    } catch (err) {
      console.warn(`[봇데이터] ${from} 을(를) 옮기지 못했습니다: ${err.message}`);
    }
  }
  removeIfEmpty(path.join(BOT_DIR, 'data'));
  for (const dir of [CONFIG_DIR, DB_DIR, LOG_DIR, BACKUP_DIR]) fs.mkdirSync(dir, { recursive: true });
  writeGuide();
  if (moved.length) console.log(`[봇데이터] 흩어져 있던 파일을 봇데이터 폴더로 옮겼습니다: ${moved.join(', ')}`);
  return moved;
}

function writeGuide() {
  const file = path.join(DATA_DIR, '이 폴더는.txt');
  if (fs.existsSync(file)) return;
  const text = [
    '이 폴더에 봇이 기억하는 모든 것이 있습니다.',
    '',
    '설정\\.env                  봇 토큰 (절대 남에게 보여주지 마세요)',
    '설정\\ai-providers.json     AI 키 (Groq·Gemini 등)',
    '설정\\bot-admins.json       봇 관리자 목록',
    '설정\\command-access.json   명령어 공개 범위 (제어판 명령어 탭)',
    '설정\\youtube_cookies.txt   (넣으면) 유튜브 로그인 쿠키 — 부계정으로만. 남에게 주지 마세요',
    '기록\\bot.db                서버 기록 (레벨·출석·지갑·경고·낚시 …)',
    '로그\\                      봇 실행 기록',
    '백업\\                      서버 기록 자동 백업 (하루 한 번)',
    '',
    '- 다른 PC 로 옮길 때는 이 폴더를 통째로 복사하면 됩니다.',
    '- 기록\\bot.db 는 봇이 켜져 있을 때 복사하지 마세요 (깨질 수 있음). 제어판 데이터 탭의 [지금 백업] 을 쓰세요.',
    '- GitHub 에 올리지 마세요. 토큰이 들어 있습니다.',
    '',
  ].join('\r\n');
  try {
    fs.writeFileSync(file, `﻿${text}`);
  } catch {
    // 안내문을 못 써도 봇은 돌아간다
  }
}

/** 지금 봇 로그가 쓰이고 있는 폴더 (새 자리와 옛 자리 중 최근에 쓴 쪽) */
function activeLogDir() {
  const mtime = (dir) => {
    try {
      return fs.statSync(path.join(dir, 'bot.log')).mtimeMs;
    } catch {
      return -1;
    }
  };
  return mtime(P.OLD_LOG_DIR) > mtime(P.LOG_DIR) ? P.OLD_LOG_DIR : P.LOG_DIR;
}

if (!process.env.BOT_DB_PATH) migrate();

module.exports = { ...P, migrate, activeLogDir };
