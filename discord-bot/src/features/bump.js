// 범프 알림 (Bump Buddy 처럼).
//
// DISBOARD 에서 /bump 를 하면 2시간 뒤에야 다시 할 수 있다. 사람들이 잊어버리니
// DISBOARD 가 "범프 완료" 라고 답하는 것을 보고 있다가, 2시간 뒤에 채널에서 다시 부른다.
// 봇이 꺼졌다 켜져도 다음 알림 시각을 기억해 두었다가 이어서 알린다.
const kv = require('./guild-kv');

const DISBOARD_ID = '302050872383242240';
const WAIT_MS = 2 * 60 * 60 * 1000;
const FEATURE = 'bump';
const DEFAULTS = { enabled: false, channelId: null, roleId: null, nextAt: 0, lastBy: null, counts: {} };

const timers = new Map();

/** DISBOARD 의 "범프 완료" 답인가 (영어·한국어·일본어 판 모두) */
function isBumpDone(message) {
  if (message.author?.id !== DISBOARD_ID) return false;
  return message.embeds.some((e) => {
    const text = `${e.description ?? ''} ${e.title ?? ''}`;
    return (
      /bump done|갱신|올렸|表示順をアップ|:thumbsup:|👍/i.test(text) ||
      /bump/i.test(e.image?.url ?? '')
    );
  });
}

function get(guildId) {
  return kv.get(guildId, FEATURE, DEFAULTS);
}

function save(guildId, patch) {
  return kv.set(guildId, FEATURE, patch, DEFAULTS);
}

async function onMessage(message) {
  if (!message.guild || !isBumpDone(message)) return;
  const cfg = get(message.guild.id);
  if (!cfg.enabled) return;

  const bumper = message.interactionMetadata?.user ?? message.interaction?.user ?? null;
  const counts = cfg.counts ?? {};
  if (bumper) counts[bumper.id] = (counts[bumper.id] ?? 0) + 1;
  const nextAt = Date.now() + WAIT_MS;
  save(message.guild.id, {
    nextAt,
    lastBy: bumper?.id ?? null,
    counts,
    channelId: cfg.channelId ?? message.channel.id,
  });

  await message.channel
    .send({
      content:
        `👍 ${bumper ? `${bumper} 님, ` : ''}범프 고마워요! ` +
        `<t:${Math.floor(nextAt / 1000)}:R> 에 다시 알려드릴게요.` +
        (bumper ? ` (지금까지 ${counts[bumper.id]}번)` : ''),
      allowedMentions: { parse: [] },
    })
    .catch(() => {});
  schedule(message.client, message.guild.id);
}

function schedule(client, guildId) {
  clearTimeout(timers.get(guildId));
  const cfg = get(guildId);
  if (!cfg.enabled || !cfg.nextAt) return;
  const wait = Math.max(1000, cfg.nextAt - Date.now());
  const timer = setTimeout(() => fire(client, guildId).catch((err) => console.warn(`[범프] ${err.message}`)), wait);
  timer.unref?.();
  timers.set(guildId, timer);
}

async function fire(client, guildId) {
  timers.delete(guildId);
  const cfg = get(guildId);
  if (!cfg.enabled || !cfg.nextAt) return;
  save(guildId, { nextAt: 0 });
  const guild = client.guilds.cache.get(guildId);
  const channel = guild?.channels.cache.get(cfg.channelId);
  if (!channel?.isTextBased()) return;
  const role = cfg.roleId ? guild.roles.cache.get(cfg.roleId) : null;
  await channel.send({
    content: `${role ? `${role} ` : ''}⏰ 다시 범프할 시간이에요! **/bump** 를 입력해 서버를 위로 올려 주세요.`,
    allowedMentions: { roles: role ? [role.id] : [] },
  });
}

function start(client) {
  let n = 0;
  for (const { guildId, data } of kv.all(FEATURE)) {
    if (data.enabled && data.nextAt) {
      schedule(client, guildId);
      n += 1;
    }
  }
  if (n) console.log(`   범프 알림: ${n}곳 이어서 기다리는 중`);
}

function stop(guildId) {
  clearTimeout(timers.get(guildId));
  timers.delete(guildId);
}

module.exports = { DISBOARD_ID, isBumpDone, get, save, onMessage, schedule, start, stop };
