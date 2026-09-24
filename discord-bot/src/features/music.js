const { Player } = require('discord-player');
const { EmbedBuilder } = require('discord.js');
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

/** 그 서버의 음질 설정을 반영한 재생 옵션. */
function audioOptions(guildId) {
  return { ...AUDIO_OPTIONS, disableVolume: qualityMode(guildId) === 'pure' };
}

/** 봇 시작 시 한 번 호출한다. */
async function setup(client) {
  player = new Player(client);

  // 유튜브를 비롯한 링크는 yt-dlp 로 받아서 로컬 파일로 재생한다 (features/ytdlp.js).
  // discord-player 의 유튜브 추출기를 쓰지 않는 이유는, 받아두면 네트워크가 잠깐
  // 막혀도 소리가 끊기지 않고 다음부터는 곧바로 나오기 때문이다.

  // 사운드클라우드 · 첨부파일 · Vimeo · 애플뮤직 · 스포티파이 등
  try {
    const { DefaultExtractors } = require('@discord-player/extractor');
    await player.extractors.loadMulti(DefaultExtractors);
    console.log(`음악: 기본 추출기 ${DefaultExtractors.length}종 등록 완료`);
  } catch (err) {
    console.warn(`음악: 기본 추출기 등록 실패 — ${err.message}`);
  }

  // 음성 채널마다 쓸 수 있는 대역폭이 다르다 (부스트하면 올라간다).
  // 'auto' 로 두면 채널이 허용하는 최대치에 맞춰 보내므로 소리가 가장 덜 뭉갠다.
  player.events.on('connection', (queue) => {
    try {
      queue.node.setBitrate('auto');
    } catch (err) {
      console.warn(`[음악] 음질 설정 실패: ${err.message}`);
    }
  });

  player.events.on('playerStart', (queue, track) => {
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('재생 시작')
      .setDescription(`**${track.title}**`)
      .addFields(
        { name: '길이', value: track.duration || '알 수 없음', inline: true },
        { name: '요청', value: `${track.requestedBy ?? '알 수 없음'}`, inline: true },
      );
    if (track.thumbnail) embed.setThumbnail(track.thumbnail);
    queue.metadata?.channel?.send({ embeds: [embed] }).catch(() => {});
  });

  player.events.on('emptyQueue', (queue) => {
    queue.metadata?.channel?.send('대기열이 비어 음성 채널에서 나갑니다.').catch(() => {});
  });

  player.events.on('emptyChannel', (queue) => {
    queue.metadata?.channel?.send('음성 채널에 아무도 없어 나갑니다.').catch(() => {});
  });

  player.events.on('error', (queue, error) => {
    console.error('[음악] 오류:', error.message);
    queue.metadata?.channel?.send(`재생 중 오류가 발생했습니다: ${error.message}`).catch(() => {});
  });

  player.events.on('playerError', (queue, error) => {
    console.error('[음악] 재생 오류:', error.message);
    queue.metadata?.channel?.send(`트랙 재생에 실패했습니다: ${error.message}`).catch(() => {});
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
};
