// 낚시 (이프처럼).
// 찌를 던지면 몇 초 뒤 무언가 걸린다. 잡은 것은 가방에 쌓이고, 팔면 서버 코인이 된다.
// 등급이 높을수록 드물고 비싸다. 크기는 무작위라 같은 물고기도 값이 다르다.
const { db } = require('../db');
const economy = require('./economy');

db.exec(`
  CREATE TABLE IF NOT EXISTS fish_bag (
    guild_id TEXT NOT NULL,
    user_id  TEXT NOT NULL,
    fish     TEXT NOT NULL,
    size     REAL NOT NULL,
    price    INTEGER NOT NULL,
    caught_at INTEGER NOT NULL,
    sold     INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS fish_bag_user ON fish_bag (guild_id, user_id, sold);
`);

// [이름, 등급, 기본 크기(cm), 기본 값]
const FISH = [
  ['낡은 장화', '쓰레기', 30, 1], ['빈 깡통', '쓰레기', 12, 1], ['해초 뭉치', '쓰레기', 20, 2],
  ['피라미', '흔함', 10, 15], ['붕어', '흔함', 25, 25], ['잉어', '흔함', 45, 35], ['멸치', '흔함', 8, 12], ['고등어', '흔함', 35, 40],
  ['송어', '보통', 50, 80], ['광어', '보통', 60, 110], ['우럭', '보통', 40, 90], ['오징어', '보통', 30, 100], ['쏘가리', '보통', 45, 120],
  ['참돔', '희귀', 60, 300], ['연어', '희귀', 80, 350], ['방어', '희귀', 90, 420], ['갑오징어', '희귀', 35, 280],
  ['참치', '전설', 200, 2000], ['황금 잉어', '전설', 70, 3000], ['고래상어', '전설', 900, 5000],
  ['보물 상자', '신화', 50, 10000],
];
const RARITY = [
  ['쓰레기', 12, '⚫'], ['흔함', 50, '⚪'], ['보통', 25, '🟢'], ['희귀', 10, '🔵'], ['전설', 2.7, '🟣'], ['신화', 0.3, '🌟'],
];
const COOLDOWN_MS = 20_000;
const cooldown = new Map();

function roll() {
  const total = RARITY.reduce((a, r) => a + r[1], 0);
  let x = (economy.pick(1_000_000) / 1_000_000) * total;
  let tier = RARITY[0][0];
  for (const [name, weight] of RARITY) {
    if ((x -= weight) <= 0) { tier = name; break; }
  }
  const pool = FISH.filter((f) => f[1] === tier);
  const [name, , base, value] = pool[economy.pick(pool.length)];
  // 크기는 기본의 50%~180%, 값은 크기에 비례
  const ratio = 0.5 + economy.pick(1301) / 1000;
  const size = Math.round(base * ratio * 10) / 10;
  const price = Math.max(1, Math.round(value * ratio));
  return { name, tier, size, price, icon: RARITY.find((r) => r[0] === tier)[2] };
}

function cast(guildId, userId) {
  const key = `${guildId}:${userId}`;
  const left = (cooldown.get(key) ?? 0) - Date.now();
  if (left > 0) return { wait: Math.ceil(left / 1000) };
  cooldown.set(key, Date.now() + COOLDOWN_MS);
  const fish = roll();
  db.prepare('INSERT INTO fish_bag (guild_id, user_id, fish, size, price, caught_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(guildId, userId, fish.name, fish.size, fish.price, Date.now());
  const best = db.prepare('SELECT MAX(size) AS s FROM fish_bag WHERE guild_id = ? AND user_id = ? AND fish = ?').get(guildId, userId, fish.name).s;
  return { fish, record: best === fish.size };
}

function bag(guildId, userId) {
  return db
    .prepare('SELECT fish, COUNT(*) AS n, SUM(price) AS total, MAX(size) AS best FROM fish_bag WHERE guild_id = ? AND user_id = ? AND sold = 0 GROUP BY fish ORDER BY total DESC')
    .all(guildId, userId);
}

function sellAll(guildId, userId) {
  const row = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(price), 0) AS total FROM fish_bag WHERE guild_id = ? AND user_id = ? AND sold = 0').get(guildId, userId);
  if (!row.n) return { n: 0, total: 0 };
  db.prepare('UPDATE fish_bag SET sold = 1 WHERE guild_id = ? AND user_id = ? AND sold = 0').run(guildId, userId);
  const after = economy.add(guildId, userId, row.total);
  return { n: row.n, total: row.total, after };
}

function dex(guildId, userId) {
  const caught = new Set(db.prepare('SELECT DISTINCT fish FROM fish_bag WHERE guild_id = ? AND user_id = ?').all(guildId, userId).map((r) => r.fish));
  return FISH.map(([name, tier]) => ({ name, tier, caught: caught.has(name), icon: RARITY.find((r) => r[0] === tier)[2] }));
}

function ranking(guildId) {
  return db
    .prepare(
      "SELECT user_id, fish, MAX(size) AS size FROM fish_bag WHERE guild_id = ? AND fish NOT IN ('낡은 장화','빈 깡통','해초 뭉치') GROUP BY user_id ORDER BY size DESC LIMIT 10",
    )
    .all(guildId);
}

module.exports = { FISH, RARITY, COOLDOWN_MS, cast, bag, sellAll, dex, ranking, roll };
