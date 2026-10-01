// 노래 신청 하나를 처리한다. /재생 · /검색 · 음악 채널에 친 글이 모두 여기로 온다.
//
// 국내 음악봇처럼:
//   - 제목만 치면 유튜브에서 찾아 첫 곡을 튼다
//   - 유튜브 링크는 그대로, 재생목록 링크는 곡들을 한꺼번에 (앞 100곡)
//   - music 폴더에 있는 곡(자동완성)은 그 파일로
//   - 유튜브에서 못 찾으면 사운드클라우드에서 찾는다
// 소리는 파일로 받지 않고 바로 흘려보낸다 (ytdlp-extractor.js).
const { PermissionFlagsBits } = require('discord.js');
const { QueryType: PQ } = require('discord-player');
const music = require('./music');
const library = require('./library');
const keeper = require('./voice-keeper');
const tts = require('./tts');
const ytdlp = require('./ytdlp');
const { YtDlpExtractor, prefetch } = require('./ytdlp-extractor');

const EXT = `ext:${YtDlpExtractor.identifier}`;

function isUrl(query) {
  try {
    const { protocol } = new URL(query);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/** 사용자에게 그대로 보여줄 말을 담은 오류 */
function userError(message) {
  const e = new Error(message);
  e.user = true;
  return e;
}

/** 어느 음성 채널에서 틀지. 내가 없으면 대기 상주 채널. 안 되면 이유를 던진다. */
function voiceChannelFor(guild, member) {
  const channel = member?.voice?.channel ?? keeper.stayChannel(guild);
  if (!channel) throw userError('먼저 음성 채널에 들어가주세요.');
  if (require('./voice-call').active(guild.id)) {
    throw userError('지금 봇이 제어판에서 음성 통화 중입니다. 통화가 끝난 뒤 틀어주세요.');
  }
  const perms = channel.permissionsFor(guild.members.me);
  if (!perms?.has(PermissionFlagsBits.Connect) || !perms?.has(PermissionFlagsBits.Speak)) {
    throw userError(`${channel} 에 들어가거나 말할 권한이 없습니다. 채널 권한을 확인해주세요.`);
  }
  // 이미 다른 채널에서 틀고 있으면 그쪽에 넣는다 (국내 봇들도 한 서버에 한 채널)
  const queue = music.getQueue(guild.id);
  if (queue?.channel && queue.currentTrack && queue.channel.id !== channel.id) {
    throw userError(`지금 ${queue.channel} 에서 틀고 있습니다. 그 채널로 와서 신청해주세요.`);
  }
  return channel;
}

function explainYoutube(err) {
  if (err.user) return err;
  const lines = [`틀지 못했습니다: ${err.message}`];
  if (err.forbidden) {
    lines.push(
      err.afterUpdate
        ? '최신 yt-dlp 도 막혔으면 유튜브가 막 방식을 바꾼 것입니다. 보통 며칠 안에 yt-dlp 가 따라잡습니다.'
        : '최근에 이미 yt-dlp 를 갱신했습니다. 조금 뒤 다시 해보세요.',
    );
  }
  return userError(lines.join('\n'));
}

/**
 * 무엇을 틀지 정한다. { target, searchEngine, label }
 * onStatus(글) 은 오래 걸릴 때 "…하는 중" 을 알리는 데 쓴다.
 */
async function resolve(query, { onStatus, platform = 'ytsearch' } = {}) {
  const onUpdate = () => onStatus?.('유튜브가 거부해서 yt-dlp 를 최신으로 갱신하는 중입니다. 30초쯤 걸립니다...');
  const q = String(query ?? '').trim();
  if (!q) throw userError('노래 제목이나 링크를 넣어주세요.');

  if (isUrl(q)) {
    if (ytdlp.isPlaylist(q)) {
      onStatus?.('재생목록을 읽는 중입니다...');
      let list;
      try {
        list = await ytdlp.playlist(q);
      } catch (err) {
        throw explainYoutube(err);
      }
      if (!list.entries.length) throw userError('재생목록이 비었거나 비공개입니다.');
      const key = `list:${q}`;
      prefetch(key, { list });
      return { target: key, searchEngine: EXT };
    }
    if (ytdlp.canTry(q)) {
      try {
        const meta = await ytdlp.info(q, { onUpdate });
        prefetch(q, { meta });
        return { target: q, searchEngine: EXT };
      } catch (err) {
        console.error(`[음악] 링크 확인 실패 (${q}) — ${err.message}`);
        if (ytdlp.isYoutube(q)) throw explainYoutube(err);
        // 다른 주소는 discord-player 추출기(사운드클라우드·첨부파일 등)가 알 수 있다
      }
    }
    return { target: q, searchEngine: PQ.AUTO };
  }

  // music 폴더 (자동완성으로 고른 것 또는 제목이 딱 맞는 것)
  const local = library.resolve(q);
  if (local) return { target: local.path, searchEngine: PQ.FILE };

  // 사운드클라우드를 고른 경우 (시루봇 /재생 플랫폼:사운드클라우드)
  if (platform === 'scsearch') return { target: q, searchEngine: PQ.SOUNDCLOUD_SEARCH };

  // 유튜브에서 찾기
  try {
    const [hit] = await ytdlp.search(q, 1);
    if (hit) {
      prefetch(hit.url, { meta: hit });
      return { target: hit.url, searchEngine: EXT };
    }
  } catch (err) {
    console.warn(`[음악] 유튜브 검색 실패 (${q}) — ${err.message}`);
  }
  return { target: q, searchEngine: PQ.SOUNDCLOUD_SEARCH };
}

/**
 * 신청 처리. { track, playlist, added } 를 돌려주거나, 사용자에게 보여줄 오류(err.user)를 던진다.
 */
async function request({ guild, member, textChannel, user, query, onStatus, platform, prepared }) {
  const voiceChannel = voiceChannelFor(guild, member);
  // prepared: 즐겨찾기·플레이리스트처럼 곡 목록을 이미 가진 경우 ({ target, searchEngine })
  const { target, searchEngine } = prepared ?? (await resolve(query, { onStatus, platform }));

  // 대기 상주가 켜져 있으면 곡이 끝나거나 사람이 없어도 나가지 않는다
  const staying = Boolean(keeper.get(guild.id));
  // 읽어주기가 연결을 쓰고 있으면 비켜달라고 한다. 연결은 음악이 이어서 쓴다.
  tts.release(guild.id);

  try {
    const { track, searchResult } = await music.getPlayer().play(voiceChannel, target, {
      searchEngine,
      nodeOptions: {
        metadata: { channel: textChannel, requestedBy: user },
        leaveOnEmpty: !staying,
        leaveOnEmptyCooldown: 60_000,
        leaveOnEnd: !staying,
        leaveOnEndCooldown: 60_000,
        ...music.audioOptions(guild.id),
      },
      requestedBy: user,
    });
    return {
      track,
      playlist: searchResult?.playlist ?? null,
      added: searchResult?.tracks.length ?? 1,
      guildId: guild.id,
      queue: music.getQueue(guild.id),
    };
  } catch (err) {
    console.error(`[음악] 재생 실패 (${query}) — ${err.message}`);
    const message = String(err.message || err);
    if (/no results|not found/i.test(message)) {
      throw userError(
        isUrl(query)
          ? `이 주소에서는 음원을 찾지 못했습니다: \`${query}\``
          : `검색 결과가 없습니다: \`${query}\``,
      );
    }
    throw userError(`재생에 실패했습니다: ${message.slice(0, 300)}`);
  }
}

/**
 * 음악 명령 채널이 정해져 있으면 그 채널에서만 (시루봇 TextChannelAllowed).
 * 음악 채널(/음악채널)은 언제나 된다.
 */
function textChannelAllowed(guild, channelId) {
  const { textChannelId } = require('./music-store').settings(guild.id);
  if (!textChannelId || textChannelId === channelId) return null;
  if (require('./music-ui').channelCfg(guild.id).channelId === channelId) return null;
  if (!guild.channels.cache.has(textChannelId)) return null; // 지워진 채널이면 막지 않는다
  return `🚫 음악 명령어는 <#${textChannelId}> 에서만 사용할 수 있어요.`;
}

/** 저장해 둔 곡 목록(즐겨찾기·플레이리스트)을 신청할 수 있는 모양으로 */
function prepareList(title, rows) {
  const list = require('./music-store').asList(title, rows);
  const key = `list:saved:${Date.now()}:${Math.random()}`;
  prefetch(key, { list });
  return { target: key, searchEngine: EXT };
}

/** 저장해 둔 곡 하나를 신청할 수 있는 모양으로 */
function prepareOne(row) {
  const meta = { title: row.title, seconds: row.seconds || 0, uploader: row.author || '알 수 없음', site: 'Youtube', thumbnail: row.thumbnail, url: row.url, live: false };
  prefetch(row.url, { meta });
  return { target: row.url, searchEngine: EXT };
}

/**
 * 검색어·링크 하나를 저장할 곡 정보로 바꾼다 (즐겨찾기·플레이리스트에 담을 때).
 * { url, title, author, seconds, thumbnail }
 */
async function findOne(query) {
  const q = String(query ?? '').trim();
  if (!q) throw userError('노래 제목이나 링크를 넣어주세요.');
  try {
    if (isUrl(q)) {
      if (ytdlp.isPlaylist(q)) throw userError('재생목록 링크 말고 곡 하나의 링크를 넣어주세요.');
      const m = await ytdlp.info(q);
      return { url: m.url, title: m.title, author: m.uploader, seconds: m.seconds, thumbnail: m.thumbnail };
    }
    const [hit] = await ytdlp.search(q, 1);
    if (!hit) throw userError(`검색 결과가 없어요: \`${q}\``);
    return { url: hit.url, title: hit.title, author: hit.uploader, seconds: hit.seconds, thumbnail: hit.thumbnail };
  } catch (err) {
    throw explainYoutube(err);
  }
}

module.exports = { request, resolve, voiceChannelFor, isUrl, userError, textChannelAllowed, prepareList, prepareOne, findOne };
