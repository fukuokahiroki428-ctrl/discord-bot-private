const { Events, PermissionFlagsBits } = require('discord.js');
const moderation = require('../features/moderation');
const ai = require('../features/ai');
const lv = require('../features/leveling');
const afk = require('../features/afk');
const sticky = require('../features/sticky');
const stats = require('../features/stats');
const tts = require('../features/tts');
const bump = require('../features/bump');
const security = require('../features/security');
const autothread = require('../features/autothread');
const wordchain = require('../features/wordchain');
const learn = require('../features/learn');

// 사용자별로 AI 요청이 겹치지 않게 막는다 (로컬 모델은 동시 처리가 느리다)
const busy = new Set();

module.exports = {
  name: Events.MessageCreate,

  async execute(message) {
    if (!message.guild) return;
    // DISBOARD 의 "범프 완료" 답은 봇이 쓴 글이라 봇 거르기보다 먼저 본다
    if (message.author.id === bump.DISBOARD_ID) {
      await bump.onMessage(message).catch((err) => console.error(`[범프] ${err.message}`));
    }
    // 자동 스레드는 "봇 글 포함" 설정이 있어 역시 먼저 본다
    autothread.onMessage(message).catch((err) => console.error(`[자동스레드] ${err.message}`));
    if (message.author.bot) return;

    // 1) 자동 관리 — 여기서 처리되면 아래로 안 내려간다
    const handled = await moderation.handleMessage(message).catch((err) => {
      console.error(`[자동관리] ${err.message}`);
      return false;
    });
    if (handled) return;

    // 1-1) 보안 — 피싱·초대 링크를 지웠으면 여기서 끝
    const blocked = await security.onMessage(message).catch((err) => {
      console.error(`[보안] ${err.message}`);
      return false;
    });
    if (blocked) return;

    // 1-2) 음악 채널 — 친 글은 노래 신청으로 받고 끝낸다 (music-ui.js)
    const requested = await require('../features/music-ui').onMessage(message).catch((err) => {
      console.error(`[음악 채널] ${err.message}`);
      return false;
    });
    if (requested) return;

    // 2) 통계 세기 — 메모리에만 더하므로 거의 공짜다
    stats.countMessage(message);

    // 3) 읽어주기 - 켜져 있고 그 채널이면
    readAloud(message).catch((err) => console.error(`[읽기] ${err.message}`));

    // 4) 고정 메시지를 맨 아래로 다시 내린다 (몇 초 뒤에 움직인다)
    sticky.touch(message.channel);

    // 5) 잠수 처리 — 내가 말했으면 풀고, 잠수 중인 사람을 불렀으면 알려준다
    await handleAfk(message).catch((err) => console.error(`[잠수] ${err.message}`));

    // 6) 레벨 경험치 — 실패해도 대화 흐름을 막지 않는다
    await grantLevelXp(message).catch((err) => console.error(`[레벨] ${err.message}`));

    // 6-1) 끝말잇기 — 게임 중인 채널이면 단어를 받는다
    await wordchain.onMessage(message).catch((err) => console.error(`[끝말잇기] ${err.message}`));

    // 6-2) 자동응답 · "봇이름아 ..." 로 부르면 가르친 말로 답한다
    const answered = await learn.onMessage(message).catch((err) => {
      console.error(`[가르치기] ${err.message}`);
      return false;
    });
    if (answered) return;

    // 7) 봇을 멘션했으면 AI로 답한다 (@everyone / @here 는 제외)
    if (!message.mentions.users.has(message.client.user.id)) return;
    if (message.mentions.everyone) return;

    const text = message.content
      .replace(new RegExp(`<@!?${message.client.user.id}>`, 'g'), '')
      .trim();

    if (!text) {
      await message.reply('네, 부르셨나요? 궁금한 걸 같이 적어주시면 답해드리겠습니다.');
      return;
    }

    const key = `${message.guild.id}:${message.author.id}`;
    if (busy.has(key)) {
      await message.reply('앞선 질문에 아직 답하는 중입니다. 잠시만 기다려주세요.');
      return;
    }
    busy.add(key);

    try {
      await message.channel.sendTyping();

      // 답이 길어지면 타이핑 표시가 끊기므로 9초마다 갱신
      const typing = setInterval(() => message.channel.sendTyping().catch(() => {}), 9000);

      try {
        const { answer, provider } = await ai.chat(message.guild.id, message.author.id, text);
        const chunks = ai.splitMessage(answer);
        chunks[chunks.length - 1] += `\n-# ${provider}`;
        await message.reply(chunks[0]);
        for (const chunk of chunks.slice(1)) {
          await message.channel.send(chunk);
        }
      } finally {
        clearInterval(typing);
      }
    } catch (err) {
      await message.reply(`[주의] ${err.message}`).catch(() => {});
    } finally {
      busy.delete(key);
    }
  },
};

/**
 * 읽어주기.
 *
 * 음성 채널에 들어가 있고, 이 글 채널을 읽기로 해뒀을 때만 읽는다.
 * 명령어(/로 시작하는 것)와 링크만 있는 글은 읽어봐야 소용이 없어 넘긴다.
 */
async function readAloud(message) {
  const live = tts.session(message.guild.id);
  if (!live) return;

  const cfg = tts.getConfig(message.guild.id);
  if (cfg.channel_id !== message.channel.id) return;

  const body = tts.clean(message.content, message.guild);
  if (!body) return;

  const who = cfg.read_names ? `${message.member?.displayName ?? message.author.username}, ` : '';
  await tts.speak(message.guild.id, who + body, { voice: cfg.voice, speed: cfg.speed })
    .catch((err) => {
      // 밀려 있거나 인터넷이 끊긴 경우. 대화를 막지 않는다.
      console.warn(`[읽기] 건너뜀 — ${err.message}`);
    });
}

/**
 * 잠수 처리.
 * 잠수 중이던 사람이 말하면 풀어주고, 잠수 중인 사람을 멘션했으면 대신 알려준다.
 */
async function handleAfk(message) {
  const guildId = message.guild.id;

  const mine = afk.get(guildId, message.author.id);
  if (mine) {
    afk.clear(guildId, message.author.id);
    await afk.restoreNickname(message.member, mine.old_nick);
    const notice = await message.reply(`잠수를 풀었습니다. (${afk.since(mine)} 자리를 비웠습니다)`);
    // 대화에 계속 남아 있으면 지저분하므로 잠시 뒤 치운다
    setTimeout(() => notice.delete().catch(() => {}), 10_000).unref?.();
  }

  if (!message.mentions.users.size || message.mentions.everyone) return;

  const away = [...message.mentions.users.values()]
    .filter((u) => u.id !== message.author.id && !u.bot)
    .map((u) => ({ user: u, row: afk.get(guildId, u.id) }))
    .filter((x) => x.row);

  if (!away.length) return;

  await message.reply({
    content: away
      .map(
        ({ user, row }) =>
          `**${user.username}** 님은 자리를 비웠습니다 (${afk.since(row)})${row.reason ? ` — ${row.reason}` : ''}`,
      )
      .join('\n'),
    allowedMentions: { repliedUser: false },
  });
}

/** 메시지에 경험치를 주고, 레벨이 올랐으면 알리고 레벨 역할을 지급한다. */
async function grantLevelXp(message) {
  const result = lv.grantXp(message.guild.id, message.author.id, message.channel.id);
  if (!result?.leveledUp) return;

  const config = lv.getConfig(message.guild.id);

  // 레벨 역할 지급 (낮은 레벨 역할도 함께 유지)
  const earned = lv.rolesForLevel(message.guild.id, result.level);
  const me = message.guild.members.me;
  const givenNow = [];

  if (earned.length && me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    for (const entry of earned) {
      const role = message.guild.roles.cache.get(entry.role_id);
      if (!role || role.managed) continue;
      if (me.roles.highest.comparePositionTo(role) <= 0) continue;
      if (message.member.roles.cache.has(role.id)) continue;
      const added = await message.member.roles.add(role).then(() => true).catch(() => false);
      if (added && entry.level === result.level) givenNow.push(role);
    }
  }

  const channel = config.announce_channel
    ? message.guild.channels.cache.get(config.announce_channel)
    : message.channel;
  if (!channel?.isTextBased()) return;

  await channel
    .send(
      `${message.author} 님이 **레벨 ${result.level}** 이 되었습니다!` +
        (givenNow.length ? `\n새 역할: ${givenNow.join(', ')}` : ''),
    )
    .catch(() => {});
}
