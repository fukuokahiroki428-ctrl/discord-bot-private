// 서버 안에서만 쓰는 가짜 화폐.
//
// 현실의 돈과 아무 관계가 없고, 바꿀 수도 없다. 서버 안 놀이용이다.
// 그래도 사람들이 실제로 아까워하므로, 셈은 틀리지 않게 만든다.
const crypto = require('node:crypto');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS wallets (
    guild_id   TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    balance    INTEGER NOT NULL DEFAULT 0,
    last_daily TEXT,
    last_work  INTEGER NOT NULL DEFAULT 0,
    bet_total  INTEGER NOT NULL DEFAULT 0,
    win_total  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS economy_config (
    guild_id  TEXT PRIMARY KEY,
    unit      TEXT NOT NULL DEFAULT '코인',
    daily     INTEGER NOT NULL DEFAULT 500,
    start     INTEGER NOT NULL DEFAULT 1000,
    max_bet   INTEGER NOT NULL DEFAULT 100000
  );
`);

const configCache = new Map();

function getConfig(guildId) {
  const cached = configCache.get(guildId);
  if (cached) return cached;

  let row = db.prepare('SELECT * FROM economy_config WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT INTO economy_config (guild_id) VALUES (?)').run(guildId);
    row = db.prepare('SELECT * FROM economy_config WHERE guild_id = ?').get(guildId);
  }
  configCache.set(guildId, row);
  return row;
}

function setConfig(guildId, patch) {
  getConfig(guildId);
  const keys = Object.keys(patch);
  if (!keys.length) return;
  db.prepare(
    `UPDATE economy_config SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE guild_id = ?`,
  ).run(...keys.map((k) => patch[k]), guildId);
  configCache.delete(guildId);
}

/** 지갑을 가져온다. 처음이면 시작 금액을 넣어 만들어준다. */
function wallet(guildId, userId) {
  let row = db
    .prepare('SELECT * FROM wallets WHERE guild_id = ? AND user_id = ?')
    .get(guildId, userId);
  if (!row) {
    const start = getConfig(guildId).start;
    db.prepare('INSERT INTO wallets (guild_id, user_id, balance) VALUES (?, ?, ?)').run(
      guildId,
      userId,
      start,
    );
    row = db.prepare('SELECT * FROM wallets WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  }
  return row;
}

function balance(guildId, userId) {
  return wallet(guildId, userId).balance;
}

/**
 * 잔액을 더하거나 뺀다. 음수로 내려가지 않는다.
 * @returns 바뀐 뒤 잔액
 */
function add(guildId, userId, amount) {
  wallet(guildId, userId);
  db.prepare(
    'UPDATE wallets SET balance = MAX(0, balance + ?) WHERE guild_id = ? AND user_id = ?',
  ).run(Math.trunc(amount), guildId, userId);
  return balance(guildId, userId);
}

/**
 * 돈을 걸고 결과를 반영한다.
 * 건 돈은 먼저 빼고 딴 돈을 넣는 식이라, 도중에 무슨 일이 있어도 잔액이 어긋나지 않는다.
 * @param payout 돌려받는 총액 (건 돈 포함). 0 이면 전부 잃음.
 */
function settle(guildId, userId, bet, payout) {
  const before = balance(guildId, userId);
  if (bet > before) throw new Error('가진 것보다 많이 걸 수 없습니다.');

  db.prepare(
    'UPDATE wallets SET balance = balance - ? + ?, bet_total = bet_total + ?, win_total = win_total + ? ' +
      'WHERE guild_id = ? AND user_id = ?',
  ).run(bet, payout, bet, payout, guildId, userId);

  return { before, after: balance(guildId, userId), profit: payout - bet };
}

function transfer(guildId, fromId, toId, amount) {
  if (fromId === toId) throw new Error('자기 자신에게는 보낼 수 없습니다.');
  if (amount <= 0) throw new Error('1 이상을 보내야 합니다.');
  if (balance(guildId, fromId) < amount) throw new Error('가진 것보다 많이 보낼 수 없습니다.');

  wallet(guildId, toId);
  // 한 번에 처리해서 중간에 끊겨도 한쪽만 반영되는 일이 없게 한다
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE wallets SET balance = balance - ? WHERE guild_id = ? AND user_id = ?').run(
      amount,
      guildId,
      fromId,
    );
    db.prepare('UPDATE wallets SET balance = balance + ? WHERE guild_id = ? AND user_id = ?').run(
      amount,
      guildId,
      toId,
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return balance(guildId, fromId);
}

/** 한국 시간 기준 오늘 날짜 */
function todayKST() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 하루 한 번 받는 돈. 이미 받았으면 null. */
function claimDaily(guildId, userId) {
  const w = wallet(guildId, userId);
  const today = todayKST();
  if (w.last_daily === today) return null;

  const amount = getConfig(guildId).daily;
  db.prepare(
    'UPDATE wallets SET balance = balance + ?, last_daily = ? WHERE guild_id = ? AND user_id = ?',
  ).run(amount, today, guildId, userId);
  return { amount, balance: balance(guildId, userId) };
}

const WORK_COOLDOWN_MS = 60 * 60 * 1000;

/** 일해서 버는 돈. 아직 쉴 때면 남은 밀리초를 돌려준다. */
function work(guildId, userId) {
  const w = wallet(guildId, userId);
  const left = w.last_work + WORK_COOLDOWN_MS - Date.now();
  if (left > 0) return { wait: left };

  const amount = 100 + pick(200); // 100 ~ 299
  db.prepare(
    'UPDATE wallets SET balance = balance + ?, last_work = ? WHERE guild_id = ? AND user_id = ?',
  ).run(amount, Date.now(), guildId, userId);
  return { amount, balance: balance(guildId, userId) };
}

function top(guildId, limit = 10) {
  return db
    .prepare('SELECT * FROM wallets WHERE guild_id = ? ORDER BY balance DESC LIMIT ?')
    .all(guildId, limit);
}

function rank(guildId, userId) {
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM wallets WHERE guild_id = ? AND balance > ?')
    .get(guildId, balance(guildId, userId));
  return row.n + 1;
}

/**
 * 0 이상 max 미만의 정수.
 *
 * Math.random 을 쓰지 않는 이유: 도박에서는 결과가 예측 가능하면 안 된다.
 * 나머지 연산으로 자르면 앞쪽 숫자가 조금 더 자주 나오므로, 치우친 구간은 버리고 다시 뽑는다.
 */
function pick(max) {
  if (max <= 0) return 0;
  const limit = Math.floor(0x100000000 / max) * max;
  let n;
  do {
    n = crypto.randomBytes(4).readUInt32BE(0);
  } while (n >= limit);
  return n % max;
}

/** 숫자를 1,234 처럼 */
function money(n, unit = '코인') {
  return `${Math.trunc(n).toLocaleString('ko-KR')} ${unit}`;
}

module.exports = {
  getConfig,
  setConfig,
  wallet,
  balance,
  add,
  settle,
  transfer,
  claimDaily,
  work,
  top,
  rank,
  pick,
  money,
  todayKST,
  WORK_COOLDOWN_MS,
};
