// 음악 재생 화면 (국내 음악봇 — 노래하는하리보·노래봇 같은 모양).
//
//   재생 패널 — 큰 앨범 그림, 곡 제목, 진행 막대, 요청자, 다음 곡, 버튼
//     ⏮ 이전 · ⏯ 멈춤/재생 · ⏭ 건너뛰기 · ⏹ 정지
//     🔀 섞기 · 🔁 반복 · 🔉 볼륨- · 🔊 볼륨+ · 📜 대기열
//   음악 채널 — /음악채널 설정 으로 만든 채널에는 패널이 늘 맨 위에 있고,
//     그 채널에 노래 제목이나 링크를 치면 바로 틀어준다 (친 글은 지워서 채널을 깨끗하게 둔다)
//
// 음악 채널이 없는 서버는 곡이 시작될 때 명령을 친 채널에 패널을 올리고, 이전 패널은 지운다.
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
} = require('discord.js');
const { QueueRepeatMode } = require('discord-player');
const kv = require('./guild-kv');

const PREFIX = 'mui';
const FEATURE = 'musicchannel';
const COLOR = 0xff6b9d;
const REFRESH_MS = 15_000;
const REPEAT_LABEL = { 0: '반복 꺼짐', 1: '🔂 한 곡 반복', 2: '🔁 전체 반복', 3: '♾️ 자동 재생' };

const panels = new Map(); // guildId -> { message, timer }

const music = () => require('./music');

function channelCfg(guildId) {
  return kv.get(guildId, FEATURE, { channelId: null, messageId: null });
}

function isMusicChannel(message) {
  const cfg = channelCfg(message.guild.id);
  return cfg.channelId === message.channel.id;
}

function fmtMs(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function bar(queue) {
  const ts = queue.node.getTimestamp();
  if (!ts || !ts.total.value) return '`🔴 실시간`';
  const len = 18;
  const pos = Math.min(len - 1, Math.floor((ts.current.value / ts.total.value) * len));
  const line = '━'.repeat(pos) + '⬤' + '─'.repeat(len - pos - 1);
  return `\`${fmtMs(ts.current.value)}\` ${line} \`${fmtMs(ts.total.value)}\``;
}

function playingEmbed(queue) {
  const t = queue.currentTrack;
  const next = queue.tracks.toArray();
  const total = next.reduce((a, x) => a + (x.durationMS || 0), 0);
  const volume = queue.options.disableVolume ? 100 : (queue.node.volume ?? 100);
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: queue.node.isPaused() ? '⏸️ 일시정지' : '🎶 지금 재생 중' })
    .setTitle(t.title.slice(0, 256))
    .setURL(/^https?:/.test(t.url) ? t.url : null)
    .setDescription(
      [
        bar(queue),
        '',
        `👤 ${t.author ?? '알 수 없음'}  ·  🙋 ${t.requestedBy ?? '알 수 없음'}`,
      ].join('\n'),
    )
    .addFields(
      {
        name: `📜 다음 곡 (${next.length}곡${total ? ` · ${fmtMs(total)}` : ''})`,
        value: next.length
          ? next.slice(0, 5).map((x, i) => `\`${i + 1}.\` ${x.title.slice(0, 60)} \`${x.duration}\``).join('\n') +
            (next.length > 5 ? `\n… 외 ${next.length - 5}곡` : '')
          : '없음 — 채팅에 곡을 더 신청해보세요',
      },
      { name: '🔁 반복', value: REPEAT_LABEL[queue.repeatMode] ?? '반복 꺼짐', inline: true },
      { name: '🔊 볼륨', value: `${volume}%${queue.options.disableVolume ? ' (원본 음질)' : ''}`, inline: true },
      { name: '🔈 채널', value: queue.channel ? `${queue.channel}` : '-', inline: true },
    )
    .setFooter({ text: '버튼은 봇과 같은 음성 채널에 있는 사람만 누를 수 있습니다' });
  if (t.thumbnail && /^https?:/.test(t.thumbnail)) embed.setImage(t.thumbnail);
  return embed;
}

function idleEmbed(guild) {
  return new EmbedBuilder()
    .setColor(0x2b2d31)
    .setAuthor({ name: '🎵 음악 채널' })
    .setTitle('지금은 재생 중인 곡이 없습니다')
    .setDescription(
      [
        '**이 채널에 노래 제목이나 링크를 입력하세요.**',
        '',
        '`아이유 좋은날` 처럼 제목만 쳐도 유튜브에서 찾아 바로 틉니다.',
        '유튜브 링크 · 재생목록 링크 · 사운드클라우드도 됩니다.',
        '',
        '먼저 음성 채널에 들어가 있어야 합니다.',
      ].join('\n'),
    )
    .setThumbnail(guild.iconURL({ size: 256 }) ?? null)
    .setFooter({ text: `${guild.name} · /검색 으로 골라서 틀 수도 있습니다` });
}

function buttons(queue) {
  const idle = !queue?.currentTrack;
  const b = (id, emoji, style = ButtonStyle.Secondary, disabled = idle) =>
    new ButtonBuilder().setCustomId(`${PREFIX}:${id}`).setEmoji(emoji).setStyle(style).setDisabled(disabled);
  const paused = queue?.node.isPaused();
  return [
    new ActionRowBuilder().addComponents(
      b('prev', '⏮️', ButtonStyle.Secondary, idle || !queue.history.previousTrack),
      b('pause', paused ? '▶️' : '⏸️', ButtonStyle.Primary),
      b('skip', '⏭️'),
      b('stop', '⏹️', ButtonStyle.Danger),
    ),
    new ActionRowBuilder().addComponents(
      b('shuffle', '🔀', ButtonStyle.Secondary, idle || (queue?.tracks.size ?? 0) < 2),
      b('repeat', queue?.repeatMode ? '🔁' : '➡️', queue?.repeatMode ? ButtonStyle.Success : ButtonStyle.Secondary),
      b('voldown', '🔉'),
      b('volup', '🔊'),
      b('queue', '📜'),
    ),
  ];
}

function view(queue, guild) {
  return queue?.currentTrack
    ? { content: '', embeds: [playingEmbed(queue)], components: buttons(queue) }
    : { content: '', embeds: [idleEmbed(guild)], components: buttons(null) };
}

// ── 패널 올리기 · 고치기 ─────────────────────────────────────

async function musicChannelMessage(guild) {
  const cfg = channelCfg(guild.id);
  if (!cfg.channelId) return null;
  const channel = guild.channels.cache.get(cfg.channelId);
  if (!channel?.isTextBased()) return null;
  let msg = cfg.messageId ? await channel.messages.fetch(cfg.messageId).catch(() => null) : null;
  if (!msg) {
    msg = await channel.send(view(music().getQueue(guild.id), guild)).catch(() => null);
    if (msg) kv.set(guild.id, FEATURE, { messageId: msg.id }, { channelId: null, messageId: null });
  }
  return msg;
}

function arm(guildId) {
  const p = panels.get(guildId);
  if (!p || p.timer) return;
  p.timer = setInterval(() => refresh(guildId).catch(() => {}), REFRESH_MS);
  p.timer.unref?.();
}

function disarm(guildId) {
  const p = panels.get(guildId);
  if (p?.timer) clearInterval(p.timer);
  if (p) p.timer = null;
}

/** 곡이 시작될 때: 패널을 새로 (음악 채널이면 고정 패널을 고친다) */
async function show(queue) {
  const guild = queue.guild;
  const old = panels.get(guild.id);
  const fixed = await musicChannelMessage(guild);
  if (fixed) {
    await fixed.edit(view(queue, guild)).catch(() => {});
    panels.set(guild.id, { message: fixed, timer: old?.timer ?? null, fixed: true });
  } else {
    const channel = queue.metadata?.channel;
    if (!channel?.isTextBased?.()) return;
    // 지난 패널은 지워서 채팅이 패널로 도배되지 않게 한다
    if (old?.message && !old.fixed) old.message.delete().catch(() => {});
    const message = await channel.send(view(queue, guild)).catch(() => null);
    if (!message) return;
    panels.set(guild.id, { message, timer: old?.timer ?? null, fixed: false });
  }
  arm(guild.id);
}

/** 대기열이 바뀌거나 버튼을 눌렀을 때: 있는 패널만 고친다 */
async function refresh(guildId) {
  const p = panels.get(guildId);
  if (!p?.message) return;
  const queue = music().getQueue(guildId);
  if (!queue?.currentTrack) return;
  await p.message.edit(view(queue, p.message.guild)).catch(() => {});
}

/** 재생이 끝났을 때 */
async function idle(guild, note) {
  disarm(guild.id);
  const p = panels.get(guild.id);
  const fixed = await musicChannelMessage(guild);
  if (fixed) {
    await fixed.edit(view(null, guild)).catch(() => {});
  } else if (p?.message) {
    await p.message
      .edit({
        embeds: [new EmbedBuilder().setColor(0x2b2d31).setDescription(note ?? '⏹️ 재생이 끝났습니다.')],
        components: [],
      })
      .catch(() => {});
  }
  panels.delete(guild.id);
}

// ── 버튼 ─────────────────────────────────────────────────

async function handleButton(interaction) {
  const [, action] = interaction.customId.split(':');
  const queue = music().getQueue(interaction.guild.id);
  const hidden = { flags: MessageFlags.Ephemeral };

  if (action === 'queue') {
    if (!queue?.currentTrack) return interaction.reply({ content: '재생 중인 곡이 없습니다.', ...hidden });
    const list = queue.tracks.toArray();
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(COLOR)
          .setTitle(`📜 대기열 (${list.length}곡)`)
          .setDescription(
            `**▶ ${queue.currentTrack.title}** \`${queue.currentTrack.duration}\`\n\n` +
              (list.length
                ? list.slice(0, 20).map((t, i) => `\`${i + 1}.\` ${t.title.slice(0, 70)} \`${t.duration}\` · ${t.requestedBy ?? ''}`).join('\n') +
                  (list.length > 20 ? `\n… 외 ${list.length - 20}곡` : '')
                : '다음 곡이 없습니다.'),
          ),
      ],
      ...hidden,
    });
  }

  if (!queue?.currentTrack) return interaction.reply({ content: '재생 중인 곡이 없습니다.', ...hidden });
  if (interaction.member.voice?.channelId !== queue.channel?.id) {
    return interaction.reply({ content: `봇과 같은 음성 채널(${queue.channel})에 있어야 누를 수 있습니다.`, ...hidden });
  }

  let note = null;
  switch (action) {
    case 'pause':
      if (queue.node.isPaused()) queue.node.resume();
      else queue.node.pause();
      break;
    case 'skip':
      note = `⏭️ ${interaction.user} 님이 **${queue.currentTrack.title}** 을(를) 건너뛰었습니다.`;
      queue.node.skip();
      break;
    case 'prev':
      if (queue.history.previousTrack) await queue.history.back();
      break;
    case 'stop': {
      const keeper = require('./voice-keeper');
      const stay = keeper.get(interaction.guild.id);
      queue.delete();
      if (stay) keeper.connect(interaction.client, interaction.guild.id, stay.channel_id).catch(() => {});
      await interaction.deferUpdate().catch(() => {});
      return idle(interaction.guild, `⏹️ ${interaction.user} 님이 재생을 멈췄습니다.`);
    }
    case 'shuffle':
      queue.tracks.shuffle();
      break;
    case 'repeat': {
      const order = [QueueRepeatMode.OFF, QueueRepeatMode.TRACK, QueueRepeatMode.QUEUE, QueueRepeatMode.AUTOPLAY];
      queue.setRepeatMode(order[(order.indexOf(queue.repeatMode) + 1) % order.length]);
      break;
    }
    case 'voldown':
    case 'volup': {
      const now = music().volumeOf(interaction.guild.id);
      try {
        await music().changeVolume(interaction.guild.id, now + (action === 'volup' ? 10 : -10));
      } catch (err) {
        return interaction.reply({ content: err.message, ...hidden });
      }
      break;
    }
    default:
      return interaction.reply({ content: '모르는 버튼입니다.', ...hidden });
  }

  // 건너뛰기는 곧 다음 곡 패널이 새로 뜨므로 지금 것만 고쳐 둔다
  await interaction.update(view(queue, interaction.guild)).catch(() => {});
  if (note && !panels.get(interaction.guild.id)?.fixed) {
    interaction.channel?.send({ content: note, allowedMentions: { parse: [] } }).then((m) => setTimeout(() => m.delete().catch(() => {}), 8000)).catch(() => {});
  }
}

// ── /검색 결과 고르기 ───────────────────────────────────────

function searchMenu(results) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${PREFIX}:pick`)
      .setPlaceholder('틀 곡을 고르세요')
      .addOptions(
        results.map((r, i) => ({
          label: `${i + 1}. ${r.title}`.slice(0, 100),
          description: `${r.uploader} · ${r.live ? '실시간' : fmtMs(r.seconds * 1000)}`.slice(0, 100),
          value: r.url.slice(0, 100),
        })),
      ),
  );
}

async function handleSelect(interaction) {
  const url = interaction.values[0];
  await interaction.update({ content: '🔎 틀 준비 중...', components: [] });
  try {
    const r = await require('./music-play').request({
      guild: interaction.guild,
      member: interaction.member,
      textChannel: interaction.channel,
      user: interaction.user,
      query: url,
    });
    await interaction.editReply(`✅ 대기열에 넣었습니다: **${r.track.title}**`);
  } catch (err) {
    await interaction.editReply(err.user ? err.message : `실패했습니다: ${err.message}`);
  }
}

// ── 음악 채널에 친 글 ───────────────────────────────────────

const busy = new Set();

/** 음악 채널에 올라온 글이면 신청으로 처리하고 true */
async function onMessage(message) {
  if (!message.guild || message.author.bot || !isMusicChannel(message)) return false;
  const query = message.content.trim();
  const del = () => message.delete().catch(() => {});
  const temp = async (text, ms = 6000) => {
    const m = await message.channel.send({ content: text, allowedMentions: { users: [message.author.id] } }).catch(() => null);
    if (m) setTimeout(() => m.delete().catch(() => {}), ms);
  };
  if (!query) {
    del();
    return true;
  }
  if (busy.has(message.author.id)) {
    del();
    await temp(`${message.author} 앞 신청을 처리하는 중입니다. 잠시만요.`, 4000);
    return true;
  }
  busy.add(message.author.id);
  await message.react('🔎').catch(() => {});
  try {
    const r = await require('./music-play').request({
      guild: message.guild,
      member: message.member,
      textChannel: message.channel,
      user: message.author,
      query,
    });
    await temp(
      r.playlist
        ? `✅ ${message.author} 재생목록 **${r.playlist.title}** 에서 ${r.added}곡을 넣었습니다.`
        : `✅ ${message.author} **${r.track.title}** 을(를) 넣었습니다.`,
    );
    refresh(message.guild.id).catch(() => {});
  } catch (err) {
    await temp(`❌ ${message.author} ${err.user ? err.message : `실패했습니다: ${err.message}`}`, 10_000);
  } finally {
    busy.delete(message.author.id);
    del();
  }
  return true;
}

// ── 음악 채널 만들기 ──────────────────────────────────────

async function setupChannel(guild, channel) {
  let target = channel;
  if (!target) {
    target = await guild.channels.create({
      name: '🎵｜노래-신청',
      type: ChannelType.GuildText,
      topic: '노래 제목이나 유튜브 링크를 치면 바로 틀어줍니다. 먼저 음성 채널에 들어가세요.',
      reason: '음악 채널 만들기',
    });
  }
  const perms = target.permissionsFor(guild.members.me);
  const missing = [
    [PermissionFlagsBits.SendMessages, '메시지 보내기'],
    [PermissionFlagsBits.ManageMessages, '메시지 관리 (신청 글 지우기)'],
    [PermissionFlagsBits.EmbedLinks, '링크 첨부'],
  ].filter(([f]) => !perms?.has(f)).map(([, n]) => n);
  if (missing.length) throw new Error(`봇에게 ${target} 에서 이 권한이 필요합니다: ${missing.join(', ')}`);

  const old = channelCfg(guild.id);
  if (old.channelId && old.messageId) {
    const oc = guild.channels.cache.get(old.channelId);
    oc?.messages?.delete(old.messageId).catch(() => {});
  }
  const msg = await target.send(view(music().getQueue(guild.id), guild));
  kv.set(guild.id, FEATURE, { channelId: target.id, messageId: msg.id }, { channelId: null, messageId: null });
  const p = panels.get(guild.id);
  if (p && !p.fixed) p.message.delete().catch(() => {});
  if (music().getQueue(guild.id)?.currentTrack) {
    panels.set(guild.id, { message: msg, timer: p?.timer ?? null, fixed: true });
    arm(guild.id);
  }
  return target;
}

function removeChannel(guild) {
  const cfg = channelCfg(guild.id);
  if (!cfg.channelId) return false;
  kv.set(guild.id, FEATURE, { channelId: null, messageId: null }, { channelId: null, messageId: null });
  const p = panels.get(guild.id);
  if (p?.fixed) {
    disarm(guild.id);
    panels.delete(guild.id);
  }
  return cfg.channelId;
}

/** 봇이 켜질 때: 음악 채널 패널이 지워졌으면 다시 올린다 */
async function restoreAll(client) {
  let n = 0;
  for (const { guildId, data } of kv.all(FEATURE)) {
    if (!data.channelId) continue;
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    const msg = await musicChannelMessage(guild);
    if (msg) {
      await msg.edit(view(null, guild)).catch(() => {});
      n += 1;
    }
  }
  if (n) console.log(`   음악 채널: ${n}곳 패널 준비`);
}

module.exports = {
  PREFIX,
  show,
  refresh,
  idle,
  handleButton,
  handleSelect,
  onMessage,
  searchMenu,
  setupChannel,
  removeChannel,
  restoreAll,
  channelCfg,
  fmtMs,
};
