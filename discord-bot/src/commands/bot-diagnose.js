const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  AttachmentBuilder,
  version: djsVersion,
} = require('discord.js');
const botadmin = require('../features/botadmin');
const ai = require('../features/ai');
const tools = require('../tools');
const keeper = require('../features/voice-keeper');

// 봇 관리.bat 가 봇의 출력을 봇데이터\로그 로 받아 적는다 (scripts\bot-control.ps1 의 $LogDir)
const paths = require('../paths');

// 로그 끝에서 이만큼만 읽는다. 며칠 켜두면 파일이 커지는데 통째로 읽을 이유가 없다.
const TAIL_BYTES = 512 * 1024;

// 이 결과는 복사해서 다른 곳(질문 글, AI 대화)에 붙여 넣으라고 만든 것이다.
// 혹시 로그에 섞여 든 비밀이 같이 딸려 나가지 않게 가린다.
const SECRETS = [
  /[MNO][A-Za-z\d_-]{23,27}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,40}/g, // 디스코드 봇 토큰
  /gsk_[A-Za-z0-9]{20,}/g, // Groq
  /AIza[A-Za-z0-9_-]{30,}/g, // Google
  /sk-[A-Za-z0-9_-]{20,}/g, // OpenAI 호환 대부분
  /csk-[A-Za-z0-9]{20,}/g, // Cerebras
];

// 음악 문제를 볼 때 필요한 줄만 고르는 표시
const MUSIC_TAG = /\[음악\]|\[받기\]|음악:|yt-dlp|ffmpeg|opus/i;

function mask(text) {
  return SECRETS.reduce((acc, re) => acc.replace(re, '[가림]'), text);
}

/** 파일 끝부분을 줄 단위로 읽는다. 없으면 빈 배열. */
function tailLines(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const { size } = fs.fstatSync(fd);
    const start = Math.max(0, size - TAIL_BYTES);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split(/\r?\n/);
    // 중간부터 읽었으면 첫 줄은 잘려 있다
    if (start > 0) lines.shift();
    return lines.filter((l) => l.trim() !== '');
  } catch {
    return [];
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * 도구 버전을 확인한다.
 * tools.probe 는 execFileSync 라 도는 동안 봇 전체가 멈춘다 (음악도 끊긴다).
 * 명령어에서는 비동기로 따로 돌린다.
 */
function versionOf(name) {
  const exe = tools.resolve(name);
  if (!exe) return Promise.resolve('없음');
  return new Promise((resolve) => {
    execFile(
      exe,
      tools.TOOLS[name].versionArgs,
      { timeout: 15_000, windowsHide: true },
      (err, stdout) => {
        if (err) return resolve(`실행 실패 (${String(err.message).split('\n')[0].slice(0, 60)})`);
        return resolve(String(stdout).split('\n')[0].trim().slice(0, 80));
      },
    );
  });
}

function opusEncoder() {
  try {
    const { OpusEncoder } = require('@discord-player/opus');
    new OpusEncoder({ rate: 48000, channels: 2, frameSize: 960 });
    return OpusEncoder.type ?? '알 수 없음';
  } catch (err) {
    return `없음 (${err.message.slice(0, 60)})`;
  }
}

function ageDays(version) {
  const match = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(version ?? '');
  if (!match) return null;
  const released = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Math.floor((Date.now() - released) / 86_400_000);
}

function formatUptime(ms) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 ${minutes % 60}분`;
  return `${Math.floor(hours / 24)}일 ${hours % 24}시간`;
}

async function statusReport(client) {
  const [ytdlp, ffmpeg, aiStatus] = await Promise.all([
    versionOf('ytdlp'),
    versionOf('ffmpeg'),
    ai.health().catch((err) => ({ error: err.message })),
  ]);

  const age = ageDays(ytdlp);
  const lines = [
    '== 봇 ==',
    `켜진 지: ${formatUptime(process.uptime() * 1000)}`,
    `서버: ${client.guilds.cache.size}곳 / 지연: ${client.ws.ping}ms`,
    `메모리: ${Math.round(process.memoryUsage().rss / 1024 / 1024)}MB`,
    `Node ${process.version} / discord.js ${djsVersion}`,
    '',
    '== 음악 ==',
    `yt-dlp: ${ytdlp}${age !== null ? ` (${age}일 전 버전${age > 30 ? ' — 봇 관리 7번으로 갱신 권장' : ''})` : ''}`,
    `ffmpeg: ${ffmpeg}`,
    `Opus 인코더: ${opusEncoder()}`,
    ...require('../features/ytdlp').cookieStatus().map((c) =>
      c.mode === 'file'
        ? `${c.site} 쿠키: ${c.ok ? `파일 사용 (${c.count}개${c.login ? ', 로그인됨' : ', 로그인 쿠키 없음!'})` : `파일이 이상함 — ${c.why}`}`
        : c.mode === 'browser'
          ? `${c.site} 쿠키: 브라우저(${c.browser})에서 읽음`
          : `${c.site} 쿠키: 안 씀`,
    ),
    '',
    '== 대기 상주 ==',
    ...(keeper.all().length
      ? keeper.all().map((row) => {
          const guild = client.guilds.cache.get(row.guild_id);
          const s = keeper.status(client, row.guild_id);
          return `- ${guild?.name ?? row.guild_id}: ${s.channelName} — ${keeper.describe(s)}`;
        })
      : ['(없음)']),
    '',
    '== AI ==',
  ];

  if (aiStatus.error) {
    lines.push(`확인 실패: ${aiStatus.error}`);
  } else {
    lines.push(`모드: ${aiStatus.mode} / 쓸 수 있는 공급자: ${aiStatus.usable}곳`);
    for (const p of aiStatus.providers) {
      let state;
      if (!p.enabled) state = '꺼둠';
      else if (p.type === 'ollama') state = p.reachable ? '켜짐' : '응답 없음';
      else {
        const dead = p.keys.filter((k) => k.state === 'dead');
        const cooling = p.keys.filter((k) => k.state === 'cooldown');
        state = `키 ${p.ready}/${p.keys.length}개 사용 가능`;
        if (cooling.length) state += `, ${cooling.length}개 쉬는 중`;
        if (dead.length) state += `, ${dead.length}개 막힘 (${dead[0].reason})`;
      }
      lines.push(`- ${p.name} [${p.model}]: ${state}`);
    }
  }
  return lines.join('\n');
}

function logReport(kind, count) {
  const logDir = paths.activeLogDir();
  const out = tailLines(path.join(logDir, 'bot.log'));
  const err = tailLines(path.join(logDir, 'bot-error.log'));
  if (!out.length && !err.length) {
    return [
      '로그 파일이 없습니다.',
      `찾은 곳: ${logDir}`,
      '봇 관리.bat 로 켠 경우에만 로그가 남습니다.',
    ].join('\n');
  }

  const sections = [];
  if (kind === 'error') {
    sections.push(['오류 로그', err.slice(-count)]);
  } else if (kind === 'music') {
    sections.push(['음악 관련 (일반 로그)', out.filter((l) => MUSIC_TAG.test(l)).slice(-count)]);
    sections.push(['음악 관련 (오류 로그)', err.filter((l) => MUSIC_TAG.test(l)).slice(-count)]);
  } else {
    sections.push(['일반 로그', out.slice(-count)]);
    sections.push(['오류 로그', err.slice(-Math.ceil(count / 2))]);
  }

  return sections
    .map(([title, lines]) => `== ${title} (${lines.length}줄) ==\n${lines.length ? lines.join('\n') : '(없음)'}`)
    .join('\n\n');
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('진단')
    .setDescription('봇 상태와 최근 로그를 봅니다. 문제를 물어볼 때 복사해서 붙여 넣으세요. (봇 관리자)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s.setName('상태').setDescription('도구 버전, 음악 인코더, AI 공급자 상태를 봅니다.'),
    )
    .addSubcommand((s) =>
      s
        .setName('로그')
        .setDescription('최근 로그를 봅니다.')
        .addStringOption((o) =>
          o
            .setName('종류')
            .setDescription('어떤 줄을 볼지 (기본: 음악)')
            .addChoices(
              { name: '음악 (재생·받기 문제)', value: 'music' },
              { name: '오류만', value: 'error' },
              { name: '전체', value: 'all' },
            ),
        )
        .addIntegerOption((o) =>
          o.setName('줄수').setDescription('몇 줄까지 (기본 60)').setMinValue(10).setMaxValue(500),
        ),
    ),

  async execute(interaction) {
    // 로그는 이 서버 것만이 아니라 봇 전체 것이다. 다른 서버 이야기도 섞여 있으므로
    // 서버 관리자가 아니라 봇 관리자(bot-admins.json, 또는 봇 주인)만 보게 한다.
    if (!(await botadmin.isAllowed(interaction.client, interaction.user.id))) {
      return interaction.reply({
        content: '봇 관리자만 쓸 수 있습니다. [봇 관리] 메뉴 B번에서 등록할 수 있습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const sub = interaction.options.getSubcommand();
    const text =
      sub === '상태'
        ? await statusReport(interaction.client)
        : logReport(
            interaction.options.getString('종류') ?? 'music',
            interaction.options.getInteger('줄수') ?? 60,
          );
    const safe = mask(text);

    // 짧으면 바로 보여주고, 길면 파일로 준다 (디스코드 메시지는 2000자까지)
    if (safe.length <= 1900) {
      return interaction.editReply(`\`\`\`\n${safe.replace(/```/g, "'''")}\n\`\`\``);
    }
    const file = new AttachmentBuilder(Buffer.from(safe, 'utf8'), {
      name: sub === '상태' ? 'bot-status.txt' : 'bot-log.txt',
    });
    return interaction.editReply({
      content: '길어서 파일로 드립니다. 열어서 전체를 복사해 붙여 넣으세요.',
      files: [file],
    });
  },
};
