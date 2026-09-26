// 끝말잇기 (뽀삐처럼).
//
// 채널 하나에서 여럿이 한다. 앞 단어의 끝 글자로 시작하는 단어를 치면 된다.
//   - 두음법칙을 인정한다 (녀→여, 리→이, 라→나 …)
//   - 한 게임에서 나온 단어는 다시 못 쓴다
//   - 같은 사람이 연달아 칠 수 없다
//   - 제한 시간 안에 아무도 못 이으면 마지막으로 이은 사람이 이긴다 (코인 보상)
// 사전은 없어서 "그런 단어가 있는지" 는 사람들이 판단한다. 이상한 단어는 /끝말잇기 무르기.
const economy = require('./economy');

const games = new Map(); // channelId -> game
const TURN_MS = 30_000;
const REWARD_PER_WORD = 30;

const HANGUL = /^[가-힣]{2,15}$/;

/** 한글 한 글자를 초성·중성·종성 번호로 */
function split(ch) {
  const code = ch.charCodeAt(0) - 0xac00;
  return { cho: Math.floor(code / 588), jung: Math.floor((code % 588) / 28), jong: code % 28 };
}
function join(cho, jung, jong) {
  return String.fromCharCode(0xac00 + cho * 588 + jung * 28 + jong);
}

// 초성 번호: ㄴ=2, ㄹ=5, ㅇ=11
// 중성 번호: ㅑ=2 ㅕ=6 ㅖ=7 ㅛ=12 ㅠ=17 ㅣ=20 (ㄴ·ㄹ 이 이 앞에서 ㅇ 이 된다)
const IOTIZED = new Set([2, 6, 7, 12, 17, 20]);

/** 두음법칙을 적용한 다른 시작 글자 (없으면 null) */
function dueum(ch) {
  const { cho, jung, jong } = split(ch);
  if (cho === 5) return join(IOTIZED.has(jung) ? 11 : 2, jung, jong); // ㄹ → ㅇ 또는 ㄴ
  if (cho === 2 && IOTIZED.has(jung)) return join(11, jung, jong); // ㄴ → ㅇ
  return null;
}

function allowedStarts(word) {
  const last = word.at(-1);
  return [last, dueum(last)].filter(Boolean);
}

function start(channel, starter) {
  const game = { channelId: channel.id, guildId: channel.guild.id, words: [], used: new Set(), lastUser: null, players: new Map(), timer: null, channel };
  games.set(channel.id, game);
  return game;
}

function stop(channelId) {
  const game = games.get(channelId);
  if (!game) return null;
  clearTimeout(game.timer);
  games.delete(channelId);
  return game;
}

function arm(game) {
  clearTimeout(game.timer);
  game.timer = setTimeout(() => finish(game).catch(() => {}), TURN_MS);
  game.timer.unref?.();
}

async function finish(game) {
  stop(game.channelId);
  if (!game.lastUser) {
    await game.channel.send('⏰ 아무도 시작하지 않아 끝말잇기를 마칩니다.').catch(() => {});
    return;
  }
  const reward = Math.min(1000, game.words.length * REWARD_PER_WORD);
  if (reward) economy.add(game.guildId, game.lastUser, reward);
  const top = [...game.players.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  await game.channel
    .send({
      content: [
        `⏰ **${TURN_MS / 1000}초** 동안 아무도 못 이었습니다! 마지막 단어 **${game.words.at(-1)}** 를 친 <@${game.lastUser}> 님 승리 🎉`,
        reward ? `상금 ${economy.money(reward, economy.getConfig(game.guildId).unit)}` : null,
        `이어진 단어 ${game.words.length}개: ${game.words.slice(-15).join(' → ')}`,
        top.length ? `많이 이은 사람: ${top.map(([id, n]) => `<@${id}> ${n}개`).join(', ')}` : null,
      ].filter(Boolean).join('\n'),
      allowedMentions: { users: [game.lastUser] },
    })
    .catch(() => {});
}

/** 채널에 올라온 글 하나. 게임 중이 아니거나 한글 단어가 아니면 무시한다. */
async function onMessage(message) {
  const game = games.get(message.channel.id);
  if (!game || message.author.bot) return;
  const word = message.content.trim();
  if (!HANGUL.test(word)) return;

  const fail = (why) => message.react('❌').then(() => message.reply({ content: why, allowedMentions: { repliedUser: false } })).catch(() => {});
  if (game.lastUser === message.author.id) return fail('연달아 칠 수 없습니다. 다른 사람 차례예요.');
  if (game.used.has(word)) return fail(`**${word}** 는 이미 나왔습니다.`);
  const prev = game.words.at(-1);
  if (prev) {
    const starts = allowedStarts(prev);
    if (!starts.includes(word[0])) return fail(`**${starts.join('** 또는 **')}** 로 시작해야 합니다.`);
  }

  game.words.push(word);
  game.used.add(word);
  game.lastUser = message.author.id;
  game.players.set(message.author.id, (game.players.get(message.author.id) ?? 0) + 1);
  arm(game);
  const next = allowedStarts(word);
  await message.react('✅').catch(() => {});
  if (game.words.length % 10 === 0) {
    await message.channel.send(`🔥 ${game.words.length}개째! 다음은 **${next.join('** / **')}** (으)로 시작하는 단어`).catch(() => {});
  }
}

/** 마지막 단어를 무른다 (이상한 단어가 나왔을 때) */
function undo(channelId) {
  const game = games.get(channelId);
  if (!game || !game.words.length) return null;
  const word = game.words.pop();
  game.used.delete(word);
  game.lastUser = null;
  arm(game);
  return { word, prev: game.words.at(-1) ?? null };
}

module.exports = { games, start, stop, arm, finish, onMessage, undo, allowedStarts, dueum, TURN_MS };
