// 봇 관리자.
//
// 서버 관리자와는 다르다. 서버 관리자는 그 서버 안의 일만 다루지만,
// 봇 관리자는 봇 전체에 걸친 것(표시 문구, 어느 AI를 쓸지 등)을 건드린다.
// 그래서 디스코드 안에서 서로 임명하게 두지 않고, 이 PC 에서 파일로 정한다.
//
// 파일: discord-bot\bot-admins.json
// 고치는 법: [봇 관리] 메뉴 B번. 메모장으로 직접 고쳐도 된다.
const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', '..', 'bot-admins.json');

let cache = null;
let stamp = '';

function load() {
  let stat;
  try {
    stat = fs.statSync(FILE);
  } catch {
    cache = { admins: [] };
    stamp = '';
    return cache;
  }

  // 크기와 수정 시각이 모두 그대로면 다시 읽지 않는다
  const now = `${stat.mtimeMs}:${stat.size}`;
  if (cache && now === stamp) return cache;

  try {
    // 메모장이나 PowerShell 로 저장하면 맨 앞에 BOM 이 붙는데, JSON.parse 는 이걸 거부한다.
    // 걷어내지 않으면 "등록했는데 아무도 관리자가 안 되는" 조용한 실패가 된다.
    const text = fs.readFileSync(FILE, 'utf8').replace(/^﻿/, '');
    const parsed = JSON.parse(text);
    cache = { admins: Array.isArray(parsed.admins) ? parsed.admins : [] };
  } catch (err) {
    // 파일이 깨졌으면 아무도 관리자가 아닌 것으로 본다. 잘못 열어주는 것보다 낫다.
    console.error(`[봇관리자] bot-admins.json 을 읽지 못했습니다 — ${err.message}`);
    cache = { admins: [] };
  }
  stamp = now;
  return cache;
}

function list() {
  return load().admins;
}

function has(userId) {
  return load().admins.some((a) => String(a.id) === String(userId));
}

/**
 * 이 사람이 봇을 건드려도 되는가.
 * 애플리케이션 주인은 목록에 없어도 언제나 통과시킨다 —
 * 그래야 목록을 비워버려도 스스로 잠기지 않는다.
 */
async function isAllowed(client, userId) {
  if (has(userId)) return true;
  try {
    const app = client.application.partial ? await client.application.fetch() : client.application;
    if (app.owner?.id === userId) return true;
    if (app.owner?.members?.has?.(userId)) return true;
  } catch {
    // 애플리케이션 정보를 못 가져오면 목록만 믿는다
  }
  return false;
}

function save(admins) {
  fs.writeFileSync(FILE, `${JSON.stringify({ admins }, null, 2)}\n`);
  cache = null;
  stamp = '';
}

function add(id, note) {
  const admins = [...list()];
  if (admins.some((a) => String(a.id) === String(id))) return false;
  admins.push({ id: String(id), note: note ?? '' });
  save(admins);
  return true;
}

function remove(id) {
  const admins = list().filter((a) => String(a.id) !== String(id));
  if (admins.length === list().length) return false;
  save(admins);
  return true;
}

module.exports = { FILE, list, has, isAllowed, add, remove };
