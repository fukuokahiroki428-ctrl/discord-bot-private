const { db } = require('../db');
const pool = require('./ai-pool');

// 답변 길이를 억지로 제한하면 내용이 눈에 띄게 얕아진다.
// 대신 "질문에 맞는 길이로" 라고만 지시하고 판단을 모델에 맡긴다.
const DEFAULT_SYSTEM = [
  '너는 한국어 디스코드 서버의 도우미다.',
  '',
  '규칙:',
  '- 반드시 한국어로 답한다. 영어를 섞지 않는다.',
  '- 아는 것만 말한다. 모르면 "잘 모르겠습니다"라고 솔직히 말한다. 지어내지 않는다.',
  '- 질문에 바로 답한다. "좋은 질문이네요" 같은 서두를 붙이지 않는다.',
  '- 설명이 필요한 질문에는 충분히 설명하고, 단답으로 될 질문에는 짧게 답한다.',
  '- 목록이 어울리면 목록으로, 아니면 문단으로 쓴다.',
].join('\n');

const SYSTEM_PROMPT = process.env.AI_SYSTEM_PROMPT || DEFAULT_SYSTEM;

const OPTIONS = {
  temperature: Number(process.env.AI_TEMPERATURE ?? 0.7),
  num_ctx: Number(process.env.AI_CONTEXT ?? 8192),
  top_p: 0.9,
  repeat_penalty: 1.1,
};

// 한 사용자당 유지할 대화 턴 수 (user+assistant 쌍)
const HISTORY_TURNS = Number(process.env.AI_HISTORY_TURNS ?? 8);

/** 저장된 대화 기록을 messages 형식으로 만든다. */
function buildMessages(guildId, userId, userText) {
  const rows = db
    .prepare(
      `SELECT role, content FROM ai_history
       WHERE guild_id = ? AND user_id = ?
       ORDER BY created_at DESC LIMIT ?`,
    )
    .all(guildId, userId, HISTORY_TURNS * 2);

  const history = rows.reverse().map((r) => ({ role: r.role, content: r.content }));

  return [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history,
    { role: 'user', content: userText },
  ];
}

function remember(guildId, userId, role, content) {
  db.prepare(
    'INSERT INTO ai_history (guild_id, user_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(guildId, userId, role, content, Date.now());
}

/** 대화 기록을 지운다. */
function resetHistory(guildId, userId) {
  return db
    .prepare('DELETE FROM ai_history WHERE guild_id = ? AND user_id = ?')
    .run(guildId, userId).changes;
}

/**
 * 풀에 질문을 넘긴다. 어느 공급자가 답했는지도 함께 돌려준다.
 * @returns {{ answer, provider, model }}
 */
async function chat(guildId, userId, userText) {
  const messages = buildMessages(guildId, userId, userText);

  const result = await pool.complete(messages, OPTIONS);

  remember(guildId, userId, 'user', userText);
  remember(guildId, userId, 'assistant', result.text);

  return { answer: result.text, provider: result.provider, model: result.model };
}

/**
 * 대화 기록을 쓰지도 남기지도 않는 한 번짜리 질문.
 * 번역처럼 앞뒤 맥락이 오히려 방해가 되는 곳에 쓴다.
 * @returns {{ answer, provider, model }}
 */
async function ask(prompt, options = {}) {
  const result = await pool.complete([{ role: 'user', content: prompt }], {
    ...OPTIONS,
    ...options,
  });
  return { answer: result.text, provider: result.provider, model: result.model };
}

/** 공급자 현황 */
async function health() {
  const s = await pool.status();
  return {
    ok: s.usable > 0,
    mode: s.mode,
    usable: s.usable,
    providers: s.providers,
  };
}

/** 디스코드 2000자 제한에 맞춰 자른다. */
function splitMessage(text, limit = 1900) {
  if (text.length <= limit) return [text];
  const chunks = [];
  let rest = text;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit);
    if (cut < limit * 0.5) cut = rest.lastIndexOf(' ', limit);
    if (cut < limit * 0.5) cut = limit;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

module.exports = { chat, ask, resetHistory, health, splitMessage, pool };
