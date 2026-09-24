// 오류가 났을 때 로컬 LLM 에게 한국어로 원인을 물어본다.
// (Predormition 의 "LLM diagnostics for complex failures" 방식을 가져옴)
// AI 가 꺼져 있거나 실패해도 봇 동작에는 전혀 영향이 없도록 만들었다.
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const MODEL = process.env.OLLAMA_MODEL || 'exaone3.5:2.4b';
const ENABLED = (process.env.AI_DIAGNOSE ?? 'true').toLowerCase() !== 'false';

const SYSTEM = [
  '너는 디스코드 봇의 오류를 진단하는 도우미다.',
  '주어진 오류 메시지를 보고 초보자도 알아들을 수 있는 한국어로 설명해라.',
  '형식은 정확히 두 줄로만 답한다:',
  '원인: (한 문장)',
  '해결: (한 문장, 구체적인 행동으로)',
  '모르면 추측하지 말고 "원인: 알 수 없음" 이라고 답해라.',
].join('\n');

// 같은 오류를 반복해서 물어보지 않도록 캐시한다
const cache = new Map();
const MAX_CACHE = 50;

/**
 * 오류를 한국어로 진단한다. 실패하면 null 을 돌려주므로 호출부는 그냥 무시하면 된다.
 * @param {Error|string} error
 * @param {string} context 어떤 상황이었는지 (예: "/재생 명령어 실행 중")
 */
async function explain(error, context = '') {
  if (!ENABLED) return null;

  const message = String(error?.message ?? error).slice(0, 600);
  const key = `${context}|${message}`;
  if (cache.has(key)) return cache.get(key);

  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: SYSTEM },
          {
            role: 'user',
            content: `상황: ${context || '알 수 없음'}\n오류 메시지:\n${message}`,
          },
        ],
        stream: false,
        options: { temperature: 0.2, num_predict: 150 },
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const answer = (data.message?.content || '').trim();
    if (!answer) return null;

    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(key, answer);
    return answer;
  } catch {
    // AI 가 꺼져 있거나 느린 것뿐이다 — 조용히 넘어간다
    return null;
  }
}

module.exports = { explain, ENABLED };
