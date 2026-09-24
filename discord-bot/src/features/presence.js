// 봇 목록에 뜨는 "게임 중 ..." 표시.
//
// 이건 서버마다 따로가 아니라 봇 계정 하나에 붙는 전체 공용 설정이다.
// 그래서 아무 서버 관리자나 바꾸면 다른 서버까지 같이 바뀐다 — 봇 주인만 바꿀 수 있게 한다.
const { ActivityType } = require('discord.js');
const { db } = require('../db');

// 길드별 설정(guild_config)과 달리 봇 전체에 하나뿐인 값이라 따로 둔다
db.exec(`
  CREATE TABLE IF NOT EXISTS bot_config (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

function read(key) {
  return db.prepare('SELECT value FROM bot_config WHERE key = ?').get(key)?.value ?? null;
}

function write(key, value) {
  db.prepare(
    'INSERT INTO bot_config (key, value) VALUES (?, ?) ' +
      'ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

// 처음 켤 때 쓸 값
const DEFAULT = { type: 'playing', text: '분양 받습니다(재고 많음)', status: 'online' };

const TYPES = {
  playing: { id: ActivityType.Playing, label: '게임 중' },
  streaming: { id: ActivityType.Streaming, label: '방송 중' },
  listening: { id: ActivityType.Listening, label: '듣는 중' },
  watching: { id: ActivityType.Watching, label: '시청 중' },
  competing: { id: ActivityType.Competing, label: '경쟁 중' },
  custom: { id: ActivityType.Custom, label: '그냥 문구만' },
};

// 방송 주소는 있어도 되고 없어도 된다.
// 없어도 "방송 중 <문구>" 는 그대로 뜬다. 주소를 넣으면 눌러서 갈 수 있는
// 보라색 표시가 될 뿐이다. 디스코드는 트위치와 유튜브만 그렇게 인정한다.
const STREAM_HOSTS = /^https?:\/\/(www\.)?(twitch\.tv|youtube\.com|youtu\.be)\//i;

function isStreamUrl(url) {
  return STREAM_HOSTS.test(String(url ?? '').trim());
}

const STATUSES = {
  online: '온라인',
  idle: '자리 비움',
  dnd: '다른 용무 중',
  invisible: '오프라인으로 보이기',
};

function get() {
  const saved = read('presence');
  if (!saved) return { ...DEFAULT };
  try {
    return { ...DEFAULT, ...JSON.parse(saved) };
  } catch {
    return { ...DEFAULT };
  }
}

function save(next) {
  const merged = { ...get(), ...next };
  write('presence', JSON.stringify(merged));
  return merged;
}

/** 지금 설정을 봇에 실제로 입힌다. */
function apply(client) {
  const p = get();
  const type = TYPES[p.type] ?? TYPES.playing;

  client.user.setPresence({
    status: p.status,
    activities: p.text
      ? [
          {
            name: p.text,
            type: type.id,
            // 커스텀 상태는 name 이 아니라 state 로 나온다
            ...(type.id === ActivityType.Custom ? { state: p.text } : {}),
            // 방송 중은 주소가 있어야 보라색 "LIVE" 로 뜬다
            ...(type.id === ActivityType.Streaming && isStreamUrl(p.url) ? { url: p.url } : {}),
          },
        ]
      : [],
  });
  return p;
}

function describe(p = get()) {
  const type = TYPES[p.type] ?? TYPES.playing;
  if (!p.text) return `표시 없음 (${STATUSES[p.status] ?? p.status})`;
  const shown = p.type === 'custom' ? p.text : `${type.label} ${p.text}`;
  return `${shown}  ·  ${STATUSES[p.status] ?? p.status}`;
}

module.exports = { TYPES, STATUSES, DEFAULT, get, save, apply, describe, isStreamUrl };
