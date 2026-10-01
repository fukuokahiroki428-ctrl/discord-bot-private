const { Player, QueueRepeatMode } = require('discord-player');
const { getConfig, setConfig } = require('../db');

let player = null;

/**
 * 음질과 끊김에 관한 설정.
 *
 * discord-player 는 소리를 PCM 으로 풀어놓고 자바스크립트로 여러 처리를 거친 뒤
 * 다시 opus 로 묶는다. 이 처리들은 한 샘플씩 도는 순수 자바스크립트라 CPU 를 꽤 먹는다.
 * 이 PC 는 6코어에 Ollama 까지 같이 도는데, 소리가 복잡해지는 대목(높은 음, 큰 소리)에서
 * 인코더가 제때 프레임을 못 내놓으면 그게 "끊김" 으로 들린다.
 *
 * 그래서 쓰지도 않는 처리는 전부 꺼서 CPU 를 아끼고, 버퍼를 넉넉히 잡는다.
 * 볼륨만 남기는 이유는 /음악 볼륨 이 그걸 쓰기 때문이다.
 */
const AUDIO_OPTIONS = {
  volume: 100, // 100 = 원본 그대로. 낮추면 조용해질 뿐 음질이 좋아지지 않는다
  bufferingTimeout: 3000, // 받아오다 잠깐 막혀도 버티는 시간
  disableEqualizer: true,
  disableBiquad: true,
  disableCompressor: true,
  disableReverb: true,
  disableResampler: true,
  disableFilterer: true,
  // 이것까지 꺼야 discord-player 가 "손댈 것이 없다" 고 보고 원본 opus 를 그대로 보낸다.
  // (하나라도 켜져 있으면 원본도 풀었다 다시 묶는다.) 되감기·넘기기는 ffmpeg 쪽으로 따로 된다.
  disableSeeker: true,
  // 소리를 못 열면 discord-player 는 같은 제목을 다른 사이트(사운드클라우드 등)에서 찾아
  // 대신 튼다. 그러면 엉뚱한 곡이 나온다. 차라리 실패 이유를 보여준다.
  disableFallbackStream: true,
};

/**
 * 음질 방식.
 *
 * pure  - 볼륨 처리까지 끈다. 그러면 원본 opus 를 풀었다 다시 묶지 않고 그대로 내보낼 수 있어
 *         음질 손실이 없고 CPU 도 거의 안 쓴다. 대신 /음악 볼륨 이 듣지 않는다.
 * normal- 볼륨을 쓰려면 소리를 PCM 으로 풀어야 하므로 다시 묶는 과정이 생긴다.
 */
function qualityMode(guildId) {
  return getConfig(guildId).music_quality === 'pure' ? 'pure' : 'normal';
}

function setQualityMode(guildId, mode) {
  setConfig(guildId, { music_quality: mode === 'pure' ? 'pure' : 'normal' });
  return mode;
}

function volumeOf(guildId) {
  const v = Number(getConfig(guildId).music_volume);
  return Number.isFinite(v) ? Math.max(0, Math.min(150, v)) : 100;
}

/**
 * 그 서버의 음질·볼륨을 반영한 재생 옵션.
 *
 * 볼륨이 100 이면 소리를 손대지 않는다 → 유튜브 원본 opus 를 풀지 않고 그대로 보낸다 (손실 없음).
 * 국내 음악봇들(Lavalink)도 이렇게 한다. 볼륨을 바꾼 서버만 소리를 풀어서 볼륨을 입힌다.
 */
function audioOptions(guildId) {
  const volume = volumeOf(guildId);
  return {
    ...AUDIO_OPTIONS,
    volume,
    disableVolume: qualityMode(guildId) === 'pure' || volume === 100,
  };
}

/**
 * 볼륨을 바꾼다. 저장해 두고, 지금 곡에도 바로 입힌다.
 * 원본을 그대로 보내던 곡이면 볼륨을 입힐 수 없으므로 지금 자리부터 다시 튼다 (끊김 1초 정도).
 */
async function changeVolume(guildId, value) {
  if (qualityMode(guildId) === 'pure') {
    throw new Error('최고 음질(원본 그대로)이라 볼륨을 바꿀 수 없습니다. /음악설정 음질 방식:보통 으로 바꾸세요.');
  }
  const v = Math.max(0, Math.min(150, Math.round(value)));
  setConfig(guildId, { music_volume: v });
  const queue = getQueue(guildId);
  if (!queue?.currentTrack) return v;
  queue.filters._lastFiltersCache.volume = v;
  queue.options.volume = v;
  if (v === 100) {
    // 다음 곡부터는 원본 그대로. 지금 곡은 볼륨만 100 으로
    queue.options.disableVolume = true;
    queue.node.setVolume(100);
  } else if (queue.options.disableVolume) {
    queue.options.disableVolume = false;
    await queue.filters.triggerReplay(queue.node.estimatedPlaybackTime).catch(() => {});
  } else {
    queue.node.setVolume(v);
  }
  return v;
}

// 봇이 보내는 소리의 비트레이트. discord-player 가 허용하는 최대치다.
const OPUS_BITRATE = 128_000;

/**
 * 곡마다 Opus 인코더의 비트레이트를 직접 건다.
 *
 * 예전에는 연결될 때 queue.node.setBitrate('auto') 를 불렀는데 효과가 없었다.
 *   1) 연결 시점에는 아직 곡(인코더)이 없어서 아무것도 안 바뀐다
 *   2) 곡이 있어도 discord-player 는 applyEncoderCTL 을 찾는데
 *      설치된 mediaplex 에는 applyEncoderCtl 만 있어서 오류가 난다
 * 그래서 곡이 시작될 때 mediaplex 인코더에 직접 건다.
 * 최고 음질(pure) 방식처럼 다시 묶지 않는 경우에는 인코더가 없으므로 그냥 넘어간다.
 */
function setEncoderBitrate(queue) {
  const native = queue.dispatcher?.audioResource?.encoder?.encoder;
  if (typeof native?.setBitrate !== 'function') return;
  try {
    native.setBitrate(OPUS_BITRATE);
  } catch (err) {
    console.warn(`[음악] 음질 설정 실패: ${err.message}`);
  }
}

/**
 * 음악이 도는 동안 봇이 멈추는지 지켜본다.
 *
 * 디스코드에는 0.02초마다 소리 조각을 보내야 한다. 봇이 그보다 오래 멈추면 조각이 늦거나
 * 빠져서 소리가 끊기고, 빈 곳을 디스코드가 메우느라 먹먹해지고, 밀린 조각이 몰려 지직거린다.
 * 코드 어딘가가 봇을 멈추게 하면(동기식 파일·프로그램 호출 등) 여기서 로그로 드러난다.
 */
const STALL_WARN_MS = 200;
const STALL_REPORT_MS = 30_000;
const STALL_TICK_MS = 50;

// perf_hooks 의 monitorEventLoopDelay 는 한 번에 오래 멈춘 것을 제대로 잡지 못했다
// (1.2초를 멈춰도 10ms 로 나왔다). 그래서 짧은 타이머가 제때 도는지를 직접 잰다.
function watchStalls() {
  let last = Date.now();
  let worst = 0;
  let reportAt = last + STALL_REPORT_MS;
  const timer = setInterval(() => {
    const now = Date.now();
    worst = Math.max(worst, now - last - STALL_TICK_MS);
    last = now;
    if (now < reportAt) return;
    const playing = player?.nodes.cache.some((q) => q.isPlaying());
    if (playing && worst >= STALL_WARN_MS) {
      console.warn(`[음악] 최근 30초 사이 봇이 ${worst}ms 동안 멈췄습니다 — 이때 소리가 끊겼을 수 있습니다`);
    }
    worst = 0;
    reportAt = now + STALL_REPORT_MS;
  }, STALL_TICK_MS);
  timer.unref();
}

/** 봇 시작 시 한 번 호출한다. */
async function setup(client) {
  player = new Player(client);
  watchStalls();

  // 유튜브를 비롯한 링크는 yt-dlp 로 파일 없이 바로 흘려보낸다 (features/ytdlp-extractor.js).
  try {
    const { YtDlpExtractor } = require('./ytdlp-extractor');
    await player.extractors.register(YtDlpExtractor, {});
    console.log('음악: yt-dlp 흘려보내기 등록 완료');
  } catch (err) {
    console.warn(`음악: yt-dlp 흘려보내기 등록 실패 — ${err.message}`);
  }

  // 사운드클라우드 · 첨부파일 · Vimeo · 애플뮤직 · 스포티파이 등
  try {
    const { DefaultExtractors } = require('@discord-player/extractor');
    await player.extractors.loadMulti(DefaultExtractors);
    console.log(`음악: 기본 추출기 ${DefaultExtractors.length}종 등록 완료`);
  } catch (err) {
    console.warn(`음악: 기본 추출기 등록 실패 — ${err.message}`);
  }

  // 어떤 Opus 인코더가 잡혔는지 남긴다. opusscript 는 순수 자바스크립트라 느려서
  // CPU 가 바쁠 때 소리가 끊긴다. mediaplex 가 잡혀야 정상이다.
  try {
    const { OpusEncoder } = require('@discord-player/opus');
    new OpusEncoder({ rate: 48000, channels: 2, frameSize: 960 });
    const type = OpusEncoder.type;
    if (type === 'opusscript') {
      console.warn('음악: Opus 인코더가 opusscript 입니다. 소리가 끊기면 npm install mediaplex 를 해보세요.');
    } else {
      console.log(`음악: Opus 인코더 ${type}`);
    }
  } catch (err) {
    console.warn(`음악: Opus 인코더를 찾지 못했습니다 — ${err.message}`);
  }

  // 재생 화면 — 시루봇(SiruBOT) 방식의 컨트롤러 (music-ui.js · music-views.js)
  const ui = () => require('./music-ui');
  const store = () => require('./music-store');
  require('./music-emoji').setup(client).catch(() => {});

  player.events.on('queueCreate', (queue) => {
    // 추천곡 자동재생을 켜 둔 서버는 처음부터 자동 재생 (시루봇 /추천곡)
    if (store().settings(queue.guild.id).related) queue.setRepeatMode(QueueRepeatMode.AUTOPLAY);
  });
  player.events.on('playerStart', (queue, track) => {
    setEncoderBitrate(queue);
    try {
      store().addHistory(queue.guild.id, track);
    } catch (err) {
      console.warn(`[음악] 기록을 못 남겼습니다: ${err.message}`);
    }
    ui().onTrackStart(queue).catch((err) => console.warn(`[음악] 컨트롤러 실패: ${err.message}`));
  });
  for (const ev of ['audioTrackAdd', 'audioTracksAdd', 'audioTrackRemove', 'audioTracksRemove', 'playerPause', 'playerResume']) {
    player.events.on(ev, (queue) => ui().update(queue.guild.id));
  }
  for (const ev of ['emptyQueue', 'emptyChannel', 'queueDelete', 'disconnect']) {
    player.events.on(ev, (queue) => ui().onDestroy(queue.guild).catch(() => {}));
  }

  player.events.on('error', (queue, error) => {
    console.error('[음악] 오류:', error.message);
    queue.metadata?.channel?.send(`재생 중 오류가 발생했습니다: ${error.message}`).catch(() => {});
  });

  player.events.on('playerError', (queue, error) => {
    console.error('[음악] 재생 오류:', error.message);
    queue.metadata?.channel
      ?.send(`❌ **${queue.currentTrack?.title ?? '이 곡'}** 을(를) 틀지 못했습니다: ${String(error.message).slice(0, 300)}`)
      .catch(() => {});
  });

  return player;
}

function getPlayer() {
  if (!player) throw new Error('음악 기능이 아직 준비되지 않았습니다.');
  return player;
}

function getQueue(guildId) {
  return player?.nodes.get(guildId) ?? null;
}

module.exports = {
  setup,
  getPlayer,
  getQueue,
  AUDIO_OPTIONS,
  audioOptions,
  qualityMode,
  setQualityMode,
  volumeOf,
  changeVolume,
};
