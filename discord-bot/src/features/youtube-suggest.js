// 유튜브 검색어 추천 — 시루봇(SiruBOT, MIT)의 packages/utils/src/youtube.ts 를 옮겨 왔다.
//   https://github.com/mochilabs/SiruBOT  (저작권 표시: assets/siru/LICENSE)
// /재생 자동완성에 쓴다. 유튜브 검색창에 치면 뜨는 추천어를 그대로 가져온다.
// 자동완성은 3초 안에 답해야 해서 2초 넘게 걸리면 포기한다.
async function getYouTubeSuggestions(query, locale = 'ko', region = 'kr') {
  const params = new URLSearchParams({ ds: 'yt', hl: locale, gl: region, client: 'youtube', gs_ri: 'youtube', q: query });
  const res = await fetch(`https://suggestqueries-clients6.youtube.com/complete/search?${params}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Accept: 'text/javascript, application/javascript, application/ecmascript, application/x-ecmascript, */*; q=0.01',
      Referer: 'https://www.youtube.com/',
    },
    signal: AbortSignal.timeout(2000),
  });
  if (!res.ok) throw new Error(`추천어를 못 받았습니다 (${res.status})`);
  const text = await res.text();
  const m = text.match(/window\.google\.ac\.h\((\[.*\])\)/s);
  if (!m) throw new Error('추천어를 읽지 못했습니다');
  const [, list] = JSON.parse(m[1]);
  return (list ?? []).map((item) => ({ query: String(item[0]), relevance: item[2] }));
}

/** 겹치는 것을 뺀 추천어 n개 */
async function getSimpleYouTubeSuggestions(query, max = 10) {
  const seen = new Set();
  const out = [];
  for (const s of await getYouTubeSuggestions(query)) {
    const k = s.query.toLowerCase().trim();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s.query);
    if (out.length >= max) break;
  }
  return out;
}

module.exports = { getYouTubeSuggestions, getSimpleYouTubeSuggestions };
