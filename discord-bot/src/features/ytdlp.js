// yt-dlp 로 링크 다루기 (유튜브·니코동 등 1700곳 넘게).
//
//   /재생  — 파일로 남기지 않고 바로 흘려보낸다 (stream). 공개 봇이라 남이 튼 곡을 PC 에 쌓지 않는다.
//   /받기 · 제어판 받기 — 파일로 받는다 (fetchMedia). 받는 것은 이 명령어들로만 한다.
//
// yt-dlp 는 유튜브 페이지의 자바스크립트를 돌려야 제대로 된 음질을 찾아낸다.
// 따로 런타임을 깔지 않고 이미 있는 번들 Node 를 쓰게 한다.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const tools = require('../tools');

const MUSIC_DIR = process.env.MUSIC_DIR || path.join(__dirname, '..', '..', '..', 'music');
const DOWNLOAD_DIR = path.join(MUSIC_DIR, '받은 음원');

const YOUTUBE = /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com\/(watch|shorts|playlist)|youtu\.be\/)/i;

// 윈도우 파일 이름에 못 쓰는 글자. 공백과 하이픈은 제목이 뭉개지므로 남긴다.
const ILLEGAL = ['<', '>', ':', '"', '/', '|', '?', '*', String.fromCharCode(92)];

function isYoutube(text) {
  return YOUTUBE.test(String(text ?? '').trim());
}

/**
 * yt-dlp 가 다뤄볼 만한 주소인가.
 *
 * yt-dlp 는 1700곳이 넘는 사이트를 안다 (니코니코동화·빌리빌리·트위치·밴드캠프 등).
 * 어디까지 되는지 목록으로 들고 있어봐야 금방 낡으므로, http(s) 주소면 일단 맡겨보고
 * 안 되면 그때 다른 방법으로 넘긴다.
 */
function canTry(text) {
  const value = String(text ?? '').trim();
  return /^https?:\/\//i.test(value);
}

// 도구 경로만 필요하다. 예전에는 여기서 tools.probeAll() 로 도구 다섯 개를 전부 실행해 봤는데,
// 받기 한 번에 봇이 몇 초씩 멈춰서 그동안 나오던 음악이 끊겼다. 파일이 있는지만 본다.
function tool(name) {
  const found = tools.resolve(name);
  return found ? { ok: true, path: found } : null;
}

function ytdlpPath() {
  const found = tool('ytdlp');
  if (!found?.ok) throw new Error('yt-dlp 를 찾을 수 없습니다. [봇 관리] 7번(도구 갱신)을 해보세요.');
  return found.path;
}

/**
 * yt-dlp 에 항상 붙이는 옵션.
 *
 * yt-dlp 는 유튜브 페이지의 자바스크립트를 돌려야 좋은 음질을 찾아낸다.
 * 원래는 Deno 를 쓰는데, Predormition 이 깔려 있으면 그 안에 Deno 가 있으므로 그걸 쓰고,
 * 없으면 봇이 쓰는 Node 로 대신한다. 둘 다 없으면 저음질만 잡히지만 재생은 된다.
 */
function baseArgs() {
  // 경고는 끄지 않는다. 받기가 실패했을 때 원인이 대개 경고 쪽에 먼저 찍힌다.
  // (--print 결과는 stdout 으로, 경고는 stderr 로 가므로 섞이지 않는다)
  const args = ['--no-playlist', '--no-progress'];

  // 이 봇은 여러 서버가 같이 쓰는 공개 봇이다. 누구의 로그인 정보도 쓰지 않는다.
  // 이 PC 의 다른 프로그램이 yt-dlp 설정 파일에 쿠키·로그인을 적어 두었더라도 무시한다.
  args.push('--ignore-config', '--no-cookies', '--no-cookies-from-browser');

  // 유튜브에 어떤 앱인 척 접속할지(player_client). TV 앱·사파리 방식은 영상 데이터에서
  // 403 을 덜 받는다. 같은 PC 의 Hanishiki(Predormition)가 쓰는 설정을 그대로 따른다.
  // 로그인·쿠키 없이 쓰는 yt-dlp 공식 옵션이다. 유튜브 말고 다른 사이트에는 영향이 없다.
  args.push('--extractor-args', 'youtube:player_client=default,tv,web_safari');

  const deno = tool('deno');
  if (deno?.ok) {
    args.push('--js-runtimes', `deno:${deno.path}`);
  } else if (process.execPath && fs.existsSync(process.execPath)) {
    args.push('--js-runtimes', `node:${process.execPath}`);
  }
  return args;
}

// 유튜브는 멀쩡히 되다가도 가끔 403 을 뱉는다. 잠깐 뒤 다시 하면 대개 된다.
// 한 번 실패했다고 포기하면 "되다 안 되다" 하는 것처럼 보인다.
const RETRYABLE = /HTTP Error 4(03|29)|unable to download video data|Connection reset|timed out|Temporary failure/i;

function runOnce(args, { timeout = 300000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      ytdlpPath(),
      args,
      { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (!err) return resolve(String(stdout).trim());

        const text = String(stderr || err.message);
        // 흔한 실패는 알아들을 수 있는 말로 바꿔준다
        if (/Sign in to confirm|not a bot/i.test(text)) {
          return reject(new Error('유튜브가 이 요청을 막았습니다. 잠시 뒤 다시 시도해주세요.'));
        }
        if (/Video unavailable|Private video/i.test(text)) {
          return reject(new Error('비공개이거나 삭제된 영상입니다.'));
        }
        if (/age.?restricted|confirm your age/i.test(text)) {
          return reject(new Error('연령 제한이 걸린 영상이라 받을 수 없습니다.'));
        }
        if (err.killed) {
          return reject(new Error('시간이 너무 오래 걸려 그만두었습니다.'));
        }
        const lines = text.split('\n').filter(Boolean);
        const last = lines.filter((l) => !/^WARNING:/.test(l)).pop() ?? lines.pop();
        const error = new Error((last ?? '알 수 없는 오류').slice(0, 200));
        error.retryable = RETRYABLE.test(text);
        error.forbidden = /HTTP Error 403/i.test(text);
        // 원인은 대개 경고 쪽에 먼저 나온다 (자바스크립트 풀이 실패, 형식 없음 등)
        error.warnings = lines.filter((l) => /^WARNING:/.test(l)).slice(-5);
        return reject(error);
      },
    );
  });
}

/**
 * 실패하면 잠깐 쉬었다 다시 해본다.
 * 유튜브가 가끔 403 을 뱉는데, 여기서 포기하면 사용자에게는
 * "됐다 안 됐다" 하는 것으로 보인다. 실제로 다시 하면 대개 된다.
 */
async function run(args, options = {}) {
  const tries = options.tries ?? 3;
  let last;

  for (let i = 1; i <= tries; i++) {
    try {
      return await runOnce(args, options);
    } catch (err) {
      last = err;
      if (!err.retryable || i === tries) break;
      console.warn(`[받기] ${i}번째 실패, 다시 해봅니다 — ${err.message}`);
      await new Promise((r) => setTimeout(r, i * 2000));
    }
  }
  throw last;
}

// ── 유튜브가 403 을 줄 때 ──────────────────────────────────────
// 제목은 받아지는데 영상 데이터에서 403 이 나는 것은, 대개 유튜브가 방식을 바꿨는데
// yt-dlp 가 아직 옛 버전이라서다. 로그인·쿠키 같은 우회가 아니라 yt-dlp 를 새로 받으면 풀린다.
// 그래서 403 이 나면 한 번 스스로 갱신하고 다시 해본다. 너무 자주 갱신하지 않게 간격을 둔다.
const AUTO_UPDATE_GAP_MS = 6 * 60 * 60_000;
let lastAutoUpdate = 0;
let updating = null;

/** yt-dlp -U 를 봇을 멈추지 않고 돌린다 (execFileSync 를 쓰면 그동안 음악도 끊긴다) */
function updateAsync() {
  if (updating) return updating;
  updating = new Promise((resolve) => {
    execFile(ytdlpPath(), ['-U'], { timeout: 180_000, windowsHide: true }, (err, stdout, stderr) => {
      const text = String(stdout || stderr || err?.message || '').trim().split('\n').slice(-2).join(' ');
      resolve({ ok: !err, text: text.slice(0, 200) });
    });
  }).finally(() => {
    updating = null;
  });
  return updating;
}

function logFailure(err) {
  for (const w of err.warnings ?? []) console.warn(`[받기]   ${w.slice(0, 300)}`);
}

/**
 * run() 과 같지만, 유튜브 403 이면 yt-dlp 를 갱신하고 한 번 더 해본다.
 * onUpdate 는 갱신을 시작할 때 부른다 (사용자에게 "갱신 중" 을 알리려고).
 */
async function runWithUpdate(args, { onUpdate, ...options } = {}) {
  try {
    return await run(args, options);
  } catch (err) {
    logFailure(err);
    if (!err.forbidden || Date.now() - lastAutoUpdate < AUTO_UPDATE_GAP_MS) throw friendly(err);

    lastAutoUpdate = Date.now();
    console.log('[받기] 유튜브 403 — yt-dlp 를 최신으로 갱신하고 다시 해봅니다');
    onUpdate?.();
    const updated = await updateAsync();
    console.log(`[받기] yt-dlp 갱신: ${updated.ok ? '완료' : '실패'} — ${updated.text}`);
    try {
      return await run(args, options);
    } catch (again) {
      logFailure(again);
      throw friendly(again, true);
    }
  }
}

/** 403 을 알아들을 수 있는 말로 */
function friendly(err, afterUpdate = false) {
  if (!err.forbidden) return err;
  const out = new Error(
    afterUpdate
      ? '유튜브가 영상 받기를 거부했습니다 (403). yt-dlp 를 최신으로 갱신하고 다시 해봤지만 같았습니다.'
      : '유튜브가 영상 받기를 거부했습니다 (403).',
  );
  out.forbidden = true;
  out.afterUpdate = afterUpdate;
  return out;
}

// 정보를 받을 때 쓸 형식. 맨 끝의 best 는 무엇이든 걸리므로 형식 고르기가 실패하지 않는다.
// (-f 를 주지 않으면 유튜브가 영상과 소리를 따로 골라 주소가 두 줄로 나온다)
const INFO_FORMAT = 'bestaudio[acodec=opus][ext=webm]/bestaudio/best/best';

/**
 * 받거나 틀기 전에 제목·길이를 먼저 확인한다.
 * 유튜브가 403 을 주면 yt-dlp 를 갱신하고 한 번 더 해본다 (onUpdate 로 알린다).
 *
 * 직통 주소(meta.direct)까지 여기서 같이 받아오는 것이 중요하다. 예전에는 정보를 받을 때
 * 한 번, 실제로 소리를 열 때 또 한 번 — yt-dlp 를 두 번 돌렸다. 유튜브 추출은 네트워크를
 * 아홉 번 왕복하고 자바스크립트 숙제까지 풀어야 해서 한 번에 7초쯤 걸린다. 두 번 하면
 * 첫 소리까지 13초가 넘었다. 주소를 들고 있으면 두 번째 7초가 0.6초로 줄어든다.
 */
async function info(url, { onUpdate } = {}) {
  const out = await runWithUpdate(
    [
      ...baseArgs(),
      '-f',
      INFO_FORMAT,
      '--skip-download',
      '--print',
      '%(title)s\t%(duration)s\t%(uploader)s\t%(extractor_key)s\t%(thumbnail)s\t%(webpage_url)s\t%(protocol)s\t%(ext)s\t%(acodec)s\t%(urls)s',
      url,
    ],
    { timeout: 60000, onUpdate },
  );
  const [title, duration, uploader, site, thumbnail, page, protocol, ext, acodec, media] = out
    .split('\n')[0]
    .split('\t');
  const clean = (v) => (v && v !== 'NA' ? v : null);
  return {
    title: clean(title) || '제목 없음',
    seconds: Number(duration) || 0,
    uploader: clean(uploader) || '알 수 없음',
    site: clean(site) || '알 수 없음',
    thumbnail: clean(thumbnail),
    url: clean(page) || url,
    direct: directOf({ protocol, ext, acodec, url: clean(media) }),
  };
}

/**
 * 받아온 주소를 변환 없이 그대로 틀어도 되는지 가린다.
 *
 * 디스코드는 webm 에 담긴 opus 를 그대로 받는다. 그 형식일 때만 직통으로 연다.
 * 깐깐하게 보는 이유는 형식 고르기가 빗나가 영상 주소가 와도 엉뚱한 것을 틀지 않게
 * 하려는 것이다. 실시간 방송(m3u8)은 조각 목록이라 yt-dlp 가 이어붙여야 한다.
 */
function directOf(f) {
  if (!f.url || !/^https:\/\//.test(f.url)) return null;
  if (f.protocol !== 'https') return null;
  if (f.ext !== 'webm' || f.acodec !== 'opus') return null;
  return { url: f.url, at: Date.now() };
}

// ── 검색 · 재생목록 ─────────────────────────────────────────

/** 유튜브 재생목록 주소인가 (영상 없이 목록만 있는 주소) */
function isPlaylist(url) {
  try {
    const u = new URL(String(url));
    return /youtube\.com$/i.test(u.hostname.replace(/^(www|m|music)\./, '')) && u.pathname === '/playlist' && u.searchParams.has('list');
  } catch {
    return false;
  }
}

function entryOf(e) {
  const id = e.id;
  const youtube = /youtube/i.test(e.ie_key ?? e.extractor_key ?? 'youtube');
  return {
    title: e.title || '제목 없음',
    seconds: Number(e.duration) || 0,
    uploader: e.channel || e.uploader || '알 수 없음',
    site: 'Youtube',
    thumbnail: youtube && id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : (e.thumbnails?.at(-1)?.url ?? null),
    url: e.url && /^https?:/.test(e.url) ? e.url : `https://www.youtube.com/watch?v=${id}`,
    live: e.live_status === 'is_live',
  };
}

async function flatJson(target, extra = []) {
  const out = await runWithUpdate([...baseArgs(), '--flat-playlist', '-J', ...extra, target], { timeout: 60000 });
  return JSON.parse(out);
}

/** 유튜브에서 찾는다 (국내 음악봇처럼 제목만 쳐도 된다). 결과 n개. */
async function search(query, n = 5) {
  const q = String(query).replace(/\s+/g, ' ').trim().slice(0, 200);
  const data = await flatJson(`ytsearch${n}:${q}`);
  return (data.entries ?? []).filter((e) => e?.id).map(entryOf);
}

/**
 * 비슷한 곡들 — 유튜브 "믹스"(RD) 목록에서 가져온다. 추천곡 자동재생에 쓴다.
 * (시루봇은 Lavalink 로 비슷한 곡을 찾는다. 이 봇은 유튜브가 만들어 주는 믹스를 쓴다)
 */
async function related(url, max = 15) {
  const id = /(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/.exec(String(url))?.[1];
  if (!id) return [];
  const data = await flatJson(`https://www.youtube.com/watch?v=${id}&list=RD${id}`, ['--yes-playlist', '--playlist-end', String(max + 1)]);
  return (data.entries ?? []).filter((e) => e?.id && e.id !== id).map(entryOf);
}

/** 재생목록의 곡들 (많아도 앞 100곡까지) */
async function playlist(url, max = 100) {
  const data = await flatJson(url, ['--yes-playlist', '--playlist-end', String(max)]);
  return {
    title: data.title || '재생목록',
    url: data.webpage_url || url,
    uploader: data.channel || data.uploader || '',
    entries: (data.entries ?? []).filter((e) => e?.id && e.title !== '[Private video]' && e.title !== '[Deleted video]').map(entryOf),
  };
}

// ── 흘려보내기 ─────────────────────────────────────────────
// 음원을 파일로 남기지 않고 바로 흘려보낸다 (/재생 용).
// opus 가 true 면 유튜브 원본 opus(webm) 만 고른다. 이걸 풀지 않고 그대로 디스코드에 보내면
// 변환 손실이 전혀 없다 (국내 음악봇들이 쓰는 Lavalink 와 같은 방식). 없으면 실패하고, 그때 일반으로 다시 연다.

/**
 * yt-dlp 출력을 연다. 첫 소리 조각이 올 때까지 기다렸다가 흐름을 돌려준다
 * (그 전에 실패하면 이유와 함께 거절한다). 곡을 넘기거나 멈춰서 흐름이 닫히면 yt-dlp 도 끈다.
 */
/**
 * yt-dlp 가 찾아준 주소에서 바로 받아온다. yt-dlp 를 다시 돌리지 않으므로 금방 첫 소리가 온다.
 *
 * 주소에는 만료 시각과 이 PC 의 IP 가 박혀 있다 (유튜브가 그렇게 준다). 보통 여섯 시간쯤
 * 쓸 수 있지만, 대기열에 오래 둔 곡은 그 사이 만료될 수 있다. 그때는 403 이 오므로
 * 부르는 쪽이 yt-dlp 로 되돌아간다.
 */
function openDirect(direct, { timeout = 20_000 } = {}) {
  const https = require('node:https');

  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(arg);
    };
    const timer = setTimeout(
      () => done(reject, new Error('직통 주소가 응답하지 않습니다')),
      timeout,
    );

    const go = (target, left) => {
      const req = https.get(
        target,
        {
          headers: {
            'user-agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
            accept: '*/*',
            // 이 한 줄이 없으면 유튜브가 재생 속도에 맞춰 조른다 (32 KB/s).
            // 범위 요청으로 받으면 26 MB/s 로 온다. 필요한 양은 16 KB/s 인데,
            // 조인 채로 받으면 여유가 두 배뿐이라 네트워크가 한 번 흔들리면 소리가 끊긴다.
            // yt-dlp 가 빨랐던 것도 같은 이유다(범위를 나눠 받는다).
            range: 'bytes=0-',
          },
        },
        (res) => {
          const code = res.statusCode ?? 0;
          if (code >= 300 && code < 400 && res.headers.location && left > 0) {
            res.resume(); // 옮겨진 주소를 따라간다
            return go(res.headers.location, left - 1);
          }
          if (code !== 200 && code !== 206) {
            res.resume();
            return done(reject, new Error(`직통 주소가 ${code} 를 돌려줬습니다`));
          }
          // 첫 조각이 올 때까지 기다린다 — openStream 과 같은 약속이다
          res.once('data', () => done(resolve, res));
          res.once('end', () => done(reject, new Error('직통 주소에서 받은 것이 없습니다')));
          res.once('error', (e) => done(reject, e));
        },
      );
      req.once('error', (e) => done(reject, e));
    };

    go(direct.url, 3);
  });
}

function openStream(url, { opus = false, timeout = 45_000 } = {}) {
  const { spawn } = require('node:child_process');
  const { PassThrough } = require('node:stream');
  const format = opus ? 'bestaudio[acodec=opus][ext=webm]' : 'bestaudio/best';
  const args = [...baseArgs(), '-f', format];
  // 유튜브가 HLS(조각 목록)로만 줄 때 yt-dlp 는 ffmpeg 로 이어 붙인다
  const ffmpeg = tool('ffmpeg');
  if (ffmpeg?.ok) args.push('--ffmpeg-location', path.dirname(ffmpeg.path));
  const child = spawn(ytdlpPath(), [...args, '-o', '-', url], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // yt-dlp 의 출력이 먼저 닫혀 버리면 실패 이유를 넘길 수 없다. 사이에 하나를 두고
  // yt-dlp 가 끝난 뒤에 정상 끝인지 실패인지 정해서 닫는다.
  const out = new PassThrough({ highWaterMark: 1 << 20 });
  let got = 0;
  let err = '';
  const reason = (code) =>
    (err.split('\n').filter((l) => l && !/^WARNING:/.test(l)).pop() ?? `yt-dlp 가 ${code} 로 끝남`).slice(0, 200);

  return new Promise((resolve, reject) => {
    let started = false;
    // 돌려주기 전의 실패는 거절로만 알린다 (그때는 흐름에 듣는 쪽이 없어 오류를 던지면 봇이 죽는다)
    const fail = (e) => {
      if (started) out.destroy(e);
      else {
        reject(e);
        out.destroy();
      }
    };
    const timer = setTimeout(() => fail(new Error('음원을 여는 데 너무 오래 걸립니다.')), timeout);
    child.stdout.once('data', () => {
      clearTimeout(timer);
      started = true;
      resolve(out);
    });
    child.stdout.on('data', (c) => {
      got += c.length;
    });
    child.stdout.pipe(out, { end: false });
    child.stderr.on('data', (c) => {
      err = (err + c).slice(-4000);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      fail(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (out.destroyed) return;
      if (code && !got) {
        const e = new Error(reason(code));
        e.noFormat = /requested format is not available/i.test(err);
        // 영상이 없거나 비공개·연령 제한·봇 차단이면 형식을 바꿔 다시 해봐야 소용없다
        e.final = /Video unavailable|Private video|confirm your age|Sign in to confirm|not a bot/i.test(err);
        console.warn(`[음악] 흘려보내기 실패 (${opus ? '원본 opus' : '일반'}) — ${e.message}`);
        fail(e);
      } else {
        out.end();
      }
    });
    out.on('close', () => {
      if (child.exitCode === null) child.kill();
    });
  });
}

/** 윈도우 파일 이름으로 쓸 수 있게 다듬는다. */
function safeName(text) {
  const kept = String(text)
    .split('')
    .filter((c) => c.charCodeAt(0) >= 32 && !ILLEGAL.includes(c))
    .join('');

  return kept
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '') // 윈도우는 점으로 끝나는 이름을 싫어한다
    .slice(0, 120)
    .trim();
}

// 음악용으로 받을 때 쓰는 형식.
//
// 원래 opus 로 받았다. 유튜브 원본이 opus 이고 디스코드 음성도 opus 라
// 다시 묶지 않아 음질에 유리하기 때문이다. 그런데 재생기가 opus 파일의
// 길이를 읽지 못해 어디서나 0:00 으로 떴다 (곡이 언제 끝나는지도 모른다).
// mp3 는 길이가 제대로 읽히고 어디서든 열린다. 그래서 mp3 로 받는다.
const AUDIO_FORMAT = 'mp3';

/** 이미 받아둔 파일이 있으면 그 경로. 예전에 opus 로 받아둔 것도 찾아준다. */
function existing(title) {
  const base = path.join(DOWNLOAD_DIR, safeName(title));
  for (const ext of [AUDIO_FORMAT, 'opus', 'm4a']) {
    const target = `${base}.${ext}`;
    if (fs.existsSync(target)) return target;
  }
  return null;
}

/**
 * 영상이나 음원을 받아 원하는 폴더에 넣는다. (음악용 download 와 달리 목적지를 고른다)
 *
 * mode:
 *   audio - 소리만 (opus)
 *   video - 영상 (mp4 로 맞춰서 디스코드에서 바로 재생되게)
 *   best  - 가장 좋은 것 그대로
 */
async function fetchMedia(
  url,
  dir,
  { mode = 'video', height = 720, maxSeconds = 3600, maxBytes = 500 * 1024 * 1024, onStart } = {},
) {
  fs.mkdirSync(dir, { recursive: true });

  const meta = await info(url);
  if (meta.seconds > maxSeconds) {
    throw new Error(
      `너무 깁니다 (${formatSeconds(meta.seconds)}). ${formatSeconds(maxSeconds)} 까지만 받습니다.`,
    );
  }
  onStart?.(meta);

  const ffmpeg = tool('ffmpeg');
  const args = [...baseArgs()];

  if (mode === 'audio') {
    args.push('-f', 'bestaudio/best', '--extract-audio',
      '--audio-format', AUDIO_FORMAT, '--audio-quality', '0');
  } else if (mode === 'video') {
    // 화질을 안 묶으면 4K 를 받아버린다. 디스코드에 올리지도 못할 것을 받을 이유가 없다.
    // 디스코드에서 미리보기가 되려면 mp4(h264+aac) 여야 한다.
    const cap = height ? `[height<=${height}]` : '';
    args.push(
      '-f',
      `bestvideo${cap}[ext=mp4]+bestaudio[ext=m4a]/best${cap}[ext=mp4]/best${cap}/best`,
      '--merge-output-format',
      'mp4',
    );
  }

  // 실수로 거대한 파일을 끌어오지 않게 막아둔다
  if (maxBytes) args.push('--max-filesize', String(maxBytes));
  args.push('--embed-metadata', '--no-part');
  if (ffmpeg?.ok) args.push('--ffmpeg-location', path.dirname(ffmpeg.path));

  // 파일 이름을 미리 정해두면 어떤 확장자로 떨어졌는지 찾기 쉽다
  const base = safeName(meta.title) || 'download';
  args.push('-o', path.join(dir, `${base}.%(ext)s`), url);

  const before = new Set(fs.readdirSync(dir));
  await runWithUpdate(args);

  const made = fs
    .readdirSync(dir)
    .filter((f) => !before.has(f) && f.startsWith(base))
    .map((f) => path.join(dir, f));

  if (!made.length) throw new Error('받기는 했는데 파일을 찾지 못했습니다.');
  return { ...meta, files: made };
}

function formatSeconds(total) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}분 ${String(s).padStart(2, '0')}초`;
}

module.exports = {
  openDirect,
  isYoutube,
  canTry,
  info,
  openStream,
  search,
  related,
  playlist,
  isPlaylist,
  fetchMedia,
  existing,
  safeName,
  formatSeconds,
  DOWNLOAD_DIR,
};
