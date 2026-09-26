// 제어판에서 봇 계정으로 음성 통화를 한다.
//   PC 마이크 → 브라우저 → (웹소켓) → 봇 → 디스코드 음성 채널
//   디스코드 음성 채널 → 봇 → (웹소켓) → 브라우저 → PC 스피커
//
// 음악이 쓰는 discord-voip 는 소리를 "받는" 기능을 빼버린 판이라 여기서는
// 받기와 디스코드 종단간 암호화(DAVE)를 다 하는 @discordjs/voice 를 쓴다.
// 서버마다 음성 연결은 하나뿐이므로 통화하는 동안은 음악·읽어주기·대기 상주가 비켜선다
// (voice-keeper.js 의 busy() 가 active() 를 본다). 통화가 끝나면 대기 상주가 다시 붙는다.
//
// 오가는 소리: 48kHz 모노 16비트, 20ms(960샘플 = 1920바이트) 조각.
const { Readable } = require('node:stream');
const { PermissionFlagsBits } = require('discord.js');
const dv = require('@discordjs/voice');
const { OpusEncoder } = require('mediaplex');
const { nameOf } = require('../names');

const FRAME_SAMPLES = 960;
const FRAME_BYTES = FRAME_SAMPLES * 2; // 모노
const MAX_QUEUE = 10; // 사람마다 쌓아둘 조각 수 (0.2초). 넘으면 오래된 것부터 버린다

/** guildId -> 통화 */
const calls = new Map();

function active(guildId) {
  return calls.has(guildId);
}

/** 봇이 보낼 소리 조각(opus)을 음성 플레이어에 대주는 흐름 */
class MicStream extends Readable {
  constructor() {
    super({ objectMode: true, highWaterMark: MAX_QUEUE });
  }

  _read() {}

  feed(packet) {
    // 브라우저 쪽 시계가 조금 빠르면 조각이 쌓여 소리가 점점 늦어진다. 오래된 것을 버린다.
    while (this.readableLength >= MAX_QUEUE) this.read();
    this.push(packet);
  }
}

function monoToStereo(mono) {
  const out = Buffer.alloc(mono.length * 2);
  for (let i = 0; i < mono.length; i += 2) {
    const s = mono.readInt16LE(i);
    out.writeInt16LE(s, i * 2);
    out.writeInt16LE(s, i * 2 + 2);
  }
  return out;
}

/** 여러 사람 소리를 한 조각으로 섞는다 (스테레오 → 모노) */
function mix(frames) {
  const out = Buffer.alloc(FRAME_BYTES);
  for (let i = 0; i < FRAME_SAMPLES; i++) {
    let sum = 0;
    for (const f of frames) {
      if (f.length >= (i + 1) * 4) sum += (f.readInt16LE(i * 4) + f.readInt16LE(i * 4 + 2)) / 2;
    }
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(sum))), i * 2);
  }
  return out;
}

/**
 * 통화를 시작한다. ws 는 ws-lite 의 연결.
 * @returns {Promise<{channel:string}>}
 */
async function start(client, ws, guildId, channelId) {
  const guild = client.guilds.cache.get(String(guildId));
  if (!guild) throw new Error('그런 서버가 없습니다.');
  const channel = guild.channels.cache.get(String(channelId));
  if (!channel?.isVoiceBased()) throw new Error('음성 채널이 아닙니다.');
  const perms = channel.permissionsFor(guild.members.me);
  if (!perms?.has(PermissionFlagsBits.Connect)) throw new Error(`${channel.name} 에 들어갈 권한이 없습니다.`);

  const queue = require('./music').getQueue(guild.id);
  if (queue && (queue.isPlaying() || queue.tracks.size > 0)) {
    throw new Error('이 서버에서 음악이 나오는 중입니다. 음악을 멈춘 뒤 들어가세요.');
  }
  if (require('./tts').session(guild.id)) {
    throw new Error('이 서버에서 읽어주기를 쓰는 중입니다. /읽어주기 끄기 뒤에 들어가세요.');
  }

  // 같은 브라우저가 이미 다른 곳에서 통화 중이면 먼저 끝낸다 (디스코드처럼 한 곳에만)
  for (const [id, call] of calls) {
    if (call.ws === ws || id === guild.id) stop(client, id, '다른 채널로 옮김');
  }

  const call = {
    guildId: guild.id,
    channelId: channel.id,
    channelName: channel.name,
    ws,
    muted: false,
    deafened: false,
    queues: new Map(),
    decoders: new Map(),
    names: new Map(),
    encoder: new OpusEncoder(48000, 2),
    mic: new MicStream(),
    connection: null,
    player: null,
    timer: null,
  };
  // 먼저 표시해야 대기 상주 감시자가 끼어들지 않는다
  calls.set(guild.id, call);

  try {
    queue?.delete();
    // 음악·대기 상주가 쥐고 있던 연결(discord-voip)을 놓는다
    require('../voice').getVoiceConnection(guild.id)?.destroy();

    const connection = dv.joinVoiceChannel({
      channelId: channel.id,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: false,
      selfMute: !perms.has(PermissionFlagsBits.Speak),
    });
    call.connection = connection;
    await dv.entersState(connection, dv.VoiceConnectionStatus.Ready, 20_000);

    connection.on('stateChange', (_, next) => {
      if (next.status === dv.VoiceConnectionStatus.Disconnected) {
        // 잠깐 끊긴 것이면 저절로 다시 붙는다. 5초 안에 안 붙으면 끝낸다.
        Promise.race([
          dv.entersState(connection, dv.VoiceConnectionStatus.Signalling, 5_000),
          dv.entersState(connection, dv.VoiceConnectionStatus.Connecting, 5_000),
        ]).catch(() => stop(client, guild.id, '음성 연결이 끊겼습니다'));
      } else if (next.status === dv.VoiceConnectionStatus.Destroyed && calls.get(guild.id) === call) {
        stop(client, guild.id, '음성 연결이 끝났습니다');
      }
    });

    // 보내기: 마이크 조각을 그대로 흘려보낸다 (없으면 조용히 기다린다)
    const player = dv.createAudioPlayer({
      behaviors: { noSubscriber: dv.NoSubscriberBehavior.Play, maxMissedFrames: Infinity },
    });
    player.on('error', (err) => console.warn(`[통화] 보내기 오류: ${err.message}`));
    player.play(dv.createAudioResource(call.mic, { inputType: dv.StreamType.Opus }));
    connection.subscribe(player);
    call.player = player;

    // 받기: 말하기 시작한 사람마다 소리를 받아 풀어서 쌓아둔다
    const receiver = connection.receiver;
    receiver.speaking.on('start', (userId) => listen(client, call, userId));
    receiver.speaking.on('end', (userId) => ws.sendText({ t: 'speaking', id: userId, on: false }));

    startMixer(call);
  } catch (err) {
    stop(client, guild.id, null);
    throw new Error(`들어가지 못했습니다 — ${err.message}`);
  }

  console.log(`[통화] ${guild.name} / ${channel.name} 에 들어감 (제어판)`);
  return { guildId: guild.id, channelId: channel.id, channel: channel.name, guild: guild.name };
}

function listen(client, call, userId) {
  if (userId === client.user.id) return;
  call.ws.sendText({ t: 'speaking', id: userId, on: true });
  if (call.decoders.has(userId)) return;

  const decoder = new OpusEncoder(48000, 2);
  call.decoders.set(userId, decoder);
  const stream = call.connection.receiver.subscribe(userId, {
    end: { behavior: dv.EndBehaviorType.AfterSilence, duration: 1000 },
  });
  stream.on('data', (packet) => {
    if (call.deafened) return;
    let pcm;
    try {
      pcm = decoder.decode(packet);
    } catch {
      return; // 깨진 조각 하나는 넘어간다
    }
    let q = call.queues.get(userId);
    if (!q) call.queues.set(userId, (q = []));
    q.push(pcm);
    if (q.length > MAX_QUEUE) q.shift();
  });
  const done = () => {
    call.decoders.delete(userId);
    call.queues.delete(userId);
  };
  stream.on('end', done);
  stream.on('error', done);
}

/**
 * 20ms 마다 사람들 소리를 섞어 브라우저로 보낸다.
 * 윈도우는 타이머가 15ms 단위로 튀므로 10ms 마다 돌며 "지금까지 보냈어야 할 수" 만큼 보낸다.
 */
function startMixer(call) {
  const begin = performance.now();
  let sent = 0;
  call.timer = setInterval(() => {
    const due = Math.floor((performance.now() - begin) / 20);
    // 봇이 잠깐 멈췄다 풀려도 한꺼번에 몰아 보내지 않는다
    if (due - sent > 5) sent = due - 5;
    while (sent < due) {
      sent += 1;
      const frames = [];
      for (const q of call.queues.values()) {
        const f = q.shift();
        if (f) frames.push(f);
      }
      if (frames.length && !call.deafened) call.ws.sendBinary(mix(frames));
    }
  }, 10);
}

/** 브라우저가 보낸 마이크 조각 하나 */
function micFrame(call, pcm) {
  if (!call || call.muted || !call.player || pcm.length !== FRAME_BYTES) return;
  try {
    call.mic.feed(call.encoder.encode(monoToStereo(pcm)));
  } catch (err) {
    console.warn(`[통화] 마이크 소리를 묶지 못했습니다: ${err.message}`);
  }
}

/** 음소거 / 헤드셋 끄기. 디스코드에도 마이크·헤드셋 아이콘으로 보인다. */
function setFlags(call, { muted, deafened }) {
  if (typeof muted === 'boolean') call.muted = muted;
  if (typeof deafened === 'boolean') {
    call.deafened = deafened;
    if (deafened) call.queues.clear();
  }
  const cfg = call.connection?.joinConfig;
  if (cfg) {
    call.connection.rejoin({
      channelId: cfg.channelId,
      selfMute: call.muted || call.deafened,
      selfDeaf: call.deafened,
    });
  }
}

function stop(client, guildId, reason) {
  const call = calls.get(guildId);
  if (!call) return false;
  calls.delete(guildId);
  clearInterval(call.timer);
  call.mic.push(null);
  call.player?.stop(true);
  try {
    if (call.connection && call.connection.state.status !== dv.VoiceConnectionStatus.Destroyed) {
      call.connection.destroy();
    }
  } catch {
    // 이미 끝난 연결
  }
  if (reason) {
    call.ws.sendText({ t: 'ended', guildId, reason });
    console.log(`[통화] ${call.channelName} 에서 나옴 — ${reason}`);
  }

  // 대기 상주가 켜져 있으면 원래 자리로 돌아간다
  const keeper = require('./voice-keeper');
  const stay = keeper.get(guildId);
  if (stay) {
    setTimeout(() => {
      if (!active(guildId)) keeper.connect(client, guildId, stay.channel_id).catch(() => {});
    }, 1500);
  }
  return true;
}

/** 웹소켓 하나를 통화 조종판으로 쓴다 */
function attach(client, ws) {
  const mine = () => [...calls.values()].find((c) => c.ws === ws) ?? null;

  ws.on('binary', (data) => micFrame(mine(), data));
  ws.on('text', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    try {
      if (msg.t === 'join') {
        const info = await start(client, ws, msg.guildId, msg.channelId);
        const call = calls.get(info.guildId);
        if (call && (msg.muted || msg.deafened)) setFlags(call, msg);
        ws.sendText({ t: 'joined', ...info });
      } else if (msg.t === 'flags') {
        const call = mine();
        if (call) setFlags(call, msg);
      } else if (msg.t === 'leave') {
        const call = mine();
        if (call) stop(client, call.guildId, '나가기를 눌렀습니다');
      } else if (msg.t === 'ping') {
        ws.sendText({ t: 'pong', at: msg.at });
      }
    } catch (err) {
      ws.sendText({ t: 'error', message: err.message });
    }
  });
  // 브라우저 탭을 닫으면 통화도 끝낸다
  ws.on('close', () => {
    const call = mine();
    if (call) stop(client, call.guildId, '제어판 창이 닫혔습니다');
  });
}

/** 제어판 화면에 보여줄 지금 통화 */
function describe(client) {
  return [...calls.values()].map((c) => ({
    guildId: c.guildId,
    channelId: c.channelId,
    channel: c.channelName,
    guild: client.guilds.cache.get(c.guildId)?.name ?? '',
    muted: c.muted,
    deafened: c.deafened,
    speaking: [...c.queues.keys()].map((id) => nameOf(client.users.cache.get(id))),
  }));
}

module.exports = { attach, active, describe, stop, FRAME_BYTES };
