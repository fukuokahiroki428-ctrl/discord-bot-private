// 여러 AI 공급자와 여러 API 키를 묶어서 돌려쓰는 풀.
//
// 동작:
//   1. 켜진 공급자를 순서대로 시도한다 (로컬을 앞에 두면 로컬 우선)
//   2. 한 공급자 안에서는 키를 돌아가며 쓴다 (부하 분산)
//   3. 429(한도 초과)를 받은 키는 잠시 쉬게 하고 다음 키로 넘어간다
//   4. 401/403(잘못된 키)은 영구히 빼고 로그로 알린다
//   5. 전부 실패하면 마지막 오류를 그대로 올린다
const fs = require('node:fs');
const path = require('node:path');

const CONFIG_PATH = path.join(__dirname, '..', '..', 'ai-providers.json');

// 429를 받았을 때 그 키를 쉬게 할 기본 시간
const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 15 * 60_000;

let config = null;
// 수정 시각만으로는 짧은 간격의 연속 쓰기를 놓칠 수 있어 크기도 함께 본다
let configStamp = '';

/** 키 상태: "공급자이름#키번호" -> { until, reason, fails } */
const keyState = new Map();
/** 공급자별로 다음에 쓸 키 번호 */
const rotation = new Map();

function defaultConfig() {
  return {
    mode: 'auto',
    providers: [
      {
        name: '로컬 (Ollama)',
        type: 'ollama',
        url: 'http://127.0.0.1:11434',
        model: 'exaone3.5:2.4b',
        enabled: true,
      },
    ],
  };
}

/** 설정 파일을 읽는다. 파일이 바뀌면 봇을 껐다 켜지 않아도 반영된다. */
function load() {
  try {
    const stat = fs.statSync(CONFIG_PATH);
    const stamp = `${stat.mtimeMs}:${stat.size}`;
    if (config && stamp === configStamp) return config;
    config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    configStamp = stamp;
  } catch (err) {
    if (err.code === 'ENOENT') {
      config = defaultConfig();
      save(config);
      console.log('AI: ai-providers.json 을 새로 만들었습니다.');
    } else {
      // 문법 오류로 못 읽으면 마지막으로 성공한 설정을 계속 쓴다 (봇이 멈추지 않게)
      console.error(`AI: ai-providers.json 을 읽지 못했습니다 — ${err.message}`);
      config = config ?? defaultConfig();
    }
  }
  return config;
}

/** 파일에 쓰고 캐시 도장도 갱신한다. */
function save(next) {
  fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  const stat = fs.statSync(CONFIG_PATH);
  config = next;
  configStamp = `${stat.mtimeMs}:${stat.size}`;
}

/** 캐시를 버리고 다음 load() 에서 다시 읽게 한다. */
function invalidate() {
  config = null;
  configStamp = '';
}

/** 지금 쓸 수 있는 공급자들 (켜져 있고, 로컬이거나 살아있는 키가 있는 것) */
function activeProviders() {
  const cfg = load();
  const mode = cfg.mode ?? 'auto';

  return (cfg.providers ?? []).filter((p) => {
    if (!p.enabled) return false;
    if (mode === 'local' && p.type !== 'ollama') return false;
    if (mode === 'cloud' && p.type === 'ollama') return false;
    if (p.type === 'ollama') return true;
    return liveKeys(p).length > 0;
  });
}

function stateKey(provider, index) {
  return `${provider.name}#${index}`;
}

/** 쉬는 중이거나 죽은 키를 뺀 목록 — [{ key, index }] */
function liveKeys(provider) {
  const now = Date.now();
  return (provider.keys ?? [])
    .map((key, index) => ({ key, index }))
    .filter(({ key, index }) => {
      if (!key || key.trim() === '') return false;
      const state = keyState.get(stateKey(provider, index));
      if (!state) return true;
      if (state.dead) return false;
      return !state.until || state.until <= now;
    });
}

function benchKey(provider, index, ms, reason) {
  const id = stateKey(provider, index);
  const prev = keyState.get(id) ?? { fails: 0 };
  const fails = prev.fails + 1;
  // 계속 실패하면 쉬는 시간을 늘린다 (최대 15분)
  const wait = Math.min(ms * Math.max(1, fails), MAX_COOLDOWN_MS);
  keyState.set(id, { until: Date.now() + wait, reason, fails });
  console.warn(`AI: ${provider.name} 키#${index + 1} ${Math.round(wait / 1000)}초 쉼 — ${reason}`);
}

function killKey(provider, index, reason) {
  keyState.set(stateKey(provider, index), { dead: true, reason, fails: 99 });
  console.error(`AI: ${provider.name} 키#${index + 1} 사용 중지 — ${reason} (키를 다시 확인하세요)`);
}

function clearKey(provider, index) {
  keyState.delete(stateKey(provider, index));
}

/** 라운드로빈 — 매번 다른 키부터 시작해 한 키에 몰리지 않게 한다 */
function rotateFrom(provider, live) {
  const start = rotation.get(provider.name) ?? 0;
  rotation.set(provider.name, (start + 1) % Math.max(1, live.length));
  return [...live.slice(start % live.length), ...live.slice(0, start % live.length)];
}

// ── 공급자별 호출 방식 ────────────────────────────────────────

async function callOllama(provider, messages, options, signal) {
  const res = await fetch(`${provider.url.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: provider.model,
      messages,
      stream: false,
      options,
      // 기본값(5분)이면 뜸하게 쓸 때마다 모델을 다시 올리느라 5초씩 더 걸린다.
      // 오래 물고 있으면 VRAM 을 계속 차지하니 필요하면 설정에서 줄이면 된다.
      keep_alive: provider.keep_alive ?? '30m',
    }),
    signal,
  });
  if (!res.ok) throw httpError(res.status, await safeText(res));
  const data = await res.json();
  return (data.message?.content ?? '').trim();
}

/** OpenAI 호환 — Groq, OpenRouter, Cerebras, Together, LM Studio 등 대부분이 이 규격이다 */
async function callOpenAI(provider, key, messages, options, signal) {
  const res = await fetch(`${provider.url.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
      ...(provider.headers ?? {}),
    },
    body: JSON.stringify({
      model: provider.model,
      messages,
      temperature: options.temperature,
      max_tokens: provider.max_tokens ?? 1024,
      stream: false,
    }),
    signal,
  });
  if (!res.ok) throw httpError(res.status, await safeText(res), res.headers.get('retry-after'));
  const data = await res.json();
  return (data.choices?.[0]?.message?.content ?? '').trim();
}

/** 구글 Gemini — 규격이 달라서 메시지를 변환해야 한다 */
async function callGemini(provider, key, messages, options, signal) {
  const system = messages.find((m) => m.role === 'system')?.content;
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  const base = (provider.url ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  const res = await fetch(`${base}/models/${provider.model}:generateContent`, {
    method: 'POST',
    // 키는 헤더로 보낸다 — URL 에 넣으면 로그·기록에 남는다
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents,
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      generationConfig: {
        temperature: options.temperature,
        maxOutputTokens: provider.max_tokens ?? 1024,
      },
    }),
    signal,
  });
  if (!res.ok) throw httpError(res.status, await safeText(res), res.headers.get('retry-after'));
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') ?? '';
  return text.trim();
}

/** 공급자가 돌려준 오류 본문에서 사람이 읽을 설명만 뽑는다 */
function explain(err) {
  const body = String(err.body ?? '');
  try {
    const parsed = JSON.parse(body);
    const msg = parsed.error?.message ?? parsed.message ?? parsed.error;
    if (msg) return String(typeof msg === 'string' ? msg : JSON.stringify(msg)).slice(0, 160);
  } catch {
    // JSON 이 아니면 앞부분만
  }
  return body.replace(/\s+/g, ' ').slice(0, 160);
}

function httpError(status, body, retryAfter) {
  const err = new Error(`HTTP ${status}${body ? `: ${String(body).slice(0, 200)}` : ''}`);
  err.status = status;
  err.body = body;
  if (retryAfter) err.retryAfterMs = Number(retryAfter) * 1000;
  return err;
}

async function safeText(res) {
  return res.text().catch(() => '');
}

// ── 본체 ──────────────────────────────────────────────────────

/**
 * 켜진 공급자를 순서대로, 키를 돌아가며 시도한다.
 * @returns {{ text, provider, model, keyIndex }}
 */
async function complete(messages, options = {}, timeoutMs = 120_000) {
  const providers = activeProviders();
  if (providers.length === 0) {
    throw new Error(
      '쓸 수 있는 AI가 없습니다. Ollama 를 켜거나 ai-providers.json 에 API 키를 넣어주세요.',
    );
  }

  const errors = [];

  for (const provider of providers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      if (provider.type === 'ollama') {
        try {
          const text = await callOllama(provider, messages, options, controller.signal);
          if (text) return { text, provider: provider.name, model: provider.model, keyIndex: null };
          errors.push(`${provider.name}: 빈 응답`);
        } catch (err) {
          errors.push(`${provider.name}: ${err.message}`);
        }
        continue;
      }

      const live = liveKeys(provider);
      if (live.length === 0) {
        errors.push(`${provider.name}: 쓸 수 있는 키 없음`);
        continue;
      }

      for (const { key, index } of rotateFrom(provider, live)) {
        try {
          const text =
            provider.type === 'gemini'
              ? await callGemini(provider, key, messages, options, controller.signal)
              : await callOpenAI(provider, key, messages, options, controller.signal);

          if (!text) {
            errors.push(`${provider.name} 키#${index + 1}: 빈 응답`);
            continue;
          }
          clearKey(provider, index); // 성공했으니 실패 기록을 지운다
          return { text, provider: provider.name, model: provider.model, keyIndex: index };
        } catch (err) {
          if (err.name === 'AbortError') {
            errors.push(`${provider.name}: 시간 초과`);
            break;
          }
          if (err.status === 429) {
            benchKey(provider, index, err.retryAfterMs ?? DEFAULT_COOLDOWN_MS, '요청 한도 초과');
          } else if (err.status === 401 || err.status === 403) {
            killKey(provider, index, `인증 실패 (${err.status})`);
          } else if (err.status >= 500) {
            benchKey(provider, index, 30_000, `서버 오류 ${err.status}`);
          } else if (err.status === undefined) {
            // status 가 없으면 HTTP 응답 자체를 못 받은 것 — 주소가 틀렸거나 서버가 죽었다.
            // 쉬게 하지 않으면 요청마다 연결 시도로 시간을 버린다.
            benchKey(provider, index, 30_000, '연결 실패');
          } else if (err.status === 400 || err.status === 404) {
            // 모델 이름이나 주소가 잘못된 경우 — 키를 바꿔도 소용없다.
            // 공급자가 보낸 설명(모델이 없다 / 주소가 없다)을 같이 남겨야 어느 쪽인지 안다.
            benchKey(
              provider,
              index,
              5 * 60_000,
              `요청 거부됨 (${err.status}) — 모델/주소 확인 [모델 ${provider.model} · 주소 ${provider.url ?? '기본'}] ${explain(err)}`,
            );
          }
          errors.push(`${provider.name} 키#${index + 1}: ${err.message}`);
        }
      }
    } finally {
      clearTimeout(timer);
    }
  }

  const err = new Error(`모든 AI 공급자가 실패했습니다.\n${errors.slice(0, 5).join('\n')}`);
  err.attempts = errors;
  throw err;
}

/** /진단 상태 · 제어판용 현황 */
async function status() {
  const cfg = load();
  const now = Date.now();

  const providers = await Promise.all(
    (cfg.providers ?? []).map(async (p) => {
      const keys = (p.keys ?? []).map((key, index) => {
        const state = keyState.get(stateKey(p, index));
        if (!key || key.trim() === '') return { index, state: 'empty' };
        if (state?.dead) return { index, state: 'dead', reason: state.reason };
        if (state?.until && state.until > now) {
          return { index, state: 'cooldown', seconds: Math.ceil((state.until - now) / 1000) };
        }
        return { index, state: 'ready' };
      });

      let reachable = null;
      if (p.enabled && p.type === 'ollama') {
        reachable = await fetch(`${p.url.replace(/\/$/, '')}/api/tags`, {
          signal: AbortSignal.timeout(3000),
        })
          .then((r) => r.ok)
          .catch(() => false);
      }

      return {
        name: p.name,
        type: p.type,
        model: p.model,
        enabled: Boolean(p.enabled),
        keys,
        ready: keys.filter((k) => k.state === 'ready').length,
        reachable,
      };
    }),
  );

  return { mode: cfg.mode ?? 'auto', providers, usable: activeProviders().length };
}

/** 모드 변경 (auto | local | cloud) */
function setMode(mode) {
  const cfg = load();
  save({ ...cfg, mode });
  return mode;
}

/** 쉬고 있거나 죽은 키를 전부 되살린다 */
function resetKeys() {
  const count = keyState.size;
  keyState.clear();
  return count;
}

module.exports = { complete, status, setMode, resetKeys, load, invalidate, CONFIG_PATH };
