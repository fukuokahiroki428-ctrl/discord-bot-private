// discord-player 에 붙이는 "yt-dlp 로 흘려보내기" 추출기.
//
// 파일로 남기지 않고 바로 흘려보낸다 (파일로 받고 싶으면 /받기).
// 유튜브는 원본 opus 를 풀지 않고 그대로 디스코드에 보낸다 — 변환 손실이 없다.
// (볼륨을 100 이 아닌 값으로 바꾼 서버만 소리를 풀어서 볼륨을 입힌다. music.js 참고)
//
// music-play.js 가 먼저 제목·길이(또는 재생목록·검색 결과)를 확인해 prefetch() 로 넘겨 두면,
// 여기서는 그걸 그대로 곡으로 만든다 (yt-dlp 를 두 번 부르지 않는다).
const { BaseExtractor, Track, Playlist, Util } = require('discord-player');
const ytdlp = require('./ytdlp');

const known = new Map(); // 열쇠 -> { meta } 또는 { list }

function prefetch(key, value) {
  known.set(key, value);
  setTimeout(() => known.delete(key), 60_000).unref?.();
}

class YtDlpExtractor extends BaseExtractor {
  static identifier = 'bot.ytdlp';

  async validate(query) {
    return typeof query === 'string' && (known.has(query) || ytdlp.canTry(query));
  }

  makeTrack(meta, context) {
    const track = new Track(this.context.player, {
      title: meta.title,
      url: meta.url,
      duration: meta.live ? '실시간' : Util.buildTimeCode(Util.parseMS(meta.seconds * 1000)),
      description: `${meta.title} — ${meta.uploader}`,
      thumbnail: meta.thumbnail ?? undefined,
      views: 0,
      author: meta.uploader,
      requestedBy: context.requestedBy,
      source: 'arbitrary',
      engine: meta.url,
      queryType: context.type,
      metadata: meta,
      async requestMetadata() {
        return meta;
      },
    });
    track.extractor = this;
    track.raw.source = meta.url;
    return track;
  }

  async handle(query, context) {
    const hit = known.get(query);
    if (hit?.list) {
      const { list } = hit;
      const tracks = list.entries.map((m) => this.makeTrack(m, context));
      const playlist = new Playlist(this.context.player, {
        title: list.title,
        description: list.title,
        thumbnail: tracks[0]?.thumbnail ?? '',
        type: 'playlist',
        source: 'arbitrary',
        author: { name: list.uploader || '유튜브', url: list.url },
        tracks,
        id: list.url,
        url: list.url,
        rawPlaylist: list,
      });
      for (const t of tracks) t.playlist = playlist;
      return this.createResponse(playlist, tracks);
    }
    const meta = hit?.meta ?? (await ytdlp.info(query));
    return this.createResponse(null, [this.makeTrack(meta, context)]);
  }

  async stream(track) {
    const url = track.raw?.source ?? track.url;

    // 정보를 받을 때 yt-dlp 가 이미 찾아둔 주소가 있으면 그걸로 바로 연다.
    // yt-dlp 를 다시 돌리지 않으므로 첫 소리까지 7초쯤 덜 걸린다.
    const direct = track.metadata?.direct;
    if (direct) {
      try {
        const stream = await ytdlp.openDirect(direct);
        return { stream, $fmt: 'webm/opus' };
      } catch (err) {
        // 대기열에 오래 둔 곡은 주소가 만료돼 403 이 온다. 그러면 새로 받는다.
        console.warn(`[음악] 직통 주소로 못 열어 yt-dlp 로 다시 엽니다 — ${err.message}`);
      }
    }

    if (ytdlp.isYoutube(url)) {
      try {
        const stream = await ytdlp.openStream(url, { opus: true });
        return { stream, $fmt: 'webm/opus' };
      } catch (err) {
        // 영상 자체가 없거나 막힌 것이면 다시 해봐야 같다
        if (err.final) throw err;
        // 원본 opus 를 못 연 경우(형식 없음 등)는 일반으로 다시 연다 (그 곡만 ffmpeg 로 변환)
        console.warn(`[음악] 원본 opus 로 못 열어 일반으로 다시 엽니다 — ${err.message}`);
      }
    }
    return ytdlp.openStream(url);
  }

  /**
   * 추천곡 자동재생 (반복: 자동 재생) — 유튜브 믹스에서 아직 안 튼 곡을 고른다.
   * 빈 목록을 돌려주면 discord-player 는 다른 사이트로 찾으러 가지 않는다 (엉뚱한 곡 방지).
   */
  async getRelatedTracks(track, history) {
    const url = track?.raw?.source ?? track?.url;
    if (!ytdlp.isYoutube(url)) return this.createResponse(null, []);
    try {
      const played = new Set((history?.tracks?.toArray?.() ?? []).map((t) => t.raw?.source ?? t.url));
      played.add(url);
      const list = (await ytdlp.related(url)).filter((m) => !played.has(m.url) && !m.live && m.seconds && m.seconds < 15 * 60);
      const context = { requestedBy: this.context.player.client.user, type: track.queryType };
      const tracks = list.slice(0, 5).map((m) => {
        const t = this.makeTrack(m, context);
        t.raw.related = true;
        return t;
      });
      return this.createResponse(null, tracks);
    } catch (err) {
      console.warn(`[음악] 추천곡을 못 찾았습니다 — ${err.message}`);
      return this.createResponse(null, []);
    }
  }
}

module.exports = { YtDlpExtractor, prefetch };
