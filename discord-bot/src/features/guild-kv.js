// 서버마다 기능별 설정 한 덩어리(JSON)를 둔다.
//
// 범프 알림·보안·자동스레드처럼 설정 칸이 자주 늘어나는 기능은 칸마다 표를 고치는 대신
// 여기에 통째로 넣는다. 메시지마다 읽히는 것이 많아 메모리에 들고 있는다.
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS guild_kv (
    guild_id TEXT NOT NULL,
    feature  TEXT NOT NULL,
    data     TEXT NOT NULL,
    PRIMARY KEY (guild_id, feature)
  );
`);

const cache = new Map();

/** 설정을 읽는다. 없는 칸은 defaults 로 채운다 (돌려준 것을 고쳐도 저장되지 않는다). */
function get(guildId, feature, defaults = {}) {
  const key = `${guildId}:${feature}`;
  let data = cache.get(key);
  if (data === undefined) {
    const row = db.prepare('SELECT data FROM guild_kv WHERE guild_id = ? AND feature = ?').get(guildId, feature);
    try {
      data = row ? JSON.parse(row.data) : null;
    } catch {
      data = null;
    }
    cache.set(key, data);
  }
  return { ...structuredClone(defaults), ...(data ? structuredClone(data) : {}) };
}

/** 설정 일부를 바꿔 저장한다. 바뀐 전체를 돌려준다. */
function set(guildId, feature, patch, defaults = {}) {
  const next = { ...get(guildId, feature, defaults), ...patch };
  db.prepare(
    'INSERT INTO guild_kv (guild_id, feature, data) VALUES (?, ?, ?) ' +
      'ON CONFLICT(guild_id, feature) DO UPDATE SET data = excluded.data',
  ).run(guildId, feature, JSON.stringify(next));
  cache.set(`${guildId}:${feature}`, structuredClone(next));
  return next;
}

/** 이 기능을 쓰는 서버 전부 (시작할 때 타이머를 되살리는 용도) */
function all(feature) {
  return db
    .prepare('SELECT guild_id, data FROM guild_kv WHERE feature = ?')
    .all(feature)
    .map((r) => {
      try {
        return { guildId: r.guild_id, data: JSON.parse(r.data) };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

module.exports = { get, set, all };
