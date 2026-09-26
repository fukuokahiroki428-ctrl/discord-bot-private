// 제어판 "수동 조종" 탭 — 봇 계정을 사람 계정처럼 직접 쓴다.
//
// 디스코드 앱처럼 서버·채널을 고르고, 메시지를 읽고, 봇 이름으로 쓰고 답장하고
// 반응하고 고치고 지운다. 실제 동작은 /봇으로 명령어와 같은 features/puppet.js 를 쓴다.
//
// 제어판은 이 PC 안(127.0.0.1)에서 열쇠말이 있어야만 열리므로, 여기까지 온 사람은
// 봇 주인이다. 그래서 봇 관리자 확인은 따로 하지 않는다.
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const puppet = require('./puppet');
const keeper = require('./voice-keeper');
const { getVoiceConnection } = require('../voice');
const { nameOf } = require('../names');

const PAGE_SIZE = 50;
// 디스코드가 봇에게 허용하는 파일 크기 (부스트 없는 서버 기준)
const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** puppet.js 는 누가 시켰는지 로그에 남기려고 interaction 을 받는다. 제어판은 이것으로 대신한다. */
function actor(client) {
  return { client, user: { username: '제어판' } };
}

function guildOf(client, guildId) {
  const guild = client.guilds.cache.get(String(guildId));
  if (!guild) throw new Error('그런 서버가 없습니다.');
  return guild;
}

async function channelOf(client, channelId) {
  const channel = await client.channels.fetch(String(channelId)).catch(() => null);
  if (!channel?.isTextBased()) throw new Error('그 채널을 열 수 없습니다. 봇이 볼 수 없는 채널일 수 있습니다.');
  return channel;
}

async function messageOf(client, channelId, messageId) {
  const channel = await channelOf(client, channelId);
  const message = await channel.messages.fetch(String(messageId)).catch(() => null);
  if (!message) throw new Error('메시지를 찾을 수 없습니다. 그새 지워졌을 수 있습니다.');
  return message;
}

/** 디스코드 오류 번호를 알아볼 수 있는 말로 */
function explain(err) {
  const known = {
    50001: '봇이 그 채널에 들어갈 수 없습니다.',
    50013: '봇에게 그 일을 할 권한이 없습니다.',
    50007: '상대가 DM 을 막아뒀거나, 봇과 같은 서버에 없습니다.',
    50035: '내용이 디스코드 규칙에 맞지 않습니다 (너무 길거나 비었습니다).',
    40005: '파일이 너무 큽니다.',
    10008: '메시지가 이미 지워졌습니다.',
  };
  return new Error(known[err?.code] ?? err?.message ?? String(err));
}

async function run(fn) {
  try {
    return await fn();
  } catch (err) {
    throw explain(err);
  }
}

/** puppet 이 돌려주는 "... [바로가기](주소)" 에서 주소 부분을 뗀다 */
function plain(text) {
  return String(text).replace(/\s*\[바로가기\]\([^)]*\)/g, '').replace(/<[@#]!?&?(\d+)>/g, '');
}

// ── 목록 ───────────────────────────────────────────────────

// 포럼은 글(스레드) 단위로만 읽고 쓸 수 있어 목록에서 빼고, 열린 글은 스레드로 보여준다
const TEXT_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

/** 서버 하나의 채널 목록. 분류(카테고리) 순서대로, 봇이 볼 수 있는 것만. */
function channels(client, guildId) {
  const guild = guildOf(client, guildId);
  const me = guild.members.me;
  const can = (c, flag) => Boolean(c.permissionsFor(me)?.has(flag));

  const visible = [...guild.channels.cache.values()].filter((c) => can(c, PermissionFlagsBits.ViewChannel));
  const sortKey = (c) => [c.parent?.rawPosition ?? -1, c.isVoiceBased() ? 1 : 0, c.rawPosition];
  const cmp = (a, b) => {
    const [x, y] = [sortKey(a), sortKey(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  };

  const rows = visible
    .filter((c) => TEXT_TYPES.has(c.type) || c.isVoiceBased())
    .sort(cmp)
    .map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.isVoiceBased() ? 'voice' : 'text',
      category: c.parent?.name ?? '',
      canSend: can(c, PermissionFlagsBits.SendMessages),
      canJoin: c.isVoiceBased() ? can(c, PermissionFlagsBits.Connect) : false,
      // 음성 채널에 지금 누가 있는지 (사람 계정 화면처럼)
      people: c.isVoiceBased()
        ? [...c.members.values()].slice(0, 25).map((m) => ({
            id: m.id,
            name: m.displayName,
            avatar: m.displayAvatarURL({ size: 32 }),
            mute: Boolean(m.voice.mute),
            deaf: Boolean(m.voice.deaf),
          }))
        : undefined,
    }));

  // 열려 있는 스레드 (캐시에 있는 것만)
  const threads = [...guild.channels.cache.values()]
    .filter((c) => c.isThread() && !c.archived && can(c, PermissionFlagsBits.ViewChannel))
    .slice(0, 50)
    .map((t) => ({ id: t.id, name: t.name, kind: 'thread', category: `스레드 · #${t.parent?.name ?? ''}`, canSend: true }));

  const conn = getVoiceConnection(guild.id);
  const voiceId = conn?.joinConfig?.channelId ?? null;
  const stay = keeper.get(guild.id);

  return {
    guild: { id: guild.id, name: guild.name, icon: guild.iconURL({ size: 64 }) },
    // 반응·글에 쓸 서버 이모지 (이모지 고르기 창)
    emojis: [...guild.emojis.cache.values()].slice(0, 150).map((e) => ({
      id: e.id,
      name: e.name,
      animated: Boolean(e.animated),
      url: e.imageURL({ size: 48 }),
    })),
    channels: [...rows, ...threads],
    voice: voiceId ? { id: voiceId, name: guild.channels.cache.get(voiceId)?.name ?? '?' } : null,
    stay: stay ? { id: stay.channel_id, name: guild.channels.cache.get(stay.channel_id)?.name ?? '?' } : null,
  };
}

/** 왼쪽 서버 아이콘 줄 */
function guilds(client) {
  return {
    me: {
      id: client.user.id,
      name: nameOf(client.user),
      avatar: client.user.displayAvatarURL({ size: 64 }),
      status: client.user.presence?.status ?? 'online',
    },
    guilds: [...client.guilds.cache.values()]
      .sort((a, b) => (a.joinedTimestamp ?? 0) - (b.joinedTimestamp ?? 0))
      .map((g) => ({ id: g.id, name: g.name, icon: g.iconURL({ size: 64 }) })),
  };
}

/**
 * 오른쪽 멤버 목록. 디스코드처럼 따로 표시되는 역할별로 묶는다.
 * 접속 상태는 특별 권한(Presence)이 있어야 알 수 있어 나누지 않는다.
 */
function members(client, guildId) {
  const guild = guildOf(client, guildId);
  const list = [...guild.members.cache.values()].slice(0, 400);
  const groups = new Map();
  for (const m of list) {
    const role = m.roles.hoist;
    const key = role ? role.id : '';
    if (!groups.has(key)) groups.set(key, { name: role ? role.name : '멤버', position: role ? role.position : -1, members: [] });
    groups.get(key).members.push({
      id: m.id,
      name: m.displayName,
      tag: m.user.username,
      avatar: m.displayAvatarURL({ size: 64 }),
      color: m.displayHexColor !== '#000000' ? m.displayHexColor : null,
      bot: m.user.bot,
    });
  }
  const out = [...groups.values()].sort((a, b) => b.position - a.position);
  for (const g of out) g.members.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return { total: guild.memberCount, shown: list.length, groups: out };
}

/** 메시지 한 개를 화면에 그릴 수 있는 모양으로. 멘션은 이름으로 바꿔 준다. */
function shape(client, message) {
  const guild = message.guild;
  const userName = (id) =>
    guild?.members.cache.get(id)?.displayName ?? client.users.cache.get(id)?.displayName ?? '알 수 없는 사용자';
  const text = String(message.content ?? '')
    .replace(/<@!?(\d+)>/g, (_, id) => `@${userName(id)}`)
    .replace(/<@&(\d+)>/g, (_, id) => `@${guild?.roles.cache.get(id)?.name ?? '역할'}`)
    .replace(/<#(\d+)>/g, (_, id) => `#${client.channels.cache.get(id)?.name ?? '채널'}`);

  return {
    id: message.id,
    channelId: message.channelId,
    author: message.member?.displayName ?? nameOf(message.author),
    // 이름 색 (가장 높은 색 있는 역할). 없으면 null
    color: message.member && message.member.displayHexColor !== '#000000' ? message.member.displayHexColor : null,
    // 들어옴·고정 알림 같은 시스템 메시지
    system: message.system,
    authorId: message.author.id,
    avatar: message.author.displayAvatarURL({ size: 64 }),
    bot: message.author.bot,
    mine: message.author.id === client.user.id,
    at: message.createdTimestamp,
    edited: Boolean(message.editedTimestamp),
    pinned: message.pinned,
    text,
    raw: String(message.content ?? ''),
    // 디스코드 화면이 원래 글(raw)의 <@ID> 를 이름 딱지로 그릴 수 있게 이름을 같이 준다
    names: {
      users: Object.fromEntries(
        [...message.mentions.users.values()].map((u) => [u.id, guild?.members.cache.get(u.id)?.displayName ?? nameOf(u)]),
      ),
      roles: Object.fromEntries(
        [...message.mentions.roles.values()].map((r) => [r.id, { name: r.name, color: r.hexColor !== '#000000' ? r.hexColor : null }]),
      ),
      channels: Object.fromEntries([...message.mentions.channels.values()].map((c) => [c.id, c.name ?? 'DM'])),
    },
    mentionsMe: message.mentions.users.has(client.user.id) || message.mentions.everyone,
    embeds: message.embeds.slice(0, 5).map((e) => ({
      color: e.hexColor ?? null,
      author: e.author?.name ?? '',
      title: e.title ?? '',
      url: e.url ?? '',
      description: String(e.description ?? '').slice(0, 1500),
      fields: e.fields.slice(0, 10).map((f) => ({ name: f.name, value: String(f.value).slice(0, 300), inline: f.inline })),
      image: e.image?.url ?? e.thumbnail?.url ?? null,
      footer: e.footer?.text ?? '',
    })),
    files: [...message.attachments.values()].map((a) => ({
      name: a.name,
      url: a.url,
      image: /^image\//.test(a.contentType ?? '') || /\.(png|jpe?g|gif|webp)$/i.test(a.name),
    })),
    stickers: [...message.stickers.values()].map((s) => s.name),
    reactions: [...message.reactions.cache.values()].map((r) => ({
      emoji: r.emoji.id ? `:${r.emoji.name}:` : r.emoji.name,
      key: r.emoji.id ?? r.emoji.name,
      image: r.emoji.id ? r.emoji.imageURL({ size: 32 }) : null,
      count: r.count,
      me: r.me,
    })),
    reply: message.reference?.messageId
      ? (() => {
          const ref = message.channel.messages.cache.get(message.reference.messageId);
          return ref
            ? { author: ref.member?.displayName ?? nameOf(ref.author), text: String(ref.content ?? '').slice(0, 80) }
            : { author: '', text: '(원래 메시지)' };
        })()
      : null,
    thread: message.hasThread ? { id: message.thread?.id, name: message.thread?.name } : null,
  };
}

/** 채널의 최근 메시지. before 를 주면 그보다 앞의 것 (위로 더 불러오기). */
async function messages(client, channelId, before) {
  const channel = await channelOf(client, channelId);
  const list = await run(() =>
    channel.messages.fetch({ limit: PAGE_SIZE, ...(before ? { before: String(before) } : {}) }),
  );
  const perms = channel.permissionsFor?.(client.user);
  return {
    channel: {
      id: channel.id,
      name: channel.name ?? (channel.recipient ? `${nameOf(channel.recipient)} (DM)` : 'DM'),
      topic: channel.topic ?? '',
      dm: channel.type === ChannelType.DM,
      canSend: perms ? perms.has(PermissionFlagsBits.SendMessages) : true,
      canManage: perms ? perms.has(PermissionFlagsBits.ManageMessages) : false,
    },
    messages: [...list.values()].reverse().map((m) => shape(client, m)),
    more: list.size === PAGE_SIZE,
  };
}

/** DM 상대를 찾는다. ID 또는 (고른 서버 안의) 이름 일부. */
async function findUsers(client, { query, guildId }) {
  const q = String(query ?? '').trim();
  if (!q) return { users: [] };
  if (/^\d{17,20}$/.test(q)) {
    const user = await client.users.fetch(q).catch(() => null);
    return { users: user ? [{ id: user.id, name: nameOf(user), tag: user.username, avatar: user.displayAvatarURL({ size: 32 }), bot: user.bot }] : [] };
  }
  const guild = guildId ? client.guilds.cache.get(String(guildId)) : null;
  if (!guild) throw new Error('이름으로 찾으려면 서버를 먼저 고르세요. (사용자 ID 는 서버 없이도 됩니다)');
  const found = await run(() => guild.members.search({ query: q, limit: 15 }));
  return {
    users: [...found.values()].map((m) => ({
      id: m.id,
      name: m.displayName,
      tag: m.user.username,
      avatar: m.displayAvatarURL({ size: 32 }),
      bot: m.user.bot,
    })),
  };
}

/** DM 방을 열어 채널 ID 를 준다. 그다음부터는 보통 채널처럼 읽고 쓴다. */
async function openDm(client, { userId }) {
  const user = await client.users.fetch(String(userId)).catch(() => null);
  if (!user) throw new Error('그런 사용자가 없습니다.');
  if (user.bot) throw new Error('봇에게는 DM 을 보낼 수 없습니다.');
  const dm = await run(() => user.createDM());
  return { channelId: dm.id, name: nameOf(user) };
}

// ── 동작 ───────────────────────────────────────────────────

/** 브라우저가 base64 로 보낸 파일들을 discord.js 가 받는 모양으로 */
function decodeFiles(list) {
  if (!Array.isArray(list) || !list.length) return undefined;
  if (list.length > 10) throw new Error('파일은 한 번에 10개까지입니다.');
  return list.map((f) => {
    const data = Buffer.from(String(f.data ?? ''), 'base64');
    if (data.length > MAX_FILE_BYTES) throw new Error(`${f.name} 이(가) 10MB 를 넘습니다.`);
    return { attachment: data, name: String(f.name ?? 'file').slice(0, 100) };
  });
}

async function act(client, body) {
  const who = actor(client);
  const content = String(body.content ?? '');

  switch (body.action) {
    case 'send': {
      const channel = await channelOf(client, body.channelId);
      const replyTo = body.replyTo ? await messageOf(client, body.channelId, body.replyTo) : null;
      const files = decodeFiles(body.files);
      // DM 은 puppet.send 로 보내도 된다 (채널만 DM 일 뿐)
      await run(() => puppet.send(who, channel, { content, files, replyTo, allowAll: Boolean(body.allowAll) }));
      return { done: '보냈습니다.' };
    }
    case 'typing': {
      const channel = await channelOf(client, body.channelId);
      await run(() => channel.sendTyping());
      return { done: '입력 중...' };
    }
    case 'react':
    case 'unreact': {
      const message = await messageOf(client, body.channelId, body.messageId);
      return { done: plain(await run(() => puppet.react(who, message, body.emoji, body.action === 'unreact'))) };
    }
    case 'edit': {
      const message = await messageOf(client, body.channelId, body.messageId);
      return { done: plain(await run(() => puppet.edit(who, message, content))) };
    }
    case 'delete': {
      const message = await messageOf(client, body.channelId, body.messageId);
      return { done: plain(await run(() => puppet.remove(who, message))) };
    }
    case 'pin': {
      const message = await messageOf(client, body.channelId, body.messageId);
      return { done: plain(await run(() => puppet.togglePin(who, message))) };
    }
    case 'thread': {
      const message = await messageOf(client, body.channelId, body.messageId);
      await run(() => puppet.thread(who, message, content));
      return { done: '스레드를 만들었습니다.' };
    }
    case 'forward': {
      const message = await messageOf(client, body.channelId, body.messageId);
      const target = await channelOf(client, body.targetId);
      await run(() => puppet.forward(who, message, target));
      return { done: `#${target.name ?? 'DM'} 에 전달했습니다.` };
    }
    case 'voiceJoin':
      return voiceJoin(client, body);
    case 'voiceLeave':
      return voiceLeave(client, body);
    default:
      throw new Error('모르는 동작입니다.');
  }
}

/**
 * 음성 채널에 들어간다. 대기 상주로 들어가므로 끊겨도 다시 붙고,
 * 음악·읽어주기도 이 채널을 알아서 쓴다 (voice-keeper.js).
 */
async function voiceJoin(client, { guildId, channelId }) {
  const guild = guildOf(client, guildId);
  const channel = guild.channels.cache.get(String(channelId));
  if (!channel?.isVoiceBased()) throw new Error('음성 채널이 아닙니다.');
  if (keeper.busy(guild.id)) {
    throw new Error('지금 음악·읽어주기·통화가 음성 연결을 쓰고 있습니다. 끝난 뒤에 옮기세요.');
  }
  // 다른 채널에 붙어 있으면 먼저 떼야 새 채널로 옮겨 간다
  const conn = getVoiceConnection(guild.id);
  if (conn && conn.joinConfig.channelId !== channel.id) conn.destroy();

  keeper.enable(guild.id, channel.id, client.user.id);
  const r = await keeper.connect(client, guild.id, channel.id);
  if (!r.ok) {
    keeper.disable(guild.id);
    throw new Error(`들어가지 못했습니다 — ${r.reason}`);
  }
  console.log(`[봇으로] 제어판 — 음성 ${channel.name} 에 들어감 (대기 상주)`);
  return { done: `🔊 ${channel.name} 에 들어갔습니다. 나가기 전까지 머무릅니다 (대기 상주).` };
}

function voiceLeave(client, { guildId }) {
  const guild = guildOf(client, guildId);
  if (keeper.busy(guild.id)) {
    throw new Error('지금 음악·읽어주기·통화가 음성 연결을 쓰고 있습니다. 음악은 음악 탭에서 정지하고, 통화는 통화 화면에서 끊으세요.');
  }
  const wasStay = keeper.disable(guild.id);
  const conn = getVoiceConnection(guild.id);
  conn?.destroy();
  if (!wasStay && !conn) return { done: '음성 채널에 들어가 있지 않습니다.' };
  console.log(`[봇으로] 제어판 — ${guild.name} 음성에서 나감`);
  return { done: '음성 채널에서 나왔습니다. (대기 상주도 껐습니다)' };
}

module.exports = { guilds, members, channels, messages, findUsers, openDm, act, MAX_FILE_BYTES };
