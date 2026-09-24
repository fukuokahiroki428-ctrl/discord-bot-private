// 앱(Predormition)과 주고받는 작업함.
//
// 규약은 shared\README.md 에 있다. 요약하면 폴더에 JSON 파일을 떨어뜨리는 방식이다.
// 포트도 서버도 없고, 상대가 꺼져 있으면 켜질 때 집어간다.
//
// 조심할 것: 작업 파일 내용은 "데이터" 이지 "명령" 이 아니다.
// payload 안의 글자를 실행하거나 명령줄에 그대로 넘기지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db } = require('../db');

// 앱에서 온 알림을 어느 채널에 옮길지. 봇 하나에 한 곳이라 길드별이 아니다.
db.exec(`
  CREATE TABLE IF NOT EXISTS bot_config (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

function notifyChannel() {
  return db.prepare("SELECT value FROM bot_config WHERE key = 'linkChannel'").get()?.value ?? null;
}

function setNotifyChannel(channelId) {
  if (channelId) {
    db.prepare(
      "INSERT INTO bot_config (key, value) VALUES ('linkChannel', ?) " +
        'ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ).run(channelId);
  } else {
    db.prepare("DELETE FROM bot_config WHERE key = 'linkChannel'").run();
  }
}

const SHARED = path.join(__dirname, '..', '..', '..', 'shared');
const CONFIG_FILE = path.join(SHARED, 'workspace.json');

const DIRS = {
  pending: path.join(SHARED, 'jobs', 'pending'),
  working: path.join(SHARED, 'jobs', 'working'),
  done: path.join(SHARED, 'jobs', 'done'),
  failed: path.join(SHARED, 'jobs', 'failed'),
  downloads: path.join(SHARED, 'downloads'),
};

// 봇이 처리할 줄 아는 것. 여기 없는 type 은 failed 로 보낸다.
const HANDLED = new Set(['notify']);

/** 작업 공간이 준비되어 있는가. */
function ready() {
  return fs.existsSync(CONFIG_FILE) && fs.existsSync(DIRS.pending);
}

function config() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^﻿/, ''));
  } catch {
    return null;
  }
}

function ensure() {
  for (const dir of Object.values(DIRS)) fs.mkdirSync(dir, { recursive: true });
}

/** 20260810-002315 꼴 */
function stamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}` +
    `-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  );
}

/**
 * 앱에게 일을 맡긴다.
 * 반쯤 써진 파일을 상대가 집어가지 않도록 다른 이름으로 쓴 뒤 이름을 바꾼다.
 */
function submit(type, payload) {
  ensure();
  const id = `${stamp()}-bot-${crypto.randomBytes(2).toString('hex')}`;
  const job = { id, from: 'bot', to: 'app', type, createdAt: new Date().toISOString(), payload };

  const temp = path.join(DIRS.pending, `${id}.tmp`);
  fs.writeFileSync(temp, JSON.stringify(job, null, 2));
  fs.renameSync(temp, path.join(DIRS.pending, `${id}.json`));
  return job;
}

/**
 * 파일 경로가 내놓아도 되는 곳에 있는가.
 *
 * 작업 파일은 이 PC 안에서 오지만, 경로를 그대로 믿고 열면
 * 엉뚱한 파일이 디스코드에 올라갈 수 있다. 정해둔 폴더 안인지 보고 나서 연다.
 */
function isAllowedFile(filePath, cfg = config()) {
  const allowed = [DIRS.downloads, musicDir(cfg)]
    .filter(Boolean)
    .map((d) => path.resolve(d));

  const target = path.resolve(String(filePath));
  // startsWith 만 쓰면 "downloads-몰래" 같은 이름이 통과하므로 구분자까지 본다
  return allowed.some((base) => target === base || target.startsWith(base + path.sep));
}

/** 음원 폴더. workspace.json 의 이 플랫폼 항목에서 읽고, 없으면 기본값. */
function musicDir(cfg = config()) {
  return (
    cfg?.platforms?.[process.platform]?.music ??
    path.join(__dirname, '..', '..', '..', 'music')
  );
}

/** pending 에서 봇 앞으로 온 것을 집어 온다. 옮기기에 성공한 것만 돌려준다. */
function claim() {
  if (!ready()) return [];
  ensure();

  const mine = [];
  let files;
  try {
    files = fs.readdirSync(DIRS.pending).filter((f) => f.endsWith('.json')).sort();
  } catch {
    return [];
  }

  for (const file of files) {
    const from = path.join(DIRS.pending, file);

    let job;
    try {
      job = JSON.parse(fs.readFileSync(from, 'utf8').replace(/^﻿/, ''));
    } catch (err) {
      move(from, DIRS.failed, { error: `읽지 못했습니다: ${err.message}` });
      continue;
    }

    if (job.to !== 'bot') continue; // 앱이 가져갈 것

    // 옮기기에 성공한 쪽만 처리한다 — 둘이 동시에 집어가도 겹치지 않는다
    const working = path.join(DIRS.working, file);
    try {
      fs.renameSync(from, working);
    } catch {
      continue; // 다른 쪽이 먼저 가져갔다
    }

    if (!HANDLED.has(job.type)) {
      move(working, DIRS.failed, { error: `봇이 모르는 종류입니다: ${job.type}` });
      continue;
    }
    mine.push({ job, file: working });
  }
  return mine;
}

function move(from, toDir, extra) {
  try {
    if (extra) {
      const job = JSON.parse(fs.readFileSync(from, 'utf8').replace(/^﻿/, ''));
      fs.writeFileSync(from, JSON.stringify({ ...job, ...extra }, null, 2));
    }
  } catch {
    // 내용이 깨졌으면 그냥 옮기기만 한다
  }
  try {
    fs.renameSync(from, path.join(toDir, path.basename(from)));
  } catch {
    try {
      fs.unlinkSync(from);
    } catch {
      // 더 할 수 있는 게 없다
    }
  }
}

const finish = (file) => move(file, DIRS.done);
const giveUp = (file, error) => move(file, DIRS.failed, { error: String(error).slice(0, 500) });

/** done / failed 에서 오래된 것을 치운다. */
function sweep(days = 30) {
  const limit = Date.now() - days * 86400000;
  let removed = 0;
  for (const dir of [DIRS.done, DIRS.failed]) {
    let files = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const f of files) {
      const full = path.join(dir, f);
      try {
        if (fs.statSync(full).mtimeMs < limit) {
          fs.unlinkSync(full);
          removed += 1;
        }
      } catch {
        // 지우지 못하면 다음에 다시 해본다
      }
    }
  }
  return removed;
}

function counts() {
  const out = {};
  for (const [name, dir] of Object.entries(DIRS)) {
    if (name === 'downloads') continue;
    try {
      out[name] = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length;
    } catch {
      out[name] = 0;
    }
  }
  return out;
}

/** 디스코드 한 건에 올릴 수 있는 크기 (부스트 없는 서버 기준) */
const MAX_UPLOAD = 8 * 1024 * 1024;

/**
 * 앱에서 온 알림 한 건을 디스코드로 옮긴다.
 *
 * payload 안의 글자는 그대로 보여줄 뿐 실행하지 않는다.
 * 파일도 정해둔 폴더 안의 것만 올린다.
 */
async function deliver(client, job) {
  const channelId = notifyChannel();
  if (!channelId) throw new Error('알림 채널이 정해져 있지 않습니다. /연동 채널 로 정하세요.');

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased()) throw new Error('알림 채널을 찾지 못했습니다.');

  const cfg = config();
  const text = String(job.payload?.text ?? '').slice(0, 1800);
  const wanted = Array.isArray(job.payload?.files) ? job.payload.files : [];

  const files = [];
  const skipped = [];
  for (const f of wanted.slice(0, 10)) {
    if (!isAllowedFile(f, cfg)) {
      skipped.push(`${path.basename(String(f))} (허용된 폴더 밖)`);
      continue;
    }
    let size = 0;
    try {
      size = fs.statSync(f).size;
    } catch {
      skipped.push(`${path.basename(String(f))} (파일 없음)`);
      continue;
    }
    if (size > MAX_UPLOAD) {
      skipped.push(`${path.basename(String(f))} (너무 큼)`);
      continue;
    }
    files.push(f);
  }

  const lines = [text || '(내용 없음)'];
  if (skipped.length) lines.push(`-# 올리지 못한 파일: ${skipped.join(', ')}`);

  await channel.send({
    content: lines.join('\n'),
    files,
    // 앱이 보낸 글에 멘션이 섞여 있어도 아무도 부르지 않는다
    allowedMentions: { parse: [] },
  });
}

/** 켜져 있는 동안 pending 을 지켜보다가 봇 앞으로 온 것을 처리한다. */
function watch(client, everyMs = 30000) {
  if (!ready()) {
    console.log('   연동: shared 폴더가 없어 건너뜁니다');
    return null;
  }

  const tick = async () => {
    for (const { job, file } of claim()) {
      try {
        if (job.type === 'notify') await deliver(client, job);
        finish(file);
        console.log(`연동: ${job.from} 에서 온 "${job.type}" 처리 완료 (${job.id})`);
      } catch (err) {
        giveUp(file, err.message);
        console.error(`[연동] ${job.id} 실패 — ${err.message}`);
      }
    }
  };

  tick();
  const timer = setInterval(tick, everyMs);
  timer.unref();
  sweep();
  return timer;
}

module.exports = {
  SHARED,
  DIRS,
  HANDLED,
  MAX_UPLOAD,
  ready,
  config,
  ensure,
  submit,
  claim,
  finish,
  giveUp,
  sweep,
  counts,
  isAllowedFile,
  notifyChannel,
  setNotifyChannel,
  deliver,
  watch,
};
