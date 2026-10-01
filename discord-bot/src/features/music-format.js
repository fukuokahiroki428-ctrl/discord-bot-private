// 음악 화면에 쓰는 글자 다듬기 — 시루봇(SiruBOT, MIT)의 packages/utils 를 옮겨 왔다.
//   https://github.com/mochilabs/SiruBOT  (저작권 표시: assets/siru/LICENSE)
// 시루봇은 lavalink-client 의 Track 을 쓰고, 이 봇은 discord-player 의 Track 을 쓴다.
// 그래서 track.info.title → track.title 처럼 이 봇에 맞게 바꿨다. 화면에 나오는 모양은 같다.
const { ContainerBuilder, SeparatorBuilder, SeparatorSpacingSize, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder } = require('discord.js');
const emoji = require('./music-emoji');

const DEFAULT_COLOR = 0xffdaff;
const EMOJI_SPARKLE = '✨';
const EMOJI_REPEAT = { off: '➡️', track: '🔂', queue: '🔁', autoplay: '♾️' };
const MAX_TRACK_URL_LENGTH = 70;

function formatTime(seconds) {
  if (Number.isNaN(seconds) || seconds < 0) return '00:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const p = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

function formatTimeToKorean(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (h > 0) parts.push(`${h}시간`);
  if (m > 0 || h > 0) parts.push(`${m}분`);
  if (s > 0 || (h === 0 && m === 0)) parts.push(`${s}초`);
  return parts.join(' ');
}

function removeEmojis(str) {
  if (!str) return str;
  return str
    .replace(/[#-9]️?⃣/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[‍️]/g, '')
    .trim();
}

function volumeToEmoji(volume) {
  if (volume < 1) return '🔇';
  if (volume < 33) return '🔉';
  return '🔊';
}

const isLive = (track) => track?.metadata?.live || track?.duration === '실시간' || (!track?.durationMS && track?.duration === '0:00');

/**
 * 곡 한 줄. 시루봇과 같은 모양: [제목 [03:45]](주소)
 * @param {import('discord-player').Track} track
 */
function formatTrack(track, options = {}) {
  const { showLength = true, withMarkdownURL = false, timeType = 'seconds', cleanTitle = false, titleLength } = options;
  let title = String(track?.title ?? 'Unknown Title').trim();
  if (cleanTitle) title = removeEmojis(title);
  // 대괄호가 마크다운 링크를 깨뜨리지 않게
  title = title.replace(/[[\]]/g, (c) => (c === '[' ? '［' : '］'));
  if (titleLength && title.length > titleLength.maxLength) {
    const mask = titleLength.mask ?? '...';
    title = title.slice(0, titleLength.maxLength - mask.length) + mask;
  }
  let length = '';
  if (showLength) {
    if (isLive(track)) length = ' [LIVE]';
    else if (track.durationMS) length = ` [${timeType === 'seconds' ? formatTime(track.durationMS / 1000) : formatTimeToKorean(track.durationMS / 1000)}]`;
    else length = ' [N/A]';
  }
  const url = track?.url;
  if (withMarkdownURL && /^https?:\/\//.test(url ?? '') && url.length <= MAX_TRACK_URL_LENGTH) return `[${title}${length}](${url})`;
  return `${title}${length}`;
}

/** 저장해 둔 곡(즐겨찾기·플레이리스트·기록)이나 검색 결과를 formatTrack 이 받는 모양으로 */
function asTrack(r) {
  return {
    title: r.title,
    url: r.url,
    durationMS: (Number(r.seconds) || 0) * 1000,
    author: r.author ?? r.uploader,
    thumbnail: r.thumbnail,
    metadata: { live: Boolean(r.live) },
  };
}

/** 신청자 글. 추천 곡(자동 재생)이면 추천 곡 ✨ */
function getRequesterText(track) {
  if (track?.raw?.related || track?.metadata?.related) return `추천 곡 ${EMOJI_SPARKLE}`;
  const id = track?.requestedBy?.id;
  return id ? `신청자: <@${id}>` : '신청자: 알 수 없음';
}

/**
 * 진행 막대 — 시루봇의 그림 이모지 9칸 (music-emoji.js 가 봇 앱 이모지로 올려 둔 것).
 * 그림을 못 올렸으면 글자 막대로 대신한다.
 */
function emojiProgressBar(percent) {
  const pct = Math.max(0, Math.min(1, Number(percent) || 0));
  const E = emoji.progress();
  const COUNT = 9;
  if (!E) {
    const len = 12;
    const pos = Math.min(len - 1, Math.floor(pct * len));
    return '▬'.repeat(pos) + '🔘' + '▬'.repeat(len - pos - 1);
  }
  const p = Math.floor(pct * COUNT);
  const parts = [p === 0 ? E.start_black : p === 1 ? E.start_single : E.start_white];
  for (let i = 1; i < COUNT - 1; i++) {
    if (p > i) parts.push(p - 1 === i ? (p === COUNT - 1 ? E.bar_white : E.end_middle_white) : E.bar_white);
    else parts.push(E.bar_black);
  }
  parts.push(p >= COUNT ? E.end_white : E.end_black);
  return parts.join('');
}

function createContainer() {
  return new ContainerBuilder().setAccentColor(DEFAULT_COLOR);
}

function addSeparator(container, spacing = SeparatorSpacingSize.Small) {
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(spacing));
}

/** 글 + 오른쪽 작은 그림 (시루봇 addTextWithThumbnail) */
function addTextWithThumbnail(container, text, thumbnailUrl) {
  const display = new TextDisplayBuilder().setContent(text);
  if (thumbnailUrl && /^https?:\/\//.test(thumbnailUrl)) {
    container.addSectionComponents(
      new SectionBuilder().addTextDisplayComponents(display).setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnailUrl)),
    );
  } else {
    container.addTextDisplayComponents(display);
  }
  return container;
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

module.exports = {
  DEFAULT_COLOR,
  EMOJI_SPARKLE,
  EMOJI_REPEAT,
  formatTime,
  formatTimeToKorean,
  removeEmojis,
  asTrack,
  volumeToEmoji,
  formatTrack,
  getRequesterText,
  emojiProgressBar,
  createContainer,
  addSeparator,
  addTextWithThumbnail,
  chunkArray,
  isLive,
};
