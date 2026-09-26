// 음성 채널 대기 상주 (24시간 대기).
//
// 디스코드 음성 연결은 네트워크가 잠깐 끊기거나, 디스코드가 서버를 옮기거나,
// 채널이 잠깐 비는 것만으로도 떨어진다. 오래 붙어 있으려면 끊길 때마다
// 다시 붙는 쪽이 아니라, "붙어 있어야 하는데 안 붙어 있으면 붙인다"를
// 주기적으로 확인하는 쪽이 훨씬 안정적이다.
const {
  joinVoiceChannel,
  getVoiceConnection,
  VoiceConnectionStatus,
  entersState,
  entersState: _entersState,
} = require('../voice');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { db } = require('../db');

db.exec(`
  CREATE TABLE IF NOT EXISTS voice_stay (
    guild_id   TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    enabled_at INTEGER NOT NULL,
    enabled_by TEXT
  );
`);

// 붙어 있어야 하는 채널을 감시하는 주기
const WATCH_INTERVAL_MS = 60_000;
// 끊긴 뒤 다시 붙기까지 기다리는 시간 (연속 실패하면 늘어난다)
const REJOIN_BASE_MS = 5_000;
const REJOIN_MAX_MS = 5 * 60_000;

// 지워진 채널, 빠진 권한처럼 몇 초 안에 나아질 리 없는 사정은
// 계속 다시 시도해봤자 로그만 채운다. 이런 것은 "잠시 멈춤"으로 빼두고
// 아래 간격으로만 다시 확인한다. (설정을 지우지는 않는다 — 채널이나
// 권한을 되살리면 저절로 돌아와야 하므로)
//
// 봇이 서버에서 나갔거나 내보내진 경우만은 설정을 지운다. 그 서버에서는
// 더 할 수 있는 일이 없고, 남겨두면 10분마다 오류 기록에 뜰 뿐이다.
// 다시 초대받으면 그 서버에서 /음악설정 대기상주 로 다시 켜면 된다.
const PAUSE_RECHECK_MS = 10 * 60_000;

/**
 * 음악(discord-player)이 이 서버의 음성 연결을 쥐고 있는가.
 * 쥐고 있으면 대기 상주는 손대지 않는다 — 다시 들어가거나 채널을 옮기면 음악이 끊긴다.
 * 음악이 끝나 연결을 놓으면 그때 감시자가 다시 붙인다.
 * (music 은 이 파일을 부르지 않지만, 순서 문제를 피하려고 쓸 때 불러온다)
 */
function musicOwns(guildId) {
  return Boolean(require('./music').getQueue(guildId));
}

/** 읽어주기가 연결을 쓰고 있는가. 쓰는 동안 채널을 되돌리면 읽던 것이 끊긴다. */
function ttsOwns(guildId) {
  return Boolean(require('./tts').session(guildId));
}

/** 제어판에서 봇 계정으로 음성 통화 중인가 (voice-call.js). 통화는 다른 음성 라이브러리를 쓴다. */
function callOwns(guildId) {
  return require('./voice-call').active(guildId);
}

/** 음악·읽어주기·통화가 연결을 쓰고 있으면 대기 상주는 손대지 않는다 */
function busy(guildId) {
  return musicOwns(guildId) || ttsOwns(guildId) || callOwns(guildId);
}

/**
 * 이 서버에서 봇이 상주하는 음성 채널 (없거나 지워졌으면 null).
 * 다른 기능이 "사용자가 음성 채널에 없을 때 어디서 할지" 를 정할 때 쓴다.
 */
function stayChannel(guild) {
  const stay = get(guild.id);
  if (!stay) return null;
  const channel = guild.channels.cache.get(stay.channel_id);
  return channel?.isVoiceBased() ? channel : null;
}

/** guildId -> { fails, timer } */
const retry = new Map();
/** guildId -> { reason, since, lastTry } — 위 사정으로 멈춰둔 것 */
const paused = new Map();
let watcher = null;

function get(guildId) {
  return db.prepare('SELECT * FROM voice_stay WHERE guild_id = ?').get(guildId) ?? null;
}

function all() {
  return db.prepare('SELECT * FROM voice_stay').all();
}

function enable(guildId, channelId, userId) {
  db.prepare(
    'INSERT INTO voice_stay (guild_id, channel_id, enabled_at, enabled_by) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(guild_id) DO UPDATE SET channel_id = excluded.channel_id, ' +
      'enabled_at = excluded.enabled_at, enabled_by = excluded.enabled_by',
  ).run(guildId, channelId, Date.now(), userId ?? null);
}

function disable(guildId) {
  clearRetry(guildId);
  paused.delete(guildId);
  return db.prepare('DELETE FROM voice_stay WHERE guild_id = ?').run(guildId).changes > 0;
}

function clearRetry(guildId) {
  const state = retry.get(guildId);
  if (state?.timer) clearTimeout(state.timer);
  retry.delete(guildId);
}

/**
 * 다시 붙기를 잠시 멈춘다. 처음 멈출 때와 사정이 바뀔 때만 알린다 —
 * 안 그러면 봇이 나간 서버 하나가 오류 기록을 통째로 채운다.
 */
function pause(guildId, reason) {
  clearRetry(guildId);
  const was = paused.get(guildId);
  if (was?.reason !== reason) {
    console.warn(
      `[대기 상주] ${guildId} 멈춤 — ${reason}` +
        ` (${PAUSE_RECHECK_MS / 60_000}분마다 다시 확인합니다)`,
    );
  }
  paused.set(guildId, { reason, since: was?.since ?? Date.now(), lastTry: Date.now() });
}

function resume(guildId) {
  if (!paused.delete(guildId)) return false;
  console.log(`[대기 상주] ${guildId} 다시 붙었습니다`);
  return true;
}

/** 이 서버에서 봇이 지금 음성 채널에 붙어 있는지 */
function isConnected(guildId) {
  const conn = getVoiceConnection(guildId);
  if (!conn) return false;
  return (
    conn.state.status !== VoiceConnectionStatus.Destroyed &&
    conn.state.status !== VoiceConnectionStatus.Disconnected
  );
}

/** 지금 붙어 있는 채널 ID */
function currentChannelId(guildId) {
  const conn = getVoiceConnection(guildId);
  return conn?.joinConfig?.channelId ?? null;
}

/**
 * 실제로 채널에 붙는다. 이미 붙어 있으면 아무것도 하지 않는다.
 * @returns {{ ok: boolean, reason?: string }}
 */
async function connect(client, guildId, channelId) {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) {
    // 게이트웨이가 아직 서버 목록을 안 보냈을 수도 있으므로, 준비가 끝난
    // 뒤에만 "정말 없다"고 판단한다. 그 전이면 그냥 다시 시도한다.
    if (!client.isReady()) return { ok: false, reason: '아직 서버 목록을 받는 중입니다' };
    // 디스코드 장애로 잠깐 안 보이는 서버는 목록에 available=false 로 남아 있다.
    // 목록에 아예 없으면 정말로 나간 것이다.
    if (disable(guildId)) {
      console.log(`[대기 상주] ${guildId} 봇이 없는 서버라 대기 상주 설정을 지웠습니다`);
    }
    return { ok: false, reason: '봇이 이 서버에 없습니다 (내보내졌거나 나갔습니다)', gone: true };
  }

  // 디스코드 쪽 장애로 서버가 잠깐 먹통일 때가 있다. 이건 저절로 낫는다.
  if (guild.available === false) {
    return { ok: false, reason: '서버가 잠시 응답하지 않습니다 (디스코드 장애)' };
  }

  const channel = guild.channels.cache.get(channelId);
  if (!channel || channel.type !== ChannelType.GuildVoice) {
    return { ok: false, reason: '음성 채널을 찾을 수 없습니다 (삭제되었을 수 있습니다)', stuck: true };
  }

  const perms = channel.permissionsFor(guild.members.me);
  if (!perms?.has(PermissionFlagsBits.Connect)) {
    return { ok: false, reason: `${channel.name} 에 들어갈 권한이 없습니다`, stuck: true };
  }

  // 음악이나 읽어주기가 연결을 쓰고 있으면 그쪽에 맡긴다
  if (busy(guildId)) return { ok: true };

  // 이미 같은 채널에 붙어 있으면 그대로 둔다
  if (isConnected(guildId) && currentChannelId(guildId) === channelId) {
    return { ok: true };
  }

  try {
    const connection = joinVoiceChannel({
      channelId,
      guildId,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: true, // 남의 말을 들을 이유가 없으니 귀는 닫는다 (대역폭 절약)
      selfMute: false,
    });

    // 오래 붙어 있으면 리스너가 쌓여 경고가 뜬다
    connection.setMaxListeners(0);
    attachHandlers(client, connection, guildId);

    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
    clearRetry(guildId);
    resume(guildId);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: String(err.message).slice(0, 150) };
  }
}

/** 연결 하나에 붙는 자동 복구 처리 */
function attachHandlers(client, connection, guildId) {
  if (connection._keeperAttached) return;
  connection._keeperAttached = true;

  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    // 음악이 이 연결을 넘겨받았으면 끊겼을 때 다시 붙는 것도 음악(discord-player)이 한다.
    // 둘이 같이 손대면 한쪽이 연결을 부숴버린다.
    if (busy(guildId)) return;
    // 디스코드가 채널을 옮기는 중일 수도 있으니 잠깐 지켜본다.
    // 둘 중 하나로 넘어가면 스스로 회복한 것이므로 건드리지 않는다.
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
    } catch {
      // 회복 못 했으면 연결을 정리한다. 감시자가 다시 붙여준다.
      if (connection.state.status !== VoiceConnectionStatus.Destroyed) {
        connection.destroy();
      }
      scheduleRejoin(client, guildId);
    }
  });

  connection.on('error', (err) => {
    console.error(`[대기 상주] ${guildId} 음성 연결 오류: ${err.message}`);
  });
}

/** 실패 횟수에 따라 간격을 늘려가며 다시 붙는다 */
function scheduleRejoin(client, guildId) {
  const stay = get(guildId);
  if (!stay) return; // 대기 상주가 꺼졌으면 재접속하지 않는다

  const state = retry.get(guildId) ?? { fails: 0 };
  if (state.timer) clearTimeout(state.timer);

  state.fails += 1;
  const wait = Math.min(REJOIN_BASE_MS * 2 ** (state.fails - 1), REJOIN_MAX_MS);

  state.timer = setTimeout(async () => {
    const result = await connect(client, guildId, stay.channel_id);
    if (result.ok) {
      console.log(`[대기 상주] ${guildId} 재접속 성공`);
      clearRetry(guildId);
    } else if (result.gone) {
      // 설정을 지웠으니 더 할 것이 없다
    } else if (result.stuck) {
      pause(guildId, result.reason);
    } else {
      // 잠깐 끊긴 것도 계속 실패하면 결국 사정이 있는 것이다.
      // 열 번쯤 해보고 안 되면 멈춤으로 넘겨 기록이 넘치지 않게 한다.
      if (state.fails >= 10) {
        pause(guildId, result.reason);
        return;
      }
      console.warn(`[대기 상주] ${guildId} 재접속 실패 — ${result.reason}`);
      scheduleRejoin(client, guildId);
    }
  }, wait);

  retry.set(guildId, state);
}

/**
 * 봇 시작 시 호출. 저장된 채널에 붙고, 이후 주기적으로 붙어 있는지 확인한다.
 * 감시자가 있으면 재접속 로직이 실패해도 결국 복구된다.
 */
/**
 * 여러 곳에 접속하되 한 번에 몇 곳씩만 한다.
 *
 * 하나씩 기다리면 100곳이 다 붙는 데 몇 분이 걸리고, 한꺼번에 던지면
 * 디스코드가 막는다. 음성 연결은 UDP 를 새로 여는 일이라 실제로 무겁다.
 */
async function connectMany(client, rows, { concurrency = 4 } = {}) {
  const queue = [...rows];
  let failed = 0;

  const worker = async () => {
    while (queue.length) {
      const row = queue.shift();
      const result = await connect(client, row.guild_id, row.channel_id).catch((err) => ({
        ok: false,
        reason: err.message,
      }));
      if (!result.ok) {
        failed += 1;
        if (result.gone) continue;
        if (result.stuck) pause(row.guild_id, result.reason);
        else scheduleRejoin(client, row.guild_id);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));
  return failed;
}

async function restoreAll(client) {
  const rows = all();
  if (rows.length > 0) {
    console.log(`대기 상주: 음성 채널 ${rows.length}곳 접속 시도`);
    // 기다리지 않는다. 여기서 붙잡고 있으면 그동안 봇이 명령어에 답하지 못한다.
    connectMany(client, rows)
      .then((failed) => {
        if (!failed) {
          console.log(`대기 상주: ${rows.length}곳 접속 완료`);
          return;
        }
        const held = paused.size;
        console.log(
          `대기 상주: ${rows.length - failed}곳 접속, ${failed}곳 실패` +
            (held ? ` (그중 ${held}곳은 멈춤 — 위 사유 참고)` : ' (계속 다시 시도합니다)'),
        );
      })
      .catch((err) => console.error(`대기 상주: ${err.message}`));
  }

  if (watcher) clearInterval(watcher);
  watcher = setInterval(() => {
    const needConnect = [];

    for (const row of all()) {
      // 음악 재생 중이면 discord-player 가 연결을 쥐고 있으므로 건드리지 않는다
      if (busy(row.guild_id)) continue;
      if (isConnected(row.guild_id)) {
        if (currentChannelId(row.guild_id) !== row.channel_id) {
          // 다른 채널로 옮겨져 있으면 원래 채널로 돌려놓는다
          connect(client, row.guild_id, row.channel_id).catch(() => {});
        }
        continue;
      }
      if (retry.has(row.guild_id)) continue; // 이미 재접속 예약됨

      const held = paused.get(row.guild_id);
      if (held) {
        // 멈춰둔 것도 영영 버리지는 않는다. 봇을 다시 초대했거나 권한을
        // 되돌렸으면 여기서 저절로 살아난다.
        if (Date.now() - held.lastTry < PAUSE_RECHECK_MS) continue;
        held.lastTry = Date.now();
      }

      needConnect.push(row);
    }

    // 여기서도 한꺼번에 던지지 않는다. 봇을 다시 켰을 때 수십 곳이
    // 동시에 붙으려 들면 그게 곧 스스로를 막는 꼴이 된다.
    if (needConnect.length) connectMany(client, needConnect).catch(() => {});
  }, WATCH_INTERVAL_MS);
  watcher.unref();
}

/** 대기 상주 상태 요약 */
function status(client, guildId) {
  const stay = get(guildId);
  if (!stay) return { enabled: false };

  const guild = client.guilds.cache.get(guildId);
  const channel = guild?.channels.cache.get(stay.channel_id);
  const conn = getVoiceConnection(guildId);

  return {
    enabled: true,
    channelId: stay.channel_id,
    channelName: channel?.name ?? '(삭제된 채널)',
    connected: isConnected(guildId),
    state: conn?.state?.status ?? '연결 없음',
    since: stay.enabled_at,
    retrying: retry.has(guildId),
    fails: retry.get(guildId)?.fails ?? 0,
    paused: paused.get(guildId)?.reason ?? null,
    pausedSince: paused.get(guildId)?.since ?? null,
  };
}

/** 지금 멈춰둔 곳들 — 제어판·점검용 */
function stalled() {
  return [...paused.entries()].map(([guildId, v]) => ({ guildId, ...v }));
}

/** status() 결과를 한 줄로 */
function describe(s) {
  if (!s?.enabled) return '꺼짐';
  if (s.paused) return `멈춤 — ${s.paused}`;
  if (s.connected) return '붙어 있음';
  if (s.retrying) return `다시 붙는 중 (${s.fails}번째)`;
  return '붙기를 기다리는 중 (1분마다 확인)';
}

module.exports = {
  enable,
  disable,
  get,
  all,
  connect,
  restoreAll,
  status,
  describe,
  isConnected,
  stalled,
  stayChannel,
  busy,
};
