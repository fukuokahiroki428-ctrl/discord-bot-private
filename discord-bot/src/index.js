// 토큰은 봇데이터\설정\.env 에 있다 (paths 가 옛 자리에서 옮겨 온다)
require('dotenv').config({ path: require('./paths').ENV_FILE, quiet: true });

const fs = require('node:fs');
const path = require('node:path');
const { Client, Collection, Events, GatewayIntentBits, Options, Partials } = require('discord.js');

// D드라이브에 풀어둔 번들 도구(ffmpeg 등)를 시스템 설치본보다 먼저 쓰게 한다.
// .bat 없이 그냥 node 로 실행해도 동작하도록.
const tools = require('./tools');
const addedPaths = tools.prependToPath();

// 봇은 몇 달씩 켜져 있다. 시각이 없으면 "이게 언제 일어난 일인지"를 알 수 없어
// 로그가 쓸모없어지므로, 모든 출력 앞에 시각을 붙인다.
// (뭔가를 출력하기 전에 해야 하므로 다른 모듈보다 먼저 건다)
for (const level of ['log', 'warn', 'error']) {
  const original = console[level];
  console[level] = (...args) => {
    if (args.length === 1 && args[0] === '') return original('');
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const at = `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    return original(`[${at}]`, ...args);
  };
}

const music = require('./features/music');
const ai = require('./features/ai');
const giveaway = require('./commands/giveaway');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers, // 환영 인사 / 입퇴장 로그
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // 욕설 필터 / 멘션 대화 / 메시지 로그
    GatewayIntentBits.GuildVoiceStates, // 음악 / 임시 음성채널
    GatewayIntentBits.GuildInvites, // 초대 추적 (특별 권한 아님)
    GatewayIntentBits.GuildModeration, // 보안 테러 방지 — 감사 로그 알림 (특별 권한 아님)
  ],
  // Partial 을 켜지 않으면 캐시에 없는(=봇이 켜지기 전) 메시지의 삭제·수정은
  // 이벤트 자체가 오지 않는다. 오래된 메시지도 기록하려면 필요하다.
  partials: [Partials.Message, Partials.Channel, Partials.GuildMember],

  // 서버가 100곳을 넘어가면 기본 설정으로는 메모리가 계속 는다.
  // 안 쓰는 것은 아예 담지 않고, 쓰는 것도 개수를 묶어둔다.
  makeCache: Options.cacheWithLimits({
    ...Options.DefaultMakeCacheSettings,
    MessageManager: 50, // 채널당 최근 50개. 삭제·수정 기록에 이 정도면 넉넉하다
    ReactionManager: 0,
    GuildBanManager: 0,
    GuildInviteManager: 0,
    GuildScheduledEventManager: 0,
    StageInstanceManager: 0,
    ThreadManager: 0,
    AutoModerationRuleManager: 0,
    // GuildMemberManager 와 UserManager 는 건드리지 않는다.
    // 여기서 사람을 지우면 별명 변경·역할 변경 기록에서 "누구인지" 를 잃는다.
  }),

  // 오래된 것은 주기적으로 비운다. 안 그러면 위 한도까지 채운 채 계속 들고 있는다.
  sweepers: {
    ...Options.DefaultSweeperSettings,
    messages: { interval: 600, lifetime: 1800 }, // 10분마다 훑어 30분 지난 메시지 버리기
    users: { interval: 3600, filter: () => (user) => user.bot && user.id !== client.user.id },
  },
});

// ── 명령어 로드 ──────────────────────────────────────────────
client.commands = new Collection();
// 버튼·선택메뉴·모달 처리기. customId 앞부분(":" 앞) → 명령어 모듈
client.componentHandlers = new Collection();

const commandsPath = path.join(__dirname, 'commands');
for (const file of fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'))) {
  const command = require(path.join(commandsPath, file));
  if (!('data' in command) || !('execute' in command)) {
    console.warn(`[경고] commands/${file} 에 data 또는 execute 가 없습니다.`);
    continue;
  }
  client.commands.set(command.data.name, command);

  // buttonPrefix 를 내보낸 파일은 컴포넌트 처리기로도 등록한다
  const prefixes = [command.buttonPrefix, ...(command.componentPrefixes ?? [])].filter(Boolean);
  for (const prefix of prefixes) {
    if (client.componentHandlers.has(prefix)) {
      console.warn(`[경고] customId 접두어 "${prefix}" 가 중복됩니다 (${file}).`);
    }
    client.componentHandlers.set(prefix, command);
  }
}

// ── 우클릭(앱) 명령 로드 ─────────────────────────────────────
// 슬래시 명령과 이름이 겹칠 수 있고(설명도 없다) /도움말 에도 낄 자리가 아니라
// 따로 담아둔다. 등록은 deploy-commands.js 가 두 곳을 다 훑어서 함께 한다.
client.contextMenus = new Collection();

const contextPath = path.join(__dirname, 'context');
if (fs.existsSync(contextPath)) {
  for (const file of fs.readdirSync(contextPath).filter((f) => f.endsWith('.js'))) {
    const command = require(path.join(contextPath, file));
    if (!('data' in command) || !('execute' in command)) {
      console.warn(`[경고] context/${file} 에 data 또는 execute 가 없습니다.`);
      continue;
    }
    client.contextMenus.set(command.data.name, command);
  }
}

// ── 이벤트 로드 ──────────────────────────────────────────────
const eventsPath = path.join(__dirname, 'events');
for (const file of fs.readdirSync(eventsPath).filter((f) => f.endsWith('.js'))) {
  const event = require(path.join(eventsPath, file));
  const handler = (...args) =>
    Promise.resolve(event.execute(...args)).catch((err) =>
      console.error(`[이벤트 ${event.name}]`, err),
    );
  if (event.once) client.once(event.name, handler);
  else client.on(event.name, handler);
}

// ── 준비 완료 ────────────────────────────────────────────────
client.once(Events.ClientReady, async (c) => {
  console.log('');
  console.log(`로그인 완료: ${c.user.tag}`);
  console.log(
    `   서버 ${c.guilds.cache.size}곳 / 명령어 ${client.commands.size}개 / 우클릭 ${client.contextMenus.size}개`,
  );
  console.log(`   명령어: ${[...client.commands.keys()].map((n) => `/${n}`).join(' ')}`);

  // 번들 도구 상태 — 없는 게 있으면 여기서 바로 알 수 있다
  const missing = tools.probeAll().filter((t) => !t.ok);
  if (addedPaths.length > 0) console.log(`   도구 경로 ${addedPaths.length}곳을 PATH 앞에 추가`);
  for (const t of missing) {
    console.log(`   ${t.required ? '[없음]' : '[주의]'} ${t.label}: ${t.reason} — ${t.hint}`);
  }

  // 음성 연결 그룹을 discord-player 와 맞춘다 (voice.js) — 대기 상주·음악·읽어주기가 한 연결을 같이 쓰게
  require('./voice').bind(c);
  await music.setup(client).catch((err) => console.error(`   음악 초기화 실패: ${err.message}`));

  // 재시작 후에도 이어져야 하는 것들 — 타이머·주기 작업 복원
  for (const [name, fn] of [
    ['추첨', () => giveaway.restoreAll(client)],
    ['알림', () => require('./commands/remind').restoreAll(client)],
    ['통계채널', () => require('./commands/stats-channel').startUpdater(client)],
    ['대기 상주', () => require('./features/voice-keeper').restoreAll(client)],
    ['임시음성', () => require('./features/tempvoice').sweep(client)],
    ['생일', () => require('./features/birthday').start(client)],
    [
      '통계',
      () => {
        const stats = require('./features/stats');
        stats.start();
        // 오래된 기록은 치운다. 안 그러면 계속 쌓인다.
        const removed = stats.sweep();
        if (removed) console.log(`   통계: 오래된 기록 ${removed}건 정리`);
      },
    ],
    ['예약', () => require('./features/schedule').start(client)],
    ['범프 알림', () => require('./features/bump').start(client)],
    ['음악 채널', () => require('./features/music-ui').restoreAll(client).catch((err) => console.warn(`   음악 채널: ${err.message}`))],
    ['기록 자동 백업', () => require('./features/data-admin').startAutoBackup()],
    [
      '읽기',
      () => {
        const removed = require('./features/tts').sweep();
        if (removed) console.log(`   읽기: 오래된 소리 파일 ${removed}개 정리`);
        const logs = require('./features/anon').sweep();
        if (logs) console.log(`   익명: 오래된 대조 기록 ${logs}건 정리`);
      },
    ],
    [
      '초대 추적',
      async () => {
        const n = await require('./features/invites').rememberAll(client);
        if (n) console.log(`   초대 추적: 서버 ${n}곳 외워둠`);
      },
    ],
    ['앱 연동', () => require('./features/workspace').watch(client)],
    ['제어판', () => require('./features/panel').start(client)],
    [
      '봇 상태',
      () => {
        const presence = require('./features/presence');
        console.log(`   표시: ${presence.describe(presence.apply(client))}`);
      },
    ],
  ]) {
    try {
      fn();
    } catch (err) {
      console.error(`   ${name} 복원 실패: ${err.message}`);
    }
  }

  const status = await ai.health();
  const MODE_LABEL = { auto: '자동', local: '로컬만', cloud: '온라인만' };
  // ai-pool 의 판단 기준과 같게 맞춘다 — 여기만 다르면 시작 화면이 거짓말을 한다
  const inMode = (p) =>
    p.enabled &&
    !(status.mode === 'local' && p.type !== 'ollama') &&
    !(status.mode === 'cloud' && p.type === 'ollama');
  const usable = status.providers.filter((p) => inMode(p) && (p.type === 'ollama' || p.ready > 0));

  console.log(`   AI: ${MODE_LABEL[status.mode] ?? status.mode} 모드`);
  if (usable.length === 0) {
    console.log('      쓸 수 있는 공급자가 없습니다 — /진단 상태 로 확인하세요');
  }
  for (const p of usable) {
    const note = p.reachable === false ? ' — 응답 없음! Ollama 실행.bat 을 켜주세요' : '';
    const keys = p.type === 'ollama' ? '' : ` / 키 ${p.ready}개`;
    console.log(`      ${p.name} (${p.model})${keys}${note}`);
  }
  console.log('');
  console.log('봇이 실행 중입니다. 이 창을 닫으면 봇도 꺼집니다.');
});

// ── 종료 처리 ────────────────────────────────────────────────
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('\n봇을 종료합니다...');
    client.destroy();
    process.exit(0);
  });
}

// ── 오래 돌리기 위한 처리 ────────────────────────────────────
// 봇은 몇 달씩 켜져 있어야 하므로, 예기치 못한 오류 하나로 죽으면 안 된다.
// 다만 같은 오류가 쏟아지면 이미 정상 상태가 아니므로, 그때는 종료해서
// 실행 스크립트가 깨끗하게 다시 띄우게 한다.
let recentCrashes = 0;
setInterval(() => {
  recentCrashes = 0;
}, 60_000).unref();

function survive(kind, err) {
  recentCrashes += 1;
  console.error(`[${kind}] ${err?.stack ?? err}`);
  if (recentCrashes > 20) {
    console.error('1분 안에 오류가 20번을 넘겨 종료합니다. 다시 켜주세요.');
    process.exit(1);
  }
}

process.on('unhandledRejection', (err) => survive('처리되지 않은 거부', err));
process.on('uncaughtException', (err) => survive('처리되지 않은 예외', err));

if (!process.env.DISCORD_TOKEN) {
  console.error('.env 파일에 DISCORD_TOKEN 이 없습니다.');
  console.error('   봇데이터\\설정\\.env 를 메모장으로 열어 토큰을 넣어주세요.');
  process.exit(1);
}

client.login(process.env.DISCORD_TOKEN).catch((err) => {
  console.error(`로그인 실패: ${err.message}`);
  console.error('   토큰이 맞는지, Developer Portal 에서 Reset Token 후 다시 넣었는지 확인해주세요.');
  process.exit(1);
});
