// 봇을 켜기 전에 문제가 없는지 미리 확인하는 점검 스크립트.
//   실행:  node check.js   (또는 "점검.bat" 더블클릭)
const paths = require('./src/paths');
require('dotenv').config({ path: paths.ENV_FILE, quiet: true });

const fs = require('node:fs');
const path = require('node:path');

let errors = 0;
let warnings = 0;

const ok = (msg) => console.log(`  · ${msg}`);
const warn = (msg) => {
  warnings += 1;
  console.log(`  ! ${msg}`);
};
const fail = (msg) => {
  errors += 1;
  console.log(`  X ${msg}`);
};

console.log('\n=== 디스코드 봇 점검 ===\n');

// 1. .env
console.log('[1] 설정 파일 (봇데이터\\설정\\.env)');
if (!fs.existsSync(paths.ENV_FILE)) {
  fail(`.env 파일이 없습니다: ${paths.ENV_FILE} — discord-bot\\.env.example 을 복사해서 만드세요.`);
} else {
  for (const key of ['DISCORD_TOKEN', 'CLIENT_ID']) {
    if (process.env[key]?.trim()) ok(`${key} 설정됨`);
    else fail(`${key} 가 비어 있습니다. Developer Portal 에서 받아 넣어주세요.`);
  }
  if (process.env.GUILD_ID?.trim()) ok('GUILD_ID 설정됨 (명령어가 즉시 반영됩니다)');
  else warn('GUILD_ID 가 비어 있습니다. 전역 등록이라 반영에 최대 1시간 걸립니다.');
}

// 2. 명령어
console.log('\n[2] 슬래시 명령어');
const names = new Set();
const commandsPath = path.join(__dirname, 'src', 'commands');
for (const file of fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'))) {
  try {
    const command = require(path.join(commandsPath, file));
    if (!command.data || !command.execute) {
      fail(`${file} — data 또는 execute 가 없습니다.`);
      continue;
    }
    const json = command.data.toJSON();
    if (names.has(json.name)) fail(`${file} — 명령어 이름 /${json.name} 이 중복됩니다.`);
    names.add(json.name);
    const subs = (json.options ?? []).filter((o) => o.type === 1 || o.type === 2).length;
    ok(`/${json.name}${subs ? ` (하위 명령 ${subs}개)` : ''} — ${file}`);
  } catch (err) {
    fail(`${file} — 로드 실패: ${err.message}`);
  }
}

// 2-1. 우클릭(앱) 명령
console.log('\n[2-1] 우클릭 앱 명령');
const contextPath = path.join(__dirname, 'src', 'context');
if (!fs.existsSync(contextPath)) {
  warn('src\\context 폴더가 없습니다.');
} else {
  const files = fs.readdirSync(contextPath).filter((f) => f.endsWith('.js'));
  if (files.length === 0) warn('우클릭 명령이 하나도 없습니다.');
  for (const file of files) {
    try {
      const command = require(path.join(contextPath, file));
      if (!command.data || !command.execute) {
        fail(`${file} — data 또는 execute 가 없습니다.`);
        continue;
      }
      const json = command.data.toJSON();
      // 디스코드는 슬래시와 우클릭을 한 목록으로 받으므로 이름이 겹치면 안 된다
      if (names.has(json.name)) fail(`${file} — 이름 "${json.name}" 이 다른 명령어와 겹칩니다.`);
      names.add(json.name);
      ok(`"${json.name}" — ${json.type === 2 ? '사람' : '메시지'} 우클릭 — ${file}`);
    } catch (err) {
      fail(`${file} — 로드 실패: ${err.message}`);
    }
  }
}

// 3. 이벤트
console.log('\n[3] 이벤트 핸들러');
const eventsPath = path.join(__dirname, 'src', 'events');
for (const file of fs.readdirSync(eventsPath).filter((f) => f.endsWith('.js'))) {
  try {
    const event = require(path.join(eventsPath, file));
    if (!event.name || !event.execute) fail(`${file} — name 또는 execute 가 없습니다.`);
    else ok(`${event.name} — ${file}`);
  } catch (err) {
    fail(`${file} — 로드 실패: ${err.message}`);
  }
}

// 4. 데이터베이스
console.log('\n[4] 데이터 저장소 (SQLite)');
try {
  const { db } = require('./src/db');
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((r) => r.name);
  ok(`테이블 ${tables.length}개: ${tables.join(', ')}`);
} catch (err) {
  fail(`SQLite 초기화 실패: ${err.message}`);
}

// 5. 번들 도구
console.log('\n[5] 번들 도구 (tools\\ 우선)');
try {
  const tools = require('./src/tools');
  tools.prependToPath();
  for (const t of tools.probeAll()) {
    if (t.ok) ok(`${t.label} — ${t.version}`);
    else if (t.required) fail(`${t.label} — ${t.reason}. ${t.hint}`);
    else warn(`${t.label} — ${t.reason}. ${t.hint}`);
  }
} catch (err) {
  fail(`도구 확인 실패: ${err.message}`);
}

// 6. 음악 의존성
console.log('\n[6] 음악 재생');
try {
  const { generateDependencyReport } = require('@discordjs/voice');
  const report = generateDependencyReport();
  const ffmpegLine = report.match(/- version: (.+)/)?.[1];
  const opus = /- opusscript: (?!not found)/.test(report) || /- @discordjs\/opus: (?!not found)/.test(report);
  const encryption = /aes-256-gcm: yes/.test(report) || /- libsodium-wrappers: (?!not found)/.test(report);

  if (ffmpegLine && ffmpegLine !== 'not found') ok(`ffmpeg ${ffmpegLine.trim()}`);
  else fail('ffmpeg 를 찾을 수 없습니다. "봇 실행.bat" 으로 실행하면 자동으로 잡힙니다.');
  opus ? ok('opus 코덱 사용 가능') : fail('opus 라이브러리가 없습니다.');
  encryption ? ok('음성 암호화 사용 가능') : fail('암호화 라이브러리가 없습니다.');
  const { DefaultExtractors } = require('@discord-player/extractor');
  ok(`추출기 ${DefaultExtractors.length}종 (사운드클라우드·음원파일·Vimeo·애플뮤직·스포티파이 등)`);
  warn('유튜브는 재생 불가 — 유튜브가 봇 접근을 차단합니다. /같이보기 로 함께 시청하세요.');
} catch (err) {
  fail(`음성 스택 확인 실패: ${err.message}`);
}

// 7. AI
(async () => {
  console.log('\n[7] AI 공급자');
  const ai = require('./src/features/ai');
  const status = await ai.health();
  const modeLabel = { auto: '자동', local: '로컬만', cloud: '클라우드만' }[status.mode] ?? status.mode;
  console.log(`  모드: ${modeLabel}`);

  for (const p of status.providers) {
    if (!p.enabled) {
      console.log(`  · ${p.name} — 꺼짐`);
    } else if (p.type === 'ollama') {
      if (p.reachable) ok(`${p.name} — 연결됨 (${p.model})`);
      else warn(`${p.name} — 연결 안 됨. "봇 관리.bat" 으로 켜면 자동 실행됩니다.`);
    } else if (p.keys.length === 0) {
      console.log(`  · ${p.name} — 키 없음 (ai-providers.json 에 넣으면 켜집니다)`);
    } else if (p.ready > 0) {
      ok(`${p.name} — 키 ${p.keys.length}개 중 ${p.ready}개 사용 가능`);
    } else {
      warn(`${p.name} — 쓸 수 있는 키가 없습니다 (전부 쉬는 중이거나 인증 실패)`);
    }
  }

  if (status.usable === 0) {
    fail('지금 쓸 수 있는 AI가 하나도 없습니다. AI 대화 외의 기능은 정상 동작합니다.');
  } else {
    ok(`쓸 수 있는 공급자 ${status.usable}곳`);
  }

  // 8. 서버별 명령어 등록 상태 — 새 서버에 초대만 하고 등록을 안 하면 명령어가 안 뜬다
  console.log('\n[8] 서버별 명령어 등록');
  if (!process.env.DISCORD_TOKEN?.trim() || !process.env.CLIENT_ID?.trim()) {
    warn('토큰/CLIENT_ID가 없어 확인을 건너뜁니다.');
  } else {
    try {
      const { REST, Routes } = require('discord.js');
      const rest = new REST().setToken(process.env.DISCORD_TOKEN);
      const guilds = await rest.get(Routes.userGuilds());

      if (guilds.length === 0) {
        warn('봇이 어느 서버에도 없습니다. 초대 링크로 먼저 초대하세요.');
      }
      for (const guild of guilds) {
        const cmds = await rest
          .get(Routes.applicationGuildCommands(process.env.CLIENT_ID, guild.id))
          .catch(() => []);
        if (cmds.length === 0) {
          fail(`${guild.name} — 등록된 명령어 없음. "봇 관리.bat → 6번" 을 실행하세요.`);
        } else {
          ok(`${guild.name} — ${cmds.length}개`);
        }
      }
    } catch (err) {
      warn(`확인 실패: ${String(err.message).slice(0, 120)}`);
    }
  }

  console.log('\n' + '='.repeat(40));
  if (errors === 0 && warnings === 0) {
    console.log('모든 점검을 통과했습니다. 봇을 실행해도 됩니다.');
  } else if (errors === 0) {
    console.log(`실행 가능합니다. (주의 ${warnings}건 — 위 ! 항목을 확인하세요)`);
  } else {
    console.log(`문제 ${errors}건을 먼저 해결해야 합니다. (주의 ${warnings}건)`);
  }
  console.log('='.repeat(40) + '\n');
  process.exit(errors === 0 ? 0 : 1);
})();
