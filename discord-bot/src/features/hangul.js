// 한/영 전환을 깜빡하고 친 글자를 되돌린다.
// "dkssudgktpdy" -> "안녕하세요",  "안녕" -> "dkssud"
//
// 두벌식 자판을 그대로 흉내 낸다. 자모를 늘어놓는 것만으로는 안 되고
// (그러면 "ㅇㅏㄴㄴㅕㅇ" 이 된다) 글자로 모아주는 조합 규칙이 필요하다.

const CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
const JUNG = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
const JONG = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

// 자판 한 칸에 자모 하나. 대문자는 된소리·겹모음 자리.
const KEY_TO_JAMO = {
  q:'ㅂ', w:'ㅈ', e:'ㄷ', r:'ㄱ', t:'ㅅ', y:'ㅛ', u:'ㅕ', i:'ㅑ', o:'ㅐ', p:'ㅔ',
  a:'ㅁ', s:'ㄴ', d:'ㅇ', f:'ㄹ', g:'ㅎ', h:'ㅗ', j:'ㅓ', k:'ㅏ', l:'ㅣ',
  z:'ㅋ', x:'ㅌ', c:'ㅊ', v:'ㅍ', b:'ㅠ', n:'ㅜ', m:'ㅡ',
  Q:'ㅃ', W:'ㅉ', E:'ㄸ', R:'ㄲ', T:'ㅆ', O:'ㅒ', P:'ㅖ',
};

// 자모 -> 자판. 대문자 자리가 있는 것은 그쪽을 쓴다.
const JAMO_TO_KEY = {};
for (const [key, jamo] of Object.entries(KEY_TO_JAMO)) {
  if (!(jamo in JAMO_TO_KEY)) JAMO_TO_KEY[jamo] = key;
}

// 모음 두 개가 한 칸으로 합쳐지는 것
const JUNG_PAIRS = {
  'ㅗㅏ':'ㅘ', 'ㅗㅐ':'ㅙ', 'ㅗㅣ':'ㅚ',
  'ㅜㅓ':'ㅝ', 'ㅜㅔ':'ㅞ', 'ㅜㅣ':'ㅟ',
  'ㅡㅣ':'ㅢ',
};
// 받침 두 개가 겹받침이 되는 것
const JONG_PAIRS = {
  'ㄱㅅ':'ㄳ', 'ㄴㅈ':'ㄵ', 'ㄴㅎ':'ㄶ',
  'ㄹㄱ':'ㄺ', 'ㄹㅁ':'ㄻ', 'ㄹㅂ':'ㄼ', 'ㄹㅅ':'ㄽ', 'ㄹㅌ':'ㄾ', 'ㄹㅍ':'ㄿ', 'ㄹㅎ':'ㅀ',
  'ㅂㅅ':'ㅄ',
};
// 합쳐진 것을 도로 둘로 나눈다 (뒤 글자로 넘어갈 때 필요)
const JUNG_SPLIT = Object.fromEntries(Object.entries(JUNG_PAIRS).map(([k, v]) => [v, [k[0], k[1]]]));
const JONG_SPLIT = Object.fromEntries(Object.entries(JONG_PAIRS).map(([k, v]) => [v, [k[0], k[1]]]));

const isVowel = (j) => JUNG.includes(j) || j in JUNG_SPLIT;

/** 초성·중성·종성을 한 글자로 만든다. */
function compose(cho, jung, jong) {
  const ci = CHO.indexOf(cho);
  const vi = JUNG.indexOf(jung);
  if (ci < 0 || vi < 0) return null;
  const ti = jong ? JONG.indexOf(jong) : 0;
  if (ti < 0) return null;
  return String.fromCharCode(0xac00 + (ci * 21 + vi) * 28 + ti);
}

/** 완성된 글자를 초성·중성·종성으로 되돌린다. 한글이 아니면 null. */
function decompose(ch) {
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return null;
  return {
    cho: CHO[Math.floor(code / (21 * 28))],
    jung: JUNG[Math.floor(code / 28) % 21],
    jong: JONG[code % 28] || null,
  };
}

/** 영문 자판으로 친 것을 한글로 바꾼다. */
function toKorean(text) {
  const out = [];
  let cho = null;
  let jung = null;
  let jong = null;

  // 지금까지 모은 것을 확정해서 내보낸다
  const flush = () => {
    if (cho && jung) out.push(compose(cho, jung, jong) ?? '');
    else out.push((cho ?? '') + (jung ?? '') + (jong ?? ''));
    cho = jung = jong = null;
  };
  const empty = () => cho === null && jung === null && jong === null;

  for (const ch of text) {
    const jamo = KEY_TO_JAMO[ch];
    if (!jamo) {
      // 한글 자판에 없는 글자(공백, 숫자, 기호)는 그대로 흘려보낸다
      if (!empty()) flush();
      out.push(ch);
      continue;
    }

    if (isVowel(jamo)) {
      if (jong) {
        // 받침이 뒷글자의 초성으로 넘어간다: "가ㄱ" + "ㅏ" -> "가가"
        const [keep, move] = JONG_SPLIT[jong] ?? [null, jong];
        jong = keep;
        flush();
        cho = move;
        jung = jamo;
      } else if (jung) {
        const pair = JUNG_PAIRS[jung + jamo];
        if (pair) {
          jung = pair;
        } else {
          flush();
          jung = jamo;
        }
      } else if (cho) {
        jung = jamo;
      } else {
        out.push(jamo); // 홀로 선 모음
      }
      continue;
    }

    // 자음
    if (empty()) {
      cho = jamo;
    } else if (cho && jung === null) {
      flush(); // 자음이 잇달았다 — 앞의 것은 홀로 선 자음
      cho = jamo;
    } else if (jong === null) {
      if (JONG.includes(jamo)) {
        jong = jamo;
      } else {
        flush();
        cho = jamo;
      }
    } else {
      const pair = JONG_PAIRS[jong + jamo];
      if (pair) {
        jong = pair;
      } else {
        flush();
        cho = jamo;
      }
    }
  }

  if (!empty()) flush();
  return out.join('');
}

/** 한글을 영문 자판 그대로 바꾼다. */
function toEnglish(text) {
  const out = [];
  for (const ch of text) {
    const parts = decompose(ch);
    if (parts) {
      for (const jamo of [parts.cho, parts.jung, parts.jong]) {
        if (!jamo) continue;
        const split = JUNG_SPLIT[jamo] ?? JONG_SPLIT[jamo];
        if (split) out.push(JAMO_TO_KEY[split[0]] ?? '', JAMO_TO_KEY[split[1]] ?? '');
        else out.push(JAMO_TO_KEY[jamo] ?? jamo);
      }
      continue;
    }
    // 홀로 선 자모(ㄱ, ㅏ 같은 것)도 바꿔준다
    const split = JUNG_SPLIT[ch] ?? JONG_SPLIT[ch];
    if (split) out.push(JAMO_TO_KEY[split[0]] ?? '', JAMO_TO_KEY[split[1]] ?? '');
    else out.push(JAMO_TO_KEY[ch] ?? ch);
  }
  return out.join('');
}

/**
 * 어느 쪽으로 바꿔야 할지 알아서 정한다.
 * 한글이 하나라도 있으면 영문으로, 아니면 한글로 본다.
 */
function convert(text) {
  const hasHangul = /[가-힣ㄱ-ㆎ]/.test(text);
  return hasHangul
    ? { direction: '한글 -> 영문', result: toEnglish(text) }
    : { direction: '영문 -> 한글', result: toKorean(text) };
}

module.exports = { toKorean, toEnglish, convert, compose, decompose };
