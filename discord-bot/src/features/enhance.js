// 강화 (시루처럼).
// 코인을 내고 무기를 한 단계씩 강화한다. 높을수록 성공 확률이 낮고 비싸며,
// 실패하면 단계가 떨어지거나(10강부터) 부서질 수 있다(15강부터).
const { db } = require('../db');
const economy = require('./economy');

db.exec(`
  CREATE TABLE IF NOT EXISTS enhance (
    guild_id TEXT NOT NULL,
    user_id  TEXT NOT NULL,
    name     TEXT NOT NULL DEFAULT '나무 검',
    level    INTEGER NOT NULL DEFAULT 0,
    best     INTEGER NOT NULL DEFAULT 0,
    tries    INTEGER NOT NULL DEFAULT 0,
    broken   INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
`);

const MAX = 25;

function item(guildId, userId) {
  db.prepare('INSERT OR IGNORE INTO enhance (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);
  return db.prepare('SELECT * FROM enhance WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
}

/** 이 단계에서 다음 단계로 갈 때의 확률(%)·비용·실패 벌칙 */
function odds(level) {
  const success = Math.max(3, Math.round(95 - level * 4.2));
  const cost = Math.round(50 * 1.35 ** level);
  const breakChance = level >= 15 ? Math.min(40, (level - 14) * 4) : 0;
  const drop = level >= 10;
  return { success, cost, breakChance, drop };
}

function tryEnhance(guildId, userId) {
  const it = item(guildId, userId);
  if (it.level >= MAX) throw new Error(`이미 최고 단계(+${MAX})입니다.`);
  const o = odds(it.level);
  const bal = economy.balance(guildId, userId);
  if (bal < o.cost) throw new Error(`강화 비용 ${economy.money(o.cost, economy.getConfig(guildId).unit)} 이 필요합니다. (지금 ${economy.money(bal, economy.getConfig(guildId).unit)})`);
  economy.add(guildId, userId, -o.cost);

  const x = economy.pick(10000) / 100;
  let result;
  let level = it.level;
  if (x < o.success) {
    level += 1;
    result = 'success';
  } else if (o.breakChance && economy.pick(100) < o.breakChance) {
    level = 0;
    result = 'broken';
  } else if (o.drop) {
    level -= 1;
    result = 'drop';
  } else {
    result = 'fail';
  }
  db.prepare('UPDATE enhance SET level = ?, best = MAX(best, ?), tries = tries + 1, broken = broken + ? WHERE guild_id = ? AND user_id = ?')
    .run(level, level, result === 'broken' ? 1 : 0, guildId, userId);
  return { result, from: it.level, to: level, cost: o.cost, chance: o.success, name: it.name };
}

function rename(guildId, userId, name) {
  item(guildId, userId);
  db.prepare('UPDATE enhance SET name = ? WHERE guild_id = ? AND user_id = ?').run(name, guildId, userId);
}

function top(guildId) {
  return db.prepare('SELECT * FROM enhance WHERE guild_id = ? ORDER BY level DESC, best DESC LIMIT 10').all(guildId);
}

module.exports = { MAX, item, odds, tryEnhance, rename, top };
