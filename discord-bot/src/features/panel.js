// 봇 제어판 (브라우저로 여는 GUI).
//
// 따로 프로그램을 깔지 않으려고 봇 안에 작은 웹 서버를 띄운다.
// 새 패키지도 필요 없다 — node 에 들어 있는 http 만 쓴다.
//
// 안전에 관하여:
//   - 127.0.0.1 에만 붙는다. 같은 공유기의 다른 기기에서도 닿지 않는다.
//   - 열쇠말이 주소에 있어야 열린다. 처음 켤 때 만들고, 다시 켜도 같은 것을 쓴다.
//     (켤 때마다 바꾸면 열어둔 제어판 탭이 봇을 재시작할 때마다 모두 먹통이 된다)
//   - 토큰과 API 키는 어떤 응답에도 넣지 않는다 (panel-api.js 참고).
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const api = require('./panel-api');
const manual = require('./panel-manual');
const wsLite = require('./ws-lite');
const voiceCall = require('./voice-call');
const dataAdmin = require('./data-admin');
const { PAGE } = require('./panel-ui');
const { DISCORD_PAGE } = require('./panel-discord');

let server = null;
let token = null;
let port = 0;

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > limit) {
        reject(new Error('보낸 내용이 너무 큽니다.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('내용을 읽지 못했습니다.'));
      }
    });
    req.on('error', reject);
  });
}

/** 주소 하나를 어떻게 처리할지. 없는 주소면 null. */
async function route(client, req, here) {
  const p = here.pathname;

  if (req.method === 'GET' && p === '/api/state') return api.state(client);
  if (req.method === 'GET' && p === '/api/log') return { lines: api.readLog(300) };
  if (req.method === 'GET' && p === '/api/commands') return api.commandAccess();

  if (req.method === 'GET' && p.startsWith('/api/download/')) {
    return api.downloadState(p.slice('/api/download/'.length));
  }

  if (req.method === 'GET' && p.startsWith('/api/stats/')) {
    // 열쇠말이 이미 ?k= 로 붙어 있어서, 기간을 물음표 뒤에 또 붙이면 섞인다.
    // 그래서 /api/stats/<서버>/<기간> 처럼 경로로 넘긴다.
    const [guildId, days] = p.slice('/api/stats/'.length).split('/');
    return api.guildStats(client, guildId, Number(days) || 14);
  }

  // 데이터 탭 (data-admin.js)
  if (req.method === 'GET' && p === '/api/data') return dataAdmin.overview(client);
  if (req.method === 'GET' && p.startsWith('/api/data/table/')) {
    // /api/data/table/<표>/<쪽>[/<찾을 말>]
    const [table, page, search] = p.slice('/api/data/table/'.length).split('/').map((x) => decodeURIComponent(x ?? ''));
    return dataAdmin.browse(table, Number(page) || 0, search || '');
  }
  if (req.method === 'GET' && p.startsWith('/api/data/csv/')) {
    const table = decodeURIComponent(p.slice('/api/data/csv/'.length));
    return { __file: { name: `${table}.csv`, type: 'text/csv; charset=utf-8', body: dataAdmin.csv(table) } };
  }

  // 수동 조종 탭 · 디스코드 화면 (panel-manual.js)
  if (req.method === 'GET' && p === '/api/manual/guilds') return manual.guilds(client);
  if (req.method === 'GET' && p.startsWith('/api/manual/members/')) {
    return manual.members(client, p.slice('/api/manual/members/'.length));
  }
  if (req.method === 'GET' && p.startsWith('/api/manual/channels/')) {
    return manual.channels(client, p.slice('/api/manual/channels/'.length));
  }
  if (req.method === 'GET' && p.startsWith('/api/manual/messages/')) {
    // /api/manual/messages/<채널>[/<이 메시지보다 앞>]
    const [channelId, before] = p.slice('/api/manual/messages/'.length).split('/');
    return manual.messages(client, channelId, before);
  }

  if (req.method === 'GET' && p.startsWith('/api/guild/')) {
    return api.guildSettings(client, p.slice('/api/guild/'.length));
  }

  if (req.method === 'POST') {
    // 수동 조종으로 보내는 파일은 base64 라 원래 크기보다 1/3 쯤 커진다 (화면에서 합쳐 25MB 까지 받는다)
    const body = await readBody(req, p === '/api/manual/act' ? 40 * 1024 * 1024 : 256 * 1024);
    switch (p) {
      case '/api/data':
        return dataAction(client, body);
      case '/api/manual/act':
        return manual.act(client, body);
      case '/api/manual/users':
        return manual.findUsers(client, body);
      case '/api/manual/dm':
        return manual.openDm(client, body);
      case '/api/presence':
        return api.setPresence(client, body);
      case '/api/profile':
        return api.setProfile(client, body);
      case '/api/music':
        return api.controlMusic(client, body);
      case '/api/ai':
        return api.controlAi(body);
      case '/api/download':
        return api.startDownload(body);
      case '/api/nickname':
        return api.setNickname(client, body);
      case '/api/link':
        return api.setLinkChannel(client, body);
      case '/api/app-job':
        return api.submitToApp(body);
      case '/api/commands':
        return api.setCommandAccess(client, body);
      default:
        return null;
    }
  }
  return null;
}

/** 데이터 탭의 버튼들 */
function dataAction(client, body) {
  switch (body.action) {
    case 'backup': {
      const b = dataAdmin.backupNow('제어판');
      return { done: `백업했습니다: ${b.name}` };
    }
    case 'optimize': {
      const r = dataAdmin.optimize();
      const mb = (n) => (n / 1024 / 1024).toFixed(2);
      return { done: `정리했습니다: ${mb(r.before)}MB → ${mb(r.after)}MB` };
    }
    case 'clean': {
      const r = dataAdmin.cleanOrphans(client);
      return { done: `나간 서버의 기록 ${r.removed}줄을 지웠습니다. (지우기 전 백업: ${r.backup})` };
    }
    case 'clearGuild': {
      const r = dataAdmin.clearGuild(body.guildId);
      return { done: `그 서버의 기록 ${r.removed}줄을 지웠습니다. 봇을 다시 켜면 완전히 반영됩니다. (지우기 전 백업: ${r.backup})` };
    }
    case 'open':
      return dataAdmin.openFolder(body.which);
    default:
      throw new Error('모르는 동작입니다.');
  }
}

function start(client, wanted = Number(process.env.PANEL_PORT ?? 5123)) {
  if (server) return { url: url(), port };

  token = savedToken() ?? crypto.randomBytes(16).toString('hex');

  server = http.createServer(async (req, res) => {
    const here = new URL(req.url, 'http://127.0.0.1');
    const send = (code, type, body) => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(body);
    };

    // 열쇠말이 맞지 않으면 아무것도 보여주지 않는다.
    // 제어판 화면이 부른 /api/ 는 JSON 으로 답해야 화면이 이유를 보여줄 수 있다.
    if (here.searchParams.get('k') !== token) {
      const why = '열쇠말이 맞지 않습니다. 이 탭을 닫고 [봇 관리] P번으로 제어판을 다시 여세요.';
      return here.pathname.startsWith('/api/')
        ? send(403, 'application/json', JSON.stringify({ error: why }))
        : send(403, 'text/plain; charset=utf-8', why);
    }

    if (req.method === 'GET' && here.pathname === '/') {
      return send(200, 'text/html; charset=utf-8', PAGE);
    }
    // 디스코드 앱처럼 생긴 수동 조종 화면
    if (req.method === 'GET' && here.pathname === '/discord') {
      return send(200, 'text/html; charset=utf-8', DISCORD_PAGE);
    }

    try {
      const result = await route(client, req, here);
      if (result === null) return send(404, 'application/json', JSON.stringify({ error: '없는 주소입니다.' }));
      if (result?.__file) {
        const f = result.__file;
        res.writeHead(200, {
          'content-type': f.type,
          'cache-control': 'no-store',
          'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        });
        return res.end(f.body);
      }
      return send(200, 'application/json', JSON.stringify(result));
    } catch (err) {
      // 제어판에서 난 오류가 봇을 멈추게 두지 않는다
      console.error(`[제어판] ${here.pathname} — ${err.message}`);
      return send(400, 'application/json', JSON.stringify({ error: err.message }));
    }
  });

  // 음성 통화용 웹소켓 (/voice). 열쇠말과, 이 제어판 화면에서 연 것인지(Origin)를 둘 다 본다.
  // Origin 을 안 보면 다른 웹사이트가 열쇠말을 알아낸 경우 봇 마이크를 쓸 수 있게 된다.
  server.on('upgrade', (req, socket) => {
    const here = new URL(req.url, 'http://127.0.0.1');
    const origin = String(req.headers.origin ?? '');
    const okOrigin = origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
    if (here.pathname !== '/voice' || here.searchParams.get('k') !== token || !okOrigin) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    const ws = wsLite.accept(req, socket);
    if (ws) voiceCall.attach(client, ws);
  });

  server.on('error', (err) => {
    console.error(`[제어판] 열지 못했습니다 — ${err.message}`);
    server = null;
  });

  // 127.0.0.1 로 묶는다. 이러면 이 PC 밖에서는 아예 닿을 수 없다.
  server.listen(wanted, '127.0.0.1', () => {
    port = server.address().port;
    const file = URL_FILE;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${url()}\n`);
    } catch {
      // 파일로 못 남겨도 콘솔에는 찍힌다
    }
    console.log(`   제어판: ${url()}`);
  });

  return { url: url(), port: wanted };
}

const URL_FILE = require('../paths').PANEL_URL_FILE;

/** 지난번에 쓴 열쇠말. 없거나 모양이 이상하면 null. */
function savedToken() {
  try {
    const k = new URL(fs.readFileSync(URL_FILE, 'utf8').trim()).searchParams.get('k');
    return /^[0-9a-f]{32}$/.test(k ?? '') ? k : null;
  } catch {
    return null;
  }
}

function url() {
  return `http://127.0.0.1:${port || 5123}/?k=${token}`;
}

function stop() {
  server?.close();
  server = null;
}

module.exports = { start, stop, url };
