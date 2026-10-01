// 음악 화면 다루기 — 시루봇(SiruBOT, MIT)의 player/playerNotifier.ts 와
// interaction-handlers/controller*.ts · queuePagination · filter* · managers/voteSkip.ts 를 옮겨 왔다.
//   https://github.com/mochilabs/SiruBOT  (저작권 표시: assets/siru/LICENSE)
//
//   곡이 시작되면 컨트롤러(재생 화면)를 새로 올리고 지난 것은 지운다.
//   컨트롤러가 이미 채널 맨 아래에 있으면 새로 올리지 않고 고친다.
//   멈춤·대기열 변화 등은 0.3초 모았다가 한 번에 고친다. 재생 중에는 10초마다 진행 막대를 고친다.
//   재생이 끝나면 컨트롤러를 지운다.
// 이 봇에만 있는 "음악 채널"(/음악채널) 은 그대로 둔다 — 그 채널에서는 컨트롤러가 늘 붙어 있다.
const { ChannelType, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { QueueRepeatMode } = require('discord-player');
const kv = require('./guild-kv');
const views = require('./music-views');
const store = require('./music-store');

const PREFIX = views.PREFIX;
const FEATURE = 'musicchannel';
const CH_DEFAULTS = { channelId: null, messageId: null };
const DEBOUNCE_MS = 300;
const REFRESH_MS = 10_000;

const music = () => require('./music');
/** guildId -> { message, fixed, page, selected, debounce, refresh } */
const states = new Map();

function state(guildId) {
  let s = states.get(guildId);
  if (!s) states.set(guildId, (s = { message: null, fixed: false, page: 1, selected: null, debounce: null, refresh: null }));
  return s;
}

function channelCfg(guildId) {
  return kv.get(guildId, FEATURE, CH_DEFAULTS);
}

function payload(queue) {
  return views.V2(views.controllerView(queue, state(queue.guild.id), queue.guild.client));
}

// ── 음악 채널 고정 패널 ────────────────────────────────────
async function fixedMessage(guild, view) {
  const cfg = channelCfg(guild.id);
  if (!cfg.channelId) return null;
  const channel = guild.channels.cache.get(cfg.channelId);
  if (!channel?.isTextBased()) return null;
  let msg = cfg.messageId ? await channel.messages.fetch(cfg.messageId).catch(() => null) : null;
  // 예전 판(임베드) 패널은 새 화면으로 고칠 수 없어 지우고 새로 올린다
  if (msg && !msg.flags.has(MessageFlags.IsComponentsV2)) {
    await msg.delete().catch(() => {});
    msg = null;
  }
  if (msg && view) {
    const ok = await msg.edit(view).then(() => true).catch(() => false);
    if (ok) return msg;
    await msg.delete().catch(() => {});
    msg = null;
  }
  if (!msg) {
    msg = await channel.send(view ?? views.V2(views.idleView(guild))).catch((err) => {
      console.warn(`[음악] 음악 채널 패널을 못 올렸습니다: ${err.message}`);
      return null;
    });
    if (msg) kv.set(guild.id, FEATURE, { messageId: msg.id }, CH_DEFAULTS);
  }
  return msg;
}

// ── 컨트롤러 (playerNotifier.ts) ─────────────────────────────
function clearTimers(s) {
  clearTimeout(s.debounce);
  clearInterval(s.refresh);
  s.debounce = null;
  s.refresh = null;
}

async function deleteController(guildId) {
  const s = state(guildId);
  clearTimers(s);
  const msg = s.message;
  s.message = null;
  if (msg && !s.fixed) await msg.delete().catch(() => {});
}

function armRefresh(queue) {
  const s = state(queue.guild.id);
  if (s.refresh) return;
  s.refresh = setInterval(() => {
    const q = music().getQueue(queue.guild.id);
    if (!q?.currentTrack || q.node.isPaused()) return;
    update(queue.guild.id);
  }, REFRESH_MS);
  s.refresh.unref?.();
}

/** 곡이 시작될 때 (onTrackStart) */
async function onTrackStart(queue) {
  const guild = queue.guild;
  const s = state(guild.id);
  s.page = 1;
  s.selected = null;

  // 음악 채널이 있으면 그 채널의 고정 패널을 고친다
  if (channelCfg(guild.id).channelId) {
    const msg = await fixedMessage(guild, payload(queue));
    if (msg) {
      s.message = msg;
      s.fixed = true;
      armRefresh(queue);
      return;
    }
  }
  s.fixed = false;
  if (!store.settings(guild.id).controller) return;

  const channel = queue.metadata?.channel;
  if (!channel?.isSendable?.()) return;
  // 컨트롤러가 이미 채널 맨 아래면 새로 올리지 않고 고친다
  if (s.message && s.message.channelId === channel.id && channel.lastMessageId === s.message.id) {
    update(guild.id);
    armRefresh(queue);
    return;
  }
  await deleteController(guild.id);
  const msg = await channel
    .send({ ...payload(queue), flags: MessageFlags.IsComponentsV2 | MessageFlags.SuppressNotifications })
    .catch((err) => {
      console.warn(`[음악] 컨트롤러를 못 올렸습니다: ${err.message}`);
      return null;
    });
  if (!msg) return;
  s.message = msg;
  armRefresh(queue);
}

/** 바뀐 것을 0.3초 모았다가 한 번에 고친다 (updateController) */
function update(guildId) {
  const s = state(guildId);
  clearTimeout(s.debounce);
  s.debounce = setTimeout(async () => {
    s.debounce = null;
    const queue = music().getQueue(guildId);
    if (!s.message || !queue?.currentTrack) return;
    await s.message.edit(payload(queue)).catch((err) => {
      if (err.code === 10008) s.message = null; // 누가 지웠다
    });
  }, DEBOUNCE_MS);
}

/** 재생이 끝나거나 멈췄을 때 (onPlayerDestroy) */
async function onDestroy(guild) {
  const s = state(guild.id);
  clearTimers(s);
  if (s.fixed) {
    await fixedMessage(guild, views.V2(views.idleView(guild)));
    s.message = null;
    return;
  }
  await deleteController(guild.id);
}

/** 지금 컨트롤러를 맨 아래로 다시 올린다 (/음악 현재곡 의 "컨트롤러 다시") */
async function resend(queue, channel) {
  const s = state(queue.guild.id);
  if (s.fixed) return update(queue.guild.id);
  await deleteController(queue.guild.id);
  const msg = await channel.send({ ...payload(queue), flags: MessageFlags.IsComponentsV2 | MessageFlags.SuppressNotifications }).catch(() => null);
  if (msg) {
    s.message = msg;
    armRefresh(queue);
  }
}

// ── 버튼 · 고르기 (controllerButton.ts · controllerSelectMenu.ts …) ────
const DJ_COMMANDS = new Set(['pause', 'resume', 'prev', 'next', 'repeat']);
const DJ_QUEUE_SUBS = new Set(['remove', 'jumpTo']);
const err = (interaction, msg) => interaction.reply(views.V2(views.errorView(msg), { ephemeral: true }));

function sameVoice(interaction, queue) {
  const vc = interaction.member?.voice?.channel;
  return Boolean(vc && (!queue || vc.id === queue.channel?.id));
}

async function handleButton(interaction) {
  const [, command, sub, a, b] = interaction.customId.split(':');
  const queue = music().getQueue(interaction.guild.id);

  if (command === 'qpage') return queuePage(interaction, queue, sub, a);
  if (command === 'vote') return vote(interaction, queue);
  if (command === 'filter') return filterButton(interaction, queue, sub);

  if (!sameVoice(interaction, queue)) return err(interaction, '🔇 봇과 같은 음성 채널에 있어야 사용할 수 있어요.');
  const needsDJ = DJ_COMMANDS.has(command) || (command === 'queue' && DJ_QUEUE_SUBS.has(sub));
  if (needsDJ && !store.isDJOrAlone(interaction.member)) {
    return err(interaction, '🔇 이 버튼은 DJ 역할이 있거나 채널에 혼자 있을 때만 사용 가능해요.');
  }
  if (!queue?.currentTrack) return err(interaction, '❌ 현재 재생 중인 플레이어가 없어요.');
  const s = state(interaction.guild.id);

  switch (command) {
    case 'pause':
      queue.node.pause();
      break;
    case 'resume':
      queue.node.resume();
      break;
    case 'repeat': {
      const mode = { off: QueueRepeatMode.OFF, queue: QueueRepeatMode.QUEUE, track: QueueRepeatMode.TRACK }[sub] ?? QueueRepeatMode.OFF;
      queue.setRepeatMode(mode);
      break;
    }
    case 'prev':
      if (!queue.history.previousTrack) return err(interaction, '❌ 이전에 재생한 곡이 없어요.');
      await queue.history.back();
      s.page = 1;
      break;
    case 'next':
      if (queue.tracks.size === 0 && queue.repeatMode !== QueueRepeatMode.AUTOPLAY) return err(interaction, '❌ 대기열에 곡이 없어요.');
      queue.node.skip();
      s.page = 1;
      break;
    case 'queue': {
      const size = queue.tracks.size;
      const pages = Math.ceil(size / views.QUEUE_PAGE_CHUNK_SIZE);
      if (sub === 'prev') {
        if (s.page <= 1) return err(interaction, '❌ 이미 첫 번째 페이지에요.');
        s.page -= 1;
        s.selected = null;
      } else if (sub === 'next') {
        if (s.page >= pages) return err(interaction, '❌ 이미 마지막 페이지에요.');
        s.page += 1;
        s.selected = null;
      } else if (sub === 'remove' || sub === 'jumpTo') {
        const index = s.selected ?? (s.page - 1) * views.QUEUE_PAGE_CHUNK_SIZE;
        if (index < 0 || index >= size) return err(interaction, sub === 'remove' ? '❌ 제거할 곡이 없어요.' : '❌ 이동할 곡이 없어요.');
        if (sub === 'remove') {
          queue.removeTrack(index);
          const newPages = Math.ceil(queue.tracks.size / views.QUEUE_PAGE_CHUNK_SIZE);
          if (s.page > newPages && newPages > 0) s.page = newPages;
        } else {
          queue.node.skipTo(index);
          s.page = 1;
        }
        s.selected = null;
      } else {
        return err(interaction, '❌ 알 수 없는 큐 명령어입니다.');
      }
      break;
    }
    default:
      return err(interaction, `🛠️ 알 수 없는 버튼 명령어입니다. (${command})`);
  }
  return interaction.update(payload(queue)).catch(() => {});
}

async function handleSelect(interaction) {
  const [, command, sub] = interaction.customId.split(':');
  if (command === 'pick') return pick(interaction);
  const queue = music().getQueue(interaction.guild.id);
  if (command === 'filter') return filterSelect(interaction, queue);
  if (command !== 'queue' || sub !== 'select') return;

  if (!sameVoice(interaction, queue)) return err(interaction, '🔇 봇과 같은 음성 채널에 있어야 사용할 수 있어요.');
  if (!store.isDJOrAlone(interaction.member)) return err(interaction, '🔇 이 버튼은 DJ 역할이 있거나 채널에 혼자 있을 때만 사용 가능해요.');
  if (!queue?.currentTrack) return err(interaction, '❌ 현재 재생 중인 플레이어가 없어요.');
  const index = parseInt(interaction.values[0], 10) - 1;
  if (Number.isNaN(index) || index < 0 || index >= queue.tracks.size) return err(interaction, '❌ 유효하지 않은 트랙 번호에요.');
  state(interaction.guild.id).selected = index;
  return interaction.update(payload(queue)).catch(() => {});
}

// ── /음악 대기열 넘기기 (queuePagination.ts) ──────────────────
async function queuePage(interaction, queue, authorId, page) {
  if (authorId === 'indicator') return interaction.deferUpdate();
  if (interaction.user.id !== authorId) return err(interaction, '❌ 명령어를 실행한 사람만 페이지를 넘길 수 있어요.');
  if (!queue?.currentTrack || queue.tracks.size === 0) return interaction.update(views.V2(views.queueEmpty()));
  return interaction.update(views.V2(views.queueList(queue, Number(page) || 1, authorId)));
}

// ── 필터 (filterSelectMenu.ts · filterButton.ts) ──────────────
async function applyFilters(queue, names) {
  await queue.filters.ffmpeg.setFilters(names);
}

async function filterSelect(interaction, queue) {
  if (!sameVoice(interaction, queue)) return err(interaction, '🔇 봇과 같은 음성 채널에 있어야 사용할 수 있어요.');
  if (!queue?.currentTrack) return err(interaction, '❌ 현재 재생 중인 플레이어가 없어요.');
  await interaction.deferUpdate();
  await applyFilters(queue, interaction.values);
  await interaction.editReply(views.V2(views.filterView(queue.filters.ffmpeg.filters))).catch(() => {});
  update(interaction.guild.id);
}

async function filterButton(interaction, queue, sub) {
  if (sub !== 'reset') return;
  if (!sameVoice(interaction, queue)) return err(interaction, '🔇 봇과 같은 음성 채널에 있어야 사용할 수 있어요.');
  if (!queue?.currentTrack) return err(interaction, '❌ 현재 재생 중인 플레이어가 없어요.');
  await interaction.deferUpdate();
  await applyFilters(queue, []);
  await interaction.editReply(views.V2(views.filterView([]))).catch(() => {});
  update(interaction.guild.id);
}

// ── 투표 건너뛰기 (managers/voteSkip.ts) ──────────────────────
const votes = new Map(); // guildId -> { trackId, users, required, message, timer, track, next }

async function startVoteSkip(interaction, queue) {
  const vc = queue.channel;
  const listeners = vc.members.filter((m) => !m.user.bot);
  const v = {
    trackId: queue.currentTrack.id,
    users: new Set([interaction.user.id]),
    required: Math.ceil(listeners.size / 2),
    track: queue.currentTrack,
    next: queue.tracks.at(0) ?? null,
    message: null,
    timer: null,
  };
  if (v.users.size >= v.required) {
    queue.node.skip();
    return interaction.reply(views.V2(views.trackSkippedByVote(v.track, v.users.size)));
  }
  const old = votes.get(interaction.guild.id);
  if (old) clearTimeout(old.timer);
  votes.set(interaction.guild.id, v);
  const res = await interaction.reply({ ...views.V2(views.voteSkip({ requiredVotes: v.required, voteUsers: v.users, trackToSkip: v.track, nextTrack: v.next })), withResponse: true });
  v.message = res?.resource?.message ?? null;
  armVoteTimer(interaction.guild.id, v);
}

function armVoteTimer(guildId, v) {
  clearTimeout(v.timer);
  v.timer = setTimeout(() => {
    if (votes.get(guildId) !== v) return;
    votes.delete(guildId);
    v.message?.edit(views.V2(views.voteSkipTimeout(v.required, v.users.size))).catch(() => {});
  }, 30_000);
  v.timer.unref?.();
}

async function vote(interaction, queue) {
  const v = votes.get(interaction.guild.id);
  if (!v) return interaction.update(views.V2(views.alreadySkipped())).catch(() => {});
  if (!queue?.currentTrack || queue.currentTrack.id !== v.trackId) {
    votes.delete(interaction.guild.id);
    clearTimeout(v.timer);
    return interaction.update(views.V2(views.alreadySkipped())).catch(() => {});
  }
  if (!sameVoice(interaction, queue)) return err(interaction, '🔇 봇과 같은 음성 채널에 있어야 투표할 수 있어요.');
  if (v.users.has(interaction.user.id)) return err(interaction, '❌ 이미 투표했어요.');
  v.users.add(interaction.user.id);
  if (v.users.size >= v.required) {
    votes.delete(interaction.guild.id);
    clearTimeout(v.timer);
    queue.node.skip();
    return interaction.update(views.V2(views.trackSkippedByVote(v.track, v.users.size))).catch(() => {});
  }
  armVoteTimer(interaction.guild.id, v);
  return interaction.update(views.V2(views.voteSkip({ requiredVotes: v.required, voteUsers: v.users, trackToSkip: v.track, nextTrack: v.next }))).catch(() => {});
}

// ── /검색 결과 고르기 ───────────────────────────────────────
function searchMenu(results) {
  const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
  const fmt = require('./music-format');
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${PREFIX}:pick`)
      .setPlaceholder('재생할 곡을 골라주세요')
      .addOptions(
        results.map((r, i) => ({
          label: `${i + 1}. ${r.title}`.slice(0, 100),
          description: `${r.uploader} · ${r.live ? 'LIVE' : fmt.formatTime(r.seconds)}`.slice(0, 100),
          value: r.url.slice(0, 100),
        })),
      ),
  );
}

async function pick(interaction) {
  await interaction.update(views.V2(views.text('🔎 재생 준비 중이에요...')));
  try {
    const r = await require('./music-play').request({
      guild: interaction.guild,
      member: interaction.member,
      textChannel: interaction.channel,
      user: interaction.user,
      query: interaction.values[0],
    });
    await interaction.editReply(addedView(r));
  } catch (e) {
    await interaction.editReply(views.V2(views.errorView(`❌ ${e.user ? e.message : `실패했어요: ${e.message}`}`)));
  }
}

/**
 * 저장해 둔 곡들(즐겨찾기·플레이리스트)을 신청한다. 한 곡이면 그 곡만, 여러 곡이면 재생목록처럼 한꺼번에.
 * 응답은 이미 미뤄둔(deferReply) 상태여야 한다.
 */
async function playRows(interaction, title, rows) {
  const musicPlay = require('./music-play');
  try {
    const r = await musicPlay.request({
      guild: interaction.guild,
      member: interaction.member,
      textChannel: interaction.channel,
      user: interaction.user,
      query: title,
      prepared: rows.length === 1 ? musicPlay.prepareOne(rows[0]) : musicPlay.prepareList(title, rows),
    });
    return interaction.editReply(addedView(r));
  } catch (e) {
    return interaction.editReply(views.V2(views.errorView(`❌ ${e.user ? e.message : `재생에 실패했어요: ${String(e.message).slice(0, 300)}`}`)));
  }
}

/** 신청 결과 화면 (trackAdded / playlistQueued) */
function addedView(r) {
  if (r.playlist) return views.V2(views.playlistQueued({ title: r.playlist.title, tracks: r.playlist.tracks ?? [] }));
  const queue = music().getQueue(r.track.guild?.id ?? r.guildId);
  const position = queue ? queue.tracks.toArray().findIndex((t) => t.id === r.track.id) + 1 : 0;
  const queued = position > 0;
  const totalDuration = queue ? queue.tracks.toArray().slice(0, Math.max(0, position - 1)).reduce((a, t) => a + (t.durationMS || 0), 0) + (queue.currentTrack?.durationMS || 0) : 0;
  return views.V2(views.trackAdded({ track: r.track, queued, position, totalDuration }));
}

// ── 음악 채널에 친 글 ───────────────────────────────────────
const busy = new Set();

async function onMessage(message) {
  if (!message.guild || message.author.bot) return false;
  if (channelCfg(message.guild.id).channelId !== message.channel.id) return false;
  const query = message.content.trim();
  const del = () => message.delete().catch(() => {});
  const temp = async (view, ms = 6000) => {
    const m = await message.channel.send(view).catch(() => null);
    if (m) setTimeout(() => m.delete().catch(() => {}), ms);
  };
  if (!query) {
    del();
    return true;
  }
  if (busy.has(message.author.id)) {
    del();
    await temp(views.V2(views.errorView(`⏳ <@${message.author.id}> 앞 신청을 처리하는 중이에요.`)), 4000);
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
    r.guildId = message.guild.id;
    await temp(addedView(r));
    update(message.guild.id);
  } catch (e) {
    await temp(views.V2(views.errorView(`❌ <@${message.author.id}> ${e.user ? e.message : `실패했어요: ${e.message}`}`)), 10_000);
  } finally {
    busy.delete(message.author.id);
    del();
  }
  return true;
}

async function setupChannel(guild, channel) {
  let target = channel;
  if (!target) {
    target = await guild.channels.create({
      name: '🎵｜노래-신청',
      type: ChannelType.GuildText,
      topic: '노래 제목이나 유튜브 링크를 치면 바로 틀어줘요. 먼저 음성 채널에 들어가 주세요.',
      reason: '음악 채널 만들기',
    });
  }
  const perms = target.permissionsFor(guild.members.me);
  const missing = [
    [PermissionFlagsBits.SendMessages, '메시지 보내기'],
    [PermissionFlagsBits.ManageMessages, '메시지 관리 (신청 글 지우기)'],
    [PermissionFlagsBits.EmbedLinks, '링크 첨부'],
  ]
    .filter(([fl]) => !perms?.has(fl))
    .map(([, n]) => n);
  if (missing.length) throw new Error(`봇에게 ${target} 에서 이 권한이 필요해요: ${missing.join(', ')}`);

  const old = channelCfg(guild.id);
  if (old.channelId && old.messageId) guild.channels.cache.get(old.channelId)?.messages?.delete(old.messageId).catch(() => {});
  kv.set(guild.id, FEATURE, { channelId: target.id, messageId: null }, CH_DEFAULTS);
  const queue = music().getQueue(guild.id);
  const s = state(guild.id);
  if (!s.fixed) await deleteController(guild.id);
  const msg = await fixedMessage(guild, queue?.currentTrack ? payload(queue) : views.V2(views.idleView(guild)));
  if (queue?.currentTrack && msg) {
    s.message = msg;
    s.fixed = true;
    armRefresh(queue);
  }
  return target;
}

function removeChannel(guild) {
  const cfg = channelCfg(guild.id);
  if (!cfg.channelId) return false;
  kv.set(guild.id, FEATURE, CH_DEFAULTS, CH_DEFAULTS);
  const s = state(guild.id);
  if (s.fixed) {
    clearTimers(s);
    s.message = null;
    s.fixed = false;
  }
  return cfg.channelId;
}

async function restoreAll(client) {
  let n = 0;
  for (const { guildId, data } of kv.all(FEATURE)) {
    if (!data.channelId) continue;
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    if (await fixedMessage(guild, views.V2(views.idleView(guild)))) n += 1;
  }
  if (n) console.log(`   음악 채널: ${n}곳 패널 준비`);
}

// 예전 이름 (다른 파일들이 부르던 것)
const show = onTrackStart;
const refresh = update;
const idle = (guild) => onDestroy(guild);

module.exports = {
  PREFIX,
  onTrackStart,
  update,
  onDestroy,
  resend,
  startVoteSkip,
  addedView,
  playRows,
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
  state,
};
