// 음악 화면들 — 시루봇(SiruBOT, MIT)의 apps/bot/src/modules/audio/view/*.ts 를 옮겨 왔다.
//   https://github.com/mochilabs/SiruBOT  (저작권 표시: assets/siru/LICENSE)
// 디스코드 새 화면 방식(Components V2: 컨테이너·섹션·글·작은 그림·구분선)을 쓴다.
// 이 메시지를 보낼 때는 flags 에 MessageFlags.IsComponentsV2 를 꼭 넣어야 한다 (V2 헬퍼 참고).
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
} = require('discord.js');
const { QueueRepeatMode } = require('discord-player');
const f = require('./music-format');

const PREFIX = 'mui';
const id = (s) => `${PREFIX}:${s}`;
const QUEUE_PAGE_CHUNK_SIZE = 5; // 컨트롤러 안 대기열
const QUEUE_PAGE_SIZE = 10; // /음악 대기열

const FILTER_PRESETS = [
  { name: 'bassboost', label: '베이스부스트', emoji: '🔊', description: '저음을 강하게 부스트해요.' },
  { name: 'nightcore', label: '나이트코어', emoji: '🌙', description: '고속 + 고음으로 재생해요.' },
  { name: 'vaporwave', label: '베이퍼웨이브', emoji: '🌊', description: '저속 + 저음으로 재생해요.' },
  { name: '8D', label: '8D', emoji: '🎧', description: '입체감 있는 사운드로 재생해요.' },
  { name: 'karaoke', label: '노래방', emoji: '🎤', description: '보컬을 제거하고 재생해요.' },
];

const REPEAT_KEY = { [QueueRepeatMode.OFF]: 'off', [QueueRepeatMode.TRACK]: 'track', [QueueRepeatMode.QUEUE]: 'queue', [QueueRepeatMode.AUTOPLAY]: 'autoplay' };
const REPEAT_MODE_NAMES = { off: '끄기', track: '한 곡', queue: '전체 곡', autoplay: '추천곡 자동재생' };
const UPDATED_REPEAT_MODE_NAMES = {
  off: '껐어요.',
  track: '**한 곡** 반복으로 설정했어요',
  queue: '**전체 곡** 반복으로 설정했어요',
  autoplay: '**추천곡 자동재생**으로 설정했어요',
};

/** V2 메시지 보내기 옵션 */
function V2(container, { ephemeral = false, extra = {} } = {}) {
  return {
    components: [container],
    flags: ephemeral ? MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral : MessageFlags.IsComponentsV2,
    allowedMentions: { roles: [], users: [] },
    ...extra,
  };
}

const text = (s) => f.createContainer().addTextDisplayComponents(new TextDisplayBuilder().setContent(s));
const errorView = (msg) => text(msg);

function positionMs(queue) {
  return queue.node.getTimestamp()?.current.value ?? 0;
}

// ── 컨트롤러 (controller.ts) ──────────────────────────────────
function buildTrackDisplay(queue, track) {
  const lines = [];
  if (!track) {
    lines.push('### 재생 중인 음악이 없어요.');
    return lines;
  }
  const paused = queue.node.isPaused();
  lines.push(`-# 🎵 <#${queue.channel?.id}> 에서 ${paused ? '일시 정지' : '재생'} 중`);
  const url = /^https?:/.test(track.url) ? track.url : null;
  const title = f.removeEmojis(track.title).replace(/[[\]]/g, '');
  lines.push(url ? `### **[${title}](${url})**` : `### **${title}**`);
  if (f.isLive(track)) {
    lines.push('[LIVE][실시간 스트리밍]');
  } else {
    const pos = positionMs(queue);
    const dur = track.durationMS || 1;
    lines.push(`(${f.formatTime(pos / 1000)} / ${f.formatTime(dur / 1000)}) ${f.emojiProgressBar(pos / dur)}`);
  }
  lines.push(`-# 아티스트: ${track.author || '알 수 없음'} | ${f.getRequesterText(track)}`);
  return lines;
}

function buildFooterSegments(queue, client) {
  const music = require('./music');
  const volume = music.volumeOf(queue.guild.id);
  const original = queue.options.disableVolume && !queue.filters.ffmpeg.filters.length;
  const segs = [];
  segs.push(`-# 📡 재생: ${original ? '원본 음질 그대로' : '변환 (볼륨·필터)'}`);
  segs.push(`${f.volumeToEmoji(volume)} 볼륨: ${volume}%`);
  if (queue.repeatMode === QueueRepeatMode.AUTOPLAY) segs.push(`${f.EMOJI_SPARKLE} 추천곡 자동재생`);
  segs.push(client?.user?.username ?? '');
  return segs.filter(Boolean);
}

/**
 * 재생 컨트롤러 — 지금 곡 + ⏮️⏸️⏭️🔁 + 대기열(5곡씩, 고르기·넘기기·바로 틀기·빼기) + 아래 정보.
 * state: { page, selected } (음악 ui 가 서버마다 들고 있다)
 */
function controllerView(queue, state = {}, client) {
  const container = f.createContainer();
  const current = queue.currentTrack;
  const display = new TextDisplayBuilder().setContent(buildTrackDisplay(queue, current).join('\n'));

  if (current?.thumbnail && /^https?:/.test(current.thumbnail)) {
    container.addSectionComponents(
      new SectionBuilder().addTextDisplayComponents(display).setThumbnailAccessory(new ThumbnailBuilder().setURL(current.thumbnail)),
    );
  } else {
    container.addTextDisplayComponents(display);
  }

  const paused = queue.node.isPaused();
  const repeat = REPEAT_KEY[queue.repeatMode] ?? 'off';
  // 반복 버튼은 누를 때마다 끄기 → 전체 → 한 곡 → 끄기 (시루봇 순서)
  const nextRepeat = repeat === 'off' ? 'queue' : repeat === 'queue' ? 'track' : 'off';
  const control = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(id('prev')).setEmoji('⏮️').setStyle(ButtonStyle.Secondary).setDisabled(!queue.history.previousTrack),
    new ButtonBuilder().setCustomId(id(paused ? 'resume' : 'pause')).setEmoji(paused ? '▶️' : '⏸️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(id('next')).setEmoji('⏭️').setStyle(ButtonStyle.Secondary).setDisabled(queue.tracks.size === 0 && queue.repeatMode !== QueueRepeatMode.AUTOPLAY),
    new ButtonBuilder()
      .setCustomId(id(`repeat:${nextRepeat}`))
      .setEmoji(f.EMOJI_REPEAT[repeat === 'autoplay' ? 'autoplay' : repeat])
      .setStyle(ButtonStyle.Secondary),
  );
  container.addActionRowComponents(control);

  const tracks = queue.tracks.toArray();
  if (tracks.length > 0) {
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Large));
    const chunks = f.chunkArray(tracks, QUEUE_PAGE_CHUNK_SIZE);
    const page = Math.max(1, Math.min(state.page ?? 1, chunks.length));
    const total = tracks.reduce((a, t) => a + (t.durationMS || 0), 0);
    const body = chunks[page - 1]
      .map((t, i) => `\`\`#${i + 1 + (page - 1) * QUEUE_PAGE_CHUNK_SIZE}\`\` - ${f.formatTrack(t, { showLength: true, withMarkdownURL: true, cleanTitle: true })}`)
      .join('\n');
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`### 📄 대기열 목록\n${body}\n-# 페이지 ${page}/${chunks.length} | ${f.formatTimeToKorean(total / 1000)} 남음`),
    );
    const select = new StringSelectMenuBuilder().setCustomId(id('queue:select')).setOptions(
      chunks[page - 1].map((t, i) => {
        const index = i + (page - 1) * QUEUE_PAGE_CHUNK_SIZE;
        const selected = state.selected != null ? state.selected === index : i === 0;
        return {
          label: `#${index + 1} ${f.formatTrack(t, { showLength: true, titleLength: { maxLength: 80 } })}`.slice(0, 100),
          value: String(index + 1),
          default: selected,
        };
      }),
    );
    container.addActionRowComponents(new ActionRowBuilder().addComponents(select));
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(id('queue:prev')).setEmoji('◀️').setStyle(ButtonStyle.Secondary).setDisabled(page === 1),
        new ButtonBuilder().setCustomId(id('queue:next')).setEmoji('▶️').setStyle(ButtonStyle.Secondary).setDisabled(page === chunks.length),
        new ButtonBuilder().setCustomId(id('queue:jumpTo')).setEmoji('↪️').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(id('queue:remove')).setEmoji('🗑️').setStyle(ButtonStyle.Danger),
      ),
    );
  }

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(buildFooterSegments(queue, client).join(' | ')));
  return container;
}

/** 음악 채널의 쉬는 화면 */
function idleView(guild) {
  const c = f.createContainer();
  f.addTextWithThumbnail(
    c,
    [
      '### 재생 중인 음악이 없어요.',
      '이 채널에 **노래 제목**이나 **링크**를 입력하면 바로 재생해요.',
      '-# 유튜브 링크 · 재생목록 · 사운드클라우드도 돼요. 먼저 음성 채널에 들어가 주세요.',
    ].join('\n'),
    guild.iconURL({ size: 256 }),
  );
  return c;
}

function nowplaying(queue, client) {
  const c = f.createContainer();
  const track = queue.currentTrack;
  f.addTextWithThumbnail(c, buildTrackDisplay(queue, track).join('\n'), track?.thumbnail);
  f.addSeparator(c);
  c.addTextDisplayComponents(new TextDisplayBuilder().setContent(buildFooterSegments(queue, client).join(' | ')));
  return c;
}
const nowplayingEmpty = () => text('🔇 현재 재생 중인 곡이 없어요.');

// ── 곡 넣기 (play.ts) ─────────────────────────────────────
function trackAdded({ track, queued, position, totalDuration }) {
  const c = f.createContainer();
  const first = queued ? `🎵  노래를 대기열 ${position}번에 추가했어요.` : '🎶  노래를 곧 재생할게요!';
  let artist = `-# 아티스트: ${track.author || '알 수 없음'} | ${f.getRequesterText(track)}`;
  if (queued) artist += ` | ${position}개 남음 (${f.formatTime((totalDuration ?? 0) / 1000)})`;
  f.addTextWithThumbnail(c, `${first}\n### ${f.formatTrack(track, { showLength: true, withMarkdownURL: true })}\n${artist}`, track.thumbnail);
  return c;
}

function playlistQueued({ title, tracks }) {
  const c = f.createContainer();
  const total = f.formatTimeToKorean(tracks.reduce((a, t) => a + (t.durationMS || 0), 0) / 1000);
  c.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`### 📝 재생목록의 노래 ${tracks.length}곡이 추가되었어요.\n-# **${title || '플레이리스트'}** (${total})`),
  );
  if (tracks.length > 1) {
    f.addSeparator(c);
    const preview = tracks
      .slice(0, 5)
      .map((t, i) => `\`\`#${i + 1}\`\` - ${f.formatTrack(t, { showLength: true, withMarkdownURL: true })}`)
      .join('\n');
    const more = tracks.length > 5 ? `이후 ${tracks.length - 5}곡` : '';
    f.addTextWithThumbnail(c, `-# 🎵  추가된 곡 미리보기\n${preview}\n-# ${more}`, tracks[0]?.thumbnail);
  }
  return c;
}

// ── 짧은 알림들 ──────────────────────────────────────────
const stopView = () => text('👋 대기열을 비우고 재생을 멈췄어요.');
const paused = () => text('⏸ 재생을 일시정지했어요.');
const resumed = () => text('▶️ 재생을 다시 시작했어요.');
const repeatUpdated = (mode) => text(`${f.EMOJI_REPEAT[mode]} 반복 모드를 ${UPDATED_REPEAT_MODE_NAMES[mode]}`);
const repeatCurrent = (mode) => text(`${f.EMOJI_REPEAT[mode]} 현재 반복 모드 **${REPEAT_MODE_NAMES[mode]}**`);
const volumeUpdated = ({ volume, isPlaying }) =>
  text(
    `${f.volumeToEmoji(volume)} ${isPlaying ? '현재 ' : ''}볼륨을 **${volume}%** 로 설정했어요.` +
      (!isPlaying ? '\n-# ✨  설정된 볼륨은 다음 재생 시 적용돼요.' : '') +
      (volume === 100 ? '\n-# 💎 100% 는 원본 음질 그대로 나가요.' : ''),
  );
const volumeCurrent = (volume) => text(`${f.volumeToEmoji(volume)} 현재 볼륨 **${volume}%**`);
const seekSuccess = (ms) => text(`⏩ **${f.formatTime(ms / 1000)}**(으)로 이동했어요.`);
const relatedUpdated = (on) => text(`${f.EMOJI_SPARKLE} 추천 곡 자동재생을 ${on ? '켰어요.' : '껐어요.'}`);
const relatedCurrent = (on) => text(`${f.EMOJI_SPARKLE} 현재 추천 곡 자동 재생은 **${on ? '켜져' : '꺼져'}** 있어요.`);
const queueEmpty = () => text('📭 대기열이 비어있어요.');
const queueShuffled = (count) => text(`🔀 대기열의 **${count}곡**을 셔플했어요.`);
const queueRemoved = (track, position) => text(`🗑️ \`#${position}\` **${track.title}**을(를) 대기열에서 제거했어요.`);
const queueMoved = (track, from, to) => text(`↕️ **${track.title}**을(를) \`#${from}\` → \`#${to}\`(으)로 이동했어요.`);
const previousPlayed = (track) => f.addTextWithThumbnail(f.createContainer(), `⏮️ 이전 곡을 재생할게요.\n### ${f.formatTrack(track, { showLength: true, withMarkdownURL: true })}`, track.thumbnail);

// ── 건너뛰기 (skip.ts) ───────────────────────────────────
const fmtOpt = { showLength: true, withMarkdownURL: true, timeType: 'seconds', cleanTitle: true };
function voteSkip({ requiredVotes, voteUsers, trackToSkip, nextTrack }) {
  const c = f.createContainer();
  f.addTextWithThumbnail(
    c,
    `⏭️ 투표로 노래를 건너뛸까요?\n### ${f.formatTrack(trackToSkip, fmtOpt)}${nextTrack ? `\n\nㄴ 다음 곡: ${f.formatTrack(nextTrack, fmtOpt)}` : ''}\n-# 투표는 **30초** 동안 진행돼요.`,
    trackToSkip.thumbnail,
  );
  c.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(id('vote')).setEmoji('⏭️').setStyle(ButtonStyle.Secondary).setLabel(`건너뛰기 (${voteUsers.size}/${requiredVotes})`),
    ),
  );
  return c;
}
const trackSkipped = (track) => f.addTextWithThumbnail(f.createContainer(), `⏭️ 노래를 건너뛰었어요.\n### ${f.formatTrack(track, fmtOpt)}`, track.thumbnail);
const trackRelatedSkipped = (track) => f.addTextWithThumbnail(f.createContainer(), `⏭️ 추천 곡을 건너뛰었어요.\n### ${f.formatTrack(track, fmtOpt)}`, track.thumbnail);
const trackSkippedTo = (track, to) => f.addTextWithThumbnail(f.createContainer(), `⏭️ ${to}번째 곡으로 건너뛰었어요.\n### ${f.formatTrack(track, fmtOpt)}`, track.thumbnail);
const trackSkippedByVote = (track, votes) =>
  f.addTextWithThumbnail(f.createContainer(), `⏭️ 투표로 노래를 건너뛰었어요. (${votes}표) \n### ${f.formatTrack(track, fmtOpt)}`, track.thumbnail);
const alreadySkipped = () => text('⏭️ 이미 다음 곡이 재생 중이에요.');
const voteSkipTimeout = (requiredVotes, votes) => text(`⏭️ 투표 시간이 종료되었어요.\n-# **${votes}**표 / **${requiredVotes}**표 필요`);

// ── 대기열 (queue.ts) ────────────────────────────────────
function queueList(queue, page, authorId) {
  const tracks = queue.tracks.toArray();
  const totalPages = Math.max(1, Math.ceil(tracks.length / QUEUE_PAGE_SIZE));
  page = Math.max(1, Math.min(page, totalPages));
  const start = (page - 1) * QUEUE_PAGE_SIZE;
  const lines = tracks.slice(start, start + QUEUE_PAGE_SIZE).map((t, i) => `\`#${start + i + 1}\` ${f.formatTrack(t, { showLength: true, withMarkdownURL: true, cleanTitle: true })}`);
  const total = f.formatTimeToKorean(tracks.reduce((a, t) => a + (t.durationMS || 0), 0) / 1000);
  const c = text([`### 📄 대기열 목록`, ...lines, '', `-# 페이지 ${page}/${totalPages} | 총 ${tracks.length}곡 | ${total} 남음`].join('\n'));
  if (totalPages > 1) {
    c.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(id(`qpage:${authorId}:${page - 1}`)).setEmoji('◀️').setStyle(ButtonStyle.Secondary).setDisabled(page <= 1),
        new ButtonBuilder().setCustomId(id('qpage:indicator')).setLabel(`${page} / ${totalPages}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
        new ButtonBuilder().setCustomId(id(`qpage:${authorId}:${page + 1}`)).setEmoji('▶️').setStyle(ButtonStyle.Secondary).setDisabled(page >= totalPages),
      ),
    );
  }
  return c;
}

// ── 필터 (filter.ts) ─────────────────────────────────────
function filterView(active) {
  const c = f.createContainer();
  const lines = ['### 🎛️ 오디오 필터'];
  lines.push(
    active.length
      ? `현재 적용 중: **${active.map((n) => FILTER_PRESETS.find((p) => p.name === n)).filter(Boolean).map((p) => `${p.emoji} ${p.label}`).join(', ')}**`
      : '현재 적용 중인 필터가 없어요.',
  );
  lines.push('-# 필터를 켜면 원본 음질 그대로 보내기가 꺼지고, 소리를 한 번 변환해요.');
  c.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));
  f.addSeparator(c);
  c.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(id('filter:select'))
        .setPlaceholder('적용할 프리셋을 선택하세요')
        .setMinValues(0)
        .setMaxValues(FILTER_PRESETS.length)
        .addOptions(FILTER_PRESETS.map((p) => ({ label: p.label, value: p.name, emoji: p.emoji, description: p.description, default: active.includes(p.name) }))),
    ),
  );
  c.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(id('filter:reset')).setLabel('필터 초기화').setEmoji('🔄').setStyle(ButtonStyle.Danger).setDisabled(active.length === 0),
    ),
  );
  return c;
}
function filterApplied(filters) {
  if (!filters.length) return text('🔄 모든 필터를 해제했어요.');
  const labels = filters.map((n) => FILTER_PRESETS.find((p) => p.name === n)).filter(Boolean).map((p) => `${p.emoji} ${p.label}`).join(', ');
  return text(`🎛️ 필터 적용: **${labels}**`);
}

// ── 기록 (history.ts) ───────────────────────────────────
function historyView(rows) {
  if (!rows.length) return text('❌ 최근 재생된 음악 기록이 없어요.');
  const lines = rows.map((h) => {
    const t = new Date(h.played_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour12: false, hour: '2-digit', minute: '2-digit' });
    const who = h.related ? ` | 추천 곡 ${f.EMOJI_SPARKLE}` : h.user_id ? ` | <@${h.user_id}>` : '';
    const title = f.removeEmojis(h.title).replace(/[[\]]/g, '');
    return `\`${t}\` **[${title}](${h.url})** - ${h.author || '알 수 없음'}${who}`;
  });
  return text(`### 📜 최근 재생 기록\n\n${lines.join('\n')}`);
}

// ── 즐겨찾기 · 플레이리스트 (이 봇에서 더한 것 — 화면 모양은 시루봇 대기열과 같게) ──
function savedList({ title, rows, page = 1, emptyText }) {
  if (!rows.length) return text(`${title}\n${emptyText}`);
  const totalPages = Math.max(1, Math.ceil(rows.length / QUEUE_PAGE_SIZE));
  page = Math.max(1, Math.min(page, totalPages));
  const start = (page - 1) * QUEUE_PAGE_SIZE;
  const lines = rows
    .slice(start, start + QUEUE_PAGE_SIZE)
    .map((r, i) => `\`#${start + i + 1}\` ${f.formatTrack(f.asTrack(r), { showLength: true, withMarkdownURL: true, cleanTitle: true })}`);
  const total = f.formatTimeToKorean(rows.reduce((a, r) => a + (Number(r.seconds) || 0), 0));
  return text([title, ...lines, '', `-# 페이지 ${page}/${totalPages} | 총 ${rows.length}곡 | ${total}`].join('\n'));
}

/** 곡 하나 + 알림 글 (즐겨찾기에 넣음 · 플레이리스트에 담음 등) */
const savedTrack = (row, message) =>
  f.addTextWithThumbnail(f.createContainer(), `${message}\n### ${f.formatTrack(f.asTrack(row), { showLength: true, withMarkdownURL: true })}\n-# 아티스트: ${row.author || '알 수 없음'}`, row.thumbnail);

function playlistsView(lists, userId) {
  if (!lists.length) return text('📂 아직 만든 플레이리스트가 없어요.\n-# `/플레이리스트 생성` 으로 만들어 보세요.');
  const lines = lists.map((p, i) => `\`#${i + 1}\` **${f.removeEmojis(p.name) || p.name}** — ${p.n}곡${p.description ? `\n-# ${p.description}` : ''}`);
  return text([`### 📂 <@${userId}> 님의 플레이리스트`, ...lines, '', `-# ${lists.length} / 25개`].join('\n'));
}

module.exports = {
  PREFIX,
  QUEUE_PAGE_CHUNK_SIZE,
  QUEUE_PAGE_SIZE,
  FILTER_PRESETS,
  REPEAT_KEY,
  V2,
  text,
  errorView,
  controllerView,
  idleView,
  nowplaying,
  nowplayingEmpty,
  trackAdded,
  playlistQueued,
  stopView,
  paused,
  resumed,
  repeatUpdated,
  repeatCurrent,
  volumeUpdated,
  volumeCurrent,
  seekSuccess,
  relatedUpdated,
  relatedCurrent,
  queueEmpty,
  queueShuffled,
  queueRemoved,
  queueMoved,
  previousPlayed,
  voteSkip,
  trackSkipped,
  trackRelatedSkipped,
  trackSkippedTo,
  trackSkippedByVote,
  alreadySkipped,
  voteSkipTimeout,
  queueList,
  filterView,
  filterApplied,
  historyView,
  savedList,
  savedTrack,
  playlistsView,
};
