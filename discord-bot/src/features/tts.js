// 글자를 소리로 바꿔 음성 채널에서 읽어준다.
//
// 왜 Edge TTS 인가:
//   이 PC 윈도우에는 한국어 목소리가 아예 없다 (영어 David·Zira 뿐).
//   음성 팩을 깔아도 품질이 평범한데, Edge TTS 는 훨씬 자연스럽고 무료다.
//   대신 인터넷이 필요하다 — 안 되면 그렇다고 알려준다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  createAudioPlayer,
  createAudioResource,
  joinVoiceChannel,
  entersState,
  VoiceConnectionStatus,
  AudioPlayerStatus,
  NoSubscriberBehavior,
  StreamType,
} = require('../voice');
const { PermissionFlagsBits } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS tts_config (
    guild_id   TEXT PRIMARY KEY,
    channel_id TEXT,
    voice      TEXT NOT NULL DEFAULT 'ko-KR-SunHiNeural',
    speed      INTEGER NOT NULL DEFAULT 0,
    read_names INTEGER NOT NULL DEFAULT 1
  );
`);

const VOICES = {
  'ko-KR-SunHiNeural': '선히 (여성)',
  'ko-KR-InJoonNeural': '인준 (남성)',
  'ko-KR-HyunsuMultilingualNeural': '현수 (남성, 여러 언어)',
};

const DEFAULT_VOICE = 'ko-KR-SunHiNeural';
const MAX_CHARS = 200;
const CACHE_DIR = path.join(os.tmpdir(), 'discord-bot-tts');

const configCache = new Map();

function getConfig(guildId) {
  const hit = configCache.get(guildId);
  if (hit) return hit;

  let row = db.prepare('SELECT * FROM tts_config WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT INTO tts_config (guild_id) VALUES (?)').run(guildId);
    row = db.prepare('SELECT * FROM tts_config WHERE guild_id = ?').get(guildId);
  }
  configCache.set(guildId, row);
  return row;
}

function setConfig(guildId, patch) {
  getConfig(guildId);
  const keys = Object.keys(patch);
  if (!keys.length) return;
  db.prepare(
    `UPDATE tts_config SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE guild_id = ?`,
  ).run(...keys.map((k) => patch[k]), guildId);
  configCache.delete(guildId);
}

/**
 * 읽어줄 수 있게 글을 다듬는다.
 *
 * 링크를 그대로 읽으면 "에이치티티피에스 콜론 슬래시..." 가 되어 못 듣는다.
 * 멘션·이모지도 마찬가지라 알아들을 수 있는 말로 바꾼다.
 */
function clean(text, guild) {
  let out = String(text ?? '');

  out = out.replace(/https?:\/\/\S+/g, ' 링크 ');
  out = out.replace(/<a?:(\w+):\d+>/g, ' $1 '); // 서버 이모지는 이름만
  out = out.replace(/<@!?(\d+)>/g, (_, id) => {
    const m = guild?.members?.cache?.get(id);
    return ` ${m?.displayName ?? '누군가'} `;
  });
  out = out.replace(/<#(\d+)>/g, (_, id) => {
    const c = guild?.channels?.cache?.get(id);
    return ` ${c?.name ?? '채널'} `;
  });
  out = out.replace(/<@&(\d+)>/g, (_, id) => {
    const r = guild?.roles?.cache?.get(id);
    return ` ${r?.name ?? '역할'} `;
  });
  out = out.replace(/```[\s\S]*?```/g, ' 코드 ');
  out = out.replace(/[*_~`|>]/g, ''); // 굵게·기울임 표시는 소리에 안 나온다
  out = out.replace(/\s+/g, ' ').trim();

  return out.slice(0, MAX_CHARS);
}

/** 소리 파일을 만든다. 같은 말은 다시 만들지 않고 쓰던 것을 준다. */
async function synth(text, { voice = DEFAULT_VOICE, speed = 0 } = {}) {
  if (!text) throw new Error('읽을 말이 없습니다.');

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const key = crypto.createHash('sha1').update(`${voice}|${speed}|${text}`).digest('hex').slice(0, 16);
  const file = path.join(CACHE_DIR, `${key}.mp3`);
  if (fs.existsSync(file)) return file;

  // 쓸 때만 불러온다. 이 기능을 안 쓰는 사람에게 부담을 주지 않으려고.
  const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
  const tts = new MsEdgeTTS();

  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const options = speed ? { rate: `${speed > 0 ? '+' : ''}${speed}%` } : undefined;
  const { audioStream } = tts.toStream(text, options);

  const chunks = [];
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('소리를 만드는 데 너무 오래 걸립니다.')), 20_000);
    audioStream.on('data', (c) => chunks.push(c));
    audioStream.on('end', () => {
      clearTimeout(timer);
      resolve();
    });
    audioStream.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });

  // 연결을 닫아준다. 안 하면 프로세스가 안 끝난다.
  try {
    tts.close?.();
  } catch {
    // 닫기에 실패해도 소리는 이미 다 받았다
  }

  const buf = Buffer.concat(chunks);
  if (!buf.length) throw new Error('소리가 만들어지지 않았습니다. 인터넷 연결을 확인해주세요.');

  fs.writeFileSync(file, buf);
  return file;
}

// 서버마다 하나씩. { connection, player, queue, channelId }
const sessions = new Map();

function session(guildId) {
  return sessions.get(guildId) ?? null;
}

/** 음성 채널에 들어가 읽을 준비를 한다. */
async function join(channel) {
  const guildId = channel.guild.id;
  const existing = sessions.get(guildId);
  if (existing && existing.channelId === channel.id) return existing;

  const me = channel.guild.members.me;
  const perms = channel.permissionsFor(me);
  if (!perms?.has(PermissionFlagsBits.Connect) || !perms?.has(PermissionFlagsBits.Speak)) {
    throw new Error(`${channel.name} 에 들어가거나 말할 권한이 없습니다.`);
  }

  if (require('./voice-call').active(guildId)) {
    throw new Error('제어판에서 봇으로 음성 통화 중입니다. 통화가 끝난 뒤 해주세요.');
  }
  // 음성 연결은 서버마다 하나뿐이다. 읽어주기가 끼어들면 음악 소리가 끊기고 멈춘 채로 남는다.
  const queue = require('./music').getQueue(guildId);
  if (queue && (queue.isPlaying() || queue.tracks.size > 0)) {
    throw new Error('음악이 나오는 동안에는 읽어주기를 쓸 수 없습니다. 음악이 끝나거나 멈춘 뒤 해주세요.');
  }
  // 음악은 끝났는데 대기 상주로 연결만 쥐고 있으면 놓게 한다
  queue?.delete();

  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfDeaf: true,
    selfMute: false,
  });
  connection.setMaxListeners(0);

  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Play },
  });
  const subscription = connection.subscribe(player);

  await entersState(connection, VoiceConnectionStatus.Ready, 20_000);

  const s = { connection, player, subscription, queue: [], speaking: false, channelId: channel.id };
  sessions.set(guildId, s);

  player.on(AudioPlayerStatus.Idle, () => {
    s.speaking = false;
    next(guildId);
  });
  player.on('error', (err) => {
    console.error(`[TTS] 재생 오류 — ${err.message}`);
    s.speaking = false;
    next(guildId);
  });

  return s;
}

function leave(guildId) {
  const s = sessions.get(guildId);
  if (!s) return false;
  s.queue.length = 0;
  sessions.delete(guildId);
  try {
    s.player.stop(true);
    s.subscription?.unsubscribe();
    // 대기 상주 중이면 나가지 않는다. 다른 채널에서 읽고 있었으면 상주 채널로 돌아간다.
    const stay = require('./voice-keeper').get(guildId);
    if (!stay) s.connection.destroy();
    else if (s.channelId !== stay.channel_id) {
      s.connection.rejoin({ channelId: stay.channel_id, selfDeaf: true, selfMute: false });
    }
  } catch {
    // 이미 끊겼으면 그만이다
  }
  return true;
}

/**
 * 음악이 연결을 넘겨받을 때 부른다. 읽던 것을 멈추고 자리만 비킨다.
 * leave() 와 달리 연결은 끊지 않는다 — 음악이 같은 연결을 이어서 쓴다.
 */
function release(guildId) {
  const s = sessions.get(guildId);
  if (!s) return false;
  s.queue.length = 0;
  try {
    s.player.stop(true);
    s.subscription?.unsubscribe();
  } catch {
    // 이미 멈췄으면 그만이다
  }
  sessions.delete(guildId);
  return true;
}

/** 대기열에서 다음 것을 읽는다. */
function next(guildId) {
  const s = sessions.get(guildId);
  if (!s || s.speaking) return;

  const file = s.queue.shift();
  if (!file) return;

  s.speaking = true;
  // mp3 를 그대로 넘긴다. ffmpeg 이 알아서 처리한다.
  s.player.play(createAudioResource(file, { inputType: StreamType.Arbitrary }));
}

/** 읽을 것을 대기열에 넣는다. */
async function speak(guildId, text, options) {
  const s = sessions.get(guildId);
  if (!s) throw new Error('음성 채널에 들어가 있지 않습니다.');

  // 한 번에 너무 쌓이면 한참 뒤에야 읽는다. 적당히 끊는다.
  if (s.queue.length >= 10) throw new Error('읽을 것이 너무 많이 밀려 있습니다.');

  const file = await synth(text, options);
  s.queue.push(file);
  next(guildId);
  return s.queue.length;
}

/** 오래된 소리 파일을 치운다. */
function sweep(hours = 24) {
  let removed = 0;
  const limit = Date.now() - hours * 3600 * 1000;
  try {
    for (const f of fs.readdirSync(CACHE_DIR)) {
      const full = path.join(CACHE_DIR, f);
      if (fs.statSync(full).mtimeMs < limit) {
        fs.unlinkSync(full);
        removed += 1;
      }
    }
  } catch {
    // 폴더가 아직 없으면 치울 것도 없다
  }
  return removed;
}

module.exports = {
  VOICES,
  DEFAULT_VOICE,
  MAX_CHARS,
  CACHE_DIR,
  getConfig,
  setConfig,
  clean,
  synth,
  join,
  leave,
  release,
  speak,
  session,
  sweep,
};
