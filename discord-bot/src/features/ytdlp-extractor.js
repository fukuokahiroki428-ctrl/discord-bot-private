// discord-player 에 붙이는 "yt-dlp 로 흘려보내기" 추출기.
//
// 예전 /재생 은 링크를 music 폴더에 mp3 로 다 받은 다음 틀었다. 공개 봇이라 여러 서버에서 튼 곡이
// PC 에 계속 쌓이고, 받는 동안 기다려야 했다. 이제 파일로 남기지 않고 바로 흘려보낸다.
// (파일로 받고 싶으면 /받기 를 쓴다)
//
// /재생 이 먼저 ytdlp.info() 로 제목·길이를 확인해 prefetch() 로 넘겨 두면,
// 여기서는 그걸 그대로 곡으로 만들고(yt-dlp 를 두 번 부르지 않는다), 틀 때 stream() 으로 소리를 받는다.
const { BaseExtractor, Track, Util } = require('discord-player');
const ytdlp = require('./ytdlp');

const known = new Map(); // url -> info (잠깐만 들고 있는다)

function prefetch(url, meta) {
  known.set(url, meta);
  setTimeout(() => known.delete(url), 60_000).unref?.();
}

class YtDlpExtractor extends BaseExtractor {
  static identifier = 'bot.ytdlp';

  async validate(query) {
    return typeof query === 'string' && ytdlp.canTry(query);
  }

  async handle(query, context) {
    const meta = known.get(query) ?? (await ytdlp.info(query));
    const track = new Track(this.context.player, {
      title: meta.title,
      url: meta.url || query,
      duration: Util.buildTimeCode(Util.parseMS(meta.seconds * 1000)),
      description: `${meta.title} — ${meta.uploader}`,
      thumbnail: meta.thumbnail ?? undefined,
      views: 0,
      author: meta.uploader,
      requestedBy: context.requestedBy,
      source: 'arbitrary',
      engine: query,
      queryType: context.type,
      metadata: meta,
      async requestMetadata() {
        return meta;
      },
    });
    track.extractor = this;
    // 틀 때 쓸 원래 주소 (url 은 yt-dlp 가 알려준 정식 주소로 바뀔 수 있다)
    track.raw.source = query;
    return this.createResponse(null, [track]);
  }

  async stream(track) {
    return ytdlp.stream(track.raw?.source ?? track.url);
  }

  async getRelatedTracks() {
    return this.createResponse();
  }
}

module.exports = { YtDlpExtractor, prefetch };
