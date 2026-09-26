// 번들 도구 경로 해석기.
// 시스템에 설치된 것보다 D드라이브에 풀어둔 tools\ 안의 것을 항상 먼저 쓴다.
// (Predormition 의 "app-internal path prioritization" 방식을 가져옴)
const fs = require('node:fs');
const path = require('node:path');
const { execFile, execFileSync } = require('node:child_process');

const BOT_ROOT = path.join(__dirname, '..');
const WORKSPACE = path.join(BOT_ROOT, '..');

// 같은 D드라이브에 깔린 Predormition 이 ffmpeg·yt-dlp·deno·exiftool 을 이미 들고 있다.
// 봇 쪽 것이 없거나 망가졌을 때 여기서 빌려 쓴다. 없으면 그냥 넘어간다.
const PREDORMITION = path.join(WORKSPACE, 'Predormition');
const fromApp = (...parts) => path.join(PREDORMITION, ...parts);

/** 번들 도구 정의 — 이름, 찾을 경로 후보, 버전 확인 인자 */
const TOOLS = {
  ffmpeg: {
    label: 'ffmpeg',
    candidates: [path.join(WORKSPACE, 'tools', 'ffmpeg', 'bin', 'ffmpeg.exe'), fromApp('ffmpeg.exe')],
    versionArgs: ['-version'],
    required: true,
    hint: 'tools\\ffmpeg\\bin\\ffmpeg.exe 가 없습니다. 처음 설치.bat 을 다시 실행하면 설치됩니다.',
  },
  ffprobe: {
    label: 'ffprobe',
    candidates: [
      path.join(WORKSPACE, 'tools', 'ffmpeg', 'bin', 'ffprobe.exe'),
      fromApp('ffprobe.exe'),
    ],
    versionArgs: ['-version'],
    required: false,
    hint: 'ffmpeg 와 같은 폴더에 있어야 합니다.',
  },
  ytdlp: {
    label: 'yt-dlp',
    candidates: [
      path.join(BOT_ROOT, 'node_modules', 'youtube-dl-exec', 'bin', 'yt-dlp.exe'),
      fromApp('yt-dlp.exe'),
    ],
    versionArgs: ['--version'],
    required: false,
    hint: 'npm install youtube-dl-exec 로 다시 설치할 수 있습니다.',
  },
  // yt-dlp 는 유튜브 페이지의 자바스크립트를 돌려야 좋은 음질을 찾아낸다.
  // 봇은 번들 Node 를 쓰지만, Predormition 이 들고 있는 Deno 도 쓸 수 있다.
  deno: {
    label: 'Deno',
    candidates: [fromApp('deno.exe')],
    versionArgs: ['--version'],
    required: false,
    hint: 'Predormition 이 깔려 있으면 함께 들어옵니다. 없어도 번들 Node 로 대신합니다.',
  },
  ollama: {
    label: 'Ollama',
    // bot-control.ps1 과 같은 규칙: D 드라이브가 없는 PC 에서는 시스템 드라이브에 둔다
    candidates: ['D:\\ollama\\ollama.exe', path.join(process.env.SystemDrive || 'C:', '\\', 'ollama', 'ollama.exe')],
    versionArgs: ['--version'],
    required: false,
    hint: 'AI 대화 기능에만 필요합니다. 처음 설치.bat 을 다시 실행하면 설치됩니다.',
  },
};

/** 도구의 실제 경로를 찾는다. 못 찾으면 null. */
function resolve(name) {
  const tool = TOOLS[name];
  if (!tool) throw new Error(`알 수 없는 도구: ${name}`);
  for (const candidate of tool.candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/** 번들 도구들의 폴더를 PATH 맨 앞에 붙인다. 시스템 설치본보다 우선하게 하려는 것. */
function prependToPath() {
  const dirs = [];
  for (const name of Object.keys(TOOLS)) {
    const found = resolve(name);
    if (found) {
      const dir = path.dirname(found);
      if (!dirs.includes(dir)) dirs.push(dir);
    }
  }
  const added = dirs.filter((d) => !process.env.PATH.split(path.delimiter).includes(d));
  if (added.length > 0) {
    process.env.PATH = `${added.join(path.delimiter)}${path.delimiter}${process.env.PATH}`;
  }
  return added;
}

/** 도구 하나를 실제로 실행해서 살아있는지 확인한다. */
function probe(name) {
  const tool = TOOLS[name];
  const found = resolve(name);
  if (!found) {
    return { name, label: tool.label, ok: false, required: tool.required, reason: '파일 없음', hint: tool.hint };
  }
  try {
    const out = execFileSync(found, tool.versionArgs, {
      encoding: 'utf8',
      timeout: 15_000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const version = String(out).split('\n')[0].trim().slice(0, 80);
    return { name, label: tool.label, ok: true, required: tool.required, path: found, version };
  } catch (err) {
    return {
      name,
      label: tool.label,
      ok: false,
      required: tool.required,
      path: found,
      reason: `실행 실패 (${String(err.message).split('\n')[0].slice(0, 80)})`,
      hint: tool.hint,
    };
  }
}

/**
 * 전부 확인한다.
 *
 * 주의: 도구를 하나씩 실제로 실행하고 끝날 때까지 기다린다(execFileSync). 그동안 봇 전체가
 * 멈추므로 음악도 끊긴다. 윈도우의 yt-dlp.exe 는 켤 때마다 자기 압축을 풀어서 1~3초씩 걸린다.
 * 봇이 켜질 때처럼 소리가 안 나갈 때만 쓰고, 평소에는 cachedProbes() 를 쓴다.
 */
function probeAll() {
  const list = Object.keys(TOOLS).map(probe);
  probeCache = { at: Date.now(), list };
  return list;
}

// ── 멈추지 않는 확인 ─────────────────────────────────────────
// 제어판은 5초마다 상태를 새로 그리는데, 예전에는 그때마다 probeAll() 을 불러
// 5초마다 1~3초씩 봇이 멈췄다 (음악이 끊기고 먹먹해지고 지직거렸다).
const PROBE_TTL_MS = 10 * 60_000;
let probeCache = { at: 0, list: null };
let probing = null;

function probeAsync(name) {
  const tool = TOOLS[name];
  const found = resolve(name);
  if (!found) {
    return Promise.resolve({ name, label: tool.label, ok: false, required: tool.required, reason: '파일 없음', hint: tool.hint });
  }
  return new Promise((done) => {
    execFile(found, tool.versionArgs, { encoding: 'utf8', timeout: 15_000, windowsHide: true }, (err, stdout) => {
      if (err) {
        return done({
          name,
          label: tool.label,
          ok: false,
          required: tool.required,
          path: found,
          reason: `실행 실패 (${String(err.message).split('\n')[0].slice(0, 80)})`,
          hint: tool.hint,
        });
      }
      const version = String(stdout).split('\n')[0].trim().slice(0, 80);
      return done({ name, label: tool.label, ok: true, required: tool.required, path: found, version });
    });
  });
}

/** 봇을 멈추지 않고 전부 확인한다. 여러 곳에서 동시에 불러도 한 번만 돈다. */
function refreshProbes() {
  if (!probing) {
    probing = Promise.all(Object.keys(TOOLS).map(probeAsync))
      .then((list) => {
        probeCache = { at: Date.now(), list };
        return list;
      })
      .finally(() => {
        probing = null;
      });
  }
  return probing;
}

/**
 * 마지막으로 확인한 결과를 곧바로 돌려준다. 오래됐으면 뒤에서 조용히 다시 확인한다.
 * 아직 한 번도 확인하지 않았으면 빈 목록 (다음 호출부터 채워진다).
 */
function cachedProbes() {
  if (Date.now() - probeCache.at > PROBE_TTL_MS) refreshProbes().catch(() => {});
  return probeCache.list ?? [];
}

/**
 * yt-dlp 를 최신판으로 갱신한다 (yt-dlp -U 는 자기 자신을 교체하는 기능).
 * 사이트 구조가 자주 바뀌는 도구라 주기적으로 올려두는 게 맞다.
 *
 * 다만 유튜브의 "Sign in to confirm you're not a bot" 차단은 버전 문제가 아니라
 * 계정·IP 단위 검사라서, 최신으로 올려도 그 오류는 그대로다.
 */
function updateYtDlp() {
  const exe = resolve('ytdlp');
  if (!exe) return { ok: false, reason: 'yt-dlp 를 찾을 수 없습니다', hint: TOOLS.ytdlp.hint };

  const before = probe('ytdlp').version ?? '알 수 없음';
  try {
    const out = execFileSync(exe, ['-U'], {
      encoding: 'utf8',
      timeout: 180_000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const after = probe('ytdlp').version ?? before;
    return {
      ok: true,
      before,
      after,
      changed: before !== after,
      message: String(out).trim().split('\n').slice(-3).join('\n'),
    };
  } catch (err) {
    return {
      ok: false,
      before,
      reason: String(err.stderr || err.message).trim().split('\n').slice(-2).join(' ').slice(0, 200),
    };
  }
}

/** 마지막 갱신 이후 며칠 지났는지 — 오래됐으면 갱신을 권한다. */
function ytDlpAgeDays() {
  const exe = resolve('ytdlp');
  if (!exe) return null;
  const version = probe('ytdlp').version;
  // yt-dlp 버전은 YYYY.MM.DD 형식이다
  const match = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(version ?? '');
  if (!match) return null;
  const released = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Math.floor((Date.now() - released) / 86_400_000);
}

module.exports = {
  resolve,
  prependToPath,
  probe,
  probeAll,
  refreshProbes,
  cachedProbes,
  updateYtDlp,
  ytDlpAgeDays,
  TOOLS,
  BOT_ROOT,
  WORKSPACE,
};
