// 제어판이 부르는 실제 동작들.
//
// 화면(panel-ui.js)과 서버(panel.js)에서 떼어놓은 이유는,
// 여기만 보면 "제어판으로 무엇을 할 수 있는가" 가 한눈에 들어오게 하려는 것이다.
//
// 지켜야 할 것: 토큰과 API 키는 어떤 경로로도 내보내지 않는다. 있는지 없는지만 센다.
const fs = require('node:fs');
const path = require('node:path');

const presence = require('./presence');
const botadmin = require('./botadmin');
const ws = require('./workspace');
const library = require('./library');
const music = require('./music');
const ytdlp = require('./ytdlp');
const pool = require('./ai-pool');
const serverlog = require('./serverlog');
const stats = require('./stats');
const tools = require('../tools');
const access = require('../command-access');
const keeper = require('./voice-keeper');
const { getConfig } = require('../db');
const { nameOf } = require('../names');

const LOG_DIR = path.join(__dirname, '..', '..', 'logs');

/** 지금 상태를 한 덩어리로 모아준다. 화면은 이것만 보고 그린다. */
async function state(client) {
  const p = presence.get();

  return {
    bot: {
      name: nameOf(client.user),
      username: client.user.username,
      id: client.user.id,
      avatar: client.user.displayAvatarURL({ size: 128 }),
      banner: client.user.bannerURL({ size: 512 }) ?? null,
      bio: client.application?.description ?? '',
      uptimeSeconds: Math.floor(process.uptime()),
      ping: Math.max(0, Math.round(client.ws.ping)),
      commands: client.commands.size,
      contextMenus: client.contextMenus?.size ?? 0,
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    },
    presence: { ...p, url: p.url ?? "", shown: presence.describe(p) },
    // 서버가 100곳을 넘어가면 목록에 자세한 것까지 담을 수 없다.
    // 여기서는 이름과 인원만 주고, 자세한 것은 고른 서버만 따로 물어보게 한다.
    // (음악이 도는 곳은 몇 곳 안 되므로 그것만 미리 표시해준다)
    guildCount: client.guilds.cache.size,
    memberCount: client.guilds.cache.reduce((a, g) => a + g.memberCount, 0),
    guilds: [...client.guilds.cache.values()]
      .sort((a, b) => b.memberCount - a.memberCount)
      .slice(0, 50)
      .map((g) => ({
        id: g.id,
        name: g.name,
        members: g.memberCount,
        playing: Boolean(music.getQueue(g.id)?.currentTrack),
      })),
    // 지금 음악이 도는 곳만 자세히
    playing: [...client.guilds.cache.values()]
      .map((g) => ({ id: g.id, name: g.name, quality: music.qualityMode(g.id), voice: queueInfo(g.id) }))
      .filter((g) => g.voice),
    admins: botadmin.list(),
    // probeAll() 은 도구를 전부 실행해 보느라 봇을 몇 초씩 멈춘다. 5초마다 불리는 곳이라 기억해 둔 것을 쓴다
    tools: tools.cachedProbes().map((t) => ({
      label: t.label,
      ok: t.ok,
      detail: t.ok ? String(t.version).split('\n')[0].slice(0, 48) : t.reason,
    })),
    ai: await aiInfo(),
    library: library.count({ cached: true }),
    workspace: ws.ready() ? ws.counts() : null,
  };
}

function logInfo(guild) {
  const cfg = serverlog.getConfig(guild.id);
  if (!cfg.channel_id) return null;
  const channel = guild.channels.cache.get(cfg.channel_id);
  return {
    channel: channel?.name ?? '(사라진 채널)',
    kinds: Object.keys(serverlog.KINDS).filter((k) => serverlog.isOn(cfg, k)),
  };
}

function queueInfo(guildId) {
  const queue = music.getQueue(guildId);
  if (!queue?.currentTrack) return null;

  const REPEAT_LABEL = ['끄기', '이 곡 반복', '대기열 반복', '자동 재생'];
  return {
    channel: queue.channel?.name ?? null,
    title: queue.currentTrack.title,
    duration: queue.currentTrack.duration,
    paused: queue.node.isPaused(),
    volume: queue.node.volume,
    repeat: REPEAT_LABEL[queue.repeatMode] ?? '끄기',
    repeatMode: queue.repeatMode,
    upcoming: queue.tracks.toArray().slice(0, 10).map((t) => t.title),
    total: queue.tracks.size,
  };
}

async function aiInfo() {
  const s = await pool.status();
  return {
    mode: s.mode,
    usable: s.usable,
    providers: s.providers.map((p) => ({
      name: p.name,
      type: p.type,
      model: p.model,
      enabled: p.enabled,
      reachable: p.reachable,
      // 키 "값" 은 절대 넘기지 않는다. 몇 개가 쓸 만한지만 센다.
      keysReady: p.ready,
      keysTotal: p.keys.length,
    })),
  };
}

/** 봇 표시 바꾸기 */
function setPresence(client, body) {
  const text = String(body.text ?? '').slice(0, 128);
  const type = presence.TYPES[body.type] ? body.type : 'playing';
  const status = presence.STATUSES[body.status] ? body.status : 'online';
  const url = String(body.url ?? '').trim();

  presence.save({ text, type, status, url });
  const now = presence.apply(client);
  // 밖에서 바꾼 것이 실제로 봇에 들어갔는지 확인할 길이 있어야 한다
  console.log(`제어판: 표시를 "${presence.describe(now)}" 로 바꿨습니다`);

  // 주소는 있으면 좋고 없어도 된다. 막지 않고 결과만 알려준다.
  const note =
    type === 'streaming' && url && !presence.isStreamUrl(url)
      ? ' (주소는 트위치·유튜브만 눌러서 갈 수 있게 됩니다. 글자는 그대로 뜹니다)'
      : '';
  return { shown: presence.describe(now) + note };
}

/** 봇 프로필 바꾸기 */
async function setProfile(client, body) {
  const value = String(body.value ?? '').trim();

  switch (body.action) {
    case 'name': {
      if (value.length < 2 || value.length > 32) throw new Error('이름은 2~32자여야 합니다.');
      await client.user.setUsername(value);
      return { done: `이름을 ${value} 로 바꿨습니다. (디스코드가 변경 횟수를 제한합니다)` };
    }
    case 'bio':
      await client.application.edit({ description: value.slice(0, 400) });
      return { done: value ? '소개를 바꿨습니다.' : '소개를 지웠습니다.' };
    case 'avatar':
    case 'banner': {
      if (!/^https?:\/\/.+/i.test(value)) throw new Error('그림 주소를 넣어주세요.');
      if (body.action === 'avatar') await client.user.setAvatar(value);
      else await client.user.setBanner(value);
      return { done: body.action === 'avatar' ? '프로필 사진을 바꿨습니다.' : '배너를 바꿨습니다.' };
    }
    default:
      throw new Error('모르는 항목입니다.');
  }
}

/** 음악 조작 */
function controlMusic(client, body) {
  const guild = client.guilds.cache.get(String(body.guildId));
  if (!guild) throw new Error('그런 서버가 없습니다.');

  // 음질은 재생 중이 아니어도 바꿀 수 있다
  if (body.action === 'quality') {
    const mode = body.value === 'pure' ? 'pure' : 'normal';
    music.setQualityMode(guild.id, mode);
    return {
      done:
        mode === 'pure'
          ? '최고 음질로 바꿨습니다. 다음 곡부터 적용됩니다. (볼륨 조절 불가)'
          : '보통으로 바꿨습니다. 다음 곡부터 적용됩니다.',
    };
  }

  const queue = music.getQueue(guild.id);
  if (!queue?.currentTrack) throw new Error('재생 중인 음악이 없습니다.');

  switch (body.action) {
    case 'skip':
      queue.node.skip();
      return { done: '건너뛰었습니다.' };
    case 'pause':
      queue.node.pause();
      return { done: '멈췄습니다.' };
    case 'resume':
      queue.node.resume();
      return { done: '이어서 재생합니다.' };
    case 'stop':
      queue.delete();
      return { done: '정지하고 나갔습니다.' };
    case 'shuffle':
      queue.tracks.shuffle();
      return { done: '대기열을 섞었습니다.' };
    case 'repeat': {
      const mode = Number(body.value);
      if (![0, 1, 2, 3].includes(mode)) throw new Error('모르는 반복 방식입니다.');
      queue.setRepeatMode(mode);
      return { done: ['반복을 껐습니다.', '이 곡을 무한 반복합니다.', '대기열을 무한 반복합니다.', '자동 재생을 켰습니다.'][mode] };
    }
    case 'volume': {
      if (music.qualityMode(guild.id) === 'pure') {
        throw new Error('최고 음질에서는 볼륨을 조절할 수 없습니다. 음질을 보통으로 바꾸세요.');
      }
      const v = Math.max(0, Math.min(100, Number(body.value) || 0));
      queue.node.setVolume(v);
      return { done: `볼륨 ${v}%` };
    }
    default:
      throw new Error('모르는 동작입니다.');
  }
}

/** AI 설정 */
async function controlAi(body) {
  if (body.action === 'mode') {
    if (!['auto', 'local', 'cloud'].includes(body.value)) throw new Error('모르는 모드입니다.');
    pool.setMode(body.value);
    return { done: `AI 모드를 ${{ auto: '자동', local: '로컬만', cloud: '온라인만' }[body.value]} 로 바꿨습니다.` };
  }
  if (body.action === 'resetKeys') {
    const n = pool.resetKeys();
    return { done: n > 0 ? `키 상태 ${n}건을 되살렸습니다.` : '되살릴 것이 없습니다.' };
  }
  throw new Error('모르는 동작입니다.');
}

// 받기는 오래 걸리므로 시작만 하고 진행 상황은 따로 물어보게 한다
const downloads = new Map();
let downloadSeq = 0;

function startDownload(body) {
  const url = String(body.url ?? '').trim();
  if (!ytdlp.canTry(url)) throw new Error('http(s) 로 시작하는 주소여야 합니다.');

  const id = String(++downloadSeq);
  const mode = ['video', 'audio', 'best'].includes(body.mode) ? body.mode : 'video';
  const height = Number(body.height) || 720;
  const job = { id, url, state: 'working', title: null, message: '시작하는 중', files: [] };
  downloads.set(id, job);

  ytdlp
    .fetchMedia(url, ws.DIRS.downloads, {
      mode,
      height,
      onStart: (meta) => {
        job.title = meta.title;
        job.message = `${meta.site} 에서 받는 중 (${ytdlp.formatSeconds(meta.seconds)})`;
      },
    })
    .then((r) => {
      job.state = 'done';
      job.title = r.title;
      job.files = r.files.map((f) => ({
        name: path.basename(f),
        mb: (fs.statSync(f).size / 1024 / 1024).toFixed(1),
      }));
      job.message = '다 받았습니다';
      library.scan(true);
    })
    .catch((err) => {
      job.state = 'failed';
      job.message = err.message;
    });

  return { id };
}

function downloadState(id) {
  return downloads.get(String(id)) ?? { state: 'failed', message: '그런 작업이 없습니다.' };
}

/** 로그 읽기. 정상 출력과 오류를 시간순으로 섞어 준다. */
function readLog(lines = 200) {
  const out = [];
  for (const [file, kind] of [
    ['bot.log', 'out'],
    ['bot-error.log', 'err'],
  ]) {
    let text = '';
    try {
      text = fs.readFileSync(path.join(LOG_DIR, file), 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const at = /^\[(\d\d-\d\d \d\d:\d\d:\d\d)\]/.exec(line);
      out.push({ kind, at: at?.[1] ?? '', text: line });
    }
  }
  // 시각이 붙은 줄은 시간순으로. 시각이 없는 줄(스택 등)은 뒤에 둔다.
  out.sort((a, b) => (a.at && b.at ? a.at.localeCompare(b.at) : 0));
  return out.slice(-lines);
}

/** 서버별 설정 훑어보기 */
function guildSettings(client, guildId) {
  const guild = client.guilds.cache.get(String(guildId));
  if (!guild) throw new Error('그런 서버가 없습니다.');
  const cfg = getConfig(guild.id);

  const named = (id) => (id ? (guild.channels.cache.get(id)?.name ?? '(사라짐)') : null);
  return {
    id: guild.id,
    name: guild.name,
    members: guild.memberCount,
    nickname: guild.members.me.nickname ?? '',
    voice: queueInfo(guild.id),
    stay: (() => {
      const s = keeper.status(client, guild.id);
      return s.enabled ? { channel: s.channelName, state: keeper.describe(s) } : null;
    })(),
    // 앱 알림을 어디로 보낼지 고를 수 있게 글 채널 목록을 준다
    textChannels: [...guild.channels.cache.values()]
      .filter((c) => c.isTextBased() && !c.isVoiceBased())
      .sort((a, b) => a.rawPosition - b.rawPosition)
      .slice(0, 200)
      .map((c) => ({ id: c.id, name: c.name })),
    notifyChannel: ws.notifyChannel(),
    welcomeChannel: named(cfg.welcome_channel),
    welcomeRole: cfg.welcome_role ? (guild.roles.cache.get(cfg.welcome_role)?.name ?? '(사라짐)') : null,
    filter: Boolean(cfg.filter_enabled),
    spam: Boolean(cfg.spam_enabled),
    modLog: named(cfg.log_channel),
    quality: music.qualityMode(guild.id),
    serverLog: logInfo(guild),
  };
}

/** 이 서버에서만 쓸 봇 별명 (다른 서버에는 영향 없음) */
async function setNickname(client, body) {
  const guild = client.guilds.cache.get(String(body.guildId));
  if (!guild) throw new Error('그런 서버가 없습니다.');

  const nick = String(body.value ?? '').trim().slice(0, 32);
  await guild.members.me.setNickname(nick || null, '제어판에서 바꿈');
  return { done: nick ? `${guild.name} 에서 ${nick} 로 부릅니다.` : '원래 이름으로 되돌렸습니다.' };
}

/** 앱이 보낸 알림을 받을 채널 */
async function setLinkChannel(client, body) {
  const id = String(body.channelId ?? '').trim();

  if (!id) {
    ws.setNotifyChannel(null);
    return { done: '앱 알림을 껐습니다.' };
  }

  const channel = await client.channels.fetch(id).catch(() => null);
  if (!channel?.isTextBased()) throw new Error('그런 채널이 없습니다.');

  ws.setNotifyChannel(id);
  return { done: `앱 알림을 #${channel.name} 로 보냅니다.` };
}

/** 앱에게 주소 하나를 받아달라고 맡긴다 */
function submitToApp(body) {
  const url = String(body.url ?? '').trim();
  if (!/^https?:\/\//i.test(url)) throw new Error('http(s) 로 시작하는 주소여야 합니다.');
  if (!ws.ready()) throw new Error('shared 폴더가 없습니다.');
  const job = ws.submit('download', { url });
  return { done: `앱에게 맡겼습니다 (${job.id}). 앱 쪽 기능이 들어가면 자동으로 처리됩니다.` };
}

/**
 * 서버 하나의 통계. 그래프를 그릴 수 있게 날것 그대로 넘긴다.
 * 화면에서 계산하지 않고 여기서 다 만들어 보내면, 두 곳이 어긋날 일이 없다.
 */
function guildStats(client, guildId, days = 14) {
  const guild = client.guilds.cache.get(String(guildId));
  if (!guild) throw new Error('그런 서버가 없습니다.');

  const name = (id, kind) =>
    kind === 'channel'
      ? (guild.channels.cache.get(id)?.name ?? '(사라진 채널)')
      : (guild.members.cache.get(id)?.displayName ?? guild.client.users.cache.get(id)?.username ?? id);

  return {
    guild: guild.name,
    days,
    summary: stats.summary(guild.id, days),
    daily: stats.daily(guild.id, days),
    byHour: stats.byHour(guild.id, days),
    members: stats.members(guild.id, days),
    topChannels: stats.topChannels(guild.id, days).map((r) => ({ name: name(r.channel_id, 'channel'), n: r.n })),
    topUsers: stats.topUsers(guild.id, days).map((r) => ({ name: name(r.user_id, 'user'), n: r.n })),
    topVoice: stats.topVoice(guild.id, days).map((r) => ({ name: name(r.user_id, 'user'), seconds: r.s })),
  };
}

/** 명령어 공개 범위 목록 (명령어 탭) */
function commandAccess() {
  return { commands: access.list(), apply: access.status() };
}

/**
 * 명령어 하나의 공개 범위를 바꾼다. body: { key, mode } 또는 { all: mode }
 * 저장은 바로, 디스코드 등록은 몇 초 모았다가 한 번에 한다.
 */
function setCommandAccess(client, body) {
  const known = new Map(access.list().map((c) => [c.key, c]));
  const targets = body.all ? [...known.values()] : [known.get(body.key)].filter(Boolean);
  if (!targets.length) throw new Error('그런 명령어가 없습니다.');

  const mode = body.all ?? body.mode;
  if (!access.MODES.includes(mode)) throw new Error('알 수 없는 설정입니다.');
  let changed = 0;
  for (const c of targets) {
    // 밴·경고처럼 원래 권한이 필요한 명령어는 켜기/끄기만 한다. 운영자만(서버 관리 권한)으로
    // 바꾸면 밴 권한만 있는 관리자가 막힌다. build() 도 원래 권한은 절대 풀지 않는다.
    if (c.restricted && mode === 'admin') {
      if (!body.all) throw new Error('원래 권한이 필요한 명령어라 켜기/끄기만 할 수 있습니다.');
      continue;
    }
    if (c.mode === mode) continue;
    access.set(c.key, mode);
    changed += 1;
  }
  if (changed) access.scheduleApply(client);
  const label = { on: '켰습니다', admin: '운영자만 보이게 했습니다', off: '껐습니다' }[mode];
  return {
    done: body.all
      ? `${changed}개를 ${label}. 몇 초 뒤 디스코드에 반영됩니다.`
      : `/${targets[0].name} 을(를) ${label}. 몇 초 뒤 디스코드에 반영됩니다.`,
  };
}

module.exports = {
  commandAccess,
  setCommandAccess,
  state,
  guildStats,
  setPresence,
  setProfile,
  setNickname,
  setLinkChannel,
  submitToApp,
  controlMusic,
  controlAi,
  startDownload,
  downloadState,
  readLog,
  guildSettings,
};
