// 봇 계정을 사람 계정처럼 직접 조종한다.
//
// 봇 이름으로 보내기·답장·반응·수정·삭제·고정·전달·스레드·DM 을 한다.
// 봇 이름으로 무엇이든 할 수 있으므로 봇 관리자(bot-admins.json, 또는 봇 주인)만 쓴다.
// 서버 관리자는 안 된다 — 봇은 여러 서버에 들어가 있고, 한 서버의 관리자가
// 봇 이름을 빌려 다른 서버에서 말하게 두면 안 되기 때문이다.
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const botadmin = require('./botadmin');

const PREFIX = 'puppet';

// 메시지 링크: https://discord.com/channels/서버/채널/메시지 (ptb·canary·discordapp 도)
const LINK = /discord(?:app)?\.com\/channels\/(?:\d+|@me)\/(\d+)\/(\d+)/;
const SNOWFLAKE = /^\d{17,20}$/;

// 보낼 수 있는 채널 종류 (일반·공지·스레드·음성 채널의 채팅)
const SENDABLE = [
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
  ChannelType.AnnouncementThread,
  ChannelType.GuildVoice,
  ChannelType.GuildStageVoice,
];

/** 멘션은 사람만 울린다. @everyone·역할은 따로 허용했을 때만. */
function mentions(allowAll) {
  return allowAll ? { parse: ['everyone', 'roles', 'users'] } : { parse: ['users'] };
}

/** 봇 관리자가 아니면 거절하고 true 를 돌려준다. */
async function deny(interaction) {
  if (await botadmin.isAllowed(interaction.client, interaction.user.id)) return false;
  const payload = {
    content: '봇 관리자만 쓸 수 있습니다. [봇 관리] 메뉴 B번에서 등록할 수 있습니다.',
    flags: MessageFlags.Ephemeral,
  };
  if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
  else await interaction.reply(payload);
  return true;
}

/** 메시지 링크나 ID 로 메시지를 찾는다. ID 만 주면 지금 채널에서 찾는다. */
async function fetchMessage(client, ref, fallbackChannel) {
  const text = String(ref ?? '').trim();
  let channelId;
  let messageId;

  const link = LINK.exec(text);
  if (link) [, channelId, messageId] = link;
  else if (SNOWFLAKE.test(text)) [channelId, messageId] = [fallbackChannel?.id, text];
  else throw new Error('메시지 링크가 아닙니다. 메시지 우클릭 → "메시지 링크 복사" 로 가져오세요.');

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased()) throw new Error('그 채널을 찾을 수 없습니다. 봇이 들어갈 수 없는 곳일 수 있습니다.');
  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (!message) throw new Error('메시지를 찾을 수 없습니다. 지워졌거나 봇이 볼 수 없는 채널입니다.');
  return message;
}

/**
 * 반응용 이모지를 풀어낸다.
 * 유니코드(😀), 서버 이모지 그대로(<:이름:ID>), 이름만(:이름: 또는 이름) 모두 받는다.
 */
function resolveEmoji(client, guild, input) {
  const text = String(input ?? '').trim();
  const custom = /<a?:\w+:(\d+)>/.exec(text);
  if (custom) return custom[1];
  const name = text.replace(/^:|:$/g, '');
  const found =
    guild?.emojis.cache.find((e) => e.name === name) ?? client.emojis.cache.find((e) => e.name === name);
  if (found) return found.id;
  return text;
}

function clip(text, n = 80) {
  const one = String(text ?? '').replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n)}…` : one;
}

function record(interaction, what) {
  console.log(`[봇으로] ${interaction.user.username} — ${what}`);
}

// ── 동작들 ──────────────────────────────────────────────────
// 모두 성공하면 사용자에게 보여줄 한 줄을 돌려주고, 실패하면 오류를 던진다.

async function send(interaction, channel, { content, files, replyTo, allowAll }) {
  if (!content && !files?.length) throw new Error('보낼 내용이나 파일이 없습니다.');
  const sent = await channel.send({
    content: content || undefined,
    files,
    allowedMentions: { ...mentions(allowAll), repliedUser: true },
    ...(replyTo ? { reply: { messageReference: replyTo.id, failIfNotExists: false } } : {}),
  });
  record(interaction, `${channel.name ?? 'DM'} 에 보냄: ${clip(content)}`);
  return `보냈습니다. [바로가기](${sent.url})`;
}

async function reply(interaction, message, content, allowAll) {
  return send(interaction, message.channel, { content, replyTo: message, allowAll });
}

async function dm(interaction, user, content, files) {
  if (user.bot) throw new Error('봇에게는 DM 을 보낼 수 없습니다.');
  try {
    const sent = await user.send({ content: content || undefined, files });
    record(interaction, `${user.username} 에게 DM: ${clip(content)}`);
    return `${user} 님에게 DM 을 보냈습니다. [바로가기](${sent.url})`;
  } catch (err) {
    // 50007: 상대가 DM 을 막았거나 봇과 겹치는 서버가 없다
    if (err.code === 50007) throw new Error(`${user} 님이 DM 을 막아뒀거나, 봇과 같은 서버에 없습니다.`);
    throw err;
  }
}

async function react(interaction, message, emojiInput, remove) {
  const emoji = resolveEmoji(interaction.client, message.guild, emojiInput);
  if (remove) {
    const found = message.reactions.cache.find(
      (r) => r.emoji.id === emoji || r.emoji.name === emoji || r.emoji.toString() === emojiInput,
    );
    if (!found) throw new Error('봇이 그 반응을 달지 않았습니다.');
    await found.users.remove(interaction.client.user.id);
    record(interaction, `반응 취소 ${emojiInput}`);
    return `반응 ${found.emoji} 을 뺐습니다.`;
  }
  try {
    const r = await message.react(emoji);
    record(interaction, `반응 ${emojiInput}`);
    return `반응 ${r.emoji} 을 달았습니다.`;
  } catch (err) {
    // 10014: 모르는 이모지 (오타이거나 봇이 없는 서버의 이모지)
    if (err.code === 10014) throw new Error('그 이모지를 찾을 수 없습니다. 봇이 들어가 있는 서버의 이모지만 쓸 수 있습니다.');
    throw err;
  }
}

async function edit(interaction, message, content) {
  if (message.author.id !== interaction.client.user.id) {
    throw new Error('봇이 쓴 메시지만 고칠 수 있습니다. (디스코드는 남의 메시지 수정을 허용하지 않습니다)');
  }
  if (!content) throw new Error('새 내용이 비어 있습니다.');
  await message.edit({ content, allowedMentions: mentions(false) });
  record(interaction, `수정: ${clip(content)}`);
  return `고쳤습니다. [바로가기](${message.url})`;
}

async function remove(interaction, message) {
  const mine = message.author.id === interaction.client.user.id;
  if (!mine && !message.channel.permissionsFor?.(interaction.client.user)?.has(PermissionFlagsBits.ManageMessages)) {
    throw new Error('남의 메시지를 지우려면 봇에게 메시지 관리 권한이 있어야 합니다.');
  }
  await message.delete();
  record(interaction, `삭제: ${message.author.username} — ${clip(message.content)}`);
  return '지웠습니다.';
}

async function togglePin(interaction, message) {
  if (message.pinned) {
    await message.unpin();
    record(interaction, '고정 해제');
    return `고정을 풀었습니다. [바로가기](${message.url})`;
  }
  await message.pin();
  record(interaction, '고정');
  return `고정했습니다. [바로가기](${message.url})`;
}

async function forward(interaction, message, channel) {
  const sent = await message.forward(channel);
  record(interaction, `전달 → ${channel.name}`);
  return `${channel} 에 전달했습니다. [바로가기](${sent.url})`;
}

async function thread(interaction, message, name) {
  const created = await message.startThread({ name: (name || clip(message.content, 90) || '스레드').slice(0, 100) });
  record(interaction, `스레드: ${created.name}`);
  return `스레드 ${created} 를 만들었습니다.`;
}

// ── 우클릭 → 버튼 → 입력창 ─────────────────────────────────
// customId: puppet:<동작>:<채널ID>:<메시지ID>

function id(action, message) {
  return `${PREFIX}:${action}:${message.channelId}:${message.id}`;
}

/** 메시지 우클릭 "봇으로" 를 누르면 나에게만 보이는 버튼 모음 */
function messageMenu(interaction, message) {
  const mine = message.author.id === interaction.client.user.id;
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(id('reply', message)).setLabel('답장').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(id('react', message)).setLabel('반응').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(id('edit', message))
      .setLabel('수정')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!mine),
    new ButtonBuilder().setCustomId(id('delete', message)).setLabel('삭제').setStyle(ButtonStyle.Danger),
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(id('pin', message))
      .setLabel(message.pinned ? '고정 해제' : '고정')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(id('thread', message))
      .setLabel('스레드 만들기')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!message.channel.isTextBased() || message.channel.isThread() || message.hasThread),
    new ButtonBuilder().setCustomId(id('forward', message)).setLabel('다른 채널로 전달').setStyle(ButtonStyle.Secondary),
  );
  return {
    content: `봇으로 무엇을 할까요? — ${message.author.username}: ${clip(message.content, 60) || '(글 없음)'}`,
    components: [row1, row2],
    flags: MessageFlags.Ephemeral,
  };
}

function textModal(customId, title, label, { value, required = true, long = true, max = 2000 } = {}) {
  const input = new TextInputBuilder()
    .setCustomId('text')
    .setLabel(label)
    .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(required)
    .setMaxLength(max);
  if (value) input.setValue(value.slice(0, max));
  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title)
    .addComponents(new ActionRowBuilder().addComponents(input));
}

/** 사람 우클릭 "봇으로 DM" */
function dmModal(user) {
  return textModal(`${PREFIX}:dm:${user.id}`, `${user.username} 님에게 DM`, '보낼 내용');
}

async function messageFromIds(interaction, channelId, messageId) {
  const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
  const message = channel?.isTextBased() ? await channel.messages.fetch(messageId).catch(() => null) : null;
  if (!message) throw new Error('메시지를 찾을 수 없습니다. 그새 지워졌을 수 있습니다.');
  return message;
}

async function handleButton(interaction) {
  if (await deny(interaction)) return;
  const [, action, channelId, messageId] = interaction.customId.split(':');
  const message = await messageFromIds(interaction, channelId, messageId);

  // 입력이 필요한 것은 입력창을 띄운다 (입력창은 응답을 미루기 전에 띄워야 한다)
  if (action === 'reply') {
    return interaction.showModal(textModal(id('reply', message), '봇으로 답장', '답장 내용'));
  }
  if (action === 'react') {
    return interaction.showModal(
      textModal(id('react', message), '봇으로 반응', '이모지 (😀 또는 :서버이모지이름:)', { long: false, max: 100 }),
    );
  }
  if (action === 'edit') {
    return interaction.showModal(
      textModal(id('edit', message), '봇 메시지 수정', '새 내용', { value: message.content }),
    );
  }
  if (action === 'thread') {
    return interaction.showModal(
      textModal(id('thread', message), '스레드 만들기', '스레드 이름 (비우면 메시지 앞부분)', {
        long: false,
        required: false,
        max: 100,
      }),
    );
  }
  if (action === 'forward') {
    const select = new ChannelSelectMenuBuilder()
      .setCustomId(id('forward', message))
      .setPlaceholder('전달할 채널')
      .setChannelTypes(SENDABLE);
    return interaction.update({
      content: '어느 채널로 전달할까요?',
      components: [new ActionRowBuilder().addComponents(select)],
    });
  }

  // 바로 하는 것
  const result =
    action === 'delete' ? await remove(interaction, message)
    : action === 'pin' ? await togglePin(interaction, message)
    : null;
  if (!result) return;
  return interaction.update({ content: result, components: [] });
}

async function handleSelect(interaction) {
  if (await deny(interaction)) return;
  const [, action, channelId, messageId] = interaction.customId.split(':');
  if (action !== 'forward') return;
  const message = await messageFromIds(interaction, channelId, messageId);
  const target = interaction.channels.first();
  const result = await forward(interaction, message, target);
  return interaction.update({ content: result, components: [] });
}

async function handleModal(interaction) {
  if (await deny(interaction)) return;
  const [, action, a, b] = interaction.customId.split(':');
  const text = interaction.fields.getTextInputValue('text').trim();

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let result;
  if (action === 'dm') {
    const user = await interaction.client.users.fetch(a);
    result = await dm(interaction, user, text);
  } else {
    const message = await messageFromIds(interaction, a, b);
    if (action === 'reply') result = await reply(interaction, message, text, false);
    else if (action === 'react') result = await react(interaction, message, text, false);
    else if (action === 'edit') result = await edit(interaction, message, text);
    else if (action === 'thread') result = await thread(interaction, message, text);
  }
  if (result) await interaction.editReply(result);
}

module.exports = {
  PREFIX,
  SENDABLE,
  deny,
  fetchMessage,
  send,
  reply,
  dm,
  react,
  edit,
  remove,
  togglePin,
  forward,
  thread,
  messageMenu,
  dmModal,
  handleButton,
  handleSelect,
  handleModal,
};
